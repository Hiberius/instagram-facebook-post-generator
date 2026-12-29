// Builds a ready feed: which design goes where, which colors sit next to each other, which text goes in.
import { THEMES, postSchema } from './schema.js';

/**
 * Nine posts, three per row. Neighbours never share a background, photos are spread out,
 * and all six base designs appear. `plain` is the color used when there is no photo for that place.
 */
const PLAN = Object.freeze([
  { layout: 'photo', theme: 'base', plain: 'soft', use: 'headline' },
  { layout: 'statement', theme: 'base', use: 'hero' },
  { layout: 'offer', theme: 'accent', use: 'offer' },
  { layout: 'quote', theme: 'contrast', use: 'quote' },
  { layout: 'split', theme: 'soft', plain: 'soft', use: 'story' },
  { layout: 'photo', theme: 'base', plain: 'base', use: 'headline' },
  { layout: 'list', theme: 'base', use: 'list' },
  { layout: 'photo', theme: 'base', plain: 'accent', use: 'headline' },
  { layout: 'statement', theme: 'contrast', use: 'story' },
]);
/** Places that get a photo first when there are only a few. */
const PHOTO_ORDER = [0, 4, 5, 7];
/** The second of those places shows only half of a post, so a wide picture loses less there. */
export function widestSecond(photos) {
  if (photos.length < 3) return photos;
  const shape = (photo) => photo.width / photo.height;
  const wide = photos.slice(1, PHOTO_ORDER.length).reduce((best, photo) => (shape(photo) > shape(best) ? photo : best));
  return [photos[0], wide, ...photos.slice(1).filter((photo) => photo !== wide)];
}

const COPY = {
  en: {
    headline: ['Your headline goes here', 'Say one thing, clearly', 'A short line for this photo', 'What makes you different'],
    body: 'Add one sentence that explains it.',
    offer: { title: 'Your offer', body: 'What people get, for how long and at what price.', cta: 'Learn more' },
    quote: { title: 'Paste the words of a real customer here.', author: 'Name, city' },
    list: { title: 'Three reasons to choose us', items: ['First reason', 'Second reason', 'Third reason'], detail: 'Explain it in a few words.' },
  },
  it: {
    headline: ['Qui va il tuo titolo', 'Una cosa sola, detta bene', 'Una riga breve per questa foto', 'Che cosa ti rende diverso'],
    body: 'Aggiungi una frase che lo spieghi.',
    offer: { title: 'La tua offerta', body: 'Cosa si riceve, per quanto tempo e a che prezzo.', cta: 'Scopri di più' },
    quote: { title: 'Incolla qui le parole di un cliente vero.', author: 'Nome, città' },
    list: { title: 'Tre motivi per sceglierci', items: ['Primo motivo', 'Secondo motivo', 'Terzo motivo'], detail: 'Spiegalo in poche parole.' },
  },
  es: {
    headline: ['Aquí va tu titular', 'Di una sola cosa, bien dicha', 'Una línea breve para esta foto', 'Lo que te hace diferente'],
    body: 'Añade una frase que lo explique.',
    offer: { title: 'Tu oferta', body: 'Qué se recibe, durante cuánto tiempo y a qué precio.', cta: 'Saber más' },
    quote: { title: 'Pega aquí las palabras de un cliente real.', author: 'Nombre, ciudad' },
    list: { title: 'Tres motivos para elegirnos', items: ['Primer motivo', 'Segundo motivo', 'Tercer motivo'], detail: 'Explícalo en pocas palabras.' },
  },
  fr: {
    headline: ['Votre titre ici', 'Une seule idée, bien dite', 'Une ligne courte pour cette photo', 'Ce qui vous rend différent'],
    body: 'Ajoutez une phrase pour l’expliquer.',
    offer: { title: 'Votre offre', body: 'Ce que l’on reçoit, pendant combien de temps et à quel prix.', cta: 'En savoir plus' },
    quote: { title: 'Collez ici les mots d’un vrai client.', author: 'Nom, ville' },
    list: { title: 'Trois raisons de nous choisir', items: ['Première raison', 'Deuxième raison', 'Troisième raison'], detail: 'Expliquez-la en quelques mots.' },
  },
  de: {
    headline: ['Hier steht deine Überschrift', 'Sag eine Sache, aber klar', 'Eine kurze Zeile zum Foto', 'Was dich besonders macht'],
    body: 'Ergänze einen Satz, der es erklärt.',
    offer: { title: 'Dein Angebot', body: 'Was man bekommt, wie lange und zu welchem Preis.', cta: 'Mehr erfahren' },
    quote: { title: 'Füge hier die Worte eines echten Kunden ein.', author: 'Name, Stadt' },
    list: { title: 'Drei Gründe für uns', items: ['Erster Grund', 'Zweiter Grund', 'Dritter Grund'], detail: 'Erkläre ihn in wenigen Worten.' },
  },
};

