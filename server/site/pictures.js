// Downloads the photos worth posting and prepares the logo for light and dark backgrounds.
import sharp from 'sharp';
import { contrast, distance, hexToRgb, isDark, rgbToHex } from '../../engine/color.js';
import { importLogo, importPhoto, MAX_IMAGE_BYTES, recolorLogo } from '../images.js';
import { safeFetch } from '../net.js';

const MAX_PHOTOS = 12;
const PARALLEL = 5;

/** Photographs almost never repeat a color exactly; screenshots, badges and drawings do it all the time. */
export async function looksLikePhoto(data) {
  const { data: raw, info } = await sharp(data).resize(96, 96, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const exact = new Map();
  const tones = new Set();
  const total = info.width * info.height;
  for (let i = 0; i < raw.length; i += info.channels) {
    const key = (raw[i] << 16) | (raw[i + 1] << 8) | raw[i + 2];
    exact.set(key, (exact.get(key) ?? 0) + 1);
    tones.add(((raw[i] >> 4) << 8) | ((raw[i + 1] >> 4) << 4) | (raw[i + 2] >> 4));
  }
  const most = [...exact.values()].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) / total;
  return most < 0.4 && exact.size / total > 0.13 && tones.size > 60 && (await edges(data)) >= FEWEST_EDGES && (await interfaceText(data)) < 0.08;
}

/**
 * Share of points that lie on an edge. A gradient or a blurred backdrop has none: nice as a background of the page,
 * but a post with nothing to look at. The softest real photographs measure five times this limit.
 */
const FEWEST_EDGES = 0.01;
async function edges(data) {
  const { data: grey, info: { width, height } } = await sharp(data).greyscale().resize(256, 256, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  let found = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (Math.hypot(grey[i + 1] - grey[i - 1], grey[i + width] - grey[i - width]) > 24) found += 1;
    }
  }
  return found / (width * height);
}

/**
 * Share of rows that look like lines of text on a flat color: a screenshot, even when it lies on a photo.
 * Interfaces measure above 0.2. Photographs stay at zero, because their backgrounds change little by little.
 */
