// Draws posts in the page with the same engine the app uses on the computer.
import { nearestWeight } from '../engine/fonts.js';
import { FORMATS } from '../engine/formats.js';
import { createMeasure, renderPost } from '../engine/render.js';
import catalog from '../fonts/catalog.json';
import { addInkBelow, addLetterSpacing } from './canvas-gaps.js';

addInkBelow();
addLetterSpacing();

const FILES = import.meta.glob('../fonts/*/*.woff2', { query: '?url', import: 'default', eager: true });
const ready = new Map();
const uploaded = new Map();
export const bundledFonts = catalog;

async function load(alias, source) {
  const face = new FontFace(alias, source);
  await face.load();
  document.fonts.add(face);
}
const once = (alias, source) => {
  if (!ready.has(alias)) ready.set(alias, load(alias, source).catch((error) => { ready.delete(alias); throw error; }));
  return ready.get(alias);
};

async function useFont({ id, weight }) {
  if (uploaded.has(id)) return { css: `"${id}"`, family: uploaded.get(id), weight };
  const font = catalog.find((f) => f.id === id) ?? catalog[0];
  const chosen = nearestWeight(font.weights, weight);
  const aliases = font.subsets.filter((subset) => FILES[`../fonts/${font.id}/${subset}-${chosen}.woff2`]).map((subset) => [`${font.id}-${chosen}-${subset}`, FILES[`../fonts/${font.id}/${subset}-${chosen}.woff2`]]);
  await Promise.all(aliases.map(([alias, url]) => once(alias, `url("${url}") format("woff2")`)));
  return { css: aliases.map(([alias]) => `"${alias}"`).join(','), family: font.family, weight: chosen };
}

export async function addFont(file) {
  const id = `upload-${crypto.randomUUID().slice(0, 8)}`;
  await load(id, await file.arrayBuffer());
  uploaded.set(id, file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'Custom font');
  return { id, family: uploaded.get(id), weight: 400, source: 'upload' };
}

const fontsFor = async ({ heading, body }) => {
  const [h, b, strong] = await Promise.all([useFont(heading), useFont(body), useFont({ ...body, weight: Math.max(600, body.weight) })]);
  return { heading: h, body: b, strong };
};

const pictures = new Map();
function picture(url) {
  if (!pictures.has(url)) {
    const image = new Image();
    image.src = url;
    pictures.set(url, image.decode().then(() => image, (error) => { pictures.delete(url); throw error; }));
  }
  return pictures.get(url);
}

let measure;
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** Same answer as the renderer of the app: `{ data, issues }`, with `data` as a blob. */
export async function draw({ kit, assets, post, format, type = 'webp', width }) {
  const size = FORMATS[format];
  const scale = width ? Math.min(1, width / size.width) : 1;
  const needed = [post.photo.asset, kit.logo.light, kit.logo.dark].filter((id) => id && assets[id]);
  const [images, fonts] = await Promise.all([
    Promise.all(needed.map(async (id) => [id, await picture(assets[id].url)])).then(Object.fromEntries),
    fontsFor(kit.fonts),
  ]);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(size.width * scale), height: Math.round(size.height * scale) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  measure ??= createMeasure(document.createElement('canvas').getContext('2d'));
  const { issues } = renderPost({ ctx, kit, post, format, assets, fonts, images, scale, measure });
  const data = await new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('internal'))), MIME[type], type === 'jpg' ? 0.94 : 0.9); });
  return { data, issues };
}

