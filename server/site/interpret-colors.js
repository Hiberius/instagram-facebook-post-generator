// Decides what each color of a site is FOR. Counting how often a color appears is not enough: a page of
// category cards would win over the brand. Evidence comes from the places where designers put brand colors.
import { contrast, distance, ensureContrast, hexToOklch, luminance, mix, oklchToHex, readableOn } from '../../engine/color.js';

const SAME = 0.045;
const COLORFUL = 0.04;
const BROWSER_BLUE = new Set(['#0000ee', '#0000ff', '#551a8b']);

const chroma = (hex) => hexToOklch(hex).c;
const lightness = (hex) => hexToOklch(hex).l;

/** Adds evidence to a list, merging shades people would call the same color. */
function vote(list, hex, points, reason) {
  if (!hex || points <= 0) return;
  const known = list.find((c) => distance(c.hex, hex) < SAME);
  if (!known) {
    list.push({ hex, points, top: points, reasons: new Set([reason]) });
    return;
  }
  known.points += points;
  known.reasons.add(reason);
  if (points > known.top) {
    known.hex = hex;
    known.top = points;
  }
}

const ranked = (list) => [...list].sort((a, b) => b.points - a.points);

function rankBackgrounds(raw, viewport) {
  const screen = viewport.width * viewport.height;
  const votes = [];
  vote(votes, raw.bodyBackground, 2.2, 'page');
  for (const band of raw.bands) vote(votes, band.hex, (Math.min(band.area / screen, 4) * (band.categorical ? 0.1 : band.footer ? 0.5 : 1)) / 2, 'section');
  return ranked(votes);
}

function rankAccents(raw, background) {
  const votes = [];
  const seenLabels = new Set();
  for (const button of raw.buttons) {
    const key = `${button.label}|${button.fill}`;
    const repeated = seenLabels.has(key);
    seenLabels.add(key);
    const place = button.header ? 1.6 : button.top < 900 ? 1.5 : 1;
    const weight = (button.categorical ? 0.15 : 1) * place * (repeated ? 0.35 : 1);
    if (button.fill && distance(button.fill, background) > 0.08) vote(votes, button.fill, 3 * weight, 'button');
    else if (button.border) vote(votes, button.border, 0.8 * weight, 'button-border');
  }
  // Many buttons are not many opinions.
  for (const candidate of votes) candidate.points = Math.min(candidate.points, 9 + Math.log2(1 + candidate.points));
  for (const { name, hex } of raw.tokens) vote(votes, hex, /primary|brand/i.test(name) ? 4 : 2.5, 'token');
  if (raw.themeColor) vote(votes, raw.themeColor, 2, 'theme-color');
  for (const heading of raw.emphasis ?? []) vote(votes, heading, 3, 'heading');
  for (const { hex, colorful } of raw.logoInks ?? []) if (colorful) vote(votes, hex, 4, 'logo');
  const linkTotal = raw.links.reduce((n, l) => n + l.count, 0) || 1;
  for (const link of raw.links) if (!BROWSER_BLUE.has(link.hex)) vote(votes, link.hex, (2 * link.count) / linkTotal, 'link');
  for (const band of raw.bands) vote(votes, band.hex, band.categorical ? 0 : 0.7, 'section');
  return ranked(votes);
}

/** A light or dark companion of the background, slightly tinted with the brand. */
function tintedSurface(background, accent) {
  const bg = hexToOklch(background);
  const brand = hexToOklch(accent);
  const l = bg.l > 0.6 ? Math.max(0.88, bg.l - 0.055) : bg.l + 0.07;
  return oklchToHex({ l, c: Math.min(brand.c * 0.28, 0.035), h: brand.h });
}

/** The strong opposite of the background, used for quotes and closing slides. */
function deepColor({ backgrounds, background, text, accent, isDarkSite }) {
  const opposite = backgrounds.filter((c) => (isDarkSite ? lightness(c.hex) > 0.75 : lightness(c.hex) < 0.42) && distance(c.hex, accent) > 0.14);
  // A dark band with color says more about the brand than plain black.
  const best = opposite.sort((a, b) => b.points * (1 + chroma(b.hex) * 12) - a.points * (1 + chroma(a.hex) * 12))[0];
  if (best && best.points > 0.15) return best.hex;
  if (isDarkSite) return distance(text, accent) > 0.14 && lightness(text) > 0.75 ? text : '#f4f4f2';
  if (distance(text, accent) > 0.14 && lightness(text) < 0.42) return text;
  const brand = hexToOklch(accent);
  // One-color brands: a second, clearly different dark keeps the feed from repeating itself.
  return brand.l < 0.35 ? oklchToHex({ l: 0.44, c: Math.min(brand.c, 0.03), h: brand.h }) : oklchToHex({ l: 0.24, c: Math.min(brand.c * 0.45, 0.05), h: brand.h });
}

