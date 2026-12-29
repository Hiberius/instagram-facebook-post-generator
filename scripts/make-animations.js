// Records the real app at work with the invented brands and saves short animations for the README and the live page.
// Usage: node scripts/make-animations.js [paste,more,restyle,carousel,sizes,reorder]
import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { DEMO_BRANDS, serveDemo } from '../demo/serve.js';
import { createApp, listen } from '../server/app.js';
import { createGuard, isPublicAddress } from '../server/net.js';
import { readSite } from '../server/site/reader.js';

const OUT = fileURLToPath(new URL('../docs/images/', import.meta.url));
const SIZE = { width: 1200, height: 760 };
const SCALE = 2;
const guard = createGuard({ isAllowed: (address) => address === '127.0.0.1' || isPublicAddress(address) });
const addressOf = (brand) => `${brand.replaceAll('-', '')}.example`;

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'ifpg-films-'));
const demos = Object.fromEntries(await Promise.all(DEMO_BRANDS.map(async (brand) => [addressOf(brand), await serveDemo({ brand })])));
/** The app refuses addresses of this computer, so the made-up address is answered here. */
const read = async (address, options) => {
  const result = await readSite(demos[address].url, { ...options, guard, anyPort: true });
  return { ...result, kit: { ...result.kit, website: `https://${address}` } };
};
const { app, store, fonts } = createApp({ dataDir, ai: null, reader: (address, options) => read(address, { ...options, fonts }) });
const server = await listen(app, 0);
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));

const ARROW = '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 24 24"><path d="M5 2.5 19.5 14l-6.6.7L16.6 22l-3.2 1.4-3.5-7.4L5 20.6z" fill="#161616" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

/** The finished film for the page and for a phone, and how much of the recorded page each one can show. */
const CUTS = { '': { width: 1200, height: 750 }, '-phone': { width: 800, height: 1000 } };

/** The smallest frame with the right shape that holds a place on the page, kept inside the window. */
function framing({ x, y, width, height }, shape) {
  const ratio = shape.width / shape.height;
  let w = Math.max(width, height * ratio);
  w = Math.min(w, SIZE.width, SIZE.height * ratio);
  const h = w / ratio;
  const inside = (value, most) => Math.max(0, Math.min(most, value));
  return { left: inside(x + width / 2 - w / 2, SIZE.width - w), top: inside(height > h ? y : y + height / 2 - h / 2, SIZE.height - h), width: w, height: h };
}

