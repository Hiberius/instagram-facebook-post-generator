// Draws a scene on any Canvas 2D context and reports what is wrong with it.
import { contrast, contrastOfLuminance, hexToOklch, hexToRgb, luminance, luminanceRgb, oklchToHex, rgbToHex } from './color.js';
import { FORMATS } from './formats.js';
import { layouts } from './layouts/index.js';
import { createScene } from './scene.js';
import { buildThemes } from './themes.js';

const PROBE = 200;

/** Measures at one size and scales, so fitting a headline costs a handful of real measurements. */
export function createMeasure(ctx) {
  const cache = new Map();
  const probe = (font, text) => {
    const key = `${font.css}\u0000${text}`;
    const known = cache.get(key);
    if (known) return known;
    ctx.save();
    ctx.letterSpacing = '0px';
    ctx.font = `${PROBE}px ${font.css}`;
    const m = ctx.measureText(text);
    ctx.restore();
    const value = { width: m.width, ascent: m.actualBoundingBoxAscent, below: m.actualBoundingBoxDescent, left: -m.actualBoundingBoxLeft };
    cache.set(key, value);
    return value;
  };
  return (font, size, tracking, text) => {
    const scale = size / PROBE;
    const m = probe(font, text);
    return {
      width: m.width * scale + tracking * Math.max(0, [...text].length - 1),
      cap: probe(font, 'H').ascent * scale,
      descent: probe(font, 'g').below * scale,
      ascent: m.ascent * scale,
      bottom: -m.below * scale,
      left: m.left * scale,
    };
  };
}

export function buildScene({ ctx, kit, post, format: formatId, fonts, assets, measure = createMeasure(ctx), photoTone = 'dark' }) {
  const format = FORMATS[formatId];
  const scene = createScene({ kit, post, format, themes: buildThemes(kit.colors), measure, fonts, assets, photoTone });
  layouts[post.layout](scene);
  if (post.placeholder) scene.issues.push({ level: 'warn', code: 'placeholder' });
  return scene;
}

/** The size at which a photo is judged: always the same, so a preview and the finished file take the same decision. */
const LOOK = 0.2;
const scrimOf = (scene) => scene.nodes.find((node) => node.type === 'scrim');

/** Draws the photo small in a corner, to choose dark or white text and how much shade it needs. */
function lookAtPhoto({ ctx, images, scale, input }) {
  const scene = buildScene({ ctx, ...input });
  if (!scrimOf(scene)) return scene;
  ctx.save();
  ctx.scale(scale, scale);
  draw.photo(ctx, scene.nodes[0], { images });
  ctx.restore();
  // A light, quiet photo needs dark text and nothing on top: a veil would only make it dirty.
  const chosen = isLightBehind(ctx, scrimOf(scene), scale, scene) ? buildScene({ ctx, ...input, photoTone: 'light' }) : scene;
  const nodes = chosen.nodes.map((node) => {
    if (node.type !== 'scrim') return node;
    const shaded = { ...node, color: shadowOf(node.protect.flatMap((rect) => samplePixels(ctx, rect, scale, chosen.format))) ?? node.color };
    return { ...shaded, strength: scrimStrength(ctx, shaded, scale, chosen) };
  });
  ctx.clearRect(0, 0, chosen.format.width * scale, chosen.format.height * scale);
  return { ...chosen, nodes };
}

/**
 * Draws a post. `images` maps asset ids to decoded images, `scale` shrinks previews.
 * Returns the list of issues found while drawing.
 */
export function renderPost({ ctx, images, scale = 1, ...input }) {
  const scene = lookAtPhoto({ ctx, images, scale: Math.min(LOOK, scale), input });
  ctx.save();
  ctx.scale(scale, scale);
  for (const node of scene.nodes) draw[node.type](ctx, node, { images, scene });
  ctx.restore();
  return { scene, issues: dedupe([...scene.issues, ...geometryIssues(scene), ...contrastIssues(scene)]) };
}

