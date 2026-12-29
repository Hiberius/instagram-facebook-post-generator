// Picks sentences from the site that work as posts. Nothing is invented: what is missing stays missing.

const BORING = /^((select|choose|pick|scegli|seleziona|elige) .*|from the .*|newsroom|faq|faqs|blog|news|menu|home|contact( us)?|contatti|contattaci|newsletter|follow us|seguici|cookie|privacy|legal|quick links|links|shop|cart|search|cerca|login|sign (in|up)|subscribe|iscriviti|about( us)?|chi siamo|servizi|services|categories|categorie|tags?|share|comments?|related|you (may|might) also like|potrebbe interessarti|good to know|what (they|people|customers|clients) say|cosa dicono.*|dicono di noi|as seen (in|on)|how it works|come funziona|why choose us|perch[eé] sceglierci|learn more|read more|leggi tutto|explore.*|discover.*|m[aá]s de .*|latest.*|ultim[ei] .*|featured.*|trending.*|best ?sellers?|new arrivals|nuovi arrivi|our (team|story|products|services|clients)|domande frequenti|frequently asked questions|recently viewed|reviews?|recensioni|testimonials?|footer|navigation|navigazione|info|information|informazioni|resources|risorse|company|azienda|product|products|prodotti|support|assistenza|follow|social|all products|tutti i prodotti|todos los productos|shop (by|all)( .*)?|acquista per .*|comprar por .*|(\S+ ){0,3}logo)$/i;
const PRICE = /([€$£]\s?\d|\d[\d.,]*\s?(€|\$|£|eur|usd|euro)\b)/i;
const OFFER = /(\bfree\b(?!dom)|gratis|gratuit|omaggio|\d+\s?% (off|di sconto|dto)|sconto|discount|\bsave \d|risparmi|free trial|prova gratuita|no credit card|senza carta|saldi|rebajas)/i;
/** An offer in English, a form of "to come out" in Spanish and salt in Italian. */
const SALE = /\bsale\b/i;
const STARTING_PRICE = /\b(from|only|just|da|solo|a soli|desde|ab|month|mese|mes|mo)\b/i;
const isOffer = (t, language) => OFFER.test(t.text) || (language.startsWith('en') && SALE.test(t.text)) || (PRICE.test(t.text) && STARTING_PRICE.test(t.text)) || /\d+\s?% (off|di sconto)/i.test(t.body);
/** Weather, scores, counters and prices are data, not sentences. */
const DATA = /[°º]|\d+\s*[/:]\s*\d+/;
const DATE = /\b(20\d\d|\d{1,2}[/.]\d{1,2}([/.]\d{2,4})?)\b/;

/** Notices of a shop's software: they are about an order, not about the brand. */
const NOTICE = /out of stock|sold out|notify me|enter your (e-?mail|address)|add to (cart|bag)|non è (al momento |più )?disponibile|esaurito|inserisci (il tuo|la tua)|aggiungi al carrello|agotado|no disponible|introduce tu|añadir al carrito|rupture de stock|ausverkauft|nicht verfügbar/i;

const words = (text) => text.replace(/\*/g, '').split(/\s+/).filter(Boolean).length;
const bare = (text) => text.replace(/\*/g, '').trim();
const tidy = (text) => bare(text) && text.trim().replace(/\s+/g, ' ');

/** Shortens at the end of a sentence. Returns '' rather than a sentence cut in half. */
export function trimSentence(text, max) {
  // What is left of a sentence split by a link starts with its punctuation: ") That is not a small thing."
  const clean = (tidy(text) || '').replace(/^(\*?[)\].,;:!?…”»]+\*?|\s)+/, '');
  if (NOTICE.test(clean)) return '';
  if (clean.length <= max) return clean;
  const sentences = clean.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [];
  let out = '';
  for (const sentence of sentences) {
    if ((out + sentence).trim().length > max) break;
    out += sentence;
  }
  return out.trim();
}

function usableTitle(text, { min = 2, max = 72, maxWords = 12 } = {}) {
  const plain = bare(text);
  const count = words(text);
  return count >= min && count <= maxWords && plain.length <= max && !BORING.test(plain) && !NOTICE.test(plain) && !/https?:|@|©|\||→/.test(plain) && !DATA.test(plain) && !/^\d+$/.test(plain);
}

/** Review widgets put the date, the language and the product in the same line as the name. */
const cleanAuthor = (text) => bare(text).split(/\s+(?=\d)|\s*[|·•]\s*|\s+(?:written|verified|scritt|verificat|translated|tradott)/i)[0].replace(/^[-–—\s]+|[,\s]+$/g, '').slice(0, 80);

