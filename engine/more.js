// More posts for a brand that already has some: the sentences of the website that are still free first, then the same ones in another design.
import { captionOf, copyFor, gridOf, hasSampleText } from './feed.js';
import { MAX_POSTS, THEMES, postSchema } from './schema.js';

/** Two alternating rows of nine, both different from the first feed, so the profile does not repeat itself. */
const RHYTHMS = [
  ['split', 'statement', 'photo', 'photo', 'statement', 'list', 'statement', 'photo', 'quote'],
  ['statement', 'photo', 'quote', 'photo', 'statement', 'photo', 'list', 'split', 'statement'],
];
/** How many times one sentence may come back, each time in a design it has not had yet. */
const MOST_USES = 3;
const REFRAMED = [1, 1.2, 1.1];
/** Posts between two appearances of the same photo: with few photos, more posts are made of words. */
const PHOTO_REST = 6;

const key = (text) => text.replace(/\*/g, '').trim().toLowerCase();
const hasPhoto = (layout) => layout === 'photo' || layout === 'split';
const look = (post) => (post.layout === 'photo' && post.photo.asset ? `photo-${post.photo.asset}` : post.theme);

const inWords = (text) => key(text).split(/\s+/).filter(Boolean).length;

/** Everything that can be said again: what the website says, then what people wrote in the posts themselves. */
function linesOf({ kit, posts }) {
  const { stories, lines, lists } = kit.voice.material;
  const points = [...lists, ...posts.filter((post) => post.layout === 'list' && !hasSampleText(post.text)).map((post) => post.text)]
    .flatMap((list) => list.items).filter((item) => item.detail).map((item) => ({ title: item.title, body: item.detail }));
  const written = posts.filter((post) => ['statement', 'photo', 'split'].includes(post.layout) && !post.carousel && !hasSampleText(post.text)).map(({ text }) => ({ title: text.title, body: text.body }));
  const seen = new Set();
  return [...stories, ...lines.map((title) => ({ title, body: '' })), ...points, ...written].filter(({ title }) => key(title) && !seen.has(key(title)) && seen.add(key(title)));
}

/** The entry with the fewest uses, in the order of the website. */
const leastUsed = (list, uses) => list.reduce((best, item) => (best === null || uses(item) < uses(best) ? item : best), null);

export function morePosts({ kit, posts, count = 9, makeId = (i) => `more-${posts.length + i + 1}` }) {
  const { material } = kit.voice;
  const copy = copyFor(kit.voice.language);
  const lines = linesOf({ kit, posts });
  const owners = new Map(Object.entries(material.photoLines).map(([asset, line]) => [key(line), asset]));
  const owned = new Set([...material.ownedLines.map(key), ...owners.keys()]);
  const all = [...posts];
  const grid = gridOf(posts);
  const designsOf = (title) => all.filter((post) => key(post.text.title) === key(title)).map((post) => post.layout);
  const photoUses = (asset) => all.filter((post) => post.photo.asset === asset && hasPhoto(post.layout)).length;

  const touching = () => [grid.length % 3 > 0 ? grid.at(-1) : null, grid.at(-3)].filter(Boolean);
  const choosePhoto = () => {
    const recent = new Set(grid.slice(-PHOTO_REST).map((post) => post.photo.asset));
    return leastUsed(kit.photos.filter((asset) => !recent.has(asset)), photoUses);
  };
  /** The background seen longest ago, never the one next to it. The strong brand color stays rare. */
  const chooseTheme = () => {
    const taken = new Set(touching().map(look));
    const age = (theme) => { const last = grid.findLastIndex((post) => look(post) === theme); return last < 0 ? 99 : grid.length - last; };
    const free = THEMES.filter((theme) => !taken.has(theme) && (theme !== 'accent' || age(theme) > 5));
    return [...free].sort((a, b) => age(b) - age(a))[0] ?? 'base';
  };
  const chooseLine = (layout, asset) => {
    const own = asset && material.photoLines[asset];
    if (own && !designsOf(own).includes(layout)) return lines.find((line) => key(line.title) === key(own)) ?? { title: own, body: '' };
    const uses = (line) => designsOf(line.title).length;
    // On a photo there is no room for an explanation, so a single word says nothing.
    const fits = lines.filter((line) => (layout !== 'photo' || inWords(line.title) > 1) && uses(line) < MOST_USES && !designsOf(line.title).includes(layout) && !(asset && owned.has(key(line.title)) && owners.get(key(line.title)) !== asset));
    return leastUsed(fits, uses);
  };
  const unused = (list) => list.find((item) => !designsOf(item.title).length) ?? null;
  const [first, second, onPhoto, third] = copy.headline;
  const sample = (layout) => ({ title: layout === 'photo' ? onPhoto : [first, second, third][all.length % 3], body: copy.body });

  function contentFor(wanted) {
    if (wanted === 'quote') {
      const quote = unused(material.quotes);
      if (quote) return { layout: 'quote', text: quote };
    }
    if (wanted === 'list') {
      const list = unused(material.lists.filter((item) => item.title));
      if (list) return { layout: 'list', text: list };
    }
    const asset = hasPhoto(wanted) ? choosePhoto() : null;
    const layout = asset ? wanted : 'statement';
    const line = chooseLine(layout, asset);
    const text = line ?? sample(layout);
    return { layout, asset, placeholder: !line, text: layout === 'photo' ? { title: text.title } : { title: text.title, body: text.body } };
  }

  const added = [];
  const room = Math.min(Math.max(0, count), MAX_POSTS - posts.length);
  while (added.length < room) {
    const place = grid.length;
    const rhythm = RHYTHMS[Math.floor(place / 9 + 1) % 2];
    const { layout, asset = null, placeholder = false, text } = contentFor(rhythm[place % 9]);
    const draft = postSchema.parse({
      id: makeId(added.length), layout, text, placeholder,
      theme: layout === 'photo' ? 'base' : chooseTheme(),
      // A photo that comes back is seen from closer, so it does not look like the same post.
      photo: { asset, zoom: asset ? REFRAMED[photoUses(asset) % REFRAMED.length] : 1 },
    });
    const post = placeholder ? draft : { ...draft, caption: captionOf(draft) };
    for (const list of [added, all, grid]) list.push(post);
  }
  return added;
}