const draw = {
  fill(ctx, { rect, color, radius = 0, corners }) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, corners ?? radius);
    ctx.fill();
  },

  photo(ctx, { rect, crop, radius, asset }, { images }) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(images[asset], crop.x, crop.y, crop.w, crop.h, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  },

  logo(ctx, { rect, asset }, { images }) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(images[asset], rect.x, rect.y, rect.w, rect.h);
  },

  glyph(ctx, node) {
    ctx.font = `${node.size}px ${node.font.css}`;
    ctx.letterSpacing = '0px';
    ctx.fillStyle = node.color;
    ctx.fillText(node.text, node.x, node.y);
  },

  text(ctx, node) {
    ctx.font = `${node.size}px ${node.font.css}`;
    ctx.textBaseline = 'alphabetic';
    ctx.letterSpacing = `${node.tracking}px`;
    for (const line of node.lines) {
      let x = line.x;
      for (const run of line.runs) {
        ctx.fillStyle = run.accent ? node.emphasis : node.color;
        ctx.fillText(run.text, x, line.y);
        x += ctx.measureText(run.text).width;
      }
    }
    ctx.letterSpacing = '0px';
  },

  /** Darkens the photo only as much as the text needs, with a long soft fade above it. */
  scrim(ctx, node, { scene }) {
    const { width, height } = scene.format;
    const { strength } = node;
    if (!strength) return;
    const fade = height * 0.3;
    const top = Math.max(0, node.from - fade);
    const gradient = ctx.createLinearGradient(0, top, 0, height);
    const rgb = hexToRgb(node.color).join(',');
    const reach = Math.min(0.98, (node.from - top) / (height - top));
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      gradient.addColorStop(t * reach, `rgba(${rgb},${(strength * t * t * (3 - 2 * t)).toFixed(4)})`);
    }
    gradient.addColorStop(1, `rgba(${rgb},${Math.min(0.96, strength + 0.06).toFixed(4)})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, top, width, height - top);
  },
};

/** A shadow in the color of the photo. Black over yellow turns olive and looks dirty, so yellows deepen towards brown as they do in real light. */
function shadowOf(samples) {
  if (!samples.length) return null;
  // Averaged one by one: mixing the pixels of a green cactus and a pink wall first would give gray.
  const tones = samples.map((p) => hexToOklch(rgbToHex(p)));
  const mean = (value) => tones.reduce((sum, tone) => sum + value(tone), 0) / tones.length;
  const c = mean((tone) => tone.c);
  const angle = (tone) => (tone.h * Math.PI) / 180;
  const h = ((Math.atan2(mean((tone) => tone.c * Math.sin(angle(tone))), mean((tone) => tone.c * Math.cos(angle(tone)))) * 180) / Math.PI + 360) % 360;
  return oklchToHex({ l: 0.2, c: Math.min(0.075, c * 0.7), h: h > 55 && h < 115 ? 45 + (h - 55) * 0.4 : h });
}

const SCRIM = { min: 0.3, max: 0.9, target: 4.6 };
/** Lightest against darkest area behind the text: below this the background does not disturb reading. */
const QUIET = 2.6;

/** Brightness behind the text, without the 3% of extreme pixels on each side. */
function levelsBehind(ctx, node, scale, scene) {
  const levels = node.protect.flatMap((rect) => samplePixels(ctx, rect, scale, scene.format)).map((p) => luminanceRgb(...p)).sort((a, b) => a - b);
  if (!levels.length) return null;
  const low = levels[Math.floor(levels.length * 0.03)];
  const high = levels[Math.floor(levels.length * 0.97)];
  return { low, high, quiet: contrastOfLuminance(low, high) < QUIET };
}

function isLightBehind(ctx, node, scale, scene) {
  const levels = levelsBehind(ctx, node, scale, scene);
  return Boolean(levels?.quiet) && contrastOfLuminance(levels.low, luminance(node.color)) >= 5.5;
}

/** Smallest opacity at which white text reads on all but the brightest 3% of the pixels behind it. */
function scrimStrength(ctx, node, scale, scene) {
  const levels = levelsBehind(ctx, node, scale, scene);
  if (levels?.quiet && contrastOfLuminance(1, levels.high) >= SCRIM.target) return 0;
  const shade = hexToRgb(node.color);
  const samples = node.protect.flatMap((rect) => samplePixels(ctx, rect, scale, scene.format));
  if (!samples.length) return SCRIM.min;
  const reads = (alpha) => {
    const levels = samples.map((p) => luminanceRgb(...p.map((v, i) => v + (shade[i] - v) * alpha))).sort((a, b) => a - b);
    return contrastOfLuminance(1, levels[Math.floor(levels.length * 0.97)]) >= SCRIM.target;
  };
  for (let alpha = SCRIM.min; alpha < SCRIM.max; alpha += 0.03) if (reads(alpha)) return alpha;
  return SCRIM.max;
}

function samplePixels(ctx, rect, scale, format) {
  const x = Math.max(0, Math.floor(rect.x * scale));
  const y = Math.max(0, Math.floor(rect.y * scale));
  const w = Math.min(Math.ceil(rect.w * scale), Math.floor(format.width * scale) - x);
  const h = Math.min(Math.ceil(rect.h * scale), Math.floor(format.height * scale) - y);
  if (w < 1 || h < 1) return [];
  const { data } = ctx.getImageData(x, y, w, h);
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 900)));
  const pixels = [];
  for (let row = 0; row < h; row += step) {
    for (let col = 0; col < w; col += step) {
      const i = (row * w + col) * 4;
      pixels.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  return pixels;
}

const overlaps = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

/** Text must stay inside the safe area and never touch other text. */
export function geometryIssues({ nodes, box }) {
  const texts = nodes.filter((n) => n.type === 'text' || n.type === 'logo');
  const slack = 6;
  const issues = [];
  for (const { rect } of texts) {
    if (rect.x < box.x - slack || rect.y < box.y - slack || rect.x + rect.w > box.x + box.w + slack || rect.y + rect.h > box.y + box.h + slack) {
      issues.push({ level: 'error', code: 'outside-safe-area' });
    }
  }
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    if (overlaps(a.rect, b.rect)) issues.push({ level: 'error', code: 'overlap' });
  }));
  return issues;
}

function contrastIssues({ nodes }) {
  const scrim = nodes.find((n) => n.type === 'scrim');
  const issues = [];
  if (scrim?.strength >= SCRIM.max) issues.push({ level: 'warn', code: 'photo-too-bright' });
  for (const node of nodes) {
    if (node.type !== 'text' || node.onPhoto) continue;
    const target = node.size >= 44 ? 3 : 4.5;
    if (contrast(node.color, node.background) < target) issues.push({ level: 'error', code: 'low-contrast', role: node.role });
  }
  return issues;
}

function dedupe(issues) {
  const seen = new Set();
  return issues.filter(({ code, role = '' }) => !seen.has(code + role) && seen.add(code + role));
}

export { luminance };
