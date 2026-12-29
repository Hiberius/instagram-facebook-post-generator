// Image intake and output. Anything that enters is decoded and written again from its pixels,
// so metadata, scripts inside SVG files and malformed data never reach the disk.
import { createHash } from 'node:crypto';
import sharp from 'sharp';

sharp.cache(false);
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 60_000_000;
const RASTER = new Set(['jpeg', 'png', 'webp', 'avif', 'heif', 'gif']);

const open = (buffer, options) => sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error', ...options });

const hashId = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 24);

/** Checked before decoding: the image library also knows PDF, SVG and scientific formats, and their code is not needed. */
function isRaster(buffer) {
  const start = buffer.subarray(0, 12).toString('latin1');
  return start.startsWith('\xff\xd8\xff') || start.startsWith('\x89PNG\r\n\x1a\n') || /^GIF8[79]a/.test(start)
    || (start.startsWith('RIFF') && start.endsWith('WEBP')) || start.slice(4, 8) === 'ftyp';
}

async function inspect(buffer) {
  if (!buffer?.length || buffer.length > MAX_IMAGE_BYTES) throw new Error('image-too-large');
  if (!isRaster(buffer)) throw new Error('image-unreadable');
  let info;
  try {
    info = await open(buffer).metadata();
  } catch {
    throw new Error('image-unreadable');
  }
  if (!RASTER.has(info.format)) throw new Error('image-unreadable');
  return info;
}

/** The point people look at first, as fractions of the image. */
async function findFocus(data) {
  const subject = await subjectOnPlainBackground(data);
  if (subject) return subject;
  return pointOfInterest(data);
}

/** Pixels in the range that human skin of any tone takes in a photo. */
function isSkin(r, g, b) {
  const cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
  return r > 50 && r > g && g > b * 0.85 && r - b < 130 && cb >= 85 && cb <= 128 && cr >= 136 && cr <= 170;
}

/** The area with most skin and detail, preferring the middle and a bit above it, where faces are. */
async function pointOfInterest(data) {
  const { data: raw, info: { width: w, height: h, channels } } = await sharp(data).resize(120, 120, { fit: 'inside' }).toColorspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const light = new Float32Array(w * h);
  const skin = new Uint8Array(w * h);
  let skinPixels = 0;
  for (let i = 0; i < w * h; i += 1) {
    const [r, g, b] = [raw[i * channels], raw[i * channels + 1], raw[i * channels + 2]];
    light[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    skin[i] = isSkin(r, g, b) ? 1 : 0;
    skinPixels += skin[i];
  }
  // Sand, wood and sunsets have the color of skin. When it is almost everywhere it says nothing.
  const skinWeight = skinPixels / (w * h) > 0.4 ? 0.2 : 1;
  // Sums over any rectangle in one step.
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let line = 0;
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const inside = x > 0 && y > 0 && x < w - 1 && y < h - 1;
      const edge = inside ? Math.min(1, Math.hypot(light[i + 1] - light[i - 1], light[i + w] - light[i - w]) / 90) : 0;
      const center = Math.exp(-(((x / w - 0.5) / 0.42) ** 2 + ((y / h - 0.42) / 0.46) ** 2) / 1.6);
      line += (skin[i] * skinWeight + edge * 0.45) * center;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + line;
    }
  }
  const reach = Math.round(Math.min(w, h) * 0.13);
  let best = { value: -1, x: 0, y: 0 };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [left, right, top, bottom] = [Math.max(0, x - reach), Math.min(w, x + reach + 1), Math.max(0, y - reach), Math.min(h, y + reach + 1)];
      const value = sums[bottom * (w + 1) + right] - sums[top * (w + 1) + right] - sums[bottom * (w + 1) + left] + sums[top * (w + 1) + left];
      if (value > best.value) best = { value, x, y };
    }
  }
  return { x: clamp((best.x + 0.5) / w), y: clamp((best.y + 0.5) / h) };
}

