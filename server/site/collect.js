// Runs inside the page. Only reads: no clicks, no forms, no storage. Everything it returns is treated
// as untrusted and checked again in raw-schema.js.
/* eslint-env browser */

export function collect({ viewport, deep }) {
  const LIMIT = 7000;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const memo = new Map();

  /** Any CSS color to { hex, alpha }, letting the browser do the conversion. */
  const color = (value) => {
    if (!value || value === 'transparent') return null;
    if (memo.has(value)) return memo.get(value);
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = '#010203';
    pen.fillStyle = value;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    const result = a < 150 ? null : `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    memo.set(value, result);
    return result;
  };

  const NOTICES = '[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=onetrust i],[id*=iubenda i],noscript,template';
  const DIALOGS = '[role=dialog],[role=alertdialog],[aria-modal=true],dialog';
  const ignored = new Set();
  for (const root of document.querySelectorAll(`${NOTICES},${DIALOGS}`)) {
    if (root === document.body || root === document.documentElement || root.querySelector('main, h1')) continue;
    // Some sites use dialogs for real content: only the ones asking for consent or an email are skipped.
    if (!root.matches(NOTICES) && !/cookie|consent|gdpr|privacy|newsletter|subscribe|iscriviti|suscr[ií]b/i.test(root.textContent.slice(0, 3000))) continue;
    ignored.add(root);
    for (const child of root.querySelectorAll('*')) ignored.add(child);
  }

  const elements = [document.body, ...document.body.querySelectorAll('*')].filter((el) => !ignored.has(el)).slice(0, LIMIT);
  const info = new Map();
  const pageHeight = Math.max(document.body.scrollHeight, viewport.height);
  for (const el of elements) {
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const top = box.top + scrollY;
    // Off-canvas menus and hidden slides are not part of what people see.
    if (box.right < 4 || box.left > viewport.width - 4 || top > pageHeight || top + box.height < 0) continue;
    info.set(el, { box, top, style });
  }

  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    if (max - min < 0.08) return null;
    const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    return Math.round(((h * 60 + 360) % 360) / 24);
  };

  /** Cards, tags or categories that each have their own color say nothing about the brand. */
  const categorical = new Set();
  for (const [el] of info) {
    if (el.children.length < 3 || el.children.length > 60) continue;
    const tints = [...el.children].map((child) => {
      const nodes = [child, ...child.querySelectorAll('*')].slice(0, 12);
      for (const node of nodes) {
        const hex = info.has(node) ? color(info.get(node).style.backgroundColor) : null;
        if (hex && hue(hex) !== null) return hue(hex);
      }
      return null;
    }).filter((h) => h !== null);
    if (tints.length >= 3 && new Set(tints).size >= 3) for (const node of el.querySelectorAll('*')) categorical.add(node);
  }

  const SOCIAL = /facebook|instagram|whatsapp|wa\.me|twitter|x\.com|linkedin|youtube|tiktok|pinterest|telegram|paypal|klarna|visa|mastercard|trustpilot|apple|google/i;
  const clean = (text, max = 300) => String(text ?? '').replace(/[\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

  const emphasis = new Set();

  /** Text as written, with *stars* around words the site colors differently inside a heading. */
  const readText = (el, max = 300, mark = false) => {
    const label = el.getAttribute('aria-label');
    const base = info.get(el)?.style.color;
    let out = '';
    const walk = (node, skipHidden) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          const tint = mark && base ? getComputedStyle(child.parentElement) : null;
          const special = tint && (color(tint.color) !== color(base) || tint.backgroundClip === 'text') && child.textContent.trim();
          if (special && color(tint.color)) emphasis.add(color(tint.color));
          out += special ? child.textContent.replace(/\S(.*\S)?/s, '*$&*') : child.textContent;
        } else if (child.nodeType === 1 && !/^(SCRIPT|STYLE|SVG|svg|NOSCRIPT|IMG|VIDEO)$/.test(child.tagName)) {
          if (skipHidden && child.getAttribute('aria-hidden') === 'true') continue;
          const display = getComputedStyle(child).display;
          if (display === 'none') continue;
          const block = child.tagName === 'BR' || /^(block|flex|grid|list-item|table)/.test(display);
          if (block) out += ' ';
          walk(child, skipHidden);
          if (block) out += ' ';
        }
      }
    };
    walk(el, true);
    if (!out.trim()) walk(el, false);
    if (!out.trim() && label) out = label;
    out = clean(out, max).replace(/\*\s*\*/g, ' ').replace(/\s+([,.;:!?])/g, '$1');
    // A fully colored heading has no emphasis.
    return /^\*[^*]*\*[.!?]?$/.test(out) ? out.replace(/\*/g, '') : clean(out, max);
  };

  // Colors by role.
  const bands = [];
  const buttons = [];
  const links = {};
  const inks = {};
  const radii = [];
  let bodyBackground = color(getComputedStyle(document.body).backgroundColor) ?? color(getComputedStyle(document.documentElement).backgroundColor) ?? '#ffffff';

  for (const [el, { box, top, style }] of info) {
    const fill = color(style.backgroundColor);
    const area = Math.min(box.width, viewport.width) * Math.min(box.height, pageHeight);
    const label = clean(el.textContent, 60);
    const isControl = el.matches('button, a, [role=button], input[type=submit]');
    const href = el.getAttribute('href') ?? '';
    if (fill && box.width >= viewport.width * 0.9 && box.height >= 60) {
      // App shells stack full-page containers: only the innermost one is visible.
      const cover = [...bands].reverse().find((b) => b.el.contains(el) && area >= b.area * 0.92);
      if (cover) cover.hidden = true;
      if (area >= viewport.width * pageHeight * 0.9) bodyBackground = fill;
      bands.push({ el, hex: fill, area, categorical: categorical.has(el), footer: Boolean(el.closest('footer')) });
    }
    if (isControl && label && label.length <= 40 && box.height >= 26 && box.height <= 96 && box.width >= 44 && box.width <= 480) {
      const border = parseFloat(style.borderTopWidth) > 0 ? color(style.borderTopColor) : null;
      const before = color(getComputedStyle(el, '::before').backgroundColor);
      const paint = fill ?? before;
      if ((paint || border) && !SOCIAL.test(href + el.className)) {
        buttons.push({
          fill: paint, border, ink: color(style.color) ?? '#000000', label, top, height: box.height, width: box.width,
          radius: Math.min(parseFloat(style.borderTopLeftRadius) || 0, box.height / 2),
          percent: /%/.test(style.borderTopLeftRadius), header: Boolean(el.closest('header, nav')), categorical: categorical.has(el),
        });
      }
    }
    if (el.tagName === 'A' && label && !fill) {
      const hex = color(style.color);
      if (hex) links[hex] = (links[hex] ?? 0) + 1;
    }
    if (!isControl && (fill || el.tagName === 'IMG') && box.width > 180 && box.width < viewport.width * 0.8 && box.height > 120) {
      radii.push(Math.min(parseFloat(style.borderTopLeftRadius) || 0, 60));
    }
  }

  const FRAMEWORK = /^--(wp--|tw-|bs-|el-|chakra|mantine|ant-|mdc-|swiper|toastify|framer-|p-|colou?rs?-(slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d)/;
  const NOT_BRAND = /(error|danger|destructive|invalid|warn|success|info|alert|notice|disabled|placeholder|skeleton|overlay|shadow|focus|ring|hover|foreground|-fg|on-|text|border|sale)/i;
  const tokens = [];
  const rootStyle = getComputedStyle(document.documentElement);
  for (const name of rootStyle) {
    if (!name.startsWith('--') || FRAMEWORK.test(name) || NOT_BRAND.test(name) || !/(brand|primary|accent|main|cta|highlight|theme)/i.test(name)) continue;
    const value = rootStyle.getPropertyValue(name).trim();
    const channels = /^\d+(\.\d+)?[ ,]+\d+(\.\d+)?%?[ ,]+\d+(\.\d+)?%?$/.test(value) ? (value.includes('%') ? `hsl(${value})` : `rgb(${value})`) : value;
    if (!CSS.supports('color', channels)) continue;
    const hex = color(channels);
    if (hex && tokens.length < 40) tokens.push({ name: name.slice(0, 60), hex });
  }

  // Typography.
  const type = [];
  for (const [el, { box, top, style }] of info) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const isHeading = /^H[1-4]$/.test(el.tagName);
    if (own.length < 2 && !isHeading) continue;
    const size = parseFloat(style.fontSize);
    if (!(size > 0)) continue;
    const letters = own.replace(/[^\p{L}]/gu, '');
    const hex = color(style.color);
    if (hex) inks[hex] = (inks[hex] ?? 0) + own.length;
    type.push({
      heading: isHeading ? Number(el.tagName[1]) : 0, hidden: false,
      size, chars: Math.min(own.length, 2000), top, width: box.width,
      stack: style.fontFamily.slice(0, 300), weight: Number(style.fontWeight) || 400, italic: style.fontStyle === 'italic',
      upper: style.textTransform === 'uppercase' || (letters.length > 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()),
      lower: style.textTransform === 'lowercase' || (isHeading && letters.length > 5 && letters === letters.toLowerCase()),
      tracking: (parseFloat(style.letterSpacing) || 0) / size,
      lineHeight: (parseFloat(style.lineHeight) || size * 1.2) / size,
      centered: style.textAlign === 'center' || (box.width < viewport.width * 0.7 && Math.abs(box.left + box.width / 2 - viewport.width / 2) < 12 && box.width > 60),
      color: hex ?? '#000000',
    });
  }
  // Titles waiting for a scroll animation are invisible, but their style is already final.
  for (const el of [...document.querySelectorAll('h1, h2, h3')].filter((h) => !info.has(h) && !ignored.has(h)).slice(0, 30)) {
    const style = getComputedStyle(el);
    const inner = [el, ...el.querySelectorAll('*')].find((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 2));
    if (!inner || style.display === 'none') continue;
    const s = getComputedStyle(inner);
    const size = parseFloat(s.fontSize);
    if (!(size > 0)) continue;
    type.push({
      heading: Number(el.tagName[1]), size, chars: Math.min(clean(el.textContent).length, 200), top: 0, width: 0, hidden: true,
      stack: s.fontFamily.slice(0, 300), weight: Number(s.fontWeight) || 400, italic: false, upper: s.textTransform === 'uppercase', lower: s.textTransform === 'lowercase',
      tracking: (parseFloat(s.letterSpacing) || 0) / size, lineHeight: (parseFloat(s.lineHeight) || size * 1.2) / size, centered: s.textAlign === 'center', color: color(s.color) ?? '#000000',
    });
  }
  type.sort((a, b) => b.size * Math.min(b.chars, 60) * (1 + b.heading) - a.size * Math.min(a.chars, 60) * (1 + a.heading));

  // Text worth reusing.
  const visibleText = (el) => info.has(el);
  const headings = [...document.querySelectorAll('h1, h2, h3')].filter(visibleText);
  const nextParagraph = (heading) => {
    let scope = heading;
    for (let i = 0; i < 3 && scope; i += 1) {
      for (let next = scope.nextElementSibling; next; next = next.nextElementSibling) {
        if (/^H[1-3]$/.test(next.tagName) || next.querySelector?.('h1, h2, h3')) break;
        const p = next.matches('p') ? next : next.querySelector('p');
        const text = p && visibleText(p) ? readText(p, 400) : '';
        if (text.length > 20) return text;
      }
      scope = scope.parentElement;
    }
    return '';
  };
  const texts = headings.slice(0, 80).map((el) => ({
    level: Number(el.tagName[1]), text: readText(el, 200, true), body: nextParagraph(el), top: info.get(el).top,
    size: parseFloat(info.get(el).style.fontSize), footer: Boolean(el.closest('footer, nav, aside')),
  })).filter((t) => t.text);

  const groups = [];
  for (const parent of info.keys()) {
    if (groups.length >= 12 || parent.children.length < 3 || parent.children.length > 12 || parent.closest('nav, footer, header')) continue;
    const items = [...parent.children].map((child) => {
      const title = child.querySelector('h2, h3, h4, h5, dt, strong');
      const detail = child.querySelector('p, dd');
      if (!title || !visibleText(title) || child.querySelectorAll('h2, h3, h4').length > 1) return null;
      return { title: readText(title, 120), detail: detail ? readText(detail, 260) : '' };
    });
    if (items.filter(Boolean).length < 3 || items.filter(Boolean).length < items.length * 0.7) continue;
    let scope = parent;
    let title = '';
    for (let i = 0; i < 4 && scope && !title; i += 1) {
      for (let previous = scope.previousElementSibling; previous && !title; previous = previous.previousElementSibling) {
        const heading = previous.matches('h1, h2, h3') ? previous : previous.querySelector('h1, h2, h3');
        if (heading) title = readText(heading, 160);
      }
      scope = scope.parentElement;
    }
    groups.push({ title, items: items.filter(Boolean).slice(0, 8) });
  }

  // Only words that the page itself presents as a customer's: a pull quote in an article is not a review.
  const REVIEW = '[class*=testimonial i], [id*=testimonial i], [class*=review i], [id*=review i], [class*=recension i], [class*=opinion i], [itemprop=review]';
  const presentedAsReview = (el) => {
    const title = el.closest('section')?.querySelector('h1, h2, h3')?.textContent ?? '';
    return /\bsay\b|review|testimonial|customer|client|recension|dicono|opinion|avis|kunden/i.test(title);
  };
  const quotes = [...document.querySelectorAll('blockquote, [itemprop=reviewBody], [class*=testimonial i] p, [class*=review i] p')]
    .filter((el) => visibleText(el) && (el.closest(REVIEW) || presentedAsReview(el))).slice(0, 30).map((el) => {
      const root = el.closest('figure, li, article, [class*=card i], [class*=item i]') ?? el.parentElement;
      const author = root?.querySelector('cite, figcaption, [itemprop=author], [class*=author i], [class*=name i]');
      return { text: readText(el, 400), author: author && author !== el && !author.contains(el) ? readText(author, 90) : '' };
    });

  // Images.
  const best = (img) => {
    const set = (img.getAttribute('srcset') ?? '').split(/,\s+/).map((part) => part.trim().split(/\s+/)).filter(([url, size]) => url && /^\d+w$/.test(size ?? ''))
      .map(([url, size]) => ({ url, w: parseInt(size, 10) })).filter((o) => o.w <= 2800).sort((a, b) => b.w - a.w);
    return set[0]?.url ?? img.currentSrc ?? img.src;
  };
  const absolute = (url) => {
    try {
      const parsed = new URL(url, document.baseURI);
      return /^https?:$/.test(parsed.protocol) ? parsed.href.slice(0, 2000) : null;
    } catch {
      return null;
    }
  };
  /** The heading a picture belongs to: the only one in the smallest block that holds both. */
  const headingNear = (el) => {
    for (let scope = el.parentElement, i = 0; scope && i < 6 && scope !== document.body; scope = scope.parentElement, i += 1) {
      const found = scope.querySelectorAll('h1, h2, h3, h4');
      if (found.length === 1) return readText(found[0], 200, true);
      if (found.length > 1) return '';
    }
    return '';
  };
  const images = [];
  // Titles next to pictures too small to be used, such as product cards: they describe that picture and no other.
  const captions = new Set();
  for (const [el, { box, top, style }] of info) {
    if (images.length >= 80) break;
    if (el.closest('header, nav, footer') && box.height < 200) continue;
    if (el.tagName === 'IMG' && box.width >= 90 && box.height >= 90 && captions.size < 120) captions.add(headingNear(el));
    if (el.tagName === 'IMG' && el.naturalWidth >= 500 && el.naturalHeight >= 400) {
      images.push({ src: absolute(best(el)), alt: clean(el.alt, 160), near: headingNear(el), area: box.width * box.height, top, width: el.naturalWidth, height: el.naturalHeight });
    } else if (box.width >= 500 && box.height >= 300) {
      const match = /url\(["']?(.*?)["']?\)/.exec(style.backgroundImage);
      if (match && !match[1].startsWith('data:')) images.push({ src: absolute(match[1]), alt: '', near: headingNear(el), area: box.width * box.height, top, width: 0, height: 0 });
    }
  }

  // Logo candidates get a number so the caller can come back and photograph the best one.
  const logos = [];
  const home = new URL('/', location.href).href;
  if (deep) {
    for (const el of document.querySelectorAll('svg, img')) {
      if (!info.has(el) || el.parentElement?.closest('svg')) continue;
      const { box, top } = info.get(el);
      if (box.width < 16 || box.height < 12 || box.width > 520 || box.height > 260 || top > viewport.height * 1.2) continue;
      const link = el.closest('a');
      const names = [el, el.parentElement, link].map((n) => `${n?.getAttribute?.('class') ?? ''} ${n?.id ?? ''} ${n?.getAttribute?.('alt') ?? ''} ${n?.getAttribute?.('aria-label') ?? ''} ${n?.getAttribute?.('src') ?? ''}`).join(' ');
      let score = 0;
      if (/logo|wordmark/i.test(names)) score += 4;
      if (link && [home, location.href].includes(link.href)) score += 4;
      if (el.closest('header, nav')) score += 2;
      if (top < 160) score += 1;
      if (box.width / box.height > 1.6) score += 1;
      if (/icon|menu|cart|search|arrow|chevron|flag|user|burger/i.test(names)) score -= 5;
      if (SOCIAL.test(link?.href.replace(location.origin, '') ?? '')) score -= 6;
      if (el.closest('button')) score -= 4;
      if (score >= 5) {
        el.setAttribute('data-ifpg-logo', String(logos.length));
        logos.push({ index: logos.length, svg: el.tagName.toLowerCase() === 'svg', src: el.tagName === 'IMG' ? absolute(best(el)) : null, width: box.width, height: box.height, score, tint: color(getComputedStyle(el).color) ?? '#000000' });
      }
    }
  }

  const meta = (selector) => clean(document.querySelector(selector)?.getAttribute('content'), 400);
  const organisations = [];
  for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 12)) {
    try {
      const nodes = [JSON.parse(script.textContent)].flat().flatMap((n) => [n, ...(n?.['@graph'] ?? [])]);
      for (const node of nodes) if (/Organization|LocalBusiness|Store|Restaurant|WebSite|Brand|Corporation/i.test(String(node?.['@type'])) && typeof node.name === 'string') organisations.push(clean(node.name, 80));
    } catch { /* invalid JSON-LD is common */ }
  }

  const internal = [...document.querySelectorAll('a[href]')].slice(0, 400).filter((a) => a.origin === location.origin && a.pathname !== location.pathname && !/\.(pdf|zip|jpe?g|png)$/i.test(a.pathname))
    .map((a) => ({ href: a.origin + a.pathname, text: clean(a.textContent, 60), nav: Boolean(a.closest('header, nav')) }));

  return {
    title: clean(document.title, 200),
    siteName: meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]'),
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    language: clean(document.documentElement.lang, 12),
    themeColor: color(document.querySelector('meta[name="theme-color"]')?.content),
    shareImage: absolute(meta('meta[property="og:image"]')) ?? null,
    organisations: organisations.slice(0, 8),
    bodyBackground, pageHeight,
    textLength: clean(document.body.innerText, 5000).length,
    bands: bands.filter((b) => !b.hidden).slice(0, 300).map(({ hex, area, categorical: c, footer }) => ({ hex, area, categorical: c, footer })), buttons: buttons.slice(0, 120),
    links: Object.entries(links).slice(0, 40).map(([hex, count]) => ({ hex, count })),
    inks: Object.entries(inks).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([hex, count]) => ({ hex, count })),
    emphasis: [...emphasis].slice(0, 10),
    tokens, radii: radii.slice(0, 200), type: type.slice(0, 160),
    texts, groups, quotes: quotes.filter((q) => q.text), images: images.filter((i) => i.src), captions: [...captions].filter(Boolean), logos: logos.sort((a, b) => b.score - a.score).slice(0, 6),
    internal: internal.slice(0, 200),
  };
}
