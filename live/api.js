// Stands in for the local server: same calls, everything in the memory of this page.
import { buildFeed, widestSecond } from '../engine/feed.js';
import { MAX_KIT_PHOTOS, kitSchema } from '../engine/schema.js';
import { buildExport, exportName } from '../server/export.js';
import { colorsFromAccent, colorsFromPixels } from '../server/site/interpret-colors.js';
import { addFont, bundledFonts, draw } from './draw.js';
import { readLogo, readPhoto, readPixels } from './pictures.js';

const BRANDS = `${import.meta.env.BASE_URL}brands/`;
const projects = new Map();
/** Where each picture of the open brands is: the studio asks without waiting. */
const addresses = new Map();
const problem = (code) => Object.assign(new Error(code), { code });

async function readDemo(id) {
  const response = await fetch(`${BRANDS}${id}.json`).catch(() => { throw problem('offline'); });
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw problem('not-found');
  const project = await response.json();
  const assets = Object.fromEntries(Object.values(project.assets).map((asset) => [asset.id, { ...asset, url: `${BRANDS}${id}/${asset.id}.${asset.extension}` }]));
  return remember({ ...project, assets });
}

function remember(project) {
  for (const asset of Object.values(project.assets)) addresses.set(asset.id, asset.url);
  return project;
}

/** The first request for a brand reads it. The others wait for the same answer. */
function open(id) {
  if (!projects.has(id)) projects.set(id, readDemo(id).catch((error) => { projects.delete(id); throw error; }));
  return projects.get(id);
}
async function change(id, apply) {
  const project = await open(id);
  const next = remember({ ...project, ...apply(project) });
  projects.set(id, Promise.resolve(next));
  return next;
}

async function starter({ name, colors, language, photos = [] }) {
  const font = (weight) => ({ id: 'inter', family: 'Inter', weight, source: 'bundled' });
  const kit = kitSchema.parse({
    id: `mine-${crypto.randomUUID().slice(0, 8)}`, name, website: '', colors,
    fonts: { heading: font(700), body: font(400) },
    style: { align: 'left', case: 'none', tracking: -0.02, lineHeight: 1.04, radius: 16, button: 'rounded', mood: 'balanced' },
    logo: { light: null, dark: null }, photos: photos.map((photo) => photo.id), voice: { language }, source: null,
  });
  projects.set(kit.id, Promise.resolve(remember({ kit, posts: buildFeed({ language, photos: kit.photos }), assets: Object.fromEntries(photos.map((photo) => [photo.id, photo])) })));
  return { kit: kit.id };
}

export const api = {
  /** The page has no AI service, so the button that asks for one is left out. */
  writes: false,
  state: async () => ({ ai: null, kits: [] }),
  /** From the form of the page: the colors of a screenshot or a chosen one, and any photos. */
  async create({ name, accent, screenshot, pictures, language }) {
    const [pixels, photos] = await Promise.all([screenshot && readPixels(screenshot), Promise.all(pictures.slice(0, MAX_KIT_PHOTOS).map(readPhoto))]);
    return starter({ name, language, photos: widestSecond(photos), colors: pixels ? colorsFromPixels(pixels) : colorsFromAccent(accent) });
  },
  createFromColor: ({ name, accent, language }) => starter({ name, language, colors: colorsFromAccent(accent) }),
  createFromImage: async (file, { name, language }) => starter({ name, language, colors: colorsFromPixels(await readPixels(file)) }),
  project: open,
  save: (id, { kit, posts }) => change(id, () => ({ ...(kit && { kit }), ...(posts && { posts }) })),
  async addPhoto(id, file) {
    const photo = await readPhoto(file);
    return change(id, ({ kit, assets }) => ({ kit: { ...kit, photos: [photo.id, ...kit.photos].slice(0, MAX_KIT_PHOTOS) }, assets: { ...assets, [photo.id]: photo } }));
  },
  async setLogo(id, file) {
    const { light, dark } = await readLogo(file);
    return change(id, ({ kit, assets }) => ({ kit: { ...kit, logo: { light: light.id, dark: dark.id } }, assets: { ...assets, [light.id]: light, [dark.id]: dark } }));
  },
  fonts: async (q) => ({ fonts: bundledFonts.filter((f) => f.family.toLowerCase().includes(q.trim().toLowerCase())).map(({ id, family, category, weights }) => ({ id, family, category, weights, source: 'bundled' })) }),
  uploadFont: async (file) => ({ font: await addFont(file).catch(() => { throw problem('font-unreadable'); }) }),
  async render(id, { kit, post, format, width }) {
    const { assets } = await open(id);
    const { data, issues } = await draw({ kit, assets, post, format, width });
    return { blob: data, issues };
  },
  async download(id, { posts, formats, type }) {
    const project = await open(id);
    const render = async (input) => {
      const { data, issues } = await draw(input);
      return { data: await data.arrayBuffer(), issues };
    };
    const { data, problems } = await buildExport({ render, project, posts: project.posts.filter((p) => posts.includes(p.id)), formats, type });
    const url = URL.createObjectURL(new Blob([data], { type: 'application/zip' }));
    Object.assign(document.createElement('a'), { href: url, download: exportName(project.kit) }).click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return problems;
  },
  /** The studio asks for the address of a picture it already has. */
  assetUrl: (_, asset) => addresses.get(asset) ?? '',
};
