// From a pasted address to a brand kit: opens the site, reads it, decides what each thing is for.
import { randomUUID } from 'node:crypto';
import { buildFeed, widestSecond } from '../../engine/feed.js';
import { kitSchema } from '../../engine/schema.js';
import { defaultGuard, parsePublicUrl, safeFetch } from '../net.js';
import { SiteError, VIEWPORT, openBrowser, visit } from './browser.js';
import { collect } from './collect.js';
import { fontShape } from './font-shape.js';
import { interpretColors } from './interpret-colors.js';
import { interpretName, interpretText, isClosed } from './interpret-text.js';
import { genericOf, interpretType } from './interpret-type.js';
import { matchFont } from './match-fonts.js';
import { fetchPhotos, logoVersions, readLogo } from './pictures.js';
import { rawSchema, shapeSchema } from './raw-schema.js';
import { isAllowedByRobots, parseRobots } from './robots.js';

export { SiteError };

const EXTRA_PAGES = 2;
const DEADLINE = 60_000;
const INTERESTING = [/about|chi-siamo|story|storia|our-|nosotros|a-propos/i, /collection|gallery|galleria|portfolio|work|lavori|projects|progetti|menu|shop|products|prodotti/i, /services|servizi|servicios|features|treatments|trattamenti|classes|rooms/i];

const readPage = async (page, deep) => rawSchema.parse(await page.evaluate(collect, { viewport: VIEWPORT, deep }));

async function measureFont(page, stack, weight) {
  const source = `(${fontShape.toString()})(document.createElement('canvas').getContext('2d', { willReadFrequently: true }), ${JSON.stringify(stack)}, ${Number(weight)})`;
  const result = shapeSchema.safeParse(await page.evaluate(source).catch(() => null));
  return result.success ? result.data : null;
}

/** Up to two inner pages that usually have photos and sentences, if the site allows it. */
async function chooseExtraPages(raw, url, { guard, anyPort }) {
  let rules = [];
  try {
    const robots = await safeFetch(new URL('/robots.txt', url).href, { guard, anyPort, maxBytes: 300_000, timeout: 4000 });
    if (robots.status === 200) rules = parseRobots(robots.body.toString('utf8'));
  } catch { /* no robots.txt means no restrictions */ }
  const links = raw.internal.filter((l) => l.nav).concat(raw.internal.filter((l) => !l.nav)).filter((l) => isAllowedByRobots(rules, new URL(l.href).pathname));
  const chosen = [];
  for (const pattern of INTERESTING) {
    const link = links.find((l) => pattern.test(new URL(l.href).pathname) && !chosen.includes(l.href));
    if (link && chosen.length < EXTRA_PAGES) chosen.push(link.href);
  }
  return chosen;
}

/**
 * Reads a website and returns `{ kit, posts, assets, report }`. Nothing is saved here.
 * `onStep(name)` is called as the work advances.
 */
export async function readSite(input, { fonts, guard = defaultGuard, onStep = () => {}, anyPort = false, deadline = DEADLINE } = {}) {
  let url;
  try {
    url = parsePublicUrl(input, { anyPort });
    guard.check(url.hostname);
  } catch (error) {
    throw new SiteError(error.code === 'EBLOCKED' ? 'private-address' : 'invalid-url');
  }
  onStep('opening');
  const browser = await openBrowser({ guard, ports: anyPort ? 'any' : undefined });
  let timer;
  const tooLong = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new SiteError('site-timeout')), deadline);
  });
  try {
    return await Promise.race([read(browser, url, { fonts, guard, onStep, anyPort }), tooLong]);
  } finally {
    clearTimeout(timer);
    await browser.close();
  }
}

async function openHome(browser, url, input) {
  try {
    return await visit(browser, url.href);
  } catch (error) {
    // Small sites sometimes answer only on http.
    if (error.code === 'site-unreachable' && url.protocol === 'https:' && !/^https:/i.test(input)) return visit(browser, url.href.replace(/^https:/, 'http:'));
    throw error;
  }
}

