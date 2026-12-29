import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { readAiConfig } from '../server/ai.js';
import { createApp, listen, defaultDataDir } from '../server/app.js';
import { MAX_KIT_PHOTOS, MAX_POSTS } from '../engine/schema.js';
import { replaceFile } from '../server/files.js';
import { SiteError } from '../server/site/reader.js';
import { makeKit, picture, temporaryFolder } from './helpers.js';

const OWN = { 'x-requested-with': 'ifpg' };

async function start(t, options = {}) {
  const dataDir = await temporaryFolder(t);
  const logged = [];
  const made = createApp({ dataDir, ai: null, fetcher: async () => { throw new Error('offline'); }, log: (e) => logged.push(e), ...options });
  const server = await listen(made.app, 0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port, address } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const send = (method, url, { json, body, headers } = {}) => fetch(base + url, { method, headers: { ...OWN, ...(json && { 'content-type': 'application/json' }), ...headers }, body: json ? JSON.stringify(json) : body });
  const create = async (name = 'Shop') => (await (await send('POST', '/api/kits', { json: { name, accent: '#0a7a52' } })).json()).kit;
  return { ...made, dataDir, logged, port, address, base, send, create };
}

/** fetch() refuses to fake Host and Origin, so this one is written by hand. */
const raw = (port, { method = 'GET', url = '/api/state', headers = {}, body }) => new Promise((resolve, reject) => {
  const request = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (r) => { let text = ''; r.on('data', (d) => { text += d; }); r.on('end', () => resolve({ status: r.statusCode, text })); });
  request.on('error', reject);
  request.end(body);
});

test('it listens on this computer only and answers only to its own name', async (t) => {
  const { address, port } = await start(t);
  assert.equal(address, '127.0.0.1');
  assert.equal((await raw(port, { headers: { host: `localhost:${port}` } })).status, 200);
  for (const host of ['evil.example', `evil.example:${port}`, '169.254.169.254', 'localhost.evil.example']) assert.equal((await raw(port, { headers: { host } })).status, 403, host);
});