export const copyFor = (language) => COPY[String(language ?? '').slice(0, 2).toLowerCase()] ?? COPY.en;

const SAMPLES = new Set(Object.values(COPY).flatMap((copy) => [...copy.headline, copy.body, copy.offer.title, copy.offer.body, copy.quote.title, copy.quote.author, copy.list.title, copy.list.detail, ...copy.list.items]));
/** True while any line is still one of the sample lines above. */
export const hasSampleText = ({ title = '', body = '', author = '', items = [] }) => [title, body, author, ...items.flatMap((item) => [item.title, item.detail])].some((line) => SAMPLES.has(line));

const plain = (value) => value.replace(/\*/g, '').trim();
/** First draft of the text under the image: the words of the post, as the website wrote them. */
export function captionOf({ layout, text: { title = '', body = '', author = '', items = [] } }) {
  const lines = layout === 'quote'
    ? [`“${plain(title)}”`, author]
    : [plain(title), body, items.map((item) => [item.title, item.detail].map(plain).filter(Boolean).join(': ')).join('\n')];
  return lines.map((line) => line.trim()).filter(Boolean).join('\n\n');
}

/** Texts found on a website. Every list may be empty: missing ones become clearly marked placeholders. */
export const emptyMaterial = Object.freeze({ hero: null, headlines: [], stories: [], features: { title: '', items: [] }, quotes: [], offer: null, photoLines: {}, ownedLines: [] });

