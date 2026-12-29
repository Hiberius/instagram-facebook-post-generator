// What goes online with the live page: pages for each trade, the invented websites, the sitemap.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { ADDRESS, EXAMPLES, writeExamples } from '../live/examples.js';
import { temporaryFolder } from './helpers.js';

const local = (html) => [...html.matchAll(/(?:href|src)="(\.[^"#]*)|url\(['"]?(\.[^'")]+)/g)].map(([, link, file]) => link ?? file);

test('every page of an example has its own words, and its links and fonts exist', async (t) => {
  const out = await temporaryFolder(t);
  await writeExamples(out);
  const pages = await Promise.all(EXAMPLES.map(async ({ slug, brand }) => ({
    brand, folder: path.join(out, slug), html: await readFile(path.join(out, slug, 'index.html'), 'utf8'), site: await readFile(path.join(out, 'sites', brand, 'index.html'), 'utf8'),
  })));
  for (const part of [/<title>(.+)<\/title>/, /name="description" content="(.+)"/, /<h1>(.+)<\/h1>/]) assert.equal(new Set(pages.map(({ html }) => html.match(part)[1])).size, EXAMPLES.length);
  for (const { brand, folder, html, site } of pages) {
    assert.ok(html.match(/<title>(.+)<\/title>/)[1].length <= 60, brand);
    assert.match(site, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(site, /(href|src)="\/|url\('\//, 'an address that works only at the root of a domain');
    // The pictures of the posts and the home page belong to the rest of the build.
    const here = local(html).filter((link) => link.startsWith('../sites/'));
    const there = local(site).filter((link) => link.startsWith('../fonts/'));
    assert.ok(here.length && there.length);
    await Promise.all([...here.map((link) => access(path.join(folder, link))), ...there.map((link) => access(path.join(out, 'sites', brand, link)))]);
  }
  const sitemap = await readFile(path.join(out, 'sitemap.xml'), 'utf8');
  for (const { slug } of EXAMPLES) assert.ok(sitemap.includes(`<loc>${ADDRESS}${slug}/</loc>`));
});
