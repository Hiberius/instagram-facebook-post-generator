// HTTP API of the local app. Input is validated here; the work is done by the modules it calls.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { buildFeed, mergeTexts } from '../engine/feed.js';
import { ASSET_ID, ID, MAX_IMAGES, MAX_KIT_PHOTOS, MAX_POSTS, formatSchema, kitSchema, postSchema, postsSchema } from '../engine/schema.js';
import { readAiConfig, writeTexts } from './ai.js';
import { buildExport, exportName } from './export.js';
import { createFontStore } from './fonts.js';
import { MAX_IMAGE_BYTES, importLogo, importPhoto, pixelsOf } from './images.js';
import { createRenderer } from './render.js';
import { headers, limits, onlyLocalHost, onlyOwnPages } from './security.js';
import { NotFoundError, createStore } from './store.js';
import { colorsFromAccent, colorsFromPixels } from './site/interpret-colors.js';
import { logoFactsOf, logoVersions } from './site/pictures.js';
import { SiteError, readSite } from './site/reader.js';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

/** Errors the interface knows how to explain. Anything else is logged and reported as "internal". */
const KNOWN = new Set(['image-too-large', 'image-unreadable', 'font-unreadable', 'font-too-large', 'font-unknown', 'ai-off', 'ai-bad-answer', 'ai-key-refused', 'ai-busy', 'ai-refused', 'ai-unavailable', 'too-many-images', 'busy']);

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
const language = z.string().regex(/^[a-z]{2}$/).default('en');