/** Hands out texts one at a time so no sentence appears twice in the same feed. */
function createTextSource(material, copy) {
  const used = new Set();
  const fresh = (list, key = (v) => v) => {
    const found = list.find((v) => !used.has(key(v).toLowerCase()));
    if (found) used.add(key(found).toLowerCase());
    return found;
  };
  const owned = new Set(material.ownedLines);
  const free = (list, key = (v) => v) => list.filter((v) => !owned.has(key(v).replace(/\*/g, '').toLowerCase()));
  let filler = 0;
  const placeholder = (text) => ({ text, placeholder: true });
  // The third sample line talks about a photo, so it is only for posts that have one.
  const nextFiller = (asset) => {
    const lines = asset ? copy.headline : copy.headline.filter((_, i) => i !== 2);
    return lines[filler++ % lines.length];
  };
  const title = (v) => v.title;

  const source = {
    hero() {
      const { hero } = material;
      if (!hero?.title) return placeholder({ title: nextFiller(), body: copy.body });
      used.add(hero.title.toLowerCase());
      return { text: { title: hero.title, body: hero.body } };
    },
    headline(asset) {
      const own = material.photoLines[asset];
      const line = own && !used.has(own.toLowerCase()) ? fresh([own]) : fresh(asset ? free(material.headlines) : material.headlines);
      if (line) return { text: { title: line } };
      // Without photos the first posts take the real sentences, and sample text goes last.
      const story = asset ? null : fresh(material.stories, title);
      return story ? { text: story } : placeholder({ title: nextFiller(asset) });
    },
    story(asset) {
      const own = material.photoLines[asset]?.toLowerCase();
      const story = own && fresh(material.stories.filter((s) => s.title.toLowerCase() === own), title);
      // The line that stands next to the picture says more about it than a longer text about something else.
      const beside = own && !story && fresh([material.photoLines[asset]]);
      if (beside) return { text: { title: beside } };
      const told = story || fresh(asset ? free(material.stories, title) : material.stories, title);
      if (told) return { text: told };
      const line = fresh(asset ? free(material.headlines) : material.headlines);
      return line ? { text: { title: line } } : placeholder({ title: nextFiller(asset), body: copy.body });
    },
    offer() {
      const { offer } = material;
      if (!offer?.title) return placeholder({ ...copy.offer, cta: offer?.cta || copy.offer.cta });
      used.add(offer.title.toLowerCase());
      return { text: offer };
    },
    quote() {
      const quote = fresh(material.quotes, title);
      // Never invented: without a real review the post says that one is needed.
      return quote ? { text: quote } : placeholder(copy.quote);
    },
    list() {
      const { items, title: heading } = material.features;
      if (items.length < 3) return placeholder({ title: copy.list.title, items: copy.list.items.map((t) => ({ title: t, detail: copy.list.detail })) });
      [heading, ...items.map((item) => item.title)].forEach((t) => used.add(t.toLowerCase()));
      return { text: { title: heading || copy.list.title, items: items.slice(0, 4) }, placeholder: !heading };
    },
  };
  // The hero and the offer are the most recognisable lines: reserve them before anything else is chosen.
  if (material.hero?.title) used.add(material.hero.title.toLowerCase());
  if (material.offer?.title) used.add(material.offer.title.toLowerCase());
  return source;
}

export function buildFeed({ photos = [], language = 'en', material = emptyMaterial, makeId = (i) => `post-${i + 1}` }) {
  const copy = copyFor(language);
  const source = createTextSource({ ...emptyMaterial, ...material }, copy);
  const photoFor = new Map(PHOTO_ORDER.slice(0, photos.length).map((place, i) => [place, photos[i]]));
  // The list is prepared first, so its points are not used up by single headlines.
  const list = source.list();
  return PLAN.map((slot, i) => {
    const wantsPhoto = slot.layout === 'photo' || slot.layout === 'split';
    const asset = photoFor.get(i) ?? null;
    const bare = wantsPhoto && !asset;
    const { text, placeholder = false } = slot.use === 'list' ? list : source[slot.use](asset);
    const post = postSchema.parse({
      id: makeId(i),
      layout: bare ? 'statement' : slot.layout,
      theme: bare ? slot.plain : slot.theme,
      text,
      photo: { asset },
      placeholder,
    });
    return placeholder ? post : { ...post, caption: captionOf(post) };
  });
}

/** Turns a list into a carousel: cover, one slide per point, closing slide with the button. */
export function buildCarousel({ post, photo = null, cta = '', closing = '', language = 'en', makeId = (i) => `${post.id}-s${i + 1}`, id = `${post.id}-c` }) {
  const items = post.text.items.filter((item) => item.title.trim());
  const copy = copyFor(language);
  const slides = [
    photo
      ? { layout: 'photo', theme: 'base', text: { title: post.text.title }, photo: { asset: photo } }
      : { layout: 'statement', theme: 'contrast', text: { title: post.text.title } },
    ...items.map((item, i) => ({ layout: 'point', theme: i % 2 ? 'soft' : 'base', text: { eyebrow: String(i + 1), title: item.title, body: item.detail } })),
    { layout: 'offer', theme: 'accent', text: { title: closing || copy.offer.title, cta: cta || copy.offer.cta } },
  ];
  return slides.map((slide, i) => postSchema.parse({ ...slide, id: makeId(i), placeholder: hasSampleText(slide.text), caption: i === 0 ? post.caption : '', carousel: { id, index: i + 1, total: slides.length } }));
}

