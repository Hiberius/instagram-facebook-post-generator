import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { openApp } from './helpers.js';

test('paste a website, get nine posts', async (t) => {
  const { page, base, problems } = await openApp(t);
  await page.goto(base);
  await page.getByLabel('Website address').fill('morrowclay.example');
  await page.keyboard.press('Enter');
  await page.getByText('Reading morrowclay.example').waitFor();
  await page.locator('.tile img').nth(8).waitFor({ timeout: 25_000 });
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Morrow Clay');
  assert.equal(await page.locator('.tile .flag').count(), 0, 'no sample text and no error');
  await page.goto(base);
  await page.getByRole('link', { name: 'Open Morrow Clay' }).waitFor();
  assert.deepEqual(problems, []);
});

test('a refused address is explained next to the field', async (t) => {
  const { page, base } = await openApp(t);
  await page.goto(base);
  const address = page.getByLabel('Website address');
  for (const [value, message] of [['http://192.168.1.1', /private network/i], ['hello there', /website address/i]]) {
    await address.fill(value);
    await page.getByRole('button', { name: 'Make the posts' }).click();
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
    assert.equal(await address.getAttribute('aria-invalid'), 'true');
  }
});

test('without a website: from a color and from a screenshot', async (t) => {
  const { page, base, store } = await openApp(t);
  await page.goto(base);
  await page.getByText('No website, or it refuses to be read?').click();
  await page.getByRole('button', { name: 'Start from this color' }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'brand-name', 'the missing name is asked for');
  await page.getByLabel('Brand name').fill('Color Shop');
  await page.getByRole('button', { name: 'Start from this color' }).click();
  await page.locator('.tile img').nth(8).waitFor();
  await page.goto(base);
  await page.getByText('No website, or it refuses to be read?').click();
  await page.getByLabel('Brand name').fill('Screenshot Shop');
  const buffer = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#fdf6e9"/><rect x="50" y="300" width="300" height="90" fill="#b3261e"/><rect x="50" y="80" width="600" height="40" fill="#222"/></svg>')).png().toBuffer();
  await page.locator('.other-ways input[type=file]').setInputFiles({ name: 'site.png', mimeType: 'image/png', buffer });
  await page.locator('.tile img').nth(8).waitFor();
  assert.deepEqual((await store.list()).map((k) => k.name).sort(), ['Color Shop', 'Screenshot Shop']);
});

test('deleting a brand asks first', async (t) => {
  const { page, base, seed, store } = await openApp(t);
  await seed();
  await page.goto(base);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  assert.equal((await store.list()).length, 1);
  await page.getByRole('button', { name: 'Delete for good?' }).click();
  await page.getByRole('link', { name: 'Open Morrow Clay' }).waitFor({ state: 'detached' });
  assert.equal((await store.list()).length, 0);
});

test('Italian browsers get Italian, and the choice is remembered', async (t) => {
  const { page, base } = await openApp(t, { page: { locale: 'it-IT' } });
  await page.goto(base);
  await page.getByRole('button', { name: 'Crea i post' }).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'it');
  await page.getByText('EN', { exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Make the posts' }).waitFor();
});
