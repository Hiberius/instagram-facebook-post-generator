import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { MAX_POSTS } from '../../engine/schema.js';
import { readAiConfig } from '../../server/ai.js';
import { openStudio } from './helpers.js';

test('a list becomes a carousel, moves as one and can be reordered with the keyboard', async (t) => {
  const { page, editor, saved, problems } = await openStudio(t);
  await page.getByRole('button', { name: /^List:/ }).click();
  await editor.getByRole('button', { name: /carousel/i }).click();
  await page.locator('.slides .tile').nth(4).waitFor();
  assert.equal(await page.locator('.slides .tile').count(), 5);
  await editor.getByRole('button', { name: 'Move back' }).focus();
  await page.keyboard.press('Enter');
  const { posts } = await saved();
  assert.deepEqual(posts.map((p) => Boolean(p.carousel)), [...Array(8).fill(false), ...Array(5).fill(true), false]);
  assert.deepEqual(problems, []);
});

test('posts are reordered by dragging', async (t) => {
  const { page, saved, store, id } = await openStudio(t);
  const [first, second, third] = (await store.read(id)).posts.map((p) => p.id);
  await page.locator('.grid .tile').nth(0).dragTo(page.locator('.grid .tile').nth(2));
  assert.deepEqual((await saved()).posts.slice(0, 3).map((p) => p.id), [second, third, first]);
});

test('new post, duplicate, delete', async (t) => {
  const { page, editor, saved } = await openStudio(t);
  await page.getByRole('button', { name: 'New post' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Offer' }).click();
  await editor.getByRole('button', { name: 'Duplicate' }).click();
  assert.equal(await page.locator('.grid .tile').count(), 11);
  await editor.getByRole('button', { name: 'Delete' }).click();
  const { posts } = await saved();
  assert.equal(posts.length, 10);
  assert.equal(new Set(posts.map((p) => p.id)).size, 10);
});

test('the export contains what was just typed', async (t) => {
  const { page, tile, editor } = await openStudio(t);
  await tile(1).click();
  await editor.getByLabel('Caption').fill('Fresh from the kiln');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Story').check();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), dialog.getByRole('button', { name: 'Download ZIP' }).click()]);
  assert.equal(download.suggestedFilename(), 'morrow-clay-posts.zip');
  const files = unzipSync(new Uint8Array(await readFile(await download.path())));
  assert.equal(Object.keys(files).filter((n) => n.endsWith('.png')).length, 18);
  assert.match(Buffer.from(files['captions.txt']).toString(), /Fresh from the kiln/);
});

test('writing with AI: explained when off, reviewed by the person when on', async (t) => {
  const off = await openStudio(t);
  await off.page.getByRole('button', { name: 'Write texts with AI' }).click();
  await off.page.getByRole('dialog').getByText(/No AI is connected/).waitFor();
  const answers = (request) => ({ posts: request.posts.map((p) => ({ id: p.id, title: `Written ${p.id}`, body: 'Body', cta: 'Go', items: [{ title: 'A', detail: 'a' }], caption: '' })) });
  const on = await openStudio(t, {
    ai: readAiConfig({ ANTHROPIC_API_KEY: 'not-a-real-key' }),
    aiFetcher: async (_, { body }) => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answers(JSON.parse(JSON.parse(body).messages[0].content))) }] })),
  });
  await on.page.getByRole('button', { name: 'Write texts with AI' }).click();
  await on.page.getByRole('dialog').locator('button.is-main').click();
  await on.page.getByRole('button', { name: /Written post-/ }).first().waitFor();
  await on.page.getByRole('button', { name: 'Undo' }).click();
  await on.page.getByRole('button', { name: /Written post-/ }).first().waitFor({ state: 'detached' });
});

test('a new carousel is exported whole, and an export never uses an old version', async (t) => {
  const { page, editor } = await openStudio(t);
  await page.getByRole('button', { name: /^List:/ }).click();
  await editor.getByRole('button', { name: /carousel/i }).click();
  await page.locator('.slides .tile').nth(4).waitFor();
  await page.route('**/api/kits/*', (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
  await editor.getByLabel('Headline', { exact: true }).fill('Not saved yet');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const go = page.getByRole('dialog').getByRole('button', { name: 'Download ZIP' });
  await go.click();
  await page.getByRole('dialog').getByRole('alert').waitFor();
  await page.unroute('**/api/kits/*');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), go.click()]);
  const names = Object.keys(unzipSync(new Uint8Array(await readFile(await download.path()))));
  assert.equal(names.filter((n) => n.endsWith('.png')).length, 14);
  assert.ok(names.includes('captions.txt'));
  assert.equal(names.filter((n) => /-\dof5\.png$/.test(n)).length, 5);
});

test('the limit of posts is explained before anything is lost', async (t) => {
  const { page, editor, tile, store, id } = await openStudio(t);
  const { posts } = await store.read(id);
  await store.update(id, (p) => ({ ...p, posts: Array.from({ length: MAX_POSTS }, (_, i) => ({ ...posts[1], id: `copy-${i}` })) }));
  await page.reload();
  await tile(MAX_POSTS - 1).waitFor();
  await tile(0).click();
  await editor.getByRole('button', { name: 'Duplicate' }).click();
  await page.getByRole('alert').filter({ hasText: `up to ${MAX_POSTS} posts` }).waitFor();
  assert.equal(await page.locator('.grid .tile').count(), MAX_POSTS);
});

test('nine more posts, twice: they are saved, in sight, and the ones without words say so', async (t) => {
  const { page, saved, problems } = await openStudio(t);
  const more = page.getByRole('button', { name: '9 more posts' });
  await more.first().click();
  assert.equal(await page.locator('.grid .tile').count(), 18);
  const first = page.locator('.grid .tile').nth(9);
  await first.locator('img').waitFor();
  assert.ok(await first.evaluate((el) => { const { top, bottom } = el.getBoundingClientRect(); return top >= 0 && bottom <= window.innerHeight; }), 'the first new post is on screen');
  assert.ok((await saved()).posts.slice(9).every((p) => !p.placeholder), 'the website still had words');
  await more.last().click();
  await page.locator('.grid .tile').nth(26).locator('img').waitFor();
  const samples = (await saved()).posts.filter((p) => p.placeholder).length;
  assert.ok(samples > 0);
  await page.getByText(`Sample text in ${samples} of the new posts`).waitFor();
  await page.keyboard.press('ControlOrMeta+z');
  await page.locator('.grid .tile').nth(18).waitFor({ state: 'detached' });
  assert.equal((await saved()).posts.length, 18);
  assert.deepEqual(problems, []);
});

test('only the last nine are exported when asked', async (t) => {
  const { page } = await openStudio(t);
  await page.getByRole('button', { name: '9 more posts' }).first().click();
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await page.getByRole('radio', { name: 'The last 9' }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download ZIP' }).click()]);
  const files = Object.keys(unzipSync(new Uint8Array(await readFile(await download.path()))));
  assert.equal(files.filter((name) => name.endsWith('.png')).length, 9);
  assert.ok(files.includes('captions.txt'));
});
