// Color maths used everywhere: parsing, OKLCH conversion and WCAG contrast.
// Colors travel through the app as '#rrggbb' strings.

const HEX = /^#[0-9a-f]{6}$/;

export const isHex = (value) => typeof value === 'string' && HEX.test(value);

export function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  const hex = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(hex)) return `#${[...hex.slice(1)].map((c) => c + c).join('')}`;
  return HEX.test(hex) ? hex : null;
}

const clamp01 = (n) => Math.min(1, Math.max(0, n));
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (rgb) =>
  `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;

export function luminanceRgb(r, g, b) {
  return 0.2126 * toLinear(r / 255) + 0.7152 * toLinear(g / 255) + 0.0722 * toLinear(b / 255);
}

export const luminance = (hex) => luminanceRgb(...hexToRgb(hex));

export const contrastOfLuminance = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

export const contrast = (a, b) => contrastOfLuminance(luminance(a), luminance(b));

export function hexToOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => toLinear(c / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: hue < 0 ? hue + 360 : hue };
}

function oklchToLinear({ l: L, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Converts back to hex. Colors outside sRGB lose chroma, never hue. */
export function oklchToHex(color) {
  const l = clamp01(color.l);
  let c = Math.max(0, color.c);
  for (let i = 0; i < 24; i += 1) {
    const rgb = oklchToLinear({ l, c, h: color.h });
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return rgbToHex(rgb.map((v) => toGamma(clamp01(v)) * 255));
    c *= 0.9;
  }
  return rgbToHex(oklchToLinear({ l, c: 0, h: 0 }).map((v) => toGamma(clamp01(v)) * 255));
}

export function mix(a, b, amount) {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * amount));
}

export const isDark = (hex) => luminance(hex) < 0.18;

export function hueDistance(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Perceptual distance in OKLab. About 0.02 is the smallest visible step. */
export function distance(a, b) {
  const [x, y] = [hexToOklch(a), hexToOklch(b)];
  const rad = Math.PI / 180;
  const da = x.c * Math.cos(x.h * rad) - y.c * Math.cos(y.h * rad);
  const db = x.c * Math.sin(x.h * rad) - y.c * Math.sin(y.h * rad);
  return Math.hypot(x.l - y.l, da, db);
}

/**
 * Returns `color` moved lighter or darker, keeping its hue, until it reads on `background`.
 * Falls back to near-black or near-white when the hue cannot get there.
 */
export function ensureContrast(color, background, target = 4.5) {
  if (contrast(color, background) >= target) return color;
  const start = hexToOklch(color);
  const direction = isDark(background) || luminance(background) < 0.4 ? 1 : -1;
  for (const sign of [direction, -direction]) {
    for (let step = 1; step <= 50; step += 1) {
      const l = start.l + sign * step * 0.02;
      if (l < 0.05 || l > 0.99) break;
      const next = oklchToHex({ ...start, l });
      if (contrast(next, background) >= target) return next;
    }
  }
  return readableOn(background);
}

/** Best of the given inks on a background, or plain near-black / white when none is readable. */
export function readableOn(background, inks = [], target = 4.5) {
  const ranked = [...inks].sort((a, b) => contrast(b, background) - contrast(a, background));
  if (ranked[0] && contrast(ranked[0], background) >= target) return ranked[0];
  // One of white and pure black always reaches 4.5:1; near-black is softer, so it is tried first.
  return ['#ffffff', '#111111', '#000000'].find((ink) => contrast(ink, background) >= target)
    ?? (isDark(background) ? '#ffffff' : '#000000');
}