/** Screenshots with a duration each. A frame equal to the one before only makes it last longer. */
async function film(name, { address, start = { x: 700, y: 640 } }, play) {
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: SCALE, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript((svg) => window.addEventListener('DOMContentLoaded', () => {
    const arrow = Object.assign(document.createElement('div'), { id: 'film-arrow', innerHTML: svg });
    arrow.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 3px rgb(0 0 0/.3))';
    document.documentElement.append(arrow);
  }), ARROW);
  if (address) {
    const { kit } = await store.create(await read(address, { fonts }));
    await page.goto(`${base}/#/brand/${kit.id}`);
    await page.locator('.tile img').nth(8).waitFor();
  } else {
    await page.goto(base);
  }
  const at = { ...start };
  const frames = [];
  let view = Object.fromEntries(Object.entries(CUTS).map(([cut, shape]) => [cut, framing({ x: 0, y: 0, ...SIZE }, shape)]));
  const place = () => page.evaluate(({ x, y }) => { document.getElementById('film-arrow').style.transform = `translate(${x - 6}px, ${y - 3}px)`; }, at);
  const shot = async (ms) => {
    await place();
    const image = await page.screenshot();
    const last = frames.at(-1);
    if (last?.image.equals(image) && last.view === view) last.ms += ms;
    else frames.push({ image, view, ms });
  };
  /** The place that holds all the given parts of the page, with some air around. */
  const around = async (parts, air) => {
    const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
    const x = Math.min(...boxes.map((b) => b.x)) - air;
    const y = Math.min(...boxes.map((b) => b.y)) - air;
    return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) + air - x, height: Math.max(...boxes.map((b) => b.y + b.height)) + air - y };
  };
  /** Points the camera: `phone` may ask for something smaller, because there is less room. */
  const look = async (parts, { air = 24, phone = parts, steps = 0 } = {}) => {
    const next = { '': framing(await around(parts, air), CUTS['']), '-phone': framing(await around(phone, air), CUTS['-phone']) };
    const from = view;
    for (let i = 1; i <= steps; i += 1) {
      const t = 1 - (1 - i / (steps + 1)) ** 3;
      view = Object.fromEntries(Object.keys(CUTS).map((cut) => [cut, Object.fromEntries(Object.keys(next[cut]).map((key) => [key, from[cut][key] + (next[cut][key] - from[cut][key]) * t]))]));
      await shot(45);
    }
    view = next;
  };
  const move = async (target, { steps = 7, dx = 0.5, dy = 0.5 } = {}) => {
    const box = 'boundingBox' in target ? await target.boundingBox() : { ...target, width: 0, height: 0 };
    const from = { ...at };
    const to = { x: box.x + box.width * dx, y: box.y + box.height * dy };
    for (let i = 1; i <= steps; i += 1) {
      const t = 1 - (1 - i / steps) ** 3;
      Object.assign(at, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      await page.mouse.move(at.x, at.y);
      await shot(45);
    }
  };
  const settled = async () => { await page.waitForTimeout(420); await page.locator('.save-state.is-saved').waitFor().catch(() => {}); await page.waitForTimeout(260); };
  await page.waitForTimeout(500);
  await play({ page, shot, move, look, settled });
  await context.close();
  for (const [cut, { width, height }] of Object.entries(CUTS)) {
    const cropped = [];
    for (const { image, view: views, ms } of frames) {
      const { left, top, width: w, height: h } = views[cut];
      const area = { left: Math.round(left * SCALE), top: Math.round(top * SCALE), width: Math.min(Math.floor(w * SCALE), SIZE.width * SCALE - Math.round(left * SCALE)), height: Math.min(Math.floor(h * SCALE), SIZE.height * SCALE - Math.round(top * SCALE)) };
      const picture = await sharp(image).extract(area).resize(width, height, { fit: 'fill' }).png({ compressionLevel: 3 }).toBuffer();
      if (cropped.at(-1)?.picture.equals(picture)) cropped.at(-1).ms += ms;
      else cropped.push({ picture, ms });
    }
    const file = path.join(OUT, `${name}${cut}.webp`);
    await sharp(cropped.map((f) => f.picture), { join: { animated: true } }).webp({ quality: 76, effort: 5, loop: 0, delay: cropped.map((f) => f.ms) }).toFile(file);
    const { size } = await stat(file);
    console.log(`${name}${cut}`, `${cropped.length} frames`, `${(cropped.reduce((n, f) => n + f.ms, 0) / 1000).toFixed(1)} s`, `${Math.round(size / 1024)} KB`);
  }
}

const typing = async ({ page, shot }, text, { by = 3, ms = 80 } = {}) => {
  for (let i = 0; i < text.length; i += by) {
    await page.keyboard.type(text.slice(i, i + by));
    await shot(ms);
  }
};

