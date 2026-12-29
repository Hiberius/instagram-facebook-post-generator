import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, ensureContrast, hexToOklch, isDark, normalizeHex, oklchToHex, readableOn } from '../engine/color.js';
import { FORMATS } from '../engine/formats.js';
import { coverCrop } from '../engine/scene.js';
import { LAYOUTS, THEMES } from '../engine/schema.js';
import { fitText, parseWords, plainText, wrapBalanced } from '../engine/text.js';
import { buildThemes } from '../engine/themes.js';
import { errorsIn, makeKit, makePost, makeRender, photoAsset } from './helpers.js';

const render = makeRender();
const random = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const randomHex = (next) => `#${Math.floor(next() * 0xffffff).toString(16).padStart(6, '0')}`;

test('contrast follows the WCAG formula', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
  assert.equal(contrast('#123456', '#123456'), 1);
});

test('colors survive the trip through OKLCH', () => {
  for (const hex of ['#000000', '#ffffff', '#c2410c', '#1f3fb4', '#0a7a52', '#ffdf1c']) assert.equal(oklchToHex(hexToOklch(hex)), hex);
});

test('hex values are accepted in the forms people type', () => {
  assert.equal(normalizeHex('#ABC'), '#aabbcc');
  assert.equal(normalizeHex('not a color'), null);
});

test('every theme is readable for any brand palette', () => {
  const next = random(7);
  for (let i = 0; i < 400; i += 1) {
    const colors = Object.fromEntries(['background', 'surface', 'text', 'accent', 'contrast'].map((role) => [role, randomHex(next)]));
    for (const [name, theme] of Object.entries(buildThemes(colors))) {
      const where = `${name} ${JSON.stringify(colors)}`;
      assert.ok(contrast(theme.text, theme.background) >= 4.4, `text ${where}`);
      assert.ok(contrast(theme.muted, theme.background) >= 4.4, `muted ${where}`);
      assert.ok(contrast(theme.emphasis, theme.background) >= 3, `emphasis ${where}`);
      assert.ok(contrast(theme.onButton, theme.button) >= 4.4, `button ${where}`);
    }
  }
});

test('ensureContrast changes a color only when needed', () => {
  assert.equal(ensureContrast('#000000', '#ffffff', 4.5), '#000000');
  assert.ok(contrast(ensureContrast('#ffdf1c', '#ffffff', 4.5), '#ffffff') >= 4.5);
  assert.ok(isDark(readableOn('#ffdf1c', ['#151515'])));
});

test('words between asterisks are colored, stray asterisks are not', () => {
  assert.deepEqual(parseWords('plain *two words* end').map((w) => w.accent ?? false), [false, true, true, false]);
  assert.equal(plainText('a *b* c'), 'a b c');
});

test('lines never exceed the width and keep every word', () => {
  const text = 'one two three four five six seven eight nine ten';
  const lines = wrapBalanced(text, 120, (line) => line.length * 10).map((groups) => groups.map((g) => g.parts.map((p) => p.text).join('')).join(' '));
  assert.ok(lines.every((line) => line.length * 10 <= 120), lines.join(' / '));
  assert.equal(lines.join(' '), text);
});

const setLines = (text, maxWidth) => wrapBalanced(text, maxWidth, (line) => line.length * 10).map((groups) => groups.map((g) => g.parts.map((p) => p.text).join('')).join(' '));

test('lines are similar in length, with no word left alone on top', () => {
  assert.deepEqual(setLines('Three weeks from clay to table', 130), ['Three weeks', 'from clay', 'to table']);
  assert.deepEqual(setLines('one\ntwo three four five', 90), ['one', 'two three', 'four five']);
  assert.deepEqual(setLines('unbreakableword no', 60), ['unbreakableword', 'no']);
  assert.deepEqual(setLines('', 100), []);
});

