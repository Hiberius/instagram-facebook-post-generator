// Font library: bundled families, any other open font from Fontsource on request, and uploaded files.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';
import { nearestWeight } from '../engine/fonts.js';
import { ID } from '../engine/schema.js';
import { replaceFile } from './files.js';
import { safeFetch } from './net.js';

const BUNDLED_DIR = fileURLToPath(new URL('../fonts/', import.meta.url));
export const bundledFonts = JSON.parse(readFileSync(path.join(BUNDLED_DIR, 'catalog.json'), 'utf8'));

const API = 'https://api.fontsource.org/v1/fonts';
const HOSTS = ['api.fontsource.org', 'cdn.jsdelivr.net'];
const SUBSETS = ['latin', 'latin-ext', 'cyrillic', 'greek'];
const MAX_FONT_BYTES = 4 * 1024 * 1024;
const RETRY_AFTER = 20_000;
const FREE_LICENSES = /^(OFL|Apache|UFL|MIT|CC0|Unlicense|Bitstream)/i;
const SIGNATURES = { woff2: 'wOF2', woff: 'wOFF', otf: 'OTTO', ttf: '\u0000\u0001\u0000\u0000' };

export const fontId = (family) => String(family).toLowerCase().replace(/['"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function createFontStore({ dataDir, fetcher = safeFetch }) {
  const downloads = path.join(dataDir, 'fonts');
  const registered = new Set();
  /** Fonts that could not be fetched, and when to try again. */
  const missing = new Map();
  const downloading = new Map();
  let catalog;

  const register = (alias, buffer) => {
    if (registered.has(alias)) return;
    if (!GlobalFonts.register(buffer, alias)) throw new Error('font-unreadable');
    registered.add(alias);
  };

  async function readJson(file) {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch {
      return null;
    }
  }

  const meta = async (id, weight) => {
    const bundled = bundledFonts.find((f) => f.id === id);
    if (bundled && (!weight || bundled.weights.includes(weight))) return bundled;
    const saved = await readJson(path.join(downloads, id, 'font.json'));
    return saved && (!bundled || saved.weights.includes(nearestWeight(saved.available, weight))) ? saved : bundled;
  };

  /** Written aside and then renamed, so nobody reads half a file. */
  const save = async (file, content) => {
    const aside = `${file}.${randomUUID()}.tmp`;
    await writeFile(aside, content);
    await replaceFile(aside, file);
  };

  /**
   * Downloads an open font once and keeps it. Returns null when the family is not in the open catalog.
   * One download at a time for each family: posts drawn together ask for the same font.
   */
  function fetchOpenFont(id, weights) {
    const turn = (downloading.get(id) ?? Promise.resolve()).catch(() => {}).then(() => download(id, weights));
    downloading.set(id, turn);
    const done = () => { if (downloading.get(id) === turn) downloading.delete(id); };
    turn.then(done, done);
    return turn;
  }

  async function download(id, weights) {
    if (!ID.test(id)) return null;
    const saved = await readJson(path.join(downloads, id, 'font.json'));
    if (saved && weights.every((w) => saved.weights.includes(nearestWeight(saved.available, w)))) return saved;
    const response = await fetcher(`${API}/${id}`, { hosts: HOSTS, maxBytes: 2 * 1024 * 1024 });
    if (response.status !== 200) return null;
    const font = JSON.parse(response.body.toString('utf8'));
    if (font.id !== id || !FREE_LICENSES.test(font.license) || !font.weights?.length) return null;
    const wanted = [...new Set(weights.map((w) => nearestWeight(font.weights, w)))];
    const subsets = SUBSETS.filter((s) => font.subsets.includes(s));
    const known = saved?.weights ?? [];
    await mkdir(path.join(downloads, id), { recursive: true });
    await Promise.all(wanted.filter((w) => !known.includes(w)).flatMap((weight) => subsets.map(async (subset) => {
      const url = (font.variants[weight].normal ?? Object.values(font.variants[weight])[0])[subset]?.url?.woff2;
      if (!url) return;
      const file = await fetcher(url, { hosts: HOSTS, maxBytes: MAX_FONT_BYTES });
      if (file.status !== 200 || file.body.subarray(0, 4).toString('latin1') !== SIGNATURES.woff2) throw new Error('font-unreadable');
      await save(path.join(downloads, id, `${subset}-${weight}.woff2`), file.body);
    })));
    const entry = { id, family: String(font.family).slice(0, 80), category: font.category, license: font.license, weights: [...new Set([...known, ...wanted])].sort((a, b) => a - b), available: font.weights, subsets };
    await save(path.join(downloads, id, 'font.json'), JSON.stringify(entry, null, 2));
    return entry;
  }

  /** Makes a font usable for drawing. The alias contains one weight only, so nothing is ever faked. */
  async function use({ id, weight }) {
    if (!ID.test(id)) throw new Error('font-unknown');
    let font = await meta(id, weight);
    // Bundled fonts come in three weights: any other is downloaded once, or replaced by the nearest when offline.
    const complete = font && (font.license === 'uploaded' || font.weights.includes(font.available ? nearestWeight(font.available, weight) : weight));
    const wanted = `${id}-${weight}`;
    if (!complete && !(missing.get(wanted) > Date.now())) {
      missing.delete(wanted);
      try {
        const fetched = await fetchOpenFont(id, [weight]);
        if (fetched) font = fetched;
        else missing.set(wanted, Infinity);
      } catch {
        // Probably offline: worth another try soon.
        missing.set(wanted, Date.now() + RETRY_AFTER);
      }
    }
    const temporary = Number.isFinite(missing.get(wanted));
    if (!font) throw Object.assign(new Error('font-unknown'), { temporary });
    const bundled = bundledFonts.includes(font);
    const chosen = nearestWeight(font.weights, weight);
    const names = [];
    for (const subset of font.subsets) {
      const file = path.join(bundled ? BUNDLED_DIR : downloads, id, `${subset}-${chosen}.${font.format ?? 'woff2'}`);
      if (!existsSync(file)) continue;
      const alias = `${id}-${chosen}-${subset}`;
      if (!registered.has(alias)) register(alias, await readFile(file));
      names.push(`"${alias}"`);
    }
    if (!names.length) throw new Error('font-unknown');
    return { css: names.join(','), family: font.family, weight: chosen, temporary };
  }

  /** Fonts for a kit. A missing font falls back to Inter instead of failing the whole post. */
  async function forKit({ heading, body }) {
    const safe = (font) => use(font).catch(async ({ temporary }) => ({ ...await use({ id: 'inter', weight: font.weight }), temporary }));
    const [h, b, strong] = await Promise.all([safe(heading), safe(body), safe({ ...body, weight: Math.max(600, body.weight) })]);
    return { heading: h, body: b, strong, temporary: Boolean(h.temporary || b.temporary) };
  }

  async function search(query) {
    if (!catalog) {
      const local = bundledFonts.map(({ id, family, category, weights }) => ({ id, family, category, weights, source: 'bundled' }));
      try {
        const response = await fetcher(API, { hosts: HOSTS, maxBytes: 8 * 1024 * 1024 });
        const known = new Set(local.map((f) => f.id));
        const online = JSON.parse(response.body.toString('utf8'))
          .filter((f) => ID.test(f.id) && !known.has(f.id) && FREE_LICENSES.test(f.license) && f.category !== 'icons' && f.subsets.includes('latin'))
          .map(({ id, family, category, weights }) => ({ id, family, category, weights, source: 'fontsource' }));
        catalog = [...local, ...online];
      } catch {
        return local.filter((f) => f.family.toLowerCase().includes(query.toLowerCase())).slice(0, 40);
      }
    }
    const q = query.toLowerCase();
    return catalog
      .filter((f) => f.family.toLowerCase().includes(q))
      .sort((a, b) => Number(b.family.toLowerCase().startsWith(q)) - Number(a.family.toLowerCase().startsWith(q)) || Number(b.source === 'bundled') - Number(a.source === 'bundled'))
      .slice(0, 40);
  }

  async function saveUpload(buffer, name) {
    if (buffer.length > MAX_FONT_BYTES) throw new Error('font-too-large');
    const signature = buffer.subarray(0, 4).toString('latin1');
    const format = Object.keys(SIGNATURES).find((key) => SIGNATURES[key] === signature);
    if (!format) throw new Error('font-unreadable');
    const id = `upload-${createHash('sha256').update(buffer).digest('hex').slice(0, 16)}`;
    register(`${id}-400-latin`, buffer);
    const family = String(name).replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Custom font';
    await mkdir(path.join(downloads, id), { recursive: true });
    await writeFile(path.join(downloads, id, `latin-400.${format}`), buffer);
    await writeFile(path.join(downloads, id, 'font.json'), JSON.stringify({ id, family, category: 'custom', license: 'uploaded', weights: [400], subsets: ['latin'], format }));
    return { id, family, weight: 400, source: 'upload' };
  }

  return { use, forKit, search, saveUpload, fetchOpenFont, meta };
}
