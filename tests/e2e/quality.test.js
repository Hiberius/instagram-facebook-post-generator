import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { openApp } from './helpers.js';

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const audit = async (page, where) => {
  // Through the debugger: the page's own policy blocks foreign scripts, as it should.
  await page.evaluate(axe);
  const { violations } = await page.evaluate(() => window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
  assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(' ')}`), [], where);
};

test('accessibility rules hold on every screen', async (t) => {
  const { page, base, seed } = await openApp(t);
  const id = await seed();
  await page.goto(base);
  await page.getByText('No website, or it refuses to be read?').click();
  await audit(page, 'start');
  await page.goto(`${base}/#/brand/${id}`);
  await page.locator('.tile img').nth(8).waitFor();
  for (const n of [0, 6]) {
    await page.locator('.grid .tile button').nth(n).click();
    await audit(page, `post ${n}`);
  }
  for (const name of ['New post', 'Download', 'Write texts with AI']) {
    await page.getByRole('button', { name, exact: true }).click();
    await audit(page, name);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.textContent), name, 'focus goes back to the button');
  }
});

test('nothing overflows from 320 to 1920 pixels, in both languages', async (t) => {
  const { base, seed, newPage } = await openApp(t);
  const id = await seed();
  await Promise.all(['en-US', 'it-IT'].map(async (locale) => {
    const page = await newPage({ locale });
    for (const width of [320, 375, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      for (const url of ['/', `/#/brand/${id}`]) {
        await page.goto(base + url);
        await page.locator(url === '/' ? '.saved-brand' : '.tile').first().waitFor();
        const wide = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth;
          const scrolls = (e) => e && (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
          return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.right > limit + 1 && !scrolls(e.parentElement); }).map((e) => e.className || e.tagName).slice(0, 3);
        });
        assert.deepEqual(wide, [], `${locale} ${width} ${url}`);
      }
    }
  }));
});
