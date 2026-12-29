// Draws posts to image files with the shared engine. Interface, exports and command line all use this.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { FORMATS } from '../engine/formats.js';
import { createMeasure, renderPost } from '../engine/render.js';

const measureCtx = createCanvas(8, 8).getContext('2d');
const measure = createMeasure(measureCtx);
const IMAGE_CACHE = 24;

export function createRenderer({ fonts, readAsset }) {
  const cache = new Map();

  const image = (kitId, asset) => {
    const key = `${kitId}/${asset.id}`;
    const known = cache.get(key);
    if (known) cache.delete(key);
    const value = known ?? readAsset(kitId, asset).then((data) => loadImage(data));
    cache.set(key, value);
    value.catch(() => cache.delete(key));
    if (cache.size > IMAGE_CACHE) cache.delete(cache.keys().next().value);
    return value;
  };

  /** Returns `{ data, type, issues }`. `width` asks for a smaller preview. */
  return async function render({ kit, assets, post, format, type = 'png', width }) {
    const size = FORMATS[format];
    const scale = width ? Math.min(1, width / size.width) : 1;
    const needed = [post.photo.asset, kit.logo.light, kit.logo.dark].filter((id) => id && assets[id]);
    const [loaded, fontSet] = await Promise.all([Promise.all(needed.map(async (id) => [id, await image(kit.id, assets[id])])), fonts.forKit(kit.fonts)]);
    const canvas = createCanvas(Math.round(size.width * scale), Math.round(size.height * scale));
    const ctx = canvas.getContext('2d');
    const { issues, scene } = renderPost({ ctx, kit, post, format, assets, fonts: fontSet, images: Object.fromEntries(loaded), scale, measure });
    // Drawn with a stand-in because the real font could not be downloaded right now.
    if (fontSet.temporary) issues.push({ level: 'warning', code: 'font-offline' });
    const data = type === 'png'
      ? await canvas.encode('png')
      : await encode(canvas, type, Boolean(width));
    return { data, type: `image/${type === 'jpg' ? 'jpeg' : type}`, issues, scene };
  };
}

async function encode(canvas, type, preview) {
  if (preview) return canvas.encode(type === 'jpg' ? 'jpeg' : type, 88);
  const raw = canvas.data();
  // Full color resolution keeps colored text edges sharp after Instagram compresses the file again.
  return sharp(raw, { raw: { width: canvas.width, height: canvas.height, channels: 4, premultiplied: true } })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 94, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
}
