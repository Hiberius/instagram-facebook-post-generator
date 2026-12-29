// Small operations on posts used by the studio.
import { buildCarousel, copyFor, gridOf, groupsOf } from '../../../engine/feed.js';
import { morePosts } from '../../../engine/more.js';
import { THEMES, postSchema } from '../../../engine/schema.js';

const newId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const usesPhoto = (layout) => layout === 'photo' || layout === 'split';

const unusedPhoto = (kit, posts) => kit.photos.find((id) => !posts.some((p) => p.photo.asset === id)) ?? kit.photos[0] ?? null;

/** The background that no neighbour in the profile grid is using. */
function freeTheme(posts) {
  const grid = gridOf(posts);
  const i = grid.length;
  const near = [i % 3 > 0 ? grid[i - 1] : null, grid[i - 3]].filter(Boolean).map((p) => p.theme);
  return THEMES.find((theme) => !near.includes(theme)) ?? 'base';
}

/** What each design shows, so the editor asks only for that. */
export const FIELDS = Object.freeze({
  statement: ['eyebrow', 'title', 'body'],
  photo: ['title', 'body', 'photo'],
  offer: ['eyebrow', 'title', 'body', 'cta'],
  quote: ['title', 'author'],
  split: ['title', 'body', 'photo'],
  list: ['eyebrow', 'title', 'items'],
  point: ['eyebrow', 'title', 'body'],
});

function sampleText(layout, kit) {
  const copy = copyFor(kit.voice.language);
  if (layout === 'offer') return { ...copy.offer, cta: kit.voice.cta || copy.offer.cta };
  if (layout === 'quote') return copy.quote;
  if (layout === 'list') return { title: copy.list.title, items: copy.list.items.map((title) => ({ title, detail: copy.list.detail })) };
  return { title: copy.headline[0], body: layout === 'photo' ? '' : copy.body };
}

export const newPost = (layout, kit, posts) => postSchema.parse({
  id: newId('post'), layout, theme: layout === 'offer' ? 'accent' : freeTheme(posts), placeholder: true,
  text: sampleText(layout, kit), photo: { asset: usesPhoto(layout) ? unusedPhoto(kit, posts) : null },
});

/** Three more rows of the profile, in the same style. */
export const nextPosts = (kit, posts) => morePosts({ kit, posts, makeId: () => newId('post') });

export const copyOf = (post) => ({ ...post, id: newId('post'), carousel: null });

/** Right after the post, or after the whole carousel: a copy in the middle would split it. */
export const insertAfter = (posts, id, added) => groupsOf(posts).flatMap((group) => (group.some((p) => p.id === id) ? [...group, added] : group));

/** A carousel is finished only when all its slides are. */
export const finished = (posts) => groupsOf(posts).filter((group) => group.every((p) => !p.placeholder)).flat();

/** The last ones of the profile, with all the slides of their carousels. */
export const latest = (posts, count = 9) => groupsOf(posts).slice(-count).flat();

/** Another design for the same content: what is missing is filled with clearly marked sample text. */
export function withLayout(post, layout, kit, posts) {
  const sample = sampleText(layout, kit);
  const text = { ...post.text };
  let placeholder = post.placeholder;
  for (const field of ['cta', 'author', 'items']) {
    if (FIELDS[layout].includes(field) && !text[field].length) {
      text[field] = sample[field];
      placeholder ||= field !== 'cta';
    }
  }
  const asset = usesPhoto(layout) ? post.photo.asset ?? unusedPhoto(kit, posts) : post.photo.asset;
  return { layout, text, placeholder, photo: { ...post.photo, asset } };
}

export function carouselFrom(post, kit, posts) {
  const group = newId('set');
  return buildCarousel({ post, id: group, photo: kit.photos.length ? unusedPhoto(kit, posts) : null, cta: kit.voice.cta, closing: kit.name, language: kit.voice.language, makeId: (i) => `${group}-${i + 1}` });
}