const FILMS = {
  /** Address in, nine posts out. */
  paste: () => film('paste', { start: { x: 520, y: 420 } }, async (set) => {
    const { page, shot, move, look } = set;
    const field = page.locator('#address');
    const go = page.locator('.address button');
    await look([page.locator('h1'), page.locator('.address')], { air: 36, phone: [page.locator('h1'), field] });
    await shot(500);
    await move(field, { dx: 0.4 });
    await field.click();
    await typing(set, addressOf('prickle-street'));
    await shot(400);
    await look([page.locator('h1'), page.locator('.address')], { air: 36, phone: [page.locator('h1'), go] });
    await move(go);
    await go.click();
    const deadline = Date.now() + 20_000;
    for (let last = ''; ;) {
      if (Date.now() > deadline) throw new Error(`The website was not read: "${await field.inputValue()}" ${await page.locator('main').innerText()}`);
      if (await page.locator('.address .error').count()) throw new Error(await page.locator('.address .error').innerText());
      const state = await page.evaluate(() => (document.querySelector('.tile img') ? 'done' : document.querySelector('.progress li.is-now')?.textContent ?? ''));
      if (state === 'done') break;
      if (state && state !== last) {
        const steps = page.locator('.progress');
        if (await steps.count()) await look([steps], { air: 40 });
        await shot(620);
      }
      last = state;
      await page.waitForTimeout(40);
    }
    await page.locator('.tile img').nth(8).waitFor();
    await page.waitForTimeout(500);
    await look([page.locator('.grid')], { air: 10 });
    await shot(3600);
  }),
  /** The part people miss: it goes on after the first nine. */
  more: () => film('more', { address: addressOf('prickle-street'), start: { x: 760, y: 420 } }, async (set) => {
    const { page, shot, move, look } = set;
    const more = page.locator('.feed-actions .is-main');
    const feed = page.locator('.panel-feed');
    await look([page.locator('.feed-tools'), page.locator('.grid')], { air: 8 });
    await shot(1300);
    await move(more);
    await shot(350);
    const before = await feed.evaluate((el) => el.scrollTop);
    await more.click();
    await page.waitForTimeout(400);
    const end = await feed.evaluate((el, y) => { const to = el.scrollTop; el.scrollTop = y; return to; }, before);
    // The pictures are drawn when they come close to the screen: first a silent visit, then the recorded one.
    await feed.evaluate((el, y) => { el.scrollTop = y; }, end);
    await page.waitForTimeout(1500);
    await feed.evaluate((el, y) => { el.scrollTop = y; }, before);
    for (let i = 1; i <= 12; i += 1) {
      await feed.evaluate((el, y) => { el.scrollTop = y; }, before + ((end - before) * (1 - Math.cos((Math.PI * i) / 12))) / 2);
      await shot(60);
    }
    await shot(3600);
  }),
  restyle: () => film('restyle', { address: addressOf('prickle-street'), start: { x: 300, y: 560 } }, async (set) => {
    const { page, shot, move, look, settled } = set;
    const colors = page.locator('.panel-brand .hex');
    const grid = page.locator('.grid');
    await look([colors.first(), grid], { air: 16, phone: [page.locator('.grid .tile').nth(0), page.locator('.grid .tile').nth(5)] });
    await shot(1300);
    for (const [place, hex] of [[3, '#d6217a'], [1, '#ffd1de'], [4, '#2b1a55'], [2, '#2b1a55']]) {
      const field = colors.nth(place);
      await move(field, { steps: 5 });
      await field.click({ clickCount: 3 });
      await field.fill(hex);
      await field.press('Tab');
      await settled();
      await shot(750);
    }
    await shot(2400);
  }),
  carousel: () => film('carousel', { address: addressOf('morrow-clay'), start: { x: 760, y: 300 } }, async (set) => {
    const { page, shot, move, look, settled } = set;
    const feed = page.locator('.panel-feed');
    await feed.evaluate((el) => { el.scrollTop = 420; });
    const list = page.locator('.grid .tile button').nth(6);
    await look([list], { air: 60 });
    await shot(900);
    await move(list);
    await list.click();
    await settled();
    const make = page.locator('.panel-post').getByRole('button', { name: /carousel/i }).first();
    await make.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(200);
    await look([make], { air: 110 });
    await move(make);
    await shot(500);
    await make.click();
    await settled();
    await page.locator('.slides .tile img').last().waitFor();
    const slides = page.locator('.slides');
    await slides.scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await look([slides], { air: 12, phone: [slides.locator('.tile').nth(0), slides.locator('.tile').nth(1)] });
    await shot(1200);
    const end = await slides.evaluate((el) => el.scrollWidth - el.clientWidth);
    for (let i = 1; i <= 14; i += 1) {
      await slides.evaluate((el, x) => { el.scrollLeft = x; }, (end * (1 - Math.cos((Math.PI * i) / 14))) / 2);
      await shot(70);
    }
    await shot(2200);
  }),
  sizes: () => film('sizes', { address: addressOf('half-past-dusk'), start: { x: 640, y: 420 } }, async (set) => {
    const { page, shot, move, look } = set;
    const tools = page.locator('.feed-tools');
    const tile = (n) => page.locator('.grid .tile').nth(n);
    await look([tools, page.locator('.grid')], { air: 8 });
    await shot(1000);
    for (const name of ['Story', 'Facebook link', 'Post 4:5']) {
      const button = tools.locator('.choice-option', { hasText: name });
      await move(button, { steps: 5 });
      await button.click();
      await page.waitForTimeout(1100);
      await tile(1).locator('img').waitFor();
      await shot(name === 'Post 4:5' ? 900 : 1900);
    }
  }),
  reorder: () => film('reorder', { address: addressOf('ottomarzo'), start: { x: 760, y: 560 } }, async (set) => {
    const { page, shot, move, look, settled } = set;
    const tile = (n) => page.locator('.grid .tile').nth(n);
    await look([page.locator('.grid')], { air: 10 });
    await shot(900);
    for (const [from, to] of [[5, 0], [2, 4]]) {
      await move(tile(from));
      await page.mouse.down();
      await move(tile(to), { steps: 8 });
      await shot(260);
      await page.mouse.up();
      await settled();
      await shot(1000);
    }
    await shot(1200);
  }),
};

const wanted = process.argv[2]?.split(',') ?? Object.keys(FILMS);
await Promise.all(wanted.map((name) => FILMS[name]().catch((error) => { console.error(name, error.message.slice(0, 700)); process.exitCode = 1; })));
await browser.close();
server.closeAllConnections();
server.close();
for (const demo of Object.values(demos)) demo.close();
await rm(dataDir, { recursive: true, force: true });
process.exit();
