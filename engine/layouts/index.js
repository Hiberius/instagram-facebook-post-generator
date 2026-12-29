// The six base designs, plus the inner slide of a carousel.
// Rules they share: one idea per post, one dominant element, brand always in the same place.
import { brandLine, button, eyebrow } from './parts.js';

const full = ({ format }) => ({ x: 0, y: 0, w: format.width, h: format.height });

/** 1. A sentence that fills the post. */
function statement(scene) {
  const { box, unit, post, theme, align } = scene;
  scene.fill(full(scene), theme.background);
  let floor = brandLine(scene);
  const top = eyebrow(scene);
  if (post.text.body.trim()) {
    const body = scene.text('body', post.text.body, { x: box.x, y: floor - box.h * 0.3, w: align === 'center' ? box.w : box.w * 0.9, h: box.h * 0.3 }, {
      font: 'body', size: 50 * unit, minSize: 30 * unit, anchor: 'bottom', color: theme.muted,
      ...(align === 'center' ? { align } : {}),
    });
    floor = body.y - 56 * unit;
  }
  scene.text('title', post.text.title, { x: box.x, y: top, w: box.w, h: floor - top }, {
    size: scene.titleSize(184), minSize: 52 * unit, maxLines: 8, anchor: align === 'center' ? 'middle' : 'top',
  });
}

/** A veiled photo is a dark gray of some color, never black: a red logo disappears on it. Then the name is written instead. */
const BEHIND = { light: '#d8d8d8', dark: '#565656' };

/** 2. The photo does the talking, with a short line at the bottom. */
function photo(scene) {
  const { box, unit, post, format, shade } = scene;
  const image = scene.placePhoto(full(scene));
  const light = scene.photoTone === 'light';
  const ink = !image ? scene.theme.text : light ? shade : '#ffffff';
  const over = { color: ink, emphasis: ink, onPhoto: Boolean(image) };
  const scrim = image && !light ? scene.add({ type: 'scrim', rect: full(scene), color: shade, from: 0, protect: [] }) : null;
  const first = scene.nodes.length;
  let floor = brandLine(scene, { onPhoto: Boolean(image), color: ink, ...(image && { behind: light ? BEHIND.light : BEHIND.dark }) });
  if (post.text.body.trim()) {
    const body = scene.text('body', post.text.body, { x: box.x, y: floor - box.h * 0.2, w: box.w, h: box.h * 0.2 }, {
      font: 'body', size: 44 * unit, minSize: 30 * unit, anchor: 'bottom', ...over,
    });
    floor = body.y - 34 * unit;
  }
  scene.text('title', post.text.title, { x: box.x, y: floor - box.h * 0.46, w: box.w, h: box.h * 0.46 }, {
    size: scene.titleSize(132), minSize: 48 * unit, maxLines: 5, anchor: 'bottom', compact: 0.7, ...over,
  });
  if (scrim) {
    scrim.protect = scene.nodes.slice(first).filter((n) => n.type === 'text' || n.type === 'logo').map((n) => n.rect);
    scrim.from = Math.min(format.height, ...scrim.protect.map((r) => r.y));
  }
}

/** 3. The offer, on the brand color, with one button. */
function offer(scene) {
  const { box, unit, post, theme, kit, align } = scene;
  scene.fill(full(scene), theme.background);
  let floor = brandLine(scene, { note: siteName(kit.website) });
  const cta = button(scene, post.text.cta, { x: box.x, y: floor, w: box.w, anchor: 'bottom' });
  if (cta.h) floor = cta.y - 48 * unit;
  if (post.text.body.trim()) {
    const body = scene.text('body', post.text.body, { x: box.x, y: floor - box.h * 0.26, w: box.w, h: box.h * 0.26 }, {
      font: 'body', size: 50 * unit, minSize: 30 * unit, anchor: 'bottom', color: theme.text, align,
    });
    floor = body.y - 48 * unit;
  }
  const top = eyebrow(scene);
  scene.text('title', post.text.title, { x: box.x, y: top, w: box.w, h: floor - top }, {
    size: scene.titleSize(196), minSize: 56 * unit, maxLines: 5, anchor: align === 'center' ? 'middle' : 'top',
  });
}

/** 4. A customer's words. */
function quote(scene) {
  const { box, unit, post, theme, align } = scene;
  scene.fill(full(scene), theme.background);
  let floor = brandLine(scene);
  if (post.text.author.trim()) {
    const author = scene.text('author', post.text.author, { x: box.x, y: floor - 110 * unit, w: box.w, h: 110 * unit }, {
      font: 'body', strong: true, size: 40 * unit, minSize: 28 * unit, maxLines: 2, anchor: 'bottom', color: theme.muted, align,
    });
    floor = author.y - 44 * unit;
  }
  // Quotation marks differ a lot between typefaces, so the size comes from the height of the ink.
  const probe = scene.measureText('heading', 100, '“');
  const markSize = (100 * 78 * unit) / Math.max(12, probe.ascent - probe.bottom);
  const mark = scene.measureText('heading', markSize, '“');
  const markHeight = scene.wide ? 0 : mark.ascent - mark.bottom;
  if (markHeight > 0) {
    const x = align === 'center' ? box.x + (box.w - mark.width) / 2 : box.x - mark.left;
    scene.add({ type: 'glyph', text: '“', font: scene.fonts.heading, size: markSize, color: theme.emphasis, x, y: box.y + mark.ascent, rect: { x, y: box.y, w: mark.width, h: markHeight } });
  }
  const top = box.y + (markHeight ? markHeight + 60 * unit : 0);
  scene.text('title', post.text.title, { x: box.x, y: top, w: box.w, h: floor - top }, {
    size: scene.titleSize(96), minSize: 40 * unit, maxLines: 10, lineHeight: Math.max(1.12, scene.kit.style.lineHeight), anchor: align === 'center' ? 'middle' : 'top',
  });
}

