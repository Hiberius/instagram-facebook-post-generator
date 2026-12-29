// Finds the open font to use for a font seen on a website: the same one when it is free,
// otherwise a known equivalent, otherwise the most similar shape among the bundled fonts.
import { createCanvas } from '@napi-rs/canvas';
import { nearestWeight } from '../../engine/fonts.js';
import { bundledFonts, fontId } from '../fonts.js';
import { fontShape, shapeDistance } from './font-shape.js';

/** Paid or system fonts and their closest free relatives. */
const EQUIVALENTS = {
  arial: 'arimo', helvetica: 'inter', 'helvetica-neue': 'inter', 'neue-haas-grotesk': 'inter', 'neue-haas-unica': 'inter', 'suisse-int-l': 'inter', 'suisse-intl': 'inter', sohne: 'inter', 's-hne': 'inter', 'sohne-var': 'inter',
  'sf-pro': 'inter', 'sf-pro-display': 'inter', 'sf-pro-text': 'inter', 'segoe-ui': 'open-sans', graphik: 'inter', 'aktiv-grotesk': 'inter', apercu: 'dm-sans', circular: 'dm-sans', 'circular-std': 'dm-sans', cera: 'dm-sans', 'cera-pro': 'dm-sans',
  gotham: 'montserrat', 'proxima-nova': 'figtree', avenir: 'nunito-sans', 'avenir-next': 'nunito-sans', futura: 'jost', 'futura-pt': 'jost', 'century-gothic': 'jost', 'brandon-grotesque': 'jost',
  'gt-walsheim': 'figtree', 'gt-america': 'inter', 'acumin': 'archivo', 'trade-gothic': 'archivo-narrow', 'din-next': 'barlow', din: 'barlow',
  georgia: 'gelasio', 'times-new-roman': 'tinos', times: 'tinos', garamond: 'eb-garamond', 'adobe-garamond': 'eb-garamond', baskerville: 'libre-baskerville', didot: 'bodoni-moda', bodoni: 'bodoni-moda', caslon: 'libre-caslon-text', canela: 'cormorant-garamond', tiempos: 'source-serif-4', 'tiempos-headline': 'source-serif-4', 'freight-text': 'source-serif-4', recoleta: 'fraunces', cooper: 'fraunces', 'courier-new': 'courier-prime',
};

let shapes;

/** Measured once per process, with the same function that runs inside the page. */
function bundledShapes(fonts) {
  // The promise is kept, not the list: headings and texts are matched together, and both must wait for all fonts.
  shapes ??= measureBundled(fonts).catch((error) => {
    shapes = undefined;
    throw error;
  });
  return shapes;
}

async function measureBundled(fonts) {
  const ctx = createCanvas(220, 160).getContext('2d', { willReadFrequently: true });
  const measured = [];
  for (const font of bundledFonts) {
    for (const weight of font.weights) {
      const { css } = await fonts.use({ id: font.id, weight });
      measured.push({ id: font.id, family: font.family, weight, shape: fontShape(ctx, css, weight) });
    }
  }
  return measured;
}

export async function matchFont({ family, weight, shape, generic }, fonts) {
  const id = fontId(family);
  const asResult = (font, exact) => ({ font: { id: font.id, family: font.family, weight: nearestWeight(font.available ?? font.weights, weight), source: bundledFonts.some((f) => f.id === font.id) ? 'bundled' : 'fontsource' }, exact });
  if (id) {
    const bundled = bundledFonts.find((f) => f.id === id);
    if (bundled) return asResult(bundled, true);
    const same = await fonts.fetchOpenFont(id, [weight]).catch(() => null);
    if (same) return asResult(same, true);
    const key = Object.keys(EQUIVALENTS).filter((k) => id === k || id.startsWith(`${k}-`)).sort((a, b) => b.length - a.length)[0];
    if (key) {
      const target = EQUIVALENTS[key];
      const relative = bundledFonts.find((f) => f.id === target) ?? (await fonts.fetchOpenFont(target, [weight]).catch(() => null));
      if (relative) return asResult(relative, false);
    }
  }
  if (id && shape && shape.lower > 0) {
    const ranked = (await bundledShapes(fonts)).map((s) => ({ ...s, d: shapeDistance(s.shape, shape) + Math.abs(s.weight - weight) / 2500 })).sort((a, b) => a.d - b.d);
    return asResult(bundledFonts.find((f) => f.id === ranked[0].id), false);
  }
  const fallback = { serif: 'source-serif-4', monospace: 'jetbrains-mono' }[generic] ?? 'inter';
  return asResult(bundledFonts.find((f) => f.id === fallback), !family);
}