test('other websites open in the browser cannot change anything', async (t) => {
  const { port, store } = await start(t);
  const json = { host: `127.0.0.1:${port}`, 'content-type': 'application/json' };
  const body = JSON.stringify({ name: 'Stolen', accent: '#ff0000' });
  const attempts = [
    { ...json },
    { ...json, ...OWN, origin: 'https://evil.example' },
    { ...json, ...OWN, origin: 'null' },
    { ...json, ...OWN, 'sec-fetch-site': 'cross-site' },
    { ...json, ...OWN, 'sec-fetch-site': 'same-site' },
    { host: `127.0.0.1:${port}`, 'content-type': 'text/plain' },
  ];
  for (const headers of attempts) assert.equal((await raw(port, { method: 'POST', url: '/api/kits', headers, body })).status, 403);
  assert.deepEqual(await store.list(), []);
  const preflight = await raw(port, { method: 'OPTIONS', url: '/api/kits', headers: { host: `127.0.0.1:${port}`, origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
  assert.notEqual(preflight.status, 200);
});

test('pages come with strict security headers', async (t) => {
  const { base } = await start(t);
  const { headers } = await fetch(`${base}/api/state`);
  assert.match(headers.get('content-security-policy'), /default-src 'none'.*script-src 'self'/);
  assert.doesNotMatch(headers.get('content-security-policy'), /script-src[^;]*unsafe/);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('access-control-allow-origin'), null);
  assert.equal(headers.get('x-powered-by'), null);
});

test('names cannot be used to leave the data folder', async (t) => {
  const { send, create, port } = await start(t);
  const id = await create();
  // Written by hand, because fetch() resolves the dots before sending.
  const exact = (method, url) => raw(port, { method, url, headers: { host: `127.0.0.1:${port}`, ...OWN } });
  for (const bad of ['..%2f..%2fetc', '%2e%2e', '..', '../../../etc/passwd', 'a%00b', '..%5c..', 'A'.repeat(80), '-x', '%ZZ']) {
    for (const [method, url] of [['GET', `/api/kits/${bad}`], ['DELETE', `/api/kits/${bad}`], ['GET', `/api/kits/${id}/assets/${bad}`]]) {
      assert.ok([400, 404].includes((await exact(method, url)).status), `${method} ${url}`);
    }
  }
  assert.equal((await send('GET', `/api/kits/${id}`)).status, 200);
});

test('wrong input gets a short answer without details', async (t) => {
  const { send, create, logged } = await start(t);
  const id = await create();
  const project = await (await send('GET', `/api/kits/${id}`)).json();
  const cases = [
    ['POST', '/api/kits', { json: { name: '', accent: '#0a7a52' } }],
    ['POST', '/api/kits', { json: { name: 'x', accent: 'red' } }],
    ['POST', '/api/kits', { body: '{broken', headers: { 'content-type': 'application/json' } }],
    ['PUT', `/api/kits/${id}`, { json: { kit: { ...project.kit, colors: { ...project.kit.colors, text: 'url(http://x)' } } } }],
    ['PUT', `/api/kits/${id}`, { json: { posts: Array.from({ length: MAX_POSTS + 1 }, (_, i) => ({ ...project.posts[0], id: `p-${i}` })) } }],
    ['POST', `/api/kits/${id}/render`, { json: { post: project.posts[0], format: 'poster' } }],
    ['POST', `/api/kits/${id}/export`, { json: { posts: ['../x'], formats: ['portrait'], type: 'png' } }],
  ];
  for (const [method, url, options] of cases) {
    const response = await send(method, url, options);
    assert.equal(response.status, 400, `${method} ${url}`);
    assert.doesNotMatch(await response.text(), /\/Users|\/home|node_modules|at /);
  }
  assert.equal((await send('POST', '/api/kits', { json: { name: 'x'.repeat(2_000_000) } })).status, 413);
  // A long project is saved whole, but its images do not fit in one ZIP.
  const many = Array.from({ length: 100 }, (_, i) => ({ ...project.posts[0], id: `p-${i}`, caption: 'a'.repeat(2200) }));
  assert.equal((await send('PUT', `/api/kits/${id}`, { json: { posts: many } })).status, 200);
  const refused = await send('POST', `/api/kits/${id}/export`, { json: { posts: many.map((p) => p.id), formats: ['portrait', 'square', 'story', 'facebook'], type: 'png' } });
  assert.deepEqual([refused.status, await refused.json()], [422, { error: 'too-many-images' }]);
  assert.deepEqual(logged, []);
  // Nobody can turn a project into another one, or write over it.
  assert.equal((await send('PUT', `/api/kits/${id}`, { json: { kit: { ...project.kit, id: 'other' } } })).status, 404);
});

test('unexpected errors are logged here and hidden there', async (t) => {
  const { send, logged } = await start(t, { reader: async () => { throw new Error('secret path /Users/me'); } });
  const { job } = await (await send('POST', '/api/read', { json: { url: 'example.com' } })).json();
  await new Promise((r) => { setTimeout(r, 30); });
  assert.deepEqual(await (await send('GET', `/api/read/${job}`)).json(), { status: 'failed', step: 'opening', error: 'internal' });
  assert.equal(logged.length, 1);
});

test('reading a website: one at a time, with progress and clear errors', async (t) => {
  let finish;
  const reader = (url, { onStep }) => new Promise((resolve, reject) => {
    onStep('reading');
    finish = url === 'good.example' ? () => resolve({ kit: makeKit({ id: 'read-1' }), posts: [], assets: {} }) : () => reject(new SiteError('site-blocked'));
  });
  const { send } = await start(t, { reader });
  const begin = async (url) => (await send('POST', '/api/read', { json: { url } })).json();
  const { job } = await begin('good.example');
  assert.deepEqual(await begin('other.example'), { error: 'busy' });
  assert.equal((await (await send('GET', `/api/read/${job}`)).json()).step, 'reading');
  finish();
  await new Promise((r) => { setTimeout(r, 60); });
  assert.deepEqual(await (await send('GET', `/api/read/${job}`)).json(), { status: 'done', step: 'reading', kit: 'read-1' });
  const second = await begin('bad.example');
  finish();
  await new Promise((r) => { setTimeout(r, 30); });
  assert.equal((await (await send('GET', `/api/read/${second.job}`)).json()).error, 'site-blocked');
  assert.equal((await send('GET', '/api/read/unknown')).status, 404);
});

test('edits arriving together are all kept', async (t) => {
  const { send, create, store } = await start(t);
  const id = await create();
  const pictures = await Promise.all(['#844', '#484', '#448'].map((c, i) => picture(`<rect width="100%" height="100%" fill="${c}"/><circle cx="${300 + i * 200}" cy="500" r="200" fill="#ddd"/>`)));
  const answers = await Promise.all(pictures.map((body) => send('POST', `/api/kits/${id}/photos`, { body })));
  assert.deepEqual(answers.map((r) => r.status), [200, 200, 200]);
  const { kit, assets } = await store.read(id);
  assert.equal(kit.photos.length, 3);
  assert.equal(Object.keys(assets).length, 3);
});

test('uploads: photos and logos in, everything else out', async (t) => {
  const { send, create } = await start(t);
  const id = await create();
  assert.equal((await send('POST', `/api/kits/${id}/photos`, { body: 'text' })).status, 422);
  assert.equal((await send('POST', '/api/fonts?name=x.ttf', { body: 'not a font at all' })).status, 422);
  const logo = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect x="20" y="20" width="260" height="60" fill="#111"/></svg>')).png().toBuffer();
  const { kit, assets } = await (await send('POST', `/api/kits/${id}/logo`, { body: logo })).json();
  assert.ok(assets[kit.logo.light] && assets[kit.logo.dark]);
  const image = await send('GET', `/api/kits/${id}/assets/${kit.logo.light}`);
  assert.equal(image.headers.get('content-type'), 'image/png');
});

test('an uploaded font is used and survives a restart', async (t) => {
  const font = await readFile(new URL('../fonts/lora/latin-400.woff2', import.meta.url));
  const { send, create, dataDir } = await start(t);
  const id = await create();
  const { font: saved } = await (await send('POST', '/api/fonts?name=My%20Font.woff2', { body: font })).json();
  assert.equal(saved.family, 'My Font');
  const project = await (await send('GET', `/api/kits/${id}`)).json();
  const kit = { ...project.kit, fonts: { ...project.kit.fonts, heading: saved } };
  const draw = async (request) => Buffer.from(await (await request('POST', `/api/kits/${id}/render`, { json: { kit, post: project.posts[0], format: 'square' } })).arrayBuffer());
  const first = await draw(send);
  const again = createApp({ dataDir, ai: null, fetcher: async () => { throw new Error('offline'); } });
  const server = await listen(again.app, 0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const second = await draw((method, url, { json }) => fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { ...OWN, 'content-type': 'application/json' }, body: JSON.stringify(json) }));
  assert.ok(first.equals(second));
});

test('the ZIP has the right files, sizes, order and captions', async (t) => {
  const { send, create } = await start(t);
  const id = await create('Café Ünïcode / Shop');
  const project = await (await send('GET', `/api/kits/${id}`)).json();
  const posts = project.posts.map((p, i) => (i === 1 ? { ...p, caption: 'Hello #shop' } : p));
  await send('PUT', `/api/kits/${id}`, { json: { posts } });
  const response = await send('POST', `/api/kits/${id}/export`, { json: { posts: posts.slice(0, 3).map((p) => p.id), formats: ['square', 'facebook'], type: 'jpg' } });
  assert.match(response.headers.get('content-disposition'), /filename="[a-z0-9-]+-posts\.zip"/);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  assert.deepEqual(Object.keys(files).sort(), ['captions.txt', 'facebook/01-statement.jpg', 'facebook/02-statement.jpg', 'facebook/03-offer.jpg', 'square/01-statement.jpg', 'square/02-statement.jpg', 'square/03-offer.jpg']);
  const size = await sharp(files['facebook/01-statement.jpg']).metadata();
  assert.deepEqual([size.width, size.height, size.format], [1200, 630, 'jpeg']);
  assert.match(Buffer.from(files['captions.txt']).toString(), /^02\nHello #shop/);
});

test('the start-up check deletes only images that nobody uses', async (t) => {
  const { send, create, store, dataDir } = await start(t);
  const id = await create();
  const [a, b] = await Promise.all(['#a44', '#4a4'].map((c) => picture(`<rect width="100%" height="100%" fill="${c}"/>`)));
  await send('POST', `/api/kits/${id}/photos`, { body: a });
  const { kit } = await (await send('POST', `/api/kits/${id}/photos`, { body: b })).json();
  await send('PUT', `/api/kits/${id}`, { json: { kit: { ...kit, photos: [kit.photos[0]] } } });
  assert.equal((await readdir(path.join(dataDir, 'kits', id, 'assets'))).length, 2);
  await store.tidy();
  assert.deepEqual(await readdir(path.join(dataDir, 'kits', id, 'assets')), [`${kit.photos[0]}.jpg`]);
});

test('a brand can be deleted, and only that one', async (t) => {
  const { send, create, store } = await start(t);
  const [one, two] = [await create('One'), await create('Two')];
  assert.equal((await send('DELETE', `/api/kits/${one}`)).status, 200);
  assert.deepEqual((await store.list()).map((k) => k.id), [two]);
  assert.equal((await send('DELETE', `/api/kits/${one}`)).status, 404);
});

test('the same photo twice is kept once', async (t) => {
  const { send, create } = await start(t);
  const id = await create();
  const body = await picture('<rect width="100%" height="100%" fill="#a44"/><circle cx="500" cy="500" r="200" fill="#eee"/>');
  await send('POST', `/api/kits/${id}/photos`, { body });
  const { kit } = await (await send('POST', `/api/kits/${id}/photos`, { body })).json();
  assert.equal(kit.photos.length, 1);
});

test('writing with AI goes through the app and is saved', async (t) => {
  const aiFetcher = async () => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ posts: [{ id: 'post-1', title: 'Fresh words' }] }) }] }));
  const { send, create } = await start(t, { ai: readAiConfig({ ANTHROPIC_API_KEY: 'secret-key' }), aiFetcher });
  const state = await (await send('GET', '/api/state')).text();
  assert.equal(state.includes('secret-key'), false, 'the key stays on the server');
  const id = await create();
  const project = await (await send('GET', `/api/kits/${id}`)).json();
  const { posts } = await (await send('POST', `/api/kits/${id}/write`, { json: { posts: [project.posts[0].id], brief: 'x' } })).json();
  assert.equal(posts[0].text.title, 'Fresh words');
});