export function createApp({ dataDir, ai = readAiConfig(), reader = readSite, fetcher, log = console.error, aiFetcher = fetch }) {
  const store = createStore(dataDir);
  const fonts = createFontStore({ dataDir, fetcher });
  const render = createRenderer({ fonts, readAsset: store.readAsset });
  const limiter = limits();
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use(headers, onlyLocalHost);

  const api = express.Router();
  api.use(onlyOwnPages, limiter.general, (_, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  const json = express.json({ limit: '1mb' });
  /** A full project: hundreds of posts, each with its caption. */
  const wholeProject = express.json({ limit: '6mb' });
  const file = (limit) => express.raw({ type: () => true, limit });
  const handle = (work) => async (request, response, next) => {
    try {
      const result = await work(request, response);
      if (!response.headersSent) response.json(result ?? { ok: true });
    } catch (error) {
      next(error);
    }
  };
  api.param('id', (request, response, next, id) => (ID.test(id) ? next() : next(new NotFoundError(id))));

  api.get('/state', handle(async () => ({ kits: await store.list(), ai: ai ? { provider: ai.provider, model: ai.model } : null })));

  // Reading a website: one at a time, followed by asking for its progress.
  const jobs = new Map();
  let reading = false;
  api.post('/read', limiter.reading, json, handle(async (request) => {
    const { url } = z.object({ url: z.string().min(1).max(300) }).parse(request.body);
    if (reading) throw new Error('busy');
    reading = true;
    const id = randomUUID();
    const job = { status: 'running', step: 'opening' };
    jobs.set(id, job);
    if (jobs.size > 20) jobs.delete(jobs.keys().next().value);
    reader(url, { fonts, onStep: (step) => Object.assign(job, { step }) })
      .then(async (result) => {
        await store.create(result);
        Object.assign(job, { status: 'done', kit: result.kit.id });
      })
      .catch((error) => {
        if (!(error instanceof SiteError) || error.code === 'browser-failed') log(error);
        Object.assign(job, { status: 'failed', error: error instanceof SiteError ? error.code : 'internal' });
      })
      .finally(() => { reading = false; });
    return { job: id };
  }));
  api.get('/read/:job', handle(async (request) => {
    const job = jobs.get(request.params.job);
    if (!job) throw new NotFoundError();
    return job;
  }));

  const starter = ({ name, colors, lang }) => {
    const font = (weight) => ({ id: 'inter', family: 'Inter', weight, source: 'bundled' });
    const kit = kitSchema.parse({
      id: randomUUID().slice(0, 8), name, website: '', colors,
      fonts: { heading: font(700), body: font(400) },
      style: { align: 'left', case: 'none', tracking: -0.02, lineHeight: 1.04, radius: 16, button: 'rounded', mood: 'balanced' },
      logo: { light: null, dark: null }, photos: [], voice: { language: lang }, source: null,
    });
    return { kit, posts: buildFeed({ language: lang }), assets: {} };
  };
  api.post('/kits', json, handle(async (request) => {
    const { name, accent, language: lang } = z.object({ name: z.string().trim().min(1).max(80), accent: hex, language }).parse(request.body);
    const { kit } = await store.create(starter({ name, lang, colors: colorsFromAccent(accent) }));
    return { kit: kit.id };
  }));
  api.post('/kits/from-image', file(MAX_IMAGE_BYTES), handle(async (request) => {
    const query = z.object({ name: z.string().trim().min(1).max(80), language }).parse(request.query);
    const { kit } = await store.create(starter({ name: query.name, lang: query.language, colors: colorsFromPixels(await pixelsOf(request.body)) }));
    return { kit: kit.id };
  }));

  api.get('/kits/:id', handle((request) => store.read(request.params.id)));
  api.put('/kits/:id', wholeProject, handle((request) => {
    const change = z.object({ kit: kitSchema.optional(), posts: postsSchema.optional() }).parse(request.body);
    return store.update(request.params.id, (project) => ({ ...project, ...(change.kit && { kit: change.kit }), ...(change.posts && { posts: change.posts }) }));
  }));
  api.delete('/kits/:id', handle(async (request) => { await store.remove(request.params.id); }));

  api.post('/kits/:id/photos', file(MAX_IMAGE_BYTES), handle(async (request) => {
    const photo = await importPhoto(request.body);
    await store.addAssets(request.params.id, [photo]);
    return store.update(request.params.id, (p) => ({ ...p, kit: { ...p.kit, photos: [photo.id, ...p.kit.photos.filter((x) => x !== photo.id)].slice(0, MAX_KIT_PHOTOS) } }));
  }));
  api.post('/kits/:id/logo', file(MAX_IMAGE_BYTES), handle(async (request) => {
    const logo = await importLogo(request.body);
    const { kit } = await store.read(request.params.id);
    const versions = await logoVersions({ logo, facts: await logoFactsOf(logo.data) }, kit.colors);
    // A person who uploads a logo wants to see it, even where contrast is not ideal.
    const pair = { light: versions.light ?? logo, dark: versions.dark ?? logo };
    await store.addAssets(request.params.id, Object.values(pair));
    return store.update(request.params.id, (p) => ({ ...p, kit: { ...p.kit, logo: { light: pair.light.id, dark: pair.dark.id } } }));
  }));
  api.get('/kits/:id/assets/:asset', handle(async (request, response) => {
    const { id, asset } = request.params;
    const entry = ASSET_ID.test(asset) ? (await store.read(id)).assets[asset] : null;
    if (!entry) throw new NotFoundError();
    response.set('Cache-Control', 'private, max-age=31536000, immutable').type(entry.extension).send(await store.readAsset(id, entry));
  }));

  api.post('/kits/:id/render', json, handle(async (request, response) => {
    const { post, kit, format, width } = z.object({ post: postSchema, kit: kitSchema.optional(), format: formatSchema, width: z.number().int().min(80).max(1200).default(540) }).parse(request.body);
    const project = await store.read(request.params.id);
    const { data, type, issues } = await render({ kit: { ...(kit ?? project.kit), id: project.kit.id }, assets: project.assets, post, format, type: 'webp', width });
    response.set('X-Issues', encodeURIComponent(JSON.stringify(issues))).type(type).send(data);
  }));

  api.post('/kits/:id/export', limiter.exporting, json, handle(async (request, response) => {
    const { posts, formats, type } = z.object({ posts: z.array(z.string().regex(ID)).min(1).max(MAX_POSTS), formats: z.array(formatSchema).min(1).max(5), type: z.enum(['png', 'jpg']) }).parse(request.body);
    const project = await store.read(request.params.id);
    const chosen = project.posts.filter((p) => posts.includes(p.id));
    if (!chosen.length) throw new NotFoundError();
    if (chosen.length * new Set(formats).size > MAX_IMAGES) throw new Error('too-many-images');
    const { data, problems } = await buildExport({ render, project, posts: chosen, formats: [...new Set(formats)], type });
    response.set('X-Problems', encodeURIComponent(JSON.stringify(problems.slice(0, 30)))).set('Content-Disposition', `attachment; filename="${exportName(project.kit)}"`).type('application/zip').send(Buffer.from(data));
  }));

  api.get('/fonts', handle(async (request) => {
    const { q } = z.object({ q: z.string().max(60).default('') }).parse(request.query);
    return { fonts: await fonts.search(q.trim()) };
  }));
  api.post('/fonts', file('4mb'), handle(async (request) => {
    const { name } = z.object({ name: z.string().max(120).default('Custom font') }).parse(request.query);
    return { font: await fonts.saveUpload(request.body, name) };
  }));

  api.post('/kits/:id/write', limiter.writing, json, handle(async (request) => {
    if (!ai) throw new Error('ai-off');
    const { posts, brief } = z.object({ posts: z.array(z.string().regex(ID)).min(1).max(12), brief: z.string().max(1000).default('') }).parse(request.body);
    const project = await store.read(request.params.id);
    const before = project.posts.filter((p) => posts.includes(p.id));
    const written = await writeTexts({ config: ai, kit: project.kit, posts: before, others: project.posts.filter((p) => !posts.includes(p.id) && !p.placeholder), brief, fetcher: aiFetcher });
    const { posts: now } = await store.update(request.params.id, (p) => ({ ...p, posts: mergeTexts(p.posts, before, written) }));
    return { posts: now.filter((p) => posts.includes(p.id)) };
  }));

  api.use((_, __, next) => next(new NotFoundError()));
  app.use('/api', api);

  if (existsSync(DIST)) {
    app.use(express.static(DIST, { index: 'index.html', maxAge: '1h', setHeaders: (response, name) => name.endsWith('.html') && response.set('Cache-Control', 'no-cache') }));
  }
  app.use((_, response) => response.status(404).json({ error: 'not-found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((error, request, response, next) => {
    if (response.headersSent) return response.end();
    if (error instanceof z.ZodError) return response.status(400).json({ error: 'invalid-input', field: error.issues[0]?.path.join('.') ?? '' });
    if (error.code === 'not-found') return response.status(404).json({ error: 'not-found' });
    if (error.type === 'entity.too.large') return response.status(413).json({ error: 'file-too-large' });
    if (error.type?.startsWith('entity.') || error instanceof SyntaxError || error instanceof URIError) return response.status(400).json({ error: 'invalid-input' });
    if (KNOWN.has(error.message)) return response.status(error.message === 'busy' ? 409 : 422).json({ error: error.message });
    // Details stay in the terminal: paths and stack traces never reach the page.
    log(error);
    return response.status(500).json({ error: 'internal' });
  });
  return { app, store, fonts, render };
}

/** Listens on this computer only. */
export function listen(app, port) {
  return new Promise((resolve, reject) => {
    // Express hands errors to this callback too, for example when the port is taken.
    const server = app.listen(port, '127.0.0.1', (error) => (error ? reject(error) : resolve(server)));
  });
}

/** Next to the code when it was downloaded as a folder. Started with npx the code sits in a cache, so projects go in the home folder. */
export function defaultDataDir({ env = process.env, code = fileURLToPath(import.meta.url), home = os.homedir() } = {}) {
  if (env.IFPG_DATA) return path.resolve(env.IFPG_DATA);
  return code.split(path.sep).includes('node_modules') ? path.join(home, 'instagram-facebook-post-generator') : path.resolve('data');
}