export function interpretColors(raw, viewport = { width: 1280, height: 900 }) {
  const notes = [];
  const backgrounds = rankBackgrounds(raw, viewport);
  const background = backgrounds[0].hex;
  const isDarkSite = lightness(background) < 0.5;

  const accents = rankAccents(raw, background);
  const colorful = accents.filter((c) => chroma(c.hex) >= COLORFUL && distance(c.hex, background) > 0.1 && lightness(c.hex) > 0.18);
  const strongest = accents.find((c) => distance(c.hex, background) > 0.3);
  // A colorful candidate wins over black or white buttons unless its evidence is only a faint trace.
  const enough = (c) => c && (c.points >= 2.5 || (c.points >= 1.2 && (!strongest || c.points >= strongest.points * 0.22)));
  let accent = enough(colorful[0]) ? colorful[0].hex : null;
  let darkBrand = null;
  // Navy plus green, burgundy plus gold: the dark one becomes the deep background, the livelier one the accent.
  if (accent && lightness(accent) < 0.38) {
    const livelier = colorful.slice(1).find((c) => c.points >= colorful[0].points * 0.2 && c.points >= 1.5 && lightness(c.hex) > 0.4 && lightness(c.hex) < 0.85 && chroma(c.hex) > 0.07);
    if (livelier) {
      darkBrand = accent;
      accent = livelier.hex;
    }
  }
  if (!accent) {
    accent = strongest?.hex ?? readableOn(background);
    notes.push('neutral-brand');
  }

  const inks = raw.inks.filter((i) => contrast(i.hex, background) >= 7 && distance(i.hex, accent) > 0.06);
  // Grey is often the most used text color, but titles set the tone: strength counts more than quantity.
  const text = inks.sort((a, b) => contrast(b.hex, background) * b.count ** 0.25 - contrast(a.hex, background) * a.count ** 0.25)[0]?.hex ?? readableOn(background, [], 7);

  const surfaces = backgrounds.slice(1).filter((c) => distance(c.hex, background) > 0.02 && Math.abs(lightness(c.hex) - lightness(background)) < 0.2 && contrast(text, c.hex) >= 4.5 && distance(c.hex, accent) > 0.1);
  // White next to off-white is invisible in a feed: prefer a surface that can be told apart.
  let surface = surfaces.find((c) => distance(c.hex, background) > 0.035)?.hex;
  if (!surface) {
    surface = tintedSurface(background, accent);
    notes.push('surface-derived');
  }

  const deep = darkBrand && !isDarkSite ? darkBrand : deepColor({ backgrounds, background, text, accent, isDarkSite });
  return {
    colors: { background, surface, text, accent, contrast: deep },
    candidates: accents.slice(0, 8).map((c) => ({ hex: c.hex, points: Math.round(c.points * 10) / 10, reasons: [...c.reasons] })),
    notes,
  };
}

const OFF_WHITE = { l: 0.985, c: 0.004 };

/** Colors from a screenshot or any image: the same roles, using only pixels. */
export function colorsFromPixels(pixels) {
  const bins = new Map();
  for (let i = 0; i < pixels.length; i += 3) {
    const key = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bin.n += 1; bin.r += pixels[i]; bin.g += pixels[i + 1]; bin.b += pixels[i + 2];
    bins.set(key, bin);
  }
  const total = pixels.length / 3;
  const toHex = (n) => Math.round(n).toString(16).padStart(2, '0');
  const merged = [];
  for (const bin of [...bins.values()].sort((a, b) => b.n - a.n).slice(0, 220)) {
    const hex = `#${toHex(bin.r / bin.n)}${toHex(bin.g / bin.n)}${toHex(bin.b / bin.n)}`;
    const known = merged.find((c) => distance(c.hex, hex) < 0.05);
    if (known) known.share += bin.n / total;
    else merged.push({ hex, share: bin.n / total });
  }
  merged.sort((a, b) => b.share - a.share);
  const flat = merged[0];
  const background = flat && flat.share > 0.12 && (lightness(flat.hex) > 0.85 || lightness(flat.hex) < 0.3)
    ? flat.hex
    : oklchToHex({ ...OFF_WHITE, h: hexToOklch(merged.find((c) => chroma(c.hex) > COLORFUL)?.hex ?? '#888888').h });
  const vivid = merged.filter((c) => c.share > 0.0008 && distance(c.hex, background) > 0.12).sort((a, b) => chroma(b.hex) * b.share ** 0.35 - chroma(a.hex) * a.share ** 0.35)[0];
  const accent = vivid && chroma(vivid.hex) >= COLORFUL ? vivid.hex : readableOn(background);
  const text = merged.find((c) => c.share > 0.001 && contrast(c.hex, background) >= 9 && chroma(c.hex) < 0.09)?.hex ?? readableOn(background, [], 7);
  const isDarkSite = luminance(background) < 0.18;
  const backgrounds = merged.slice(0, 12).map((c) => ({ hex: c.hex, points: c.share * 10 }));
  return { background, surface: tintedSurface(background, accent), text, accent, contrast: deepColor({ backgrounds, background, text, accent, isDarkSite }) };
}

/** A complete palette from one color, for people who start without a site. */
export function colorsFromAccent(accent) {
  const { h, c } = hexToOklch(accent);
  const background = oklchToHex({ ...OFF_WHITE, h });
  const text = oklchToHex({ l: 0.2, c: Math.min(c * 0.2, 0.02), h });
  return {
    background, text, accent,
    surface: tintedSurface(background, accent),
    contrast: deepColor({ backgrounds: [], background, text: distance(text, accent) > 0.14 ? oklchToHex({ l: 0.24, c: Math.min(c * 0.5, 0.06), h }) : text, accent, isDarkSite: false }),
  };
}

export { ensureContrast, mix };
