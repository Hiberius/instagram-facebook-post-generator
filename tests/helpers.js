import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { kitSchema, postSchema } from '../engine/schema.js';
import { createFontStore } from '../server/fonts.js';
import { createGuard, isPublicAddress } from '../server/net.js';
import { createRenderer } from '../server/render.js';
import { importPhoto } from '../server/images.js';

/** A folder that disappears when the test ends. */
export async function temporaryFolder(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ifpg-test-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

/** Lets tests read pages served by this computer. The app itself never does. */
export const localGuard = createGuard({ isAllowed: (address) => address === '127.0.0.1' || isPublicAddress(address) });

const font = (id, family, weight) => ({ id, family, weight, source: 'bundled' });

export const makeKit = (patch = {}) => kitSchema.parse({
  id: 'test', name: 'Test Studio', website: 'https://example.com',
  colors: { background: '#f4f1ea', surface: '#dfe5d8', text: '#1b1b1b', accent: '#c2410c', contrast: '#17302a' },
  fonts: { heading: font('archivo', 'Archivo', 800), body: font('inter', 'Inter', 400) },
  style: { align: 'left', case: 'none', tracking: -0.01, lineHeight: 1.05, radius: 12, button: 'rounded', mood: 'balanced' },
  logo: { light: null, dark: null }, photos: [], voice: {}, ...patch,
});

export const makePost = (patch = {}) => postSchema.parse({ id: 'post', layout: 'statement', ...patch });

/** No network: only bundled fonts. */
export const offlineFonts = (dataDir = path.join(os.tmpdir(), 'ifpg-none')) => createFontStore({ dataDir, fetcher: async () => { throw new Error('offline'); } });

export const makeRender = (fonts = offlineFonts()) => createRenderer({ fonts, readAsset: async (_, asset) => asset.data });

export const picture = (svg, width = 1200, height = 1500) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${svg}</svg>`)).jpeg({ quality: 95 }).toBuffer();

/** A photo asset with the given color everywhere, plus soft noise. */
export async function photoAsset(svg, width, height) {
  return importPhoto(await picture(svg, width, height));
}

export const errorsIn = (issues) => issues.filter((x) => x.level === 'error').map((x) => x.code);
