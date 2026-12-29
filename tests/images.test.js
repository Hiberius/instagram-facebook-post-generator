import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import sharp from 'sharp';
import { importLogo, importPhoto, pixelsOf, recolorLogo } from '../server/images.js';
import { colorsFromAccent, colorsFromPixels } from '../server/site/interpret-colors.js';
import { looksLikePhoto } from '../server/site/pictures.js';
import { distance } from '../engine/color.js';
import { picture } from './helpers.js';

const demo = (name) => readFile(new URL(`../demo/morrow-clay/${name}.jpg`, import.meta.url));

test('position, camera and author data never reach the saved file', async () => {
  const input = await sharp(await picture('<rect width="100%" height="100%" fill="#456"/>')).withExif({ IFD0: { Artist: 'Someone Private' }, IFD3: { GPSLatitudeRef: 'N' } }).jpeg().toBuffer();
  assert.ok(input.includes('Someone Private'));
  const { data } = await importPhoto(input);
  assert.equal(data.includes('Someone Private'), false);
  assert.equal((await sharp(data).metadata()).exif, undefined);
});

test('SVG, broken and disguised files are refused', async () => {
  for (const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), Buffer.from('not an image'), Buffer.alloc(0), Buffer.from('%PDF-1.7')]) {
    await assert.rejects(importPhoto(bad), /image-(unreadable|too-large)/);
    await assert.rejects(importLogo(bad), /image-(unreadable|too-large)/);
  }
});

test('an image that would expand to a huge size is refused', async () => {
  const bomb = await sharp({ create: { width: 12_000, height: 12_000, channels: 3, background: '#fff' }, limitInputPixels: false }).png().toBuffer();
  assert.ok(bomb.length < 2_000_000);
  await assert.rejects(importPhoto(bomb));
});

test('the point of interest is found on people and products alike, whatever the file size', async () => {
  const stripes = '<defs><pattern id="p" width="120" height="120" patternUnits="userSpaceOnUse"><rect width="60" height="120" fill="#777"/></pattern></defs><rect width="100%" height="100%" fill="#8a8f92"/><rect width="100%" height="100%" fill="url(#p)"/>';
  for (const [w, h] of [[1200, 1800], [2600, 1700], [700, 1000]]) {
    const { focus } = await importPhoto(await picture(`${stripes}<circle cx="${w * 0.7}" cy="${h * 0.72}" r="${w * 0.07}" fill="#d9876a"/>`, w, h));
    assert.ok(Math.abs(focus.x - 0.7) < 0.12 && Math.abs(focus.y - 0.72) < 0.12, `${w}x${h} ${JSON.stringify(focus)}`);
  }
  const cup = await importPhoto(await demo('cobalt-cup'));
  assert.ok(Math.abs(cup.focus.x - 0.5) < 0.08 && cup.focus.y > 0.35 && cup.focus.y < 0.6, JSON.stringify(cup.focus));
});

test('photographs are told apart from drawings and screenshots', async () => {
  for (const name of ['cobalt-cup', 'stacked-bowls', 'three-bottles', 'vase-and-bowl']) assert.equal(await looksLikePhoto(await demo(name)), true, name);
  const flat = await picture('<rect width="100%" height="100%" fill="#fff"/><rect x="100" y="100" width="600" height="80" fill="#36f"/><text x="100" y="400" font-size="90">Dashboard</text>');
  assert.equal(await looksLikePhoto(flat), false);
});

test('a colored gradient is not a photograph, not even a soft or noisy one', async () => {
  const stops = '<stop offset="0" stop-color="#b48bff"/><stop offset=".4" stop-color="#ff8a5c"/><stop offset="1" stop-color="#ffb400"/>';
  const gradient = await picture(`<defs><linearGradient id="g" x2="1" y2="1">${stops}</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`, 1600, 900);
  const noise = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#000', noise: { type: 'gaussian', mean: 128, sigma: 6 } } }).png().toBuffer();
  const grainy = await sharp(gradient).composite([{ input: noise, blend: 'soft-light' }]).jpeg({ quality: 92 }).toBuffer();
  assert.equal(await looksLikePhoto(gradient), false);
  assert.equal(await looksLikePhoto(grainy), false);
});

