// Typography and shape: which fonts the site really uses for titles and text, and how it sets them.

const ICONS = /icon|awesome|symbols|glyph|emoji|dashicon|swiper|slick/i;
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'blinkmacsystemfont', 'inherit', 'initial']);

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** First real family of a CSS stack, without the prefixes and suffixes that build tools add. */
export function primaryFamily(stack) {
  for (const part of String(stack).split(',')) {
    let name = part.trim().replace(/^["']|["']$/g, '');
    // "system-ui, Segoe UI, Roboto..." means the font of the device, not a choice of the brand.
    if (GENERIC.has(name.toLowerCase())) return '';
    if (!name || ICONS.test(name)) continue;
    name = name.replace(/^__/, '').replace(/_[0-9a-f]{6}$/i, '').replace(/_/g, ' ');
    if (/fallback/i.test(name)) continue;
    name = name.replace(/[-\s]?(variable|var|vf)$/i, '').replace(/[-\s](regular|roman|book|medium|semi-?bold|bold|black|light|thin|web|webfont|std|pro)$/i, '').trim();
    if (!name.includes(' ') && /[a-z][A-Z]/.test(name)) name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
    if (name) return name.slice(0, 80);
  }
  return '';
}

export const genericOf = (stack) => {
  const names = String(stack).toLowerCase().split(',').map((s) => s.trim());
  if (names.some((n) => n === 'serif' || n === 'ui-serif')) return 'serif';
  if (names.some((n) => n.includes('monospace'))) return 'monospace';
  return 'sans-serif';
};

function weightedMedian(items, value, weight) {
  const sorted = [...items].sort((a, b) => value(a) - value(b));
  const total = sorted.reduce((n, item) => n + weight(item), 0);
  let sum = 0;
  for (const item of sorted) {
    sum += weight(item);
    if (sum >= total / 2) return value(item);
  }
  return 0;
}

/** The family that carries most of the visible weight, not the single largest word on the page. */
function dominant(items, weight) {
  const totals = new Map();
  for (const item of items) {
    const key = primaryFamily(item.stack) || `:${genericOf(item.stack)}`;
    totals.set(key, (totals.get(key) ?? 0) + weight(item));
  }
  const [key] = [...totals].sort((a, b) => b[1] - a[1])[0] ?? [''];
  const members = items.filter((i) => (primaryFamily(i.stack) || `:${genericOf(i.stack)}`) === key);
  return { family: key.startsWith(':') ? '' : key, members };
}

export function interpretType(raw) {
  const type = raw.type.filter((t) => !ICONS.test(t.stack.split(',')[0]));
  const bodySize = weightedMedian(type.filter((t) => !t.heading && t.size <= 24), (t) => t.size, (t) => t.chars) || 16;
  const bodyItems = type.filter((t) => !t.heading && t.size <= Math.max(20, bodySize * 1.3));
  const body = dominant(bodyItems.length ? bodyItems : type, (t) => t.chars);
  const bodyFamily = body.family;
  // Size counts more than quantity, and a face used only for titles is a stronger choice than the text face made bigger.
  const headingMass = (t) => Math.min(t.size, 150) ** 1.6 * Math.sqrt(Math.min(t.chars, 40)) * ({ 1: 1.6, 2: 1.2, 3: 0.8, 4: 0.6 }[t.heading] ?? (t.size >= 40 ? 0.6 : 0.25)) * (primaryFamily(t.stack) === bodyFamily ? 1 : 1.4) * (t.hidden ? 0.4 : 1);
  const titles = type.filter((t) => t.size >= bodySize * 1.35 && t.chars > 3 && (t.heading > 0 || t.size >= 30));
  const headingItems = titles.some((t) => t.heading) ? titles : [...titles, ...type.filter((t) => t.heading)];

  const heading = dominant(headingItems.length ? headingItems : type, headingMass);
  const h = heading.members;
  const share = (test) => {
    const total = h.reduce((n, t) => n + headingMass(t), 0) || 1;
    return h.filter(test).reduce((n, t) => n + headingMass(t), 0) / total;
  };

  const weight = Math.round((weightedMedian(h, (t) => t.weight, headingMass) || 700) / 100) * 100;
  const largest = Math.max(0, ...h.filter((t) => t.chars > 6).map((t) => t.size));
  const upper = share((t) => t.upper) > 0.6;
  const hero = h.find((t) => t.heading === 1) ?? h[0];
  const centered = hero ? (hero.centered ? 0.55 : 0) + share((t) => t.centered) * 0.45 > 0.5 : false;

  const real = raw.buttons.filter((b) => b.fill || b.border);
  const pills = real.filter((b) => b.percent || (b.radius >= b.height / 2 - 1.5 && b.radius > 6)).length;
  const radius = weightedMedian(real, (b) => b.radius, () => 1);
  const cards = raw.radii.length ? weightedMedian(raw.radii, (r) => r, () => 1) : Math.min(radius, 16);

  return {
    requested: { heading: heading.family, body: body.family },
    stacks: { heading: h[0]?.stack ?? 'sans-serif', body: body.members[0]?.stack ?? 'sans-serif' },
    weights: { heading: clamp(weight, 100, 900), body: 400 },
    style: {
      align: centered ? 'center' : 'left',
      case: upper ? 'upper' : share((t) => t.lower) > 0.6 ? 'lower' : 'none',
      tracking: Math.round(clamp(weightedMedian(h, (t) => t.tracking, headingMass), -0.05, 0.12) * 1000) / 1000,
      lineHeight: Math.round(clamp(weightedMedian(h, (t) => t.lineHeight, headingMass) || 1.1, 0.92, 1.22) * 100) / 100,
      radius: Math.round(clamp(cards * 2, 0, 48)),
      button: real.length && pills / real.length > 0.5 ? 'pill' : radius >= 3 ? 'rounded' : 'square',
      mood: weight >= 650 && largest >= 44 ? 'bold' : weight <= 500 && largest < 46 ? 'quiet' : 'balanced',
    },
  };
}
