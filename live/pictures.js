// Pictures chosen by the visitor, read inside the page. They never leave it.
import { luminanceRgb, rgbToHex } from '../engine/color.js';

const LARGEST = 2000;

async function pixels(file, largest) {
  const bitmap = await createImageBitmap(file).catch(() => { throw Object.assign(new Error('image-unreadable'), { code: 'image-unreadable' }); });
  const scale = Math.min(1, largest / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { canvas, ctx };
}
const toUrl = (canvas, type, quality) => new Promise((resolve) => { canvas.toBlob((blob) => resolve(URL.createObjectURL(blob)), type, quality); });
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => n.toString(16).padStart(2, '0')).join('');

export async function readPhoto(file) {
  const { canvas } = await pixels(file, LARGEST);
  // People and objects sit a little above the middle more often than not. The visitor can move it.
  return { id: newId(), kind: 'photo', extension: 'jpg', width: canvas.width, height: canvas.height, focus: { x: 0.5, y: 0.45 }, url: await toUrl(canvas, 'image/jpeg', 0.92) };
}

/** RGB values of a reduced copy, in the form the color reader expects. */
export async function readPixels(file) {
  const { canvas, ctx } = await pixels(file, 320);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return Uint8Array.from({ length: (data.length / 4) * 3 }, (_, i) => data[Math.floor(i / 3) * 4 + (i % 3)]);
}

/** The logo as it is, and a white or dark copy for the background where its own color cannot be seen. */
export async function readLogo(file) {
  const { canvas, ctx } = await pixels(file, 1200);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const sum = [0, 0, 0];
  let solid = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 200) continue;
    solid += 1;
    for (let c = 0; c < 3; c += 1) sum[c] += image.data[i + c];
  }
  const ink = sum.map((n) => Math.round(n / Math.max(1, solid)));
  const asset = (url, inks, tile) => ({ id: newId(), kind: 'logo', extension: 'png', width: canvas.width, height: canvas.height, focus: { x: 0.5, y: 0.5 }, inks, tile, url });
  const own = asset(await toUrl(canvas, 'image/png'), [rgbToHex(ink)], solid > image.data.length / 4 * 0.72);
  if (own.tile) return { light: own, dark: own };
  const opposite = luminanceRgb(...ink) > 0.35 ? 20 : 255;
  for (let i = 0; i < image.data.length; i += 4) image.data.fill(opposite, i, i + 3);
  ctx.putImageData(image, 0, 0);
  const copy = asset(await toUrl(canvas, 'image/png'), [rgbToHex([opposite, opposite, opposite])], false);
  return opposite === 255 ? { light: own, dark: copy } : { light: copy, dark: own };
}
