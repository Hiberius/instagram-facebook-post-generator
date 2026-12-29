// What some browsers still miss on canvas, so that a post looks the same everywhere.

/** Browsers without `letterSpacing` get it here: letters are placed one by one. */
export function addLetterSpacing(prototype = CanvasRenderingContext2D.prototype) {
  if ('letterSpacing' in prototype) return;
  const spacing = new WeakMap();
  const { fillText, measureText } = prototype;
  const of = (ctx) => Number.parseFloat(spacing.get(ctx) ?? '0') || 0;
  Object.defineProperty(prototype, 'letterSpacing', {
    configurable: true,
    get() { return spacing.get(this) ?? '0px'; },
    set(value) { spacing.set(this, value); },
  });
  prototype.measureText = function measure(text) {
    const metrics = measureText.call(this, text);
    const extra = of(this) * [...text].length;
    if (!extra) return metrics;
    const { actualBoundingBoxAscent, actualBoundingBoxDescent, actualBoundingBoxLeft, actualBoundingBoxRight, width } = metrics;
    return { width: width + extra, actualBoundingBoxAscent, actualBoundingBoxDescent, actualBoundingBoxLeft, actualBoundingBoxRight: actualBoundingBoxRight + extra };
  };
  prototype.fillText = function fill(text, x, y, ...rest) {
    const extra = of(this);
    if (!extra) return fillText.call(this, text, x, y, ...rest);
    // Measuring what comes before each letter keeps the kerning of the font.
    [...text].forEach((letter, i, all) => fillText.call(this, letter, x + measureText.call(this, all.slice(0, i + 1).join('')).width - measureText.call(this, letter).width + extra * i, y));
    return undefined;
  };
}

const SAMPLE = 200;
/** Where the ink of a mark really is, read from its pixels: distance below the line (negative when it floats) and to the left. */
function inkOf(font, text) {
  const canvas = Object.assign(document.createElement('canvas'), { width: SAMPLE * 2, height: SAMPLE * 2 });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = font;
  ctx.fillText(text, SAMPLE / 2, SAMPLE);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let [bottom, left] = [0, canvas.width];
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 64) continue;
    const pixel = (i - 3) / 4;
    bottom = Math.floor(pixel / canvas.width) + 1;
    left = Math.min(left, pixel % canvas.width);
  }
  return bottom ? { actualBoundingBoxDescent: bottom - SAMPLE, actualBoundingBoxLeft: SAMPLE / 2 - left } : {};
}

/** Safari never says that a mark floats above the line: it answers zero, and quotation marks would be drawn too small. */
export function addInkBelow(prototype = CanvasRenderingContext2D.prototype) {
  const { measureText } = prototype;
  const test = document.createElement('canvas').getContext('2d');
  test.font = '100px sans-serif';
  if (test.measureText('“').actualBoundingBoxDescent < 0) return;
  prototype.measureText = function measure(text) {
    const metrics = measureText.call(this, text);
    if (text !== '“') return metrics;
    const { width, actualBoundingBoxAscent, actualBoundingBoxRight, actualBoundingBoxDescent, actualBoundingBoxLeft } = metrics;
    return { width, actualBoundingBoxAscent, actualBoundingBoxRight, actualBoundingBoxDescent, actualBoundingBoxLeft, ...inkOf(this.font, text) };
  };
}
