// The page that goes online, built and opened as it will be there: from a folder, with no server behind it.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { temporaryFolder } from '../helpers.js';
import { launch } from './helpers.js';

const PHOTOS = ['cobalt-cup', 'stacked-bowls', 'three-bottles', 'vase-and-bowl'].map((name) => fileURLToPath(new URL(`../../demo/morrow-clay/${name}.jpg`, import.meta.url)));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };

async function online(t) {
  const folder = await temporaryFolder(t);
  await build({ configFile: fileURLToPath(new URL('../../live/vite.config.js', import.meta.url)), logLevel: 'error', build: { outDir: folder, emptyOutDir: true } });
  const server = http.createServer(async (request, response) => {
    const name = path.join(folder, decodeURIComponent(new URL(request.url, 'http://x').pathname).replace('/generator/', '/'));
    try {
      const file = (await stat(name)).isDirectory() ? path.join(name, 'index.html') : name;
      response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const browser = await launch();
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  page.setDefaultTimeout(10_000);
  const problems = [];
  const base = `http://localhost:${server.address().port}/generator/`;
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(base) && problems.push(`asks ${r.url()}`));
  return { page, base, problems };
}

test('visitors make their own posts from a screenshot and their photos, and nothing leaves the page', { timeout: 60_000 }, async (t) => {
  const { page, base, problems } = await online(t);
  await page.goto(base);
  const screenshot = await page.screenshot();
  await page.getByLabel('Name of your business').fill('Corner Bakery');
  await page.getByLabel('A screenshot of your website').setInputFiles({ name: 'site.png', mimeType: 'image/png', buffer: screenshot });
  assert.ok(await page.getByLabel('No website? Pick your color').isDisabled());
  await page.getByLabel('Your photos').setInputFiles(PHOTOS);
  await page.getByRole('button', { name: 'Make the posts' }).click();
  await page.locator('.grid .tile img').nth(8).waitFor();
  assert.equal(await page.locator('.studio h1').innerText(), 'Corner Bakery');
  await page.getByRole('button', { name: '9 more posts' }).first().click();
  await page.locator('.grid .tile').nth(17).locator('img').waitFor();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await page.getByRole('radio', { name: 'All 18' }).check();
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  assert.equal((await download).suggestedFilename(), 'corner-bakery-posts.zip');
  assert.deepEqual(problems, []);
});

test('a file that is not a picture is explained, and an example opens from its page', { timeout: 60_000 }, async (t) => {
  const { page, base, problems } = await online(t);
  await page.goto(base);
  await page.getByLabel('Name of your business').fill('Corner Bakery');
  await page.getByLabel('Your photos').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await page.getByRole('button', { name: 'Make the posts' }).click();
  await page.getByText('could not be opened').waitFor();
  await page.goto(`${base}instagram-posts-for-a-gelato-shop/`);
  assert.equal(await page.locator('.posts img').count(), 9);
  await page.getByRole('link', { name: 'Change these posts' }).click();
  await page.locator('.grid .tile img').nth(8).waitFor();
  assert.deepEqual(problems, []);
});

test('a photo and a font that do not arrive the first time are asked again', { timeout: 60_000 }, async (t) => {
  const { page, base } = await online(t);
  const lost = new Set();
  await page.route(/\.(jpg|woff2)$/, (route) => {
    const url = route.request().url();
    if (lost.has(url)) return route.continue();
    lost.add(url);
    return route.abort('connectionreset');
  });
  await page.goto(`${base}#/brand/ottomarzo`);
  await page.locator('.grid .tile img').nth(8).waitFor();
  assert.ok(lost.size > 3);
  assert.equal(await page.locator('.post-image.is-failed').count(), 0);
});