async function read(browser, url, { fonts, guard, onStep, anyPort }) {
  const page = await openHome(browser, url, url.href.startsWith('https:') ? '' : url.href);
  onStep('reading');
  let raw;
  try {
    raw = await readPage(page, true);
  } catch (error) {
    throw new SiteError('site-unreadable', error.message);
  }
  if (raw.textLength < 40 && !raw.images.length) throw new SiteError('site-empty');
  if (isClosed(raw)) throw new SiteError('site-closed');

  const type = interpretType(raw);
  const [headingShape, bodyShape] = [await measureFont(page, type.stacks.heading, type.weights.heading), await measureFont(page, type.stacks.body, type.weights.body)];

  const [extra, found] = await Promise.all([
    chooseExtraPages(raw, url, { guard, anyPort }).then((links) => Promise.all(links.map(async (href) => {
      try {
        const inner = await visit(browser, href, { timeout: 9000, scroll: 5 });
        const data = await readPage(inner, false);
        await inner.close();
        return data;
      } catch {
        return null;
      }
    }))).then((pages) => pages.filter(Boolean)),
    readLogo(page, raw.logos),
  ]);

  onStep('styling');
  const { colors, candidates, notes } = interpretColors({ ...raw, logoInks: found?.facts.colors.map((c) => ({ hex: c.hex, colorful: true })).slice(0, 2) ?? [] }, VIEWPORT);
  const [heading, body] = await Promise.all([
    matchFont({ family: type.requested.heading, weight: type.weights.heading, shape: headingShape, generic: genericOf(type.stacks.heading) }, fonts),
    matchFont({ family: type.requested.body, weight: type.weights.body, shape: bodyShape, generic: genericOf(type.stacks.body) }, fonts),
  ]);

  onStep('photos');
  const images = [raw, ...extra].flatMap((p, i) => p.images.map((image) => ({ ...image, area: image.area / (i + 1) })));
  const [photos, logos] = await Promise.all([
    // The image a site gives for sharing is left out on purpose: it nearly always has a logo or a title on it.
    fetchPhotos(images, { guard, anyPort, referer: `${url.origin}/` }).then(widestSecond),
    found ? logoVersions(found, colors) : { light: null, dark: null },
  ]);

  const { material, kept, cta, samples, lineFor } = interpretText(raw, extra);
  const photoLines = Object.fromEntries(photos.map((p) => [p.id, lineFor(p.origin)]).filter(([, line]) => line));
  const finalUrl = new URL(page.url());
  const language = raw.language.slice(0, 2).toLowerCase() || 'en';
  const assets = Object.fromEntries([...photos, logos.light, logos.dark].filter(Boolean).map((a) => [a.id, a]));
  const report = [
    ...notes,
    !found && 'logo-missing',
    found && (!logos.light || !logos.dark) && 'logo-one-background',
    !photos.length && 'photos-missing',
    !heading.exact && 'heading-font-replaced',
    !body.exact && 'body-font-replaced',
    !material.quotes.length && 'quotes-missing',
  ].filter(Boolean);

  const kit = kitSchema.parse({
    id: randomUUID().slice(0, 8),
    name: interpretName(raw, finalUrl.hostname),
    website: finalUrl.origin,
    colors,
    fonts: { heading: heading.font, body: body.font },
    style: type.style,
    logo: { light: logos.light?.id ?? null, dark: logos.dark?.id ?? null },
    photos: photos.map((p) => p.id),
    voice: { language, cta, description: raw.description, samples, material: { ...kept, photoLines } },
    source: { url: finalUrl.href.slice(0, 300), readAt: new Date().toISOString(), requestedFonts: { heading: type.requested.heading, body: type.requested.body }, notes: report },
  });
  onStep('composing');
  return { kit, posts: buildFeed({ photos: kit.photos, language, material: { ...material, photoLines } }), assets, details: { candidates, pages: 1 + extra.length, blocked: [...browser.blocked] } };
}
