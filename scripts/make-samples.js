// Saves the posts shown on the start screen and the still pictures of the README and the live page.
// Usage: node scripts/make-live-data.js && node scripts/make-samples.js
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { serveDemo } from '../demo/serve.js';
import { buildCarousel } from '../engine/feed.js';
import { FORMATS } from '../engine/formats.js';
import { createFontStore } from '../server/fonts.js';
import { createRenderer } from '../server/render.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const samples = path.join(root, 'web/public/samples');
const docs = path.join(root, 'docs/images');
await Promise.all([samples, docs].map((dir) => mkdir(dir, { recursive: true })));

const live = path.join(root, 'live/public');
const fonts = createFontStore({ dataDir: path.join(os.tmpdir(), 'ifpg-samples') });
const PAPER = '#fbf1e8';
const INK = '#1d1a1e';
GlobalFonts.registerFromPath(path.join(root, 'fonts/archivo/latin-600.woff2'), 'Label');

const sheet = (width, height, layers) => sharp({ create: { width, height, channels: 3, background: PAPER } }).composite(layers).webp({ quality: 86 }).toBuffer();
async function openBrand(brand) {
  const folder = path.join(live, 'brands', brand);
  const project = JSON.parse(await readFile(`${folder}.json`, 'utf8'));
  const render = createRenderer({ fonts, readAsset: (_, asset) => readFile(path.join(folder, `${asset.id}.${asset.extension}`)) });
  return { ...project, draw: async (post, format, width) => sharp((await render({ kit: project.kit, assets: project.assets, post, format, type: 'png' })).data).resize(width).png().toBuffer({ resolveWithObject: true }) };
}
/** Words under a picture, drawn with one of the included fonts. */
function label(lines, width, size) {
  const canvas = createCanvas(width, Math.ceil(size * 1.4 * lines.length));
  const ctx = canvas.getContext('2d');
  ctx.font = `${size}px Label`;
  lines.forEach((line, i) => {
    ctx.fillStyle = i ? '#6b5a55' : INK;
    ctx.fillText(line, 0, size * (1 + i * 1.4));
  });
  return canvas.toBuffer('image/png');
}

const SIZES = [['portrait', 'Instagram 4:5'], ['grid', 'Instagram 3:4'], ['square', 'Square'], ['story', 'Story'], ['facebook', 'Facebook link']];
/** One post in the five sizes, each with its name. `rows` says how many go side by side. */
async function sizes(file, { rows, scale, gap, text }) {
  const { posts, draw } = await openBrand('morrow-clay');
  const post = posts.find((p) => p.layout === 'split');
  const pictures = await Promise.all(SIZES.map(async ([format, name]) => ({ name, format, ...(await draw(post, format, Math.round(FORMATS[format].width * scale))) })));
  const layers = [];
  let top = gap;
  let widest = 0;
  let line = 0;
  for (let i = 0; i < pictures.length; ) {
    const row = pictures.slice(i, i + rows[line]);
    const height = Math.max(...row.map((p) => p.info.height));
    let left = gap;
    for (const { data, info, name, format } of row) {
      const { width, height: tall } = FORMATS[format];
      layers.push({ input: data, left, top: top + height - info.height }, { input: label([name, `${width} × ${tall}`], info.width + gap, text), left, top: top + height + Math.round(text * 0.5) });
      left += info.width + gap;
    }
    widest = Math.max(widest, left);
    top += height + Math.round(text * 3.4) + gap;
    i += row.length;
    line += 1;
  }
  await writeFile(path.join(docs, file), await sheet(widest, top, layers));
}

/** The list of the ceramics studio, opened as a carousel. */
async function carousel(file, { width, gap, perRow }) {
  const { kit, posts, draw } = await openBrand('morrow-clay');
  const list = posts.find((p) => p.layout === 'list');
  const slides = buildCarousel({ post: list, photo: kit.photos[0], cta: kit.voice.cta, closing: kit.name, language: 'en' });
  const pictures = await Promise.all(slides.map((slide) => draw(slide, 'portrait', width)));
  const { height } = pictures[0].info;
  const layers = pictures.map(({ data }, i) => ({ input: data, left: gap + (i % perRow) * (width + gap), top: gap + Math.floor(i / perRow) * (height + gap) }));
  const picture = await sheet(gap + perRow * (width + gap), gap + Math.ceil(pictures.length / perRow) * (height + gap), layers);
  await writeFile(path.join(docs, file), picture);
  return picture;
}

/** The website on one side, the nine posts made from it on the other. */
async function fromWebsite() {
  const site = await serveDemo({ brand: 'ottomarzo' });
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 1760 } });
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot();
  await browser.close();
  site.close();
  // The website goes on below: it fades out where the picture ends.
  const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="880"><defs><linearGradient id="f" x1="0" x2="0" y1="0.82" y2="1"><stop stop-color="${PAPER}" stop-opacity="0"/><stop offset="1" stop-color="${PAPER}"/></linearGradient></defs><rect width="640" height="880" fill="url(#f)"/></svg>`);
  const website = await sharp(shot).resize(640, 880).composite([{ input: fade }]).png().toBuffer();
  const feed = await sharp(path.join(live, 'feeds/ottomarzo.webp')).resize({ height: 880 }).png().toBuffer();
  const arrow = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><path d="M4 30h66M46 6l26 24-26 24" fill="none" stroke="#c5265f" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  const image = await sheet(1600, 1000, [{ input: website, left: 60, top: 60 }, { input: arrow, left: 727, top: 470 }, { input: feed, left: 834, top: 60 }]);
  await Promise.all([docs, live].map((dir) => writeFile(path.join(dir, 'from-website.webp'), image)));
}

/** The start screen of the app shows the nine posts of the cactus shop. */
const startScreen = async () => {
  for (let i = 1; i <= 9; i += 1) await cp(path.join(live, 'posts/prickle-street', `${i}.webp`), path.join(samples, `${i}.webp`));
};

await Promise.all([
  startScreen(),
  sizes('formats.webp', { rows: [5], scale: 0.34, gap: 44, text: 36 }),
  sizes('formats-phone.webp', { rows: [2, 2, 1], scale: 0.4, gap: 40, text: 34 }),
  carousel('carousel-slides.webp', { width: 324, gap: 24, perRow: 5 }).then((picture) => writeFile(path.join(live, 'carousel-slides.webp'), picture)),
  carousel('carousel-slides-phone.webp', { width: 440, gap: 28, perRow: 2 }),
  fromWebsite(),
]);
process.exit(0);