test('a port in use is an error, not a silent success', async (t) => {
  const { app, port } = await start(t);
  await assert.rejects(listen(app, port), (error) => error.code === 'EADDRINUSE');
});

test('images that do not fit are named after an export', async (t) => {
  const { send, create } = await start(t);
  const id = await create();
  const { posts } = await (await send('GET', `/api/kits/${id}`)).json();
  const long = { ...posts[0], text: { ...posts[0].text, title: 'wonderful '.repeat(23).trim(), body: 'explanation '.repeat(40).trim() } };
  await send('PUT', `/api/kits/${id}`, { json: { posts: [posts[1], long] } });
  const response = await send('POST', `/api/kits/${id}/export`, { json: { posts: [posts[1].id, long.id], formats: ['facebook'], type: 'jpg' } });
  const problems = JSON.parse(decodeURIComponent(response.headers.get('x-problems')));
  assert.ok(problems.length && problems.every((p) => p.number === 2 && p.format === 'facebook'));
});

test('another website cannot use up the requests of the app', async (t) => {
  const { port } = await start(t);
  const from = (site) => raw(port, { headers: { host: `127.0.0.1:${port}`, 'sec-fetch-site': site } });
  for (let i = 0; i < 1600; i += 100) {
    const answers = await Promise.all(Array.from({ length: 100 }, () => from('cross-site')));
    assert.ok(answers.every(({ status }) => status === 403));
  }
  assert.equal((await from('same-site')).status, 403);
  assert.equal((await from('same-origin')).status, 200);
});

