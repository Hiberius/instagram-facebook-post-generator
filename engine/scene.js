// A layout describes a post as a list of nodes. This builder places them and remembers what must be checked.
import { contrast, isDark } from './color.js';
import { isWide, safeBox } from './formats.js';
import { applyCase, fitText, parseWords } from './text.js';
import { shadeColor } from './themes.js';

const MOOD_TITLE = { quiet: 0.88, balanced: 1, bold: 1.26 };

export function createScene({ kit, post, format, themes, measure, fonts, assets, photoTone = 'dark' }) {
  const unit = Math.sqrt((format.width * format.height) / (1080 * 1350));
  const align = post.align === 'auto' ? kit.style.align : post.align;
  const theme = themes[post.theme];
  const scene = {
    kit, post, format, theme, unit, align, fonts, photoTone,
    shade: shadeColor(kit.colors),
    wide: isWide(format),
    box: safeBox(format),
    nodes: [],
    issues: [],
    /** Largest headline size allowed for this brand, before fitting. */
    titleSize: (base) => base * unit * MOOD_TITLE[kit.style.mood] * widthFactor(measure, fonts.heading) * post.scale,
    photo: post.photo.asset ? (assets[post.photo.asset] ?? null) : null,
    /** The logo version that can be seen on this background, or null: then the name is written instead. */
    logoFor: (background) => {
      const { light, dark } = kit.logo;
      const visible = (asset) => asset.tile || !asset.inks?.length || contrast(asset.inks[0], background) >= 2;
      return (isDark(background) ? [dark, light] : [light, dark]).map((id) => assets[id]).find((asset) => asset && visible(asset)) ?? null;
    },
  };

  const inkOffset = (font, size, value) => measure(font, size, 0, value).left;

  scene.measureText = (font, size, value) => measure(fonts[font], size, 0, value);

  /** The size a text would get in a rectangle, without placing it. */
  scene.fitSize = (font, value, { w, h, size, minSize, maxLines }) => {
    const text = font === 'heading' ? applyCase(value, kit.style.case) : value;
    if (!parseWords(text).length) return size;
    return fitText({ text, font: fonts[font], measure, tracking: font === 'heading' ? kit.style.tracking : 0, maxWidth: w, maxHeight: h, maxSize: size, minSize, maxLines, lineHeight: 1.1 }).size;
  };

  scene.add = (node) => {
    scene.nodes.push(node);
    return node;
  };

  scene.fill = (rect, color, extra = {}) => scene.add({ type: 'fill', rect, color, ...extra });

  /**
   * Fits and places text. `anchor` decides which edge of the rectangle the block touches.
   * Returns the rectangle really used.
   */
  scene.text = (role, value, rect, options = {}) => {
    const heading = options.font !== 'body';
    const font = heading ? fonts.heading : options.strong ? fonts.strong : fonts.body;
    const color = options.color ?? theme.text;
    const text = heading ? applyCase(value, kit.style.case) : value;
    if (!parseWords(text).length) return { ...rect, y: options.anchor === 'bottom' ? rect.y + rect.h : rect.y, h: 0 };

    const tracking = heading ? kit.style.tracking : 0;
    const maxSize = options.size;
    const fit = fitText({
      text, font, measure, tracking,
      maxWidth: rect.w,
      maxHeight: rect.h,
      maxSize,
      minSize: Math.min(maxSize, options.minSize ?? maxSize * 0.5),
      lineHeight: options.lineHeight ?? (heading ? kit.style.lineHeight : 1.38),
      maxLines: options.maxLines,
      balance: options.balance ?? true,
      compact: options.compact,
    });
    if (fit.overflow) scene.issues.push({ level: 'error', code: 'text-too-long', role });

    const lineAlign = options.align ?? align;
    const top = options.anchor === 'bottom' ? rect.y + rect.h - fit.height : options.anchor === 'middle' ? rect.y + (rect.h - fit.height) / 2 : rect.y;
    const lines = fit.lines.map((line, i) => ({
      ...line,
      // Large letters carry blank space on their left: removing it lines the ink up with the smaller text.
      x: lineAlign === 'center' ? rect.x + (rect.w - line.width) / 2 : lineAlign === 'right' ? rect.x + rect.w - line.width : rect.x - inkOffset(font, fit.size, line.text),
      y: top + fit.cap + fit.pitch * i,
    }));
    const left = lineAlign === 'left' ? rect.x : Math.min(...lines.map((l) => l.x));
    const used = { x: left, y: top, w: fit.width, h: fit.height };
    scene.add({
      type: 'text', role, rect: used, lines, font, color,
      size: fit.size,
      tracking: tracking * fit.size,
      emphasis: options.emphasis ?? theme.emphasis,
      background: options.background ?? theme.background,
      onPhoto: Boolean(options.onPhoto),
      cap: fit.cap,
      pitch: fit.pitch,
    });
    return used;
  };

  /** Full photo, cropped to the rectangle and never stretched. */
  scene.placePhoto = (rect, radius = 0) => {
    if (!scene.photo) {
      scene.issues.push({ level: 'error', code: 'photo-missing' });
      scene.fill(rect, theme.rule, { radius });
      return null;
    }
    const { width, height, focus } = scene.photo;
    const crop = coverCrop({ width, height }, rect, { x: post.photo.x ?? focus.x, y: post.photo.y ?? focus.y, zoom: post.photo.zoom });
    if (rect.w / crop.w > 1.7) scene.issues.push({ level: 'warn', code: 'photo-low-resolution' });
    return scene.add({ type: 'photo', rect, crop, radius, asset: scene.photo.id });
  };

  return scene;
}

const REFERENCE_WIDTH = 13.4;

/** Narrow typefaces look smaller at the same size, wide ones look bigger: this evens them out. */
function widthFactor(measure, font) {
  const width = measure(font, 1, 0, 'abcdefghijklmnopqrstuvwxyz').width;
  return Math.min(1.35, Math.max(0.9, (REFERENCE_WIDTH / width) ** 0.75));
}

/** The part of the image to show: same proportions as the target, centered on the focus point. */
export function coverCrop(image, target, { x, y, zoom = 1 }) {
  const ratio = target.w / target.h;
  const full = image.width / image.height > ratio ? { w: image.height * ratio, h: image.height } : { w: image.width, h: image.width / ratio };
  const w = full.w / zoom;
  const h = full.h / zoom;
  const place = (focus, size, limit) => Math.min(limit - size, Math.max(0, focus * limit - size / 2));
  return { x: place(x, w, image.width), y: place(y, h, image.height), w, h };
}
