// Turns the five brand colors into complete, readable color sets for a post.
import { contrast, distance, ensureContrast, hexToOklch, isDark, mix, oklchToHex, readableOn } from './color.js';

/** Text colors are 4.5:1 or better; the accent used on large words is 3.6:1 or better. */
export function buildTheme(background, { ink, accent, inks, minimum = 7 }) {
  const text = contrast(ink, background) >= minimum ? ink : readableOn(background, inks, minimum);
  let emphasis = ensureContrast(accent, background, 3.6);
  // On its own color the accent disappears, so the emphasis becomes a strong tint of it.
  if (distance(accent, background) < 0.12) {
    const base = hexToOklch(background);
    const tint = oklchToHex({ ...base, l: isDark(background) || base.l < 0.62 ? 0.9 : 0.25, c: base.c * 0.75 });
    emphasis = contrast(tint, background) >= 3 && distance(tint, text) > 0.06 ? tint : text;
  }
  const button = distance(accent, background) < 0.12 || contrast(accent, background) < 1.6 ? text : accent;
  return {
    background,
    text,
    muted: ensureContrast(mix(text, background, 0.28), background, 4.5),
    emphasis,
    small: ensureContrast(emphasis, background, 4.5),
    rule: mix(text, background, 0.76),
    button,
    onButton: readableOn(button, [background, ...inks], 4.5),
  };
}

/** Light text whenever it is readable: on saturated colors it looks better than black at the same contrast. */
function inkOn(background, inks) {
  const light = ['#ffffff', ...inks].filter((c) => !isDark(c)).find((c) => contrast(c, background) >= 4.5);
  return light ?? readableOn(background, inks, 4.5);
}

/** Blues and pinks often miss 4.5:1 with white by a hair. A shift too small to notice fixes it. */
const deepenForWhite = (color) => (contrast(color, '#ffffff') >= 3.5 ? ensureContrast(color, '#ffffff', 4.5) : color);

export function buildThemes(colors) {
  const { background, surface, text, accent, contrast: deep } = colors;
  const inks = [text, background, deep, surface];
  const make = (bg, ink) => buildTheme(bg, { ink, accent, inks });
  const accentTheme = () => {
    const fill = deepenForWhite(accent);
    return buildTheme(fill, { ink: inkOn(fill, inks), accent, inks, minimum: 4.5 });
  };
  return {
    base: make(background, text),
    soft: make(surface, text),
    accent: accentTheme(),
    contrast: make(deep, readableOn(deep, [background, text, surface], 7)),
  };
}

/** The darkest tone of the brand, used under text placed on photos. Never a white wash. */
export function shadeColor(colors) {
  const darkest = [colors.contrast, colors.text, colors.background].sort((a, b) => hexToOklch(a).l - hexToOklch(b).l)[0];
  const { l, c, h } = hexToOklch(darkest);
  return oklchToHex({ l: Math.min(l, 0.16), c: Math.min(c, 0.03), h });
}