/** Product photos: the center of what differs from the edges, or null when the background is not plain. */
async function subjectOnPlainBackground(data) {
  const { data: raw, info } = await sharp(data).resize(96, 96, { fit: 'inside' }).blur(1).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const pixel = (x, y) => [...raw.subarray((y * w + x) * channels, (y * w + x) * channels + 3)];
  const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // Backdrops get darker or lighter from top to bottom, so each row is compared with its own two ends.
  const away = (x, y) => Math.min(apart(pixel(0, y), pixel(x, y)), apart(pixel(w - 1, y), pixel(x, y)));
  const edges = [];
  for (let y = 1; y < h; y += 1) for (const x of [0, w - 1]) edges.push(apart(pixel(x, y), pixel(x, y - 1)));
  const jumps = edges.sort((a, b) => a - b)[Math.floor(edges.length * 0.95)];
  const columns = new Array(w).fill(0);
  const rows = new Array(h).fill(0);
  let mass = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (away(x, y) < 42) continue;
      columns[x] += 1;
      rows[y] += 1;
      mass += 1;
    }
  }
  const share = mass / (w * h);
  if (jumps > 16 || share < 0.03 || share > 0.5) return null;
  const span = (counts) => {
    const at = (part) => {
      let sum = 0;
      return counts.findIndex((n) => (sum += n) >= mass * part) / counts.length;
    };
    return [at(0.03), at(0.97)];
  };
  const [left, right] = span(columns);
  const [top, bottom] = span(rows);
  // A person standing: the face matters more than the middle of the body.
  if (bottom - top > 0.7) return null;
  return { x: clamp((left + right) / 2), y: clamp((top + bottom) / 2) };
}

/** A file can look fine at the start and be damaged further on. */
const unreadable = () => {
  throw new Error('image-unreadable');
};

const clamp = (n) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

export async function importPhoto(input) {
  await inspect(input);
  const { data, info } = await open(input).rotate().resize(2600, 2600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).toColorspace('srgb').jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer({ resolveWithObject: true }).catch(unreadable);
  const focus = await findFocus(data);
  return { id: hashId(data), kind: 'photo', extension: 'jpg', width: info.width, height: info.height, focus, data };
}

/** Logos keep transparency. A plain background is removed and empty borders are trimmed. */
export async function importLogo(input) {
  await inspect(input);
  let image = open(input).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().toColorspace('srgb');
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true }).catch(unreadable);
  const cleaned = removePlainBackground(data, info.width, info.height);
  image = sharp(cleaned, { raw: { width: info.width, height: info.height, channels: 4 } });
  const trimmed = await image.png().toBuffer();
  let out;
  try {
    out = await sharp(trimmed).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 }).png().toBuffer({ resolveWithObject: true });
  } catch {
    out = await sharp(trimmed).png().toBuffer({ resolveWithObject: true });
  }
  if (out.info.width < 8 || out.info.height < 8) throw new Error('image-unreadable');
  return { id: hashId(out.data), kind: 'logo', extension: 'png', width: out.info.width, height: out.info.height, focus: { x: 0.5, y: 0.5 }, data: out.data };
}

function removePlainBackground(pixels, width, height) {
  const out = Buffer.from(pixels);
  const at = (x, y) => (y * width + x) * 4;
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const [r, g, b] = out.subarray(corners[0]);
  const same = corners.every((i) => out[i + 3] > 250 && Math.abs(out[i] - r) + Math.abs(out[i + 1] - g) + Math.abs(out[i + 2] - b) < 12);
  // Only white or near-white plates: a colored plate is usually part of the mark.
  if (!same || Math.min(r, g, b) < 244) return out;
  for (let i = 0; i < out.length; i += 4) {
    const away = Math.max(r - out[i], g - out[i + 1], b - out[i + 2]);
    if (away < 40) out[i + 3] = Math.round((Math.max(0, away - 6) / 34) * 255);
  }
  return out;
}

/** RGB values of a reduced copy, for reading colors from a screenshot. */
export async function pixelsOf(input) {
  await inspect(input);
  return open(input).rotate().resize(320, 320, { fit: 'inside' }).flatten({ background: '#ffffff' }).toColorspace('srgb').removeAlpha().raw().toBuffer().catch(unreadable);
}

/** The same mark in one flat color, for the opposite background. */
export async function recolorLogo(data, [r, g, b]) {
  const { data: raw, info } = await sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < raw.length; i += 4) {
    raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
  }
  const out = await sharp(raw, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  return { id: hashId(out), kind: 'logo', extension: 'png', width: info.width, height: info.height, focus: { x: 0.5, y: 0.5 }, data: out };
}
