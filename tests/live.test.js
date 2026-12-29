// The live page and the README answer the same questions, link to things that exist, and offer the same brands.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEMO_BRANDS } from '../demo/serve.js';
import { morePosts } from '../engine/more.js';
import { kitSchema, postsSchema } from '../engine/schema.js';
import { EXAMPLES } from '../live/examples.js';
import { QUESTIONS } from '../live/questions.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFile(path.join(root, file), 'utf8');

test('the questions of the README have the same answers as on the live page', async () => {
  const readme = await read('README.md');
  const answers = new Map(QUESTIONS);
  const asked = [...readme.matchAll(/^### (.+\?)\n\n(.+)$/gm)];
  assert.ok(asked.length >= 5);
  for (const [, question, answer] of asked) assert.equal(answer, answers.get(question), question);
});

test('every picture and file named in the README exists', async () => {
  const readme = await read('README.md');
  const links = [...readme.matchAll(/(?:\]\(|src="|srcset=")(?!https?:|#|mailto:)([^)#"]+)/g)].map((match) => match[1]);
  assert.ok(links.length > 20);
  await Promise.all(links.map((link) => access(path.join(root, link))));
});

test('the one-line install downloads the version of this folder', async () => {
  const { version } = JSON.parse(await read('package.json'));
  assert.ok((await read('README.md')).includes(`/releases/download/v${version}/post-generator.tgz`));
});

test('every demo brand is on the live page, with a feed, a project and its photos', async () => {
  assert.deepEqual(EXAMPLES.map(({ brand }) => brand).sort(), [...DEMO_BRANDS].sort());
  for (const brand of DEMO_BRANDS) {
    await access(path.join(root, `live/public/feeds/${brand}.webp`));
    const project = JSON.parse(await read(`live/public/brands/${brand}.json`));
    kitSchema.parse(project.kit);
    assert.equal(postsSchema.parse(project.posts).length, 9);
    assert.ok(project.posts.every((post) => !post.placeholder), `${brand} shows sample text`);
    assert.ok(morePosts(project).every((post) => !post.placeholder), `${brand} has no words for the next nine`);
    await Promise.all(project.posts.map((_, i) => access(path.join(root, `live/public/posts/${brand}/${i + 1}.webp`))));
    await Promise.all(Object.values(project.assets).map((asset) => access(path.join(root, `live/public/brands/${brand}/${asset.id}.${asset.extension}`))));
  }
});