test('a brand with the most photos still accepts a new one, and drops the oldest', async (t) => {
  const { send, create, store } = await start(t);
  const id = await create();
  const ids = Array.from({ length: MAX_KIT_PHOTOS }, (_, i) => String(i).padStart(24, 'a'));
  await store.update(id, (project) => ({ ...project, kit: { ...project.kit, photos: ids } }));
  const { kit } = await (await send('POST', `/api/kits/${id}/photos`, { body: await picture() })).json();
  assert.equal(kit.photos.length, MAX_KIT_PHOTOS);
  assert.ok(!ids.includes(kit.photos[0]));
  assert.deepEqual(kit.photos.slice(1), ids.slice(0, -1));
});

test('projects are kept next to the code, or in the home folder when npx started the app', () => {
  const home = path.resolve('home');
  const inside = path.join(home, '.npm', '_npx', '1a2b', 'node_modules', 'instagram-facebook-post-generator', 'server', 'app.js');
  assert.equal(defaultDataDir({ env: {}, code: inside, home }), path.join(home, 'instagram-facebook-post-generator'));
  assert.equal(defaultDataDir({ env: {}, code: path.join(home, 'projects', 'server', 'app.js'), home }), path.resolve('data'));
  assert.equal(defaultDataDir({ env: { IFPG_DATA: 'elsewhere' }, code: inside, home }), path.resolve('elsewhere'));
});

test('a file held by another program for a moment is replaced anyway, other errors are not hidden', async () => {
  const failing = (code, times) => {
    let calls = 0;
    return { calls: () => calls, move: async () => { calls += 1; if (calls <= times) throw Object.assign(new Error(code), { code }); } };
  };
  const busy = failing('EPERM', 2);
  await replaceFile('a', 'b', { move: busy.move, wait: 1 });
  assert.equal(busy.calls(), 3);
  await assert.rejects(replaceFile('a', 'b', { move: failing('EBUSY', 99).move, wait: 1 }), { code: 'EBUSY' });
  const missing = failing('ENOENT', 99);
  await assert.rejects(replaceFile('a', 'b', { move: missing.move, wait: 1 }), { code: 'ENOENT' });
  assert.equal(missing.calls(), 1);
});