async function interfaceText(data) {
  const { data: grey, info: { width, height } } = await sharp(data).resize({ width: 1200, withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let found = 0;
  let rows = 0;
  for (let y = 0; y < height; y += 2) {
    const row = grey.subarray(y * width, (y + 1) * width);
    const counts = new Uint32Array(256);
    for (const value of row) counts[value] += 1;
    const flat = counts.indexOf(Math.max(...counts));
    const away = (x) => Math.abs(row[x] - flat);
    let strokes = 0;
    for (let x = 0; x < width - 3; x += 1) if (away(x) <= 2 && away(x + 1) > 2 && Math.max(away(x + 1), away(x + 2), away(x + 3)) >= 60) strokes += 1;
    if (counts[flat] > width * 0.2 && strokes >= 12) found += 1;
    rows += 1;
  }
  return found / rows;
}

/** Same picture at two sizes, or two crops of it, counts once. */
async function fingerprint(data) {
  const raw = await sharp(data).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) bits += raw[y * 9 + x] > raw[y * 9 + x + 1] ? '1' : '0';
  return bits;
}
const different = (a, b) => [...a].reduce((n, bit, i) => n + (bit === b[i] ? 0 : 1), 0) > 8;

/** Image services keep the identity of the picture in the query: /_next/image?url=... */
const IDENTITY = ['url', 'src', 'id', 'image', 'file'];
const imageKey = (src) => {
  const url = new URL(src);
  const identity = IDENTITY.map((name) => url.searchParams.get(name) ?? '').join('|');
  return identity + url.host + url.pathname.replace(/[-_](\d+x\d*|\d*x\d+|scaled|\d{3,4}w?)(?=\.\w+$)/i, '');
};

export async function fetchPhotos(images, { guard, referer, anyPort, onProgress = () => {} }) {
  const seen = new Set();
  const queue = [...images].sort((a, b) => b.area - a.area)
    .filter((image) => !/\.svg(\?|$)/i.test(image.src) && !/logo|icon|badge|payment|flag|avatar/i.test(image.src.split('/').pop() + image.alt))
    .filter((image) => {
      const key = imageKey(image.src);
      return !seen.has(key) && seen.add(key);
    }).slice(0, 30);
  const photos = [];
  const prints = [];
  while (queue.length && photos.length < MAX_PHOTOS) {
    const batch = queue.splice(0, PARALLEL);
    const loaded = await Promise.all(batch.map(async (image) => {
      try {
        const { status, body } = await safeFetch(image.src, { guard, anyPort, maxBytes: MAX_IMAGE_BYTES, timeout: 9000, headers: { referer, accept: 'image/avif,image/webp,image/*' } });
        if (status !== 200) return null;
        const photo = await importPhoto(body);
        if (Math.min(photo.width, photo.height) < 560 || photo.width / photo.height > 2.6 || photo.height / photo.width > 2.2) return null;
        return (await looksLikePhoto(photo.data)) ? { photo: { ...photo, origin: image }, print: await fingerprint(photo.data) } : null;
      } catch {
        return null;
      }
    }));
    for (const item of loaded.filter(Boolean)) {
      if (photos.length < MAX_PHOTOS && prints.every((p) => different(p, item.print))) {
        photos.push(item.photo);
        prints.push(item.print);
      }
    }
    onProgress(photos.length);
  }
  return photos;
}

/**
 * Photographs a logo on a transparent background, enlarged, so vector logos stay sharp.
 * The page draws it: no SVG code is ever stored.
 */
export async function captureLogo(page, candidate) {
  const target = { width: Math.min(900, Math.round((candidate.width / candidate.height) * 300)) };
  const box = await page.evaluate(({ index, width }) => {
    const el = document.querySelector(`[data-ifpg-logo="${index}"]`);
    if (!el) return null;
    const copy = el.cloneNode(true);
    // The copy leaves the header, so it takes its computed look along.
    const from = [el, ...el.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll('*')].forEach((node, i) => {
      const style = getComputedStyle(from[i]);
      for (const key of ['fill', 'stroke', 'color', 'opacity', 'strokeWidth', 'fillRule', 'filter']) node.style[key] = style[key];
      node.removeAttribute('class');
    });
    const rect = el.getBoundingClientRect();
    const height = (width * rect.height) / rect.width;
    const host = document.createElement('div');
    host.setAttribute('data-ifpg-stage', '');
    host.style.cssText = `position:fixed;inset:0 auto auto 0;width:${width}px;height:${height}px;z-index:2147483647;`;
    copy.style.cssText += `;display:block;width:${width}px;height:${height}px;max-width:none;max-height:none;min-width:0;margin:0;padding:0;position:static;transform:none;object-fit:contain;visibility:visible;`;
    if (copy.tagName === 'IMG') { copy.removeAttribute('loading'); copy.src = el.currentSrc || el.src; copy.removeAttribute('srcset'); }
    if (copy.tagName.toLowerCase() === 'svg' && !copy.getAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    host.append(copy);
    document.documentElement.append(host);
    document.body.style.setProperty('display', 'none', 'important');
    document.documentElement.style.setProperty('background', 'transparent', 'important');
    return { width, height };
  }, { index: candidate.index, width: target.width });
  if (!box) return null;
  await page.waitForTimeout(120);
  try {
    return await page.screenshot({ clip: { x: 0, y: 0, width: target.width, height: Math.min(860, box.height) }, omitBackground: true, type: 'png', timeout: 5000 });
  } finally {
    await page.evaluate(() => {
      document.querySelector('[data-ifpg-stage]')?.remove();
      document.body.style.removeProperty('display');
      document.documentElement.style.removeProperty('background');
    }).catch(() => {});
  }
}

/** Share of the logo box covered by ink, and how many clearly different colors it has. */
export async function logoFactsOf(data) {
  const { data: raw } = await sharp(data).resize(140, 140, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const colors = [];
  let visible = 0;
  for (let i = 0; i < raw.length; i += 4) {
    if (raw[i + 3] < 200) continue;
    visible += 1;
    const hex = rgbToHex([raw[i], raw[i + 1], raw[i + 2]]);
    const known = colors.find((c) => distance(c.hex, hex) < 0.12);
    if (known) known.n += 1;
    else if (colors.length < 12) colors.push({ hex, n: 1 });
  }
  return { coverage: visible / (raw.length / 4), colors: colors.filter((c) => c.n / Math.max(1, visible) > 0.08).sort((a, b) => b.n - a.n) };
}

export async function readLogo(page, candidates) {
  for (const candidate of candidates.slice(0, 3)) {
    try {
      const shot = await captureLogo(page, candidate);
      if (!shot) continue;
      const logo = await importLogo(shot);
      const facts = await logoFactsOf(logo.data);
      const ratio = logo.width / logo.height;
      if (!facts.colors.length || facts.coverage < 0.02 || ratio > 14 || ratio < 0.25) continue;
      return { logo, facts };
    } catch { /* try the next candidate */ }
  }
  return null;
}

/** Picks or makes the version of the logo that can be seen on each background. */
export async function logoVersions({ logo, facts }, colors) {
  const deep = [colors.contrast, colors.accent, colors.text].find(isDark) ?? '#111111';
  const pale = [colors.background, colors.surface].find((c) => !isDark(c)) ?? '#ffffff';
  // A solid tile with a clear mark inside is readable anywhere.
  const tile = facts.coverage > 0.72 && facts.colors.length > 1 && contrast(facts.colors[0].hex, facts.colors[1].hex) >= 3;
  const mark = (asset, inks) => ({ ...asset, inks, tile });
  const own = mark(logo, facts.colors.map((c) => c.hex));
  if (tile) return { light: own, dark: own };
  const readable = (background) => facts.colors.reduce((n, c) => n + (contrast(c.hex, background) >= 2.2 ? c.n : 0), 0) / facts.colors.reduce((n, c) => n + c.n, 0) > 0.55;
  const flat = facts.colors.length === 1 && facts.coverage < 0.9;
  const version = async (background, ink) => {
    if (readable(background)) return own;
    // A mark made of several colors would become a blob if flattened.
    return flat ? mark(await recolorLogo(logo.data, hexToRgb(ink)), [ink]) : null;
  };
  return { light: await version(pale, isDark(colors.text) ? colors.text : deep), dark: await version(deep, '#ffffff') };
}