test('on a photo, a title gives up some size to cover fewer lines', () => {
  const measure = (font, size, tracking, value) => ({ width: value.length * size * 0.5, ascent: size * 0.7, bottom: 0, left: 0, cap: size * 0.7, descent: size * 0.2 });
  const fit = (compact) => fitText({ text: 'Three weeks from clay to table', font: {}, measure, maxWidth: 600, maxHeight: 900, maxSize: 100, minSize: 40, compact });
  assert.equal(fit(1).lines.length, 3);
  const compact = fit(0.7);
  assert.deepEqual(compact.lines.map((line) => line.text), ['Three weeks from', 'clay to table']);
  assert.ok(compact.size >= fit(1).size * 0.7 && !compact.overflow);
  assert.equal(fit(0.95).lines.length, 3, 'the size may not drop below the limit');
});

test('text that cannot fit is reported instead of cut', () => {
  const measure = (font, size, tracking, value) => ({ width: value.length * size * 0.5, ascent: size * 0.7, bottom: 0, left: 0, cap: size * 0.7 });
  const fit = fitText({ text: 'word '.repeat(200), font: {}, measure, maxWidth: 300, maxHeight: 100, maxSize: 80, minSize: 40, lineHeight: 1.1 });
  assert.equal(fit.overflow, true);
});

test('photos are cropped, never stretched, and stay inside the image', () => {
  const next = random(3);
  for (let i = 0; i < 500; i += 1) {
    const image = { width: 300 + next() * 4000, height: 300 + next() * 4000 };
    const target = { w: 100 + next() * 1900, h: 100 + next() * 1900 };
    const crop = coverCrop(image, target, { x: next(), y: next(), zoom: 1 + next() * 2 });
    assert.ok(Math.abs(crop.w / crop.h - target.w / target.h) < 1e-6);
    assert.ok(crop.x >= -1e-6 && crop.y >= -1e-6 && crop.x + crop.w <= image.width + 1e-6 && crop.y + crop.h <= image.height + 1e-6);
  }
});

const TEXTS = {
  short: { eyebrow: 'News', title: 'Open *today*', body: 'Come in.', cta: 'Book', author: 'Ada', items: ['One', 'Two', 'Three'].map((title) => ({ title, detail: 'Short.' })) },
  normal: { eyebrow: 'Good to know', title: 'Three weeks from clay to *your table*', body: 'Each piece is shaped on the wheel, dried slowly and fired twice before it leaves.', cta: 'Discover more', author: 'Ada Lovelace, London', items: ['Thrown by hand', 'Glazed in our colors', 'Fired twice', 'Packed in paper'].map((title) => ({ title, detail: 'Each piece is shaped on the wheel, one at a time.' })) },
  german: { eyebrow: 'Hinweis', title: 'Geschwindigkeitsbegrenzung und Donaudampfschifffahrt', body: 'Rechtsschutzversicherungsgesellschaften erklären es.', cta: 'Mehr erfahren', author: 'Ä. Ößmann', items: ['Verantwortungsbewusst', 'Selbstverständlich'].map((title) => ({ title, detail: 'Überraschend einfach.' })) },
};

test('every design works in every size, with short, normal and very long words', async () => {
  const photo = await photoAsset('<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#345"/><stop offset="1" stop-color="#a86"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="600" cy="600" r="300" fill="#d97"/>');
  const jobs = [];
  for (const [i, layout] of LAYOUTS.entries()) {
    for (const format of Object.keys(FORMATS)) {
      for (const [kind, text] of Object.entries(TEXTS)) {
        for (const align of ['left', 'center']) jobs.push({ layout, format, kind, text, align, theme: THEMES[i % 4] });
      }
    }
  }
  for (const job of jobs) {
    const kit = makeKit();
    const post = makePost({ layout: job.layout, theme: job.theme, align: job.align, text: job.text, photo: { asset: photo.id } });
    const { issues, scene } = await render({ kit, assets: { [photo.id]: photo }, post, format: job.format, type: 'webp', width: 160 });
    assert.deepEqual(errorsIn(issues), [], `${job.layout} ${job.format} ${job.kind} ${job.align}`);
    const { box } = scene;
    for (const node of scene.nodes.filter((n) => n.type === 'text')) for (const line of node.lines) assert.ok(line.x + line.width <= box.x + box.w + 8 || job.layout === 'split', 'line inside the safe area');
  }
});