/** The explanation of a point sometimes starts by repeating its title. */
const withoutTitle = (detail, title) => (bare(detail).toLowerCase().startsWith(bare(title).toLowerCase()) ? bare(detail).slice(bare(title).length).replace(/^[\s.:–—-]+/, '') : detail);

const unique = (list, key) => {
  const seen = new Set();
  return list.filter((item) => {
    const id = bare(key(item)).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return id && !seen.has(id) && seen.add(id);
  });
};

export function interpretText(raw, extra = []) {
  const all = [raw, ...extra];
  const texts = all.flatMap((page, i) => page.texts.filter((t) => !t.footer).map((t) => ({ ...t, page: i })));

  const mainTitles = raw.texts.filter((t) => !t.footer && t.top < 1600 && words(t.text) >= 2 && bare(t.text).length <= 140 && !BORING.test(bare(t.text)) && !NOTICE.test(t.text));
  const heroSource = mainTitles.find((t) => t.level === 1) ?? [...mainTitles].sort((a, b) => b.size - a.size)[0];
  const hero = heroSource ? { title: tidy(heroSource.text), body: trimSentence(heroSource.body || raw.description, 170) } : null;
  const isHero = (t) => hero && bare(t.text).toLowerCase() === bare(hero.title).toLowerCase();

  const lists = all.flatMap((page) => page.groups)
    .map((group) => ({
      title: usableTitle(group.title, { max: 80, maxWords: 14 }) ? tidy(group.title) : '',
      items: unique(group.items.filter((item) => bare(item.title).length >= 3 && bare(item.title).length <= 44 && !PRICE.test(item.title + item.detail) && !DATE.test(item.title)), (item) => item.title)
        .map((item) => ({ ...item, detail: withoutTitle(item.detail, item.title) }))
        .map((item) => ({ title: bare(item.title), detail: /\p{L}{3}/u.test(item.detail) && item.detail.length > 8 ? trimSentence(item.detail, 120) : '' }))
        // Points without an explanation next to points that have one look like a mistake.
        .filter((item, _, items) => item.detail || !items.some((other) => other.detail)),
    }))
    .filter((group) => group.items.length >= 3 && (group.title || group.items.every((item) => item.detail)))
    // Products and articles also come in rows; points worth listing have a short explanation.
    .sort((a, b) => score(b) - score(a));
  const features = lists[0] ?? { title: '', items: [] };
  function score(group) {
    return group.items.filter((i) => i.detail).length * 2 + (group.title ? 3 : 0) - Math.max(0, group.items.length - 5);
  }

  const taken = new Set([features.title, ...features.items.map((i) => i.title)].map((t) => bare(t).toLowerCase()));
  const offerSource = unique(texts.filter((t) => usableTitle(t.text, { max: 60 }) && !taken.has(bare(t.text).toLowerCase()) && !DATE.test(t.text)), (t) => t.text).find((t) => !isHero(t) && isOffer(t, raw.language));
  const titles = unique(texts.filter((t) => usableTitle(t.text) && !isHero(t) && !taken.has(bare(t.text).toLowerCase()) && !DATE.test(t.text)), (t) => t.text);
  const stories = titles.map((t) => ({ title: tidy(t.text), body: trimSentence(t.body, 170) })).filter((s) => s.body.length >= 30 && !DATE.test(s.body)).slice(0, 30);
  const storyTitles = new Set(stories.map((s) => s.title));
  const headlines = titles.filter((t) => words(t.text) >= 3 && bare(t.text).length <= 60 && !isOffer(t, raw.language)).map((t) => tidy(t.text)).filter((t) => !storyTitles.has(t)).slice(0, 50);

  const quotes = unique(all.flatMap((page) => page.quotes).filter((q) => q.text.length >= 30 && q.text.length <= 240 && !/https?:/.test(q.text) && q.author && !/^(foto|photo|image|immagine|©|crediti|credits?)\b/i.test(q.author)), (q) => q.text)
    .map((q) => {
      // Some sites keep the signature inside the quote.
      const text = bare(q.text);
      const author = bare(q.author);
      const words = author && text.endsWith(author) ? text.slice(0, -author.length) : text;
      return { title: words.replace(/^["“”«»'\s]+|["“”«»'\s–—-]+$/g, '').trim(), author: cleanAuthor(author) };
    }).filter((q) => q.author && q.title.length >= 25).slice(0, 12);

  const ctas = raw.buttons.filter((b) => b.fill && !b.categorical && words(b.label) <= 5 && b.label.length <= 28 && !/cookie|accept|accett|menu|close|chiudi|cart|login|accedi|sign in|search|cerca|website|country|region|language|paese|lingua|sito|país|idioma/i.test(b.label));
  const cta = [...ctas].sort((a, b) => Number(b.top > 60 && b.top < 1200) - Number(a.top > 60 && a.top < 1200) || a.top - b.top)[0]?.label ?? '';
  const offer = offerSource ? { title: tidy(offerSource.text), body: trimSentence(offerSource.body, 150), cta } : null;

  /** A line about the picture itself, when the site puts the two together. */
  const lineFor = (image) => (usableTitle(image.near, { max: 64 }) && !DATE.test(image.near) && !PRICE.test(image.near) ? tidy(image.near) : '');

  // Titles that sit next to a picture describe that picture: they must not end up on a different one.
  const owned = new Set(all.flatMap((page) => [...page.images.map((image) => image.near), ...page.captions]).map((title) => bare(title).toLowerCase()).filter(Boolean));

  return {
    lineFor,
    material: {
      ownedLines: [...owned], hero,
      headlines: headlines.filter((h) => h !== offer?.title), stories: stories.filter((s) => s.title !== offer?.title), features: fitting(features), quotes, offer: offer ?? (cta ? { title: '', body: '', cta } : null) },
    cta,
    /** For the posts that come after the first nine. */
    kept: {
      stories: [hero?.title && hero.body ? hero : null, ...stories].filter((s) => s && s.title !== offer?.title),
      lines: [hero?.title && !hero.body ? hero.title : null, ...headlines].filter((h) => h && h !== offer?.title),
      quotes,
      lists: unique(lists.filter((list) => list.title), (list) => list.title).slice(0, 8).map(fitting),
      ownedLines: [...owned].filter((line) => line.length <= 240).slice(0, 200),
    },
    samples: [hero?.title, ...stories.map((s) => s.title), ...headlines].filter(Boolean).map(bare).slice(0, 14),
  };
}

/** Said only by a website that is closed. "Maintenance" alone does not count: boilers and gardens need it too. */
const CLOSED = /\b(under|down for|for scheduled|scheduled|system|site|website) maintenance\b|maintenance mode|we(’|')?(ll| will) be (right )?back|\bbe right back\b|temporarily unavailable|sito in (manutenzione|costruzione)|torn(iamo|eremo) (presto|subito|online)|(web|sitio|página) en (mantenimiento|construcci[oó]n)|volvemos (pronto|enseguida)|site en (maintenance|travaux|construction)|de retour bient[oô]t|wartungs(arbeiten|modus)|website (is )?under construction/i;
/** Also said by open websites, about a product or a building: it counts only when there is almost nothing else. */
const NOT_YET = /coming soon|back soon|launching soon|under construction|in manutenzione|in costruzione|prossimamente|pr[oó]ximamente|en construcci[oó]n|bient[oô]t|demn[aä]chst|im aufbau/i;
const SHORT_PAGE = 900;
const ALMOST_EMPTY = 260;

/** A page that only says "come back later" answers like a normal one, but there is no brand to read in it. */
export function isClosed(raw) {
  if (raw.textLength > SHORT_PAGE || raw.internal.length > 25) return false;
  const loudest = [...raw.texts].sort((a, b) => b.size - a.size).slice(0, 3).flatMap((t) => [t.text, t.body]);
  const said = [raw.title, ...loudest].join(' \n ');
  return CLOSED.test(said) || (raw.textLength < ALMOST_EMPTY && NOT_YET.test(said));
}

/** Four points when they are short, three when they need the room. */
const ROOM_FOR_FOUR = 260;
const fitting = ({ title, items }) => {
  const long = [title, ...items.flatMap((item) => [item.title, item.detail])].join('').length > ROOM_FOR_FOUR;
  return { title, items: items.slice(0, long ? 3 : 4) };
};

/** The brand name, preferring what the site declares about itself over the page title. */
export function interpretName(raw, hostname) {
  const root = hostname.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9]/gi, '').toLowerCase();
  const parts = raw.title.split(/\s+[|·•–—-]\s+|:\s+/).map((s) => s.trim()).filter(Boolean);
  const options = [raw.siteName, ...raw.organisations, ...parts].map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 40);
  const squash = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
  const match = options.find((s) => squash(s) && (squash(s) === root || root.startsWith(squash(s)) || squash(s).startsWith(root)));
  const name = match ?? options.find((s) => words(s) <= 4) ?? hostname.replace(/^www\./, '').split('.')[0];
  return name.slice(0, 80);
}
