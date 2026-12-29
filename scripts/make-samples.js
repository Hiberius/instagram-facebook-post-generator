// Saves the posts shown on the start screen and the carousel of the README.
// Usage: node scripts/make-live-data.js && node scripts/make-samples.js
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { buildCarousel } from '../engine/feed.js';
import { createFontStore } from '../server/fonts.js';
import { createRenderer } from '../server/render.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const samples = path.join(root, 'web/public/samples');
const docs = path.join(root, 'docs/images');
await Promise.all([samples, docs].map((dir) => mkdir(dir, { recursive: true })));

const live = path.join(root, 'live/public');
const fonts = createFontStore({ dataDir: path.join(os.tmpdir(), 'ifpg-samples') });
const PAPER = '#fbf1e8';

const sheet = (width, height, layers) => sharp({ create: { width, height, channels: 3, background: PAPER } }).composite(layers).webp({ quality: 86 }).toBuffer();
async function openBrand(brand) {
  const folder = path.join(live, 'brands', brand);
  const project = JSON.parse(await readFile(`${folder}.json`, 'utf8'));
  const render = createRenderer({ fonts, readAsset: (_, asset) => readFile(path.join(folder, `${asset.id}.${asset.extension}`)) });
  return { ...project, draw: async (post, format, width) => sharp((await render({ kit: project.kit, assets: project.assets, post, format, type: 'png' })).data).resize(width).png().toBuffer({ resolveWithObject: true }) };
}
/** Pictures in rows, each row in the middle. */
async function rows(pictures, perRow, gap) {
  const lines = Array.from({ length: Math.ceil(pictures.length / perRow) }, (_, i) => pictures.slice(i * perRow, (i + 1) * perRow));
  const { width, height } = pictures[0].info;
  const wide = gap + perRow * (width + gap);
  const layers = lines.flatMap((line, y) => line.map(({ data }, x) => ({ input: data, left: Math.round((wide - line.length * (width + gap) + gap) / 2) + x * (width + gap), top: gap + y * (height + gap) })));
  return sheet(wide, gap + lines.length * (height + gap), layers);
}

/** The list of the ceramics studio, opened as a carousel. */
async function carousel(file, { width, gap, perRow }) {
  const { kit, posts, draw } = await openBrand('morrow-clay');
  const list = posts.find((p) => p.layout === 'list');
  const slides = buildCarousel({ post: list, photo: kit.photos[0], cta: kit.voice.cta, closing: kit.name, language: 'en' });
  const picture = await rows(await Promise.all(slides.map((slide) => draw(slide, 'portrait', width))), perRow, gap);
  await writeFile(path.join(docs, file), picture);
}

/** The start screen of the app shows the nine posts of the cactus shop. */
const startScreen = async () => {
  for (let i = 1; i <= 9; i += 1) await cp(path.join(live, 'posts/prickle-street', `${i}.webp`), path.join(samples, `${i}.webp`));
};

await Promise.all([
  startScreen(),
  carousel('carousel-slides.webp', { width: 324, gap: 24, perRow: 5 }),
  carousel('carousel-slides-phone.webp', { width: 300, gap: 25, perRow: 3 }),
]);
process.exit(0);