/** A carousel takes one place in the profile, so its slides stay together. */
export function groupsOf(posts) {
  const groups = [];
  for (const post of posts) {
    const last = groups.at(-1);
    if (post.carousel && last?.[0].carousel?.id === post.carousel.id) last.push(post);
    else groups.push([post]);
  }
  return groups;
}

/** What the profile grid shows: single posts and carousel covers. */
export const gridOf = (posts) => groupsOf(posts).map(([first]) => first);

/** Returns the same list when nothing moves, so no empty step is added to the undo history. */
export function moveGroup(posts, from, to) {
  const groups = groupsOf(posts);
  const target = Math.max(0, Math.min(groups.length - 1, to));
  if (!groups[from] || target === from) return posts;
  const [moved] = groups.splice(from, 1);
  groups.splice(target, 0, moved);
  return groups.flat();
}

/** Slide numbers after a slide was removed. A carousel with one slide left becomes a normal post. */
export function renumber(posts) {
  return groupsOf(posts).flatMap((group) => {
    if (!group[0].carousel) return group;
    if (group.length < 2) return [{ ...group[0], carousel: null }];
    return group.map((post, i) => ({ ...post, carousel: { ...post.carousel, index: i + 1, total: group.length } }));
  });
}

const words = (post) => JSON.stringify([post.text, post.caption]);

/** Puts drafted texts into the posts as they are now. What a person changed in the meantime wins. */
export function mergeTexts(posts, before, written) {
  const asked = new Map(before.map((post) => [post.id, words(post)]));
  const drafts = new Map(written.map((post) => [post.id, post]));
  return posts.map((post) => {
    const draft = drafts.get(post.id);
    if (!draft || asked.get(post.id) !== words(post)) return post;
    return { ...post, text: draft.text, caption: draft.caption, placeholder: draft.placeholder };
  });
}

const look = (post) => (post.layout === 'photo' && post.photo.asset ? `photo-${post.photo.asset}` : post.theme);

/** Pairs of posts that touch in the 3-column profile grid and share the same look. */
export function feedClashes(posts) {
  const clashes = [];
  posts.forEach((post, i) => {
    if (i % 3 < 2 && posts[i + 1] && look(posts[i + 1]) === look(post)) clashes.push([i, i + 1]);
    if (posts[i + 3] && look(posts[i + 3]) === look(post)) clashes.push([i, i + 3]);
  });
  return clashes;
}

/** Changes background colors, as few as possible, until no neighbours look the same. */
export function settleColors(posts) {
  const grid = gridOf(posts);
  const colored = (post) => post.layout !== 'photo' || !post.photo.asset;
  const touching = (i) => [i % 3 > 0 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1, i - 3, i + 3].filter((n) => grid[n]);
  for (const [a, b] of feedClashes(grid)) {
    if (look(grid[a]) !== look(grid[b])) continue;
    const i = colored(grid[b]) ? b : a;
    if (!colored(grid[i])) continue;
    const taken = new Set(touching(i).map((n) => look(grid[n])));
    const theme = THEMES.find((t) => !taken.has(t));
    if (theme) grid[i] = { ...grid[i], theme };
  }
  const changed = new Map(grid.map((post) => [post.id, post]));
  return posts.map((post) => changed.get(post.id) ?? post);
}

/** Gives new photos the places the feed plan keeps for them. Texts stay where they are. Same list when there is nothing to do. */
export function placePhotos(posts, photos) {
  const unused = photos.filter((id) => !posts.some((post) => post.photo.asset === id));
  const places = PHOTO_ORDER.filter((i) => posts[i] && !posts[i].photo.asset && !posts[i].carousel && ['statement', 'photo', 'split'].includes(posts[i].layout));
  const photoFor = new Map(places.map((place, i) => [place, unused[i]]).filter(([, asset]) => asset));
  if (!photoFor.size) return posts;
  return posts.map((post, i) => (photoFor.has(i) ? { ...post, layout: PLAN[i].layout, theme: PLAN[i].theme, photo: { ...post.photo, asset: photoFor.get(i), x: null, y: null, zoom: 1 } } : post));
}