/** 5. Half photo, half panel. */
function split(scene) {
  const { box, unit, post, theme, format, wide, align: chosen } = scene;
  scene.fill(full(scene), theme.background);
  const edge = Math.round(wide ? format.width * 0.52 : format.height * (format.id === 'square' ? 0.46 : 0.52));
  scene.placePhoto(wide ? { x: edge, y: 0, w: format.width - edge, h: format.height } : { x: 0, y: 0, w: format.width, h: edge });
  const align = wide ? 'left' : chosen;
  const top = wide ? box.y : edge + 72 * unit;
  const width = wide ? edge - box.x - 48 * unit : box.w;
  const floor = brandLine(scene, { align });
  let bottom = floor;
  if (post.text.body.trim()) {
    const room = (floor - top) * (wide ? 0.4 : 0.46);
    const body = scene.text('body', post.text.body, { x: box.x, y: floor - room, w: width, h: room }, {
      font: 'body', size: 44 * unit, minSize: 27 * unit, anchor: 'bottom', color: theme.muted, align,
    });
    bottom = body.y - 36 * unit;
  }
  scene.text('title', post.text.title, { x: box.x, y: top, w: width, h: bottom - top }, { size: scene.titleSize(124), minSize: 46 * unit, maxLines: 5, align });
}

/** 6. A title and up to five points, separated by thin lines. */
function list(scene) {
  const { box, unit, post, theme, wide } = scene;
  scene.fill(full(scene), theme.background);
  const floor = brandLine(scene);
  const items = post.text.items.filter((item) => item.title.trim() || item.detail.trim());
  if (!items.length) scene.issues.push({ level: 'error', code: 'list-empty' });

  const top = eyebrow(scene);
  const titleBox = wide ? { x: box.x, y: top, w: box.w * 0.4, h: floor - top } : { x: box.x, y: top, w: box.w, h: (floor - top) * 0.4 };
  const title = scene.text('title', post.text.title, titleBox, { size: scene.titleSize(104), minSize: 46 * unit, maxLines: 5 });

  const area = wide
    ? { x: box.x + box.w * 0.48, y: box.y, w: box.w * 0.52, h: floor - box.y }
    : { x: box.x, y: title.y + title.h + 64 * unit, w: box.w, h: floor - (title.y + title.h) - 64 * unit };
  const row = Math.min(area.h / Math.max(1, items.length), 250 * unit);
  const start = wide ? area.y : area.y + area.h - row * items.length;
  const line = Math.max(2, 2 * unit);
  // One size for all rows: the smallest any of them needs.
  const sizeFor = (key, size, min, share) => Math.min(...items.map((item) => scene.fitSize(key === 'title' ? 'heading' : 'body', item[key], { w: area.w, h: (row - 56 * unit) * share, size: size * unit, minSize: min * unit, maxLines: 2 })));
  const hasDetail = items.some((item) => item.detail.trim());
  const titleSize = items.length ? sizeFor('title', 62, 30, hasDetail ? 0.5 : 1) : 0;
  const detailSize = items.length && hasDetail ? sizeFor('detail', 42, 26, 0.5) : 0;
  items.forEach((item, i) => {
    const y = start + row * i;
    scene.add({ type: 'fill', role: 'rule', color: theme.rule, rect: { x: area.x, y, w: area.w, h: line } });
    const used = scene.text('item', item.title, { x: area.x, y: y + 32 * unit, w: area.w, h: row - 56 * unit }, { size: titleSize, minSize: titleSize, maxLines: 2, lineHeight: 1.1 });
    if (item.detail.trim()) {
      const from = used.y + used.h + 14 * unit;
      scene.text('detail', item.detail, { x: area.x, y: from, w: area.w, h: y + row - from - 12 * unit }, { font: 'body', size: detailSize, minSize: detailSize, maxLines: 2, color: theme.muted, lineHeight: 1.25 });
    }
  });
}

/** Inner slide of a carousel: one point, with its number. */
function point(scene) {
  const { box, unit, post, theme, align } = scene;
  scene.fill(full(scene), theme.background);
  let floor = brandLine(scene);
  if (post.text.body.trim()) {
    const body = scene.text('body', post.text.body, { x: box.x, y: floor - box.h * 0.36, w: box.w, h: box.h * 0.36 }, { font: 'body', size: 46 * unit, minSize: 30 * unit, anchor: 'bottom', color: theme.text, align });
    floor = body.y - 60 * unit;
  }
  let top = box.y;
  if (post.text.eyebrow.trim()) {
    const number = scene.text('number', post.text.eyebrow, { x: box.x, y: top, w: box.w, h: 190 * unit }, { size: 170 * unit, minSize: 60 * unit, maxLines: 1, color: theme.emphasis });
    top = number.y + number.h + 40 * unit;
  }
  scene.text('title', post.text.title, { x: box.x, y: top, w: box.w, h: floor - top }, { size: scene.titleSize(108), minSize: 46 * unit, maxLines: 6 });
}

const siteName = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '');

export const layouts = Object.freeze({ statement, photo, offer, quote, split, list, point });