test('problems are reported with a name the interface can explain', async () => {
  const kit = makeKit();
  const check = async (patch) => (await render({ kit, assets: {}, post: makePost(patch), format: 'facebook', width: 160, type: 'webp' })).issues.map((x) => x.code);
  assert.ok((await check({ layout: 'photo', text: { title: 'Hi' } })).includes('photo-missing'));
  assert.ok((await check({ layout: 'list', text: { title: 'Hi' } })).includes('list-empty'));
  assert.ok((await check({ text: { title: 'wonderful '.repeat(24), body: 'explanation '.repeat(40) } })).includes('text-too-long'));
  assert.ok((await check({ text: { title: 'Hi' }, placeholder: true })).includes('placeholder'));
});

test('a light, calm photo gets dark text and no veil', async () => {
  const photo = await photoAsset('<rect width="100%" height="100%" fill="#dfe3dc"/><circle cx="600" cy="420" r="220" fill="#1f3fb4"/>');
  const { scene } = await render({ kit: makeKit(), assets: { [photo.id]: photo }, post: makePost({ layout: 'photo', text: { title: 'Light' }, photo: { asset: photo.id } }), format: 'portrait' });
  assert.equal(scene.nodes.some((n) => n.type === 'scrim'), false);
  assert.ok(isDark(scene.nodes.find((n) => n.role === 'title').color));
});

test('a dark, calm photo keeps white text and no veil; a busy one is darkened enough', async () => {
  const shoot = async (svg) => {
    const photo = await photoAsset(svg);
    return (await render({ kit: makeKit(), assets: { [photo.id]: photo }, post: makePost({ layout: 'photo', text: { title: 'Read me well' }, photo: { asset: photo.id } }), format: 'portrait' })).scene.nodes.find((n) => n.type === 'scrim');
  };
  assert.equal((await shoot('<rect width="100%" height="100%" fill="#12206a"/>')).strength, 0);
  const busy = Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 173) % 1200}" y="${i * 25}" width="160" height="25" fill="${i % 2 ? '#fff' : '#333'}"/>`).join('');
  assert.ok((await shoot(`<rect width="100%" height="100%" fill="#999"/>${busy}`)).strength >= 0.3);
});

test('the same post always gives the same file', async () => {
  const job = { kit: makeKit(), assets: {}, post: makePost({ text: { title: 'Same' } }), format: 'square', type: 'png' };
  const [a, b] = [await render(job), await render(job)];
  assert.ok(a.data.equals(b.data));
});

test('the preview and the finished file choose the same text and the same veil', async () => {
  // Fine stripes blur into a calm gray when the picture is small: at full size they are a busy photo.
  const stripes = Array.from({ length: 300 }, (_, i) => `<rect y="${i * 5}" width="1200" height="2" fill="#6f7a70"/>`).join('');
  const photo = await photoAsset(`<rect width="100%" height="100%" fill="#e9e4d8"/>${stripes}`);
  const post = makePost({ layout: 'photo', text: { title: 'Same choice' }, photo: { asset: photo.id } });
  const looks = await Promise.all([240, 480, 900, undefined].map(async (width) => {
    const { scene } = await render({ kit: makeKit(), assets: { [photo.id]: photo }, post, format: 'portrait', type: 'webp', width });
    const veil = scene.nodes.find((node) => node.type === 'scrim');
    return [scene.nodes.find((node) => node.type === 'text').color, veil?.color, veil?.strength];
  }));
  for (const look of looks) assert.deepEqual(look, looks[0]);
});
