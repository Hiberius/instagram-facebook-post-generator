import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { nearestWeight } from '../engine/fonts.js';
import { bundledFonts, createFontStore } from '../server/fonts.js';
import { fontShape } from '../server/site/font-shape.js';
import { matchFont } from '../server/site/match-fonts.js';
import { offlineFonts, temporaryFolder } from './helpers.js';

const fonts = offlineFonts();
const shapeOf = async (id, weight) => {
  const { css } = await fonts.use({ id, weight });
  return fontShape(createCanvas(220, 160).getContext('2d'), css, weight);
};

test('an unknown font is replaced by the most similar one, also when several are matched together', async () => {
  const wanted = [['playfair-display', 700], ['jetbrains-mono', 400], ['jost', 400], ['roboto-slab', 700], ['archivo', 800]];
  const shapes = await Promise.all(wanted.map(([id, weight]) => shapeOf(id, weight)));
  // Together, and as the first thing in this process: the list of shapes must be complete for all of them.
  const found = await Promise.all(shapes.map((shape, i) => matchFont({ family: `Secret Font ${i}`, weight: wanted[i][1], shape, generic: 'sans-serif' }, fonts)));
  assert.deepEqual(found.map((f) => [f.font.id, f.exact]), wanted.map(([id]) => [id, false]));
});

test('free fonts are used as they are, paid ones become their known relative', async () => {
  const pick = async (family, weight = 400) => (await matchFont({ family, weight, shape: null, generic: 'serif' }, fonts)).font;
  assert.equal((await pick('Lora')).id, 'lora');
  assert.equal((await pick('Helvetica Neue')).id, 'inter');
  assert.equal((await pick('Didot')).id, 'bodoni-moda');
  // Offline and without a shape to compare, the generic family still gives an answer.
  assert.equal((await pick('Georgia')).id, 'source-serif-4');
  assert.equal((await pick('')).id, 'source-serif-4');
});

test('every bundled font has its files, its weights and an open license', async () => {
  for (const font of bundledFonts) {
    assert.match(font.license, /^(OFL|Apache|UFL)/, font.id);
    for (const weight of font.weights) assert.ok((await fonts.use({ id: font.id, weight })).css, `${font.id} ${weight}`);
  }
  assert.equal(nearestWeight([400, 700], 600), 700);
});

test('open fonts are downloaded once, from two known addresses, and paid ones are refused', async (t) => {
  const dataDir = await temporaryFolder(t);
  const file = await readFile(new URL('../fonts/lora/latin-400.woff2', import.meta.url));
  const calls = [];
  const answer = (license) => ({ id: 'some-font', family: 'Some Font', category: 'serif', license, weights: [400, 700], subsets: ['latin'], variants: { 400: { normal: { latin: { url: { woff2: 'https://cdn.jsdelivr.net/x.woff2' } } } }, 700: { normal: { latin: { url: { woff2: 'https://cdn.jsdelivr.net/y.woff2' } } } } } });
  const make = (license, body = file) => createFontStore({ dataDir, fetcher: async (url, { hosts }) => {
    calls.push(url);
    assert.deepEqual(hosts, ['api.fontsource.org', 'cdn.jsdelivr.net']);
    return url.endsWith('.woff2') ? { status: 200, body } : { status: 200, body: Buffer.from(JSON.stringify(answer(license))) };
  } });
  assert.equal(await make('Commercial').fetchOpenFont('some-font', [400]), null);
  await assert.rejects(make('OFL-1.1', Buffer.from('<html>not a font')).fetchOpenFont('some-font', [400]), /font-unreadable/);
  assert.equal(await make('OFL-1.1').fetchOpenFont('../../etc', [400]), null);
  const first = make('OFL-1.1');
  assert.ok((await first.use({ id: 'some-font', weight: 700 })).css);
  const count = calls.length;
  assert.ok((await make('OFL-1.1').use({ id: 'some-font', weight: 700 })).css);
  assert.equal(calls.length, count, 'the second time it comes from the disk');
});

test('without network, search still finds the bundled fonts', async () => {
  const found = await fonts.search('inter');
  assert.equal(found[0].id, 'inter');
  assert.deepEqual(await fonts.search('zzzz'), []);
  await assert.rejects(fonts.use({ id: 'never-heard-of-it', weight: 400 }), /font-unknown/);
});

test('a moment offline is not forever, and weights asked together are all kept', async (t) => {
  const dataDir = await temporaryFolder(t);
  const file = await readFile(new URL('../fonts/lora/latin-400.woff2', import.meta.url));
  let online = false;
  const url = (w) => ({ normal: { latin: { url: { woff2: `https://cdn.jsdelivr.net/${w}.woff2` } } } });
  const font = { id: 'team-font', family: 'Team Font', category: 'serif', license: 'OFL-1.1', weights: [400, 700], subsets: ['latin'], variants: { 400: url(400), 700: url(700) } };
  const store = createFontStore({ dataDir, fetcher: async (address) => {
    if (!online) throw new Error('offline');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    return address.endsWith('.woff2') ? { status: 200, body: file } : { status: 200, body: Buffer.from(JSON.stringify(font)) };
  } });
  const kit = { heading: { id: 'team-font', weight: 700 }, body: { id: 'team-font', weight: 400 } };
  const first = await store.forKit(kit);
  assert.deepEqual([first.temporary, first.heading.family], [true, 'Inter']);
  online = true;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  const second = await store.forKit(kit);
  assert.deepEqual([second.temporary, second.heading.family, second.heading.weight, second.body.weight], [false, 'Team Font', 700, 400]);
  assert.deepEqual(JSON.parse(await readFile(`${dataDir}/fonts/team-font/font.json`, 'utf8')).weights, [400, 700]);
});
