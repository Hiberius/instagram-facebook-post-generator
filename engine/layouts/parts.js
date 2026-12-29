// Pieces shared by the layouts, so every post of a feed keeps them in the same place.

const LOGO = { height: 60, width: 280 };

/** Brand at the bottom: logo if there is one, otherwise the name. Returns the y where content must stop. */
export function brandLine(scene, { onPhoto = false, color, note = '', align = scene.align, behind = scene.theme.background } = {}) {
  const { box, unit, kit, post, theme, format } = scene;
  const ink = color ?? theme.text;
  const bottom = box.y + box.h;
  const marker = post.carousel ? `${post.carousel.index}/${post.carousel.total}` : '';
  const right = marker || note;
  const side = right ? 'left' : align;
  if (!post.brand && !right) return bottom;

  const height = LOGO.height * unit;
  const row = { x: box.x, y: bottom - height, w: box.w, h: height };
  if (post.brand) {
    const asset = scene.logoFor(behind);
    if (asset) {
      const scale = Math.min((LOGO.width * unit) / asset.width, opticalHeight(asset, height) / asset.height);
      const w = asset.width * scale;
      const h = asset.height * scale;
      scene.add({ type: 'logo', asset: asset.id, rect: { x: side === 'center' ? row.x + (row.w - w) / 2 : row.x, y: bottom - h, w, h } });
    } else {
      scene.text('brand', kit.name, { ...row, w: right ? row.w * 0.62 : row.w }, {
        size: 36 * unit, minSize: 24 * unit, maxLines: 1, anchor: 'bottom', align: side, color: ink, emphasis: ink, onPhoto,
      });
    }
  }
  if (right) {
    scene.text('note', right, { x: row.x + row.w * 0.4, y: row.y, w: row.w * 0.6, h: row.h }, {
      font: 'body', strong: Boolean(marker), size: 28 * unit, minSize: 22 * unit, maxLines: 1, anchor: 'bottom', align: 'right', color: onPhoto ? ink : theme.muted, onPhoto,
    });
  }
  return bottom - height - Math.round(format.height * 0.035);
}

/** Wide wordmarks need less height than round or square marks to look the same size. */
function opticalHeight(asset, height) {
  const ratio = asset.width / asset.height;
  if (ratio > 4) return height * 0.72;
  if (ratio > 2) return height * 0.86;
  return height * 1.25;
}

const BUTTON_RADIUS = { square: 0, rounded: 0.22, pill: 0.5 };

export function button(scene, label, { x, y, w, anchor = 'top' }) {
  const { unit, theme, kit } = scene;
  if (!label.trim()) return { x, y, w: 0, h: 0 };
  const h = 92 * unit;
  const pad = 44 * unit;
  const size = 34 * unit;
  const top = anchor === 'bottom' ? y - h : y;
  const probe = scene.measureText('strong', size, label);
  const width = Math.min(w, probe.width + pad * 2);
  const left = scene.align === 'center' ? x + (w - width) / 2 : x;
  scene.fill({ x: left, y: top, w: width, h }, theme.button, { radius: h * BUTTON_RADIUS[kit.style.button], role: 'button' });
  scene.text('cta', label, { x: left + pad, y: top, w: width - pad * 2, h: h + probe.descent }, {
    font: 'body', strong: true, size, minSize: 24 * unit, maxLines: 1, anchor: 'middle', align: 'center', color: theme.onButton, background: theme.button,
  });
  return { x: left, y: top, w: width, h };
}

export function eyebrow(scene, options = {}) {
  const { box, unit, theme, post } = scene;
  if (!post.text.eyebrow.trim()) return box.y;
  const used = scene.text('eyebrow', post.text.eyebrow, { x: box.x, y: options.y ?? box.y, w: box.w, h: 90 * unit }, {
    font: 'body', strong: true, size: 34 * unit, minSize: 26 * unit, maxLines: 2, color: theme.small, ...options,
  });
  return used.y + used.h + 34 * unit;
}