test('a logo on white loses its background and can be recolored', async () => {
  const input = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#fff"/><circle cx="200" cy="100" r="60" fill="#123456"/></svg>')).png().toBuffer();
  const logo = await importLogo(input);
  assert.ok(Math.abs(logo.width - 120) <= 4 && Math.abs(logo.height - 120) <= 4, 'empty borders are trimmed');
  const { data, info } = await sharp(logo.data).raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0, 'the corner is transparent');
  const white = await sharp((await recolorLogo(logo.data, [255, 255, 255])).data).raw().toBuffer();
  const center = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
  assert.deepEqual([...white.subarray(center, center + 4)], [255, 255, 255, 255]);
});

test('a screenshot gives a usable palette', async () => {
  const shot = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#f7f4ec"/><rect x="60" y="60" width="700" height="40" fill="#1a1a1a"/><rect x="60" y="300" width="260" height="70" fill="#d6336c"/></svg>')).png().toBuffer();
  const colors = colorsFromPixels(await pixelsOf(shot));
  assert.ok(distance(colors.background, '#f7f4ec') < 0.05, colors.background);
  assert.ok(distance(colors.accent, '#d6336c') < 0.08, colors.accent);
});

test('one color is enough to start', () => {
  const colors = colorsFromAccent('#0a7a52');
  assert.equal(colors.accent, '#0a7a52');
  assert.equal(new Set(Object.values(colors)).size >= 4, true);
});

test('a file damaged halfway is explained, not a crash', async () => {
  const whole = await picture('<rect width="100%" height="100%" fill="#456"/><circle cx="500" cy="500" r="300" fill="#eb8"/>');
  for (const work of [importPhoto, importLogo, pixelsOf]) await assert.rejects(work(whole.subarray(0, whole.length / 2)), /image-unreadable/);
});

test('a screenshot lying on a photo is still a screenshot', async () => {
  const base = await sharp(await demo('vase-and-bowl')).blur(20).toBuffer();
  const lines = Array.from({ length: 40 }, (_, i) => `<text x="40" y="${60 + i * 24}" font-family="sans-serif" font-size="17">Weekly report, open tasks and messages of the whole team, line ${i}</text>`).join('');
  const { width, height } = await sharp(base).metadata();
  const panel = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * 0.7)}" height="${Math.round(height * 0.8)}"><rect width="100%" height="100%" fill="#fff"/>${lines}</svg>`);
  assert.equal(await looksLikePhoto(await sharp(base).composite([{ input: panel }]).jpeg({ quality: 92 }).toBuffer()), false);
});

test('in a busy photo the point of interest is the person, wherever they stand', async () => {
  const boxes = Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 173) % 1600}" y="${(i * 97) % 900}" width="70" height="50" fill="hsl(${200 + (i % 5) * 12} 25% ${35 + (i % 6) * 8}%)"/>`).join('');
  for (const x of [500, 1050]) {
    const scene = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#7d8b99"/>${boxes}<rect x="${x - 190}" y="520" width="380" height="380" fill="#22303c"/><ellipse cx="${x}" cy="360" rx="110" ry="150" fill="#d29b7c"/><circle cx="${x - 40}" cy="330" r="12" fill="#2b1a14"/><circle cx="${x + 40}" cy="330" r="12" fill="#2b1a14"/></svg>`);
    const { focus } = await importPhoto(await sharp(scene).jpeg({ quality: 90 }).toBuffer());
    assert.ok(Math.abs(focus.x * 1600 - x) < 110 && Math.abs(focus.y * 900 - 360) < 150, `${x}: ${JSON.stringify(focus)}`);
  }
});

test('only photo formats are opened, whatever the file is called', async () => {
  for (const bytes of ['<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="900" height="900"/></svg>', '%PDF-1.7 ', 'II*\\0 tiff', 'GIF', '']) {
    await assert.rejects(importPhoto(Buffer.from(bytes)), /image-(unreadable|too-large)/, bytes.slice(0, 5));
  }
});
