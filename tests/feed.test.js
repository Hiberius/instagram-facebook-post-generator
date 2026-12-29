import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCarousel, buildFeed, copyFor, emptyMaterial, feedClashes, gridOf, groupsOf, hasSampleText, mergeTexts, moveGroup, placePhotos, renumber, settleColors } from '../engine/feed.js';
import { morePosts } from '../engine/more.js';
import { BASE_LAYOUTS, MAX_POSTS, kitSchema } from '../engine/schema.js';
import { positions } from '../server/export.js';
import { copyOf, finished, insertAfter, latest, nextPosts } from '../web/src/studio/posts.js';

const ids = Array.from({ length: 6 }, (_, i) => String(i).repeat(24));
const material = {
  ...emptyMaterial,
  hero: { title: 'Stoneware for every day', body: 'Made by hand.' },
  headlines: ['Bowls that stack', 'Open every Thursday', 'Six glazes, all ours', 'Fired twice'],
  stories: [{ title: 'Made to be repaired', body: 'Send it back.' }, { title: 'Bowls that stack', body: 'Four sizes.' }],
  features: { title: 'Why us', items: [{ title: 'Fired twice', detail: 'Safe.' }, { title: 'Local clay', detail: 'From here.' }, { title: 'Repaired', detail: 'For free.' }] },
  quotes: [{ title: 'We use them every day and they still look new.', author: 'Ada' }],
  offer: { title: 'Seconds, 30% off', body: 'First Saturday.', cta: 'Visit' },
};

test('neighbours never look the same, with any number of photos', () => {
  for (let n = 0; n <= ids.length; n += 1) {
    const feed = buildFeed({ photos: ids.slice(0, n) });
    assert.equal(feed.length, 9);
    assert.deepEqual(feedClashes(feed), [], `${n} photos`);
  }
});

test('with photos, all six designs appear', () => {
  const used = new Set(buildFeed({ photos: ids, material }).map((p) => p.layout));
  assert.deepEqual(BASE_LAYOUTS.filter((l) => !used.has(l)), []);
});

test('no sentence appears twice and no photo is repeated', () => {
  const feed = buildFeed({ photos: ids, material });
  const titles = feed.flatMap((p) => [p.text.title, ...p.text.items.map((i) => i.title)]).map((t) => t.toLowerCase());
  assert.equal(new Set(titles).size, titles.length, titles.join(' | '));
  const photos = feed.map((p) => p.photo.asset).filter(Boolean);
  assert.equal(new Set(photos).size, photos.length);
});

test('missing texts become sample text that is marked as such, and a review is never invented', () => {
  const feed = buildFeed({ material: { ...material, quotes: [], offer: null } });
  const quote = feed.find((p) => p.layout === 'quote');
  assert.equal(quote.placeholder, true);
  assert.equal(quote.text.title, copyFor('en').quote.title);
  assert.equal(feed.find((p) => p.layout === 'offer').placeholder, true);
  assert.equal(feed.find((p) => p.text.title === 'Stoneware for every day').placeholder, false);
});

test('a title that describes a picture never ends up on another picture', () => {
  const feed = buildFeed({ photos: ids.slice(0, 3), material: { ...material, ownedLines: ['bowls that stack'], photoLines: { [ids[2]]: 'Bowls that stack' } } });
  assert.equal(feed.find((p) => p.text.title === 'Bowls that stack').photo.asset, ids[2]);
});

test('sample text follows the language of the website', () => {
  for (const language of ['en', 'it', 'es', 'fr', 'de']) assert.equal(buildFeed({ language }).find((p) => p.layout === 'quote').text.title, copyFor(language).quote.title);
  assert.equal(copyFor('it-IT'), copyFor('it'));
  assert.equal(copyFor('xx'), copyFor('en'));
});

const list = () => buildFeed({ material }).find((p) => p.layout === 'list');

