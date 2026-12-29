// Reads the four demo websites like any other and saves what the live demo needs: kits, posts, pictures and contact sheets.
// Usage: node scripts/make-live-data.js [brand,brand]
import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { DEMO_BRANDS, serveDemo } from '../demo/serve.js';
import { createFontStore } from '../server/fonts.js';
import { createGuard, isPublicAddress } from '../server/net.js';
import { createRenderer } from '../server/render.js';
import { readSite } from '../server/site/reader.js';

const OUT = fileURLToPath(new URL('../live/public/', import.meta.url));
const TILE = { width: 480, height: 600, gap: 6 };
const chosen = process.argv[2]?.split(',') ?? DEMO_BRANDS;
// The demo runs on this computer, so this script alone allows the local address.
const guard = createGuard({ isAllowed: (address) => address === '127.0.0.1' || isPublicAddress(address) });
const fonts = createFontStore({ dataDir: path.join(os.tmpdir(), 'ifpg-samples') });
const render = createRenderer({ fonts, readAsset: async (_, asset) => asset.data });

async function make(brand) {
  const demo = await serveDemo({ brand });
  const project = await readSite(demo.url, { fonts, guard, anyPort: true }).finally(() => demo.close());
  const kit = { ...project.kit, id: brand, website: `https://${brand.replaceAll('-', '')}.example` };
  const folder = path.join(OUT, 'brands', brand);
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const assets = {};
  // The feeds are drawn from the lighter pictures, the ones the live demo has.
  const pictures = {};
  for (const [id, { data, origin: _origin, ...asset }] of Object.entries(project.assets)) {
    assets[id] = asset;
    const picture = sharp(data);
    const light = await (asset.kind === 'photo' ? picture.jpeg({ quality: 84, mozjpeg: true }) : picture.png({ palette: true })).toBuffer();
    pictures[id] = { ...asset, data: light };
    await writeFile(path.join(folder, `${id}.${asset.extension}`), light);
  }
  await writeFile(path.join(OUT, 'brands', `${brand}.json`), JSON.stringify({ kit: { ...kit, source: { ...kit.source, url: kit.website } }, posts: project.posts, assets }));

  const { width, height, gap } = TILE;
  const single = path.join(OUT, 'posts', brand);
  await mkdir(single, { recursive: true });
  const layers = await Promise.all(project.posts.map(async (post, i) => {
    const { data, issues } = await render({ kit, assets: pictures, post, format: 'portrait', type: 'png' });
    await sharp(data).resize(540, 675).webp({ quality: 84 }).toFile(path.join(single, `${i + 1}.webp`));
    return { input: await sharp(data).resize(width, height).png().toBuffer(), left: gap + (i % 3) * (width + gap), top: gap + Math.floor(i / 3) * (height + gap), issues: issues.map((x) => x.code) };
  }));
  await mkdir(path.join(OUT, 'feeds'), { recursive: true });
  await sharp({ create: { width: 3 * (width + gap) + gap, height: 3 * (height + gap) + gap, channels: 3, background: '#ffffff' } }).composite(layers.map(({ issues: _issues, ...layer }) => layer)).webp({ quality: 86 }).toFile(path.join(OUT, 'feeds', `${brand}.webp`));
  console.log(brand, JSON.stringify({ colors: kit.colors, fonts: [kit.fonts.heading.family, kit.fonts.body.family], style: kit.style, notes: kit.source.notes }), layers.flatMap((l) => l.issues).join(' '));
}
await Promise.all(chosen.map(make));
process.exit(0);
