// Downloads the fonts that ship with the project (open licenses only) from Fontsource.
// Run `npm run fonts` after editing the list. The result is committed, so the app works offline.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const FAMILIES = {
  inter: [400, 600, 700], 'dm-sans': [400, 600, 700], figtree: [400, 600, 700], manrope: [400, 600, 700],
  poppins: [400, 600, 700], montserrat: [400, 600, 700], 'nunito-sans': [400, 600, 700], jost: [400, 600, 700],
  archivo: [400, 600, 800], 'archivo-narrow': [400, 600, 700], 'barlow-condensed': [400, 600, 700], 'space-grotesk': [400, 600, 700],
  'instrument-serif': [400], 'playfair-display': [400, 600, 700], 'source-serif-4': [400, 600, 700], 'eb-garamond': [400, 600, 700],
  'cormorant-garamond': [400, 600, 700], 'bodoni-moda': [400, 600, 700], fraunces: [400, 600, 700], lora: [400, 600, 700],
  'josefin-slab': [400, 600, 700], 'roboto-slab': [400, 600, 700], 'jetbrains-mono': [400, 600, 700],
};
const SUBSETS = ['latin', 'latin-ext'];
const out = fileURLToPath(new URL('../fonts/', import.meta.url));

const get = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
};

const catalog = await Promise.all(Object.entries(FAMILIES).map(async ([id, weights]) => {
  const font = await (await get(`https://api.fontsource.org/v1/fonts/${id}`)).json();
  if (!['OFL-1.1', 'Apache-2.0'].includes(font.license)) throw new Error(`${id}: ${font.license}`);
  const subsets = SUBSETS.filter((s) => font.subsets.includes(s));
  await mkdir(`${out}${id}`, { recursive: true });
  await Promise.all(weights.flatMap((weight) => subsets.map(async (subset) => {
    const { woff2 } = font.variants[weight].normal[subset].url;
    await writeFile(`${out}${id}/${subset}-${weight}.woff2`, Buffer.from(await (await get(woff2)).arrayBuffer()));
  })));
  const license = await (await get(`https://cdn.jsdelivr.net/npm/@fontsource/${id}/LICENSE`)).text();
  await writeFile(`${out}${id}/LICENSE`, license);
  return { id, family: font.family, category: font.category, license: font.license, weights, available: font.weights, subsets };
}));

await writeFile(`${out}catalog.json`, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`${catalog.length} families saved in fonts/`);