test('a list becomes a carousel with cover, one slide per point and an ending', () => {
  const slides = buildCarousel({ post: list(), photo: ids[0], cta: 'Visit' });
  assert.deepEqual(slides.map((s) => s.layout), ['photo', 'point', 'point', 'point', 'offer']);
  assert.deepEqual(slides.map((s) => s.carousel.index), [1, 2, 3, 4, 5]);
  assert.ok(slides.every((s) => s.carousel.total === 5 && s.carousel.id === slides[0].carousel.id));
  assert.equal(slides.at(-1).text.cta, 'Visit');
});

test('a carousel counts as one place in the profile and moves as one', () => {
  const feed = buildFeed({ material });
  const all = [...feed.slice(0, 2), ...buildCarousel({ post: list() }), ...feed.slice(2, 4)];
  assert.equal(gridOf(all).length, 5);
  assert.deepEqual(positions(all).slice(0, 9), [1, 2, 3, 3, 3, 3, 3, 4, 5]);
  const moved = moveGroup(all, 2, 0);
  assert.equal(groupsOf(moved)[0].length, 5);
  assert.equal(moved.length, all.length);
  assert.equal(moveGroup(all, 99, 0), all);
});

test('settleColors removes clashes and touches nothing else', () => {
  const same = buildFeed({ material }).map((p) => ({ ...p, theme: 'base', layout: 'statement' }));
  assert.ok(feedClashes(same).length > 5);
  const settled = settleColors(same);
  assert.deepEqual(feedClashes(settled), []);
  assert.deepEqual(settled.map((p) => p.text), same.map((p) => p.text));
});

test('new photos go to the places kept for them and texts stay', () => {
  const feed = buildFeed({ material });
  const withPhotos = placePhotos(feed, ids.slice(0, 3));
  assert.equal(withPhotos.filter((p) => p.photo.asset).length, 3);
  assert.deepEqual(withPhotos.map((p) => p.text.title), feed.map((p) => p.text.title));
  assert.deepEqual(feedClashes(withPhotos), []);
  assert.equal(placePhotos(withPhotos, ids.slice(0, 3)), withPhotos, 'nothing to do: same list'); 
});

test('without photos the real sentences come first and no sample line talks about a photo', () => {
  const feed = buildFeed({ material: { ...emptyMaterial, hero: material.hero, stories: material.stories } });
  assert.equal(feed[0].text.title, 'Made to be repaired');
  assert.equal(feed.some((p) => p.text.title === copyFor('en').headline[2]), false);
});

test('a copy never splits a carousel, and removing slides keeps the numbers right', () => {
  const feed = buildFeed({ material });
  const slides = buildCarousel({ post: list(), closing: 'Morrow Clay' });
  const all = [feed[0], ...slides, feed[1]];
  const copied = insertAfter(all, slides[0].id, copyOf(slides[0]));
  assert.deepEqual(groupsOf(copied).map((g) => g.length), [1, 5, 1, 1]);
  const shorter = renumber(all.filter((p) => p.id !== slides[2].id));
  assert.deepEqual(shorter.filter((p) => p.carousel).map((p) => `${p.carousel.index}/${p.carousel.total}`), ['1/4', '2/4', '3/4', '4/4']);
  assert.equal(renumber([slides[1]])[0].carousel, null);
});

test('a carousel is exported whole or not at all', () => {
  const complete = buildCarousel({ post: list(), closing: 'Morrow Clay' });
  assert.equal(finished(complete).length, 5);
  assert.equal(finished([...complete.slice(0, 4), { ...complete[4], placeholder: true }]).length, 0);
});

test('a move that changes nothing returns the same list', () => {
  const feed = buildFeed({ material });
  assert.equal(moveGroup(feed, 0, -1), feed);
  assert.equal(moveGroup(feed, 8, 9), feed);
});

test('drafted texts never undo what a person changed in the meantime', () => {
  const before = buildFeed({});
  const written = before.map((p) => ({ ...p, text: { ...p.text, title: 'Drafted' }, placeholder: false }));
  const now = before.map((p, i) => (i === 0 ? { ...p, text: { ...p.text, title: 'Mine' } } : i === 1 ? { ...p, theme: 'contrast', scale: 1.2 } : p));
  const merged = mergeTexts(now, before, written);
  assert.equal(merged[0].text.title, 'Mine');
  assert.deepEqual([merged[1].text.title, merged[1].theme, merged[1].scale], ['Drafted', 'contrast', 1.2]);
});

