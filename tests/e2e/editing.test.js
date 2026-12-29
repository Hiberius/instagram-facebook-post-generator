import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openStudio } from './helpers.js';

const PHOTO = fileURLToPath(new URL('../../demo/morrow-clay/cobalt-cup.jpg', import.meta.url));

test('texts are edited, colored, saved by themselves, undone and redone', async (t) => {
  const { page, tile, saved, editor, problems } = await openStudio(t);
  await tile(1).click();
  const title = editor.getByLabel('Headline', { exact: true });
  await title.fill('Handmade plates');
  await title.evaluate((e) => e.setSelectionRange(9, 15));
  await editor.getByRole('button', { name: 'Color the selected words' }).click();
  assert.equal(await title.inputValue(), 'Handmade *plates*');
  assert.equal((await saved()).posts[1].text.title, 'Handmade *plates*');
  await page.reload();
  await tile(1).click();
  assert.equal(await title.inputValue(), 'Handmade *plates*');
  await title.fill('Changed my mind');
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await title.inputValue(), 'Handmade *plates*');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  assert.equal(await title.inputValue(), 'Changed my mind');
  assert.deepEqual(problems, []);
});

test('an edit made right before leaving is not lost', async (t) => {
  const { page, id, tile, editor, store } = await openStudio(t);
  await tile(1).click();
  await editor.getByLabel('Headline', { exact: true }).fill('Last second');
  await page.goto('about:blank');
  const title = async () => (await store.read(id)).posts[1].text.title;
  for (let i = 0; i < 100 && (await title()) !== 'Last second'; i += 1) await page.waitForTimeout(50);
  assert.equal(await title(), 'Last second');
});

test('a project too big to be saved while closing asks before it goes, and is saved', async (t) => {
  const { page, id, base, tile, editor, store } = await openStudio(t);
  await store.update(id, (project) => ({ ...project, posts: Array.from({ length: 40 }, (_, i) => ({ ...project.posts[i % 9], id: `big${i}`, carousel: null, caption: 'a long caption '.repeat(140) })) }));
  await page.goto('about:blank');
  await page.goto(`${base}/#/brand/${id}`);
  await tile(1).click();
  await editor.getByLabel('Headline', { exact: true }).fill('Big and safe');
  const leaving = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.equal(await leaving(), true);
  await page.locator('.save-state.is-saved').waitFor();
  assert.equal((await store.read(id)).posts[1].text.title, 'Big and safe');
  assert.equal(await leaving(), false);
});

test('the brand changes every post at once', async (t) => {
  const { page, saved } = await openStudio(t);
  const pictures = () => page.locator('.grid img').evaluateAll((all) => all.map((x) => x.src));
  const before = await pictures();
  await page.getByText('Fine tuning').click();
  await page.getByRole('radio', { name: 'CAPITALS' }).check({ force: true });
  await page.waitForFunction((old) => [...document.querySelectorAll('.grid img')].every((x, i) => x.src !== old[i] && x.complete), before);
  assert.equal((await saved()).kit.style.case, 'upper');
});

test('fonts: search in the bundled ones, choose, upload', async (t) => {
  const { page, saved } = await openStudio(t);
  await page.locator('.font-field summary').first().click();
  const field = page.locator('.font-field').first();
  await field.getByRole('searchbox').fill('fraun');
  await field.getByRole('searchbox').press('ControlOrMeta+z');
  assert.ok(await page.getByRole('button', { name: 'Redo' }).isDisabled(), 'undo in a search does not touch the posts');
  await field.getByRole('searchbox').fill('fraun');
  await field.getByRole('button', { name: 'Fraunces' }).click();
  await field.locator('strong', { hasText: 'Fraunces' }).waitFor();
  await field.locator('input[type=file]').setInputFiles({ name: 'House Font.woff2', mimeType: 'font/woff2', buffer: await readFile(new URL('../../fonts/lora/latin-700.woff2', import.meta.url)) });
  await field.locator('strong', { hasText: 'House Font' }).waitFor();
  assert.equal((await saved()).kit.fonts.heading.source, 'upload');
});

test('photos: add, use in a post, choose what stays in view', async (t) => {
  const { page, tile, editor, saved } = await openStudio(t);
  await tile(0).click();
  // Mirrored, because the same picture twice is recognized and kept once.
  const buffer = await sharp(PHOTO).flop().toBuffer();
  await editor.locator('input[type=file]').setInputFiles({ name: 'cup.jpg', mimeType: 'image/jpeg', buffer });
  await editor.getByRole('button', { name: 'Photo 5' }).and(page.locator('[aria-pressed=true]')).waitFor();
  const mark = editor.getByRole('button', { name: 'What to keep in view' });
  await mark.focus();
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  const { posts, assets } = await saved();
  assert.ok(assets[posts[0].photo.asset]);
  assert.ok(posts[0].photo.x > 0.5, `x is ${posts[0].photo.x}`);
});