const brand = (over = {}) => kitSchema.parse({
  id: 'brand', name: 'Brand', colors: { background: '#ffffff', surface: '#eeeeee', text: '#111111', accent: '#aa2200', contrast: '#111111' },
  fonts: { heading: { id: 'inter', family: 'Inter', weight: 700, source: 'bundled' }, body: { id: 'inter', family: 'Inter', weight: 400, source: 'bundled' } },
  style: { align: 'left', case: 'none', tracking: 0, lineHeight: 1, radius: 0, button: 'square', mood: 'balanced' }, logo: { light: null, dark: null }, photos: ids,
  voice: { language: 'en', material: { stories: material.stories, lines: material.headlines, quotes: [...material.quotes, { title: 'The handle is the best part of it.', author: 'Bo' }], lists: [{ title: 'Why us', items: material.features.items }, { title: 'How it works', items: [{ title: 'Pick a glaze', detail: 'Six of them.' }, { title: 'Wait', detail: 'Three weeks.' }] }] } }, ...over,
});

test('nine more posts, as many times as you like: neighbours stay different and the names never repeat', () => {
  for (const photos of [ids, ids.slice(0, 2), []]) {
    const kit = brand({ photos });
    let posts = buildFeed({ photos, material });
    for (let round = 0; round < 6; round += 1) {
      const added = nextPosts(kit, posts);
      assert.equal(added.length, 9);
      posts = [...posts, ...added];
      assert.deepEqual(feedClashes(posts), [], `${photos.length} photos, round ${round}`);
    }
    assert.equal(new Set(posts.map((p) => p.id)).size, posts.length);
  }
});

test('the next posts use what is left of the website first, and mark the ones without words', () => {
  const kit = brand();
  const feed = buildFeed({ photos: ids, material });
  const added = morePosts({ kit, posts: feed });
  assert.ok(added.some((p) => p.layout === 'quote' && p.text.author === 'Bo'), 'the second review');
  assert.ok(added.some((p) => p.layout === 'list' && p.text.title === 'How it works'), 'the second list');
  assert.ok(added.every((p) => p.placeholder === hasSampleText(p.text)));
  assert.ok(added.filter((p) => !p.placeholder).every((p) => p.caption));
  const all = [...feed, ...added, ...morePosts({ kit, posts: [...feed, ...added] })];
  const used = all.filter((p) => !p.placeholder).map((p) => `${p.layout} ${p.text.title.toLowerCase()}`);
  assert.equal(new Set(used).size, used.length, 'a sentence comes back only in another design');
});

test('with one photo, it comes back only now and then', () => {
  const kit = brand({ photos: ids.slice(0, 1) });
  const feed = buildFeed({ photos: kit.photos, material });
  const grid = [...feed, ...morePosts({ kit, posts: feed, count: 27 })];
  const places = grid.flatMap((p, i) => (p.photo.asset && i > 8 ? [i] : []));
  assert.ok(places.length >= 2);
  assert.ok(places.every((place, i) => !i || place - places[i - 1] > 6), places.join(' '));
});

test('without a website, the words written in the posts are used again', () => {
  const kit = brand({ voice: { language: 'en' } });
  const mine = buildFeed({ photos: ids }).map((p) => (p.layout === 'statement' ? { ...p, placeholder: false, text: { ...p.text, title: 'We open at six', body: 'Bread at seven.' } } : p));
  assert.ok(morePosts({ kit, posts: mine }).some((p) => p.layout !== 'statement' && p.text.title === 'We open at six'));
});

test('a project stops at its limit', () => {
  const kit = brand();
  const full = Array.from({ length: MAX_POSTS - 4 }, (_, i) => ({ ...buildFeed({ photos: ids })[0], id: `p-${i}` }));
  assert.equal(morePosts({ kit, posts: full }).length, 4);
});

test('the last posts bring all their slides', () => {
  const feed = buildFeed({ photos: ids, material });
  const slides = buildCarousel({ post: feed.find((p) => p.layout === 'list') });
  assert.equal(latest([...feed, ...slides], 2).length, slides.length + 1);
});
