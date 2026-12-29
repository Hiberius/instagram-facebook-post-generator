// Describes how a typeface looks with a few numbers, so a commercial font can be matched to the most
// similar open one. The same function runs inside the page and in Node: it must not use anything outside itself.

export function fontShape(ctx, css, weight) {
  const size = 100;
  ctx.canvas.width = 220;
  ctx.canvas.height = 160;
  ctx.font = `${weight} ${size}px ${css}`;
  ctx.textBaseline = 'alphabetic';
  const width = (text) => ctx.measureText(text).width / size / text.length;
  const ascent = (text) => ctx.measureText(text).actualBoundingBoxAscent / size;

  // Ink per row and per column of one letter, read from its pixels.
  const ink = (letter) => {
    ctx.clearRect(0, 0, 220, 160);
    ctx.fillStyle = '#000';
    ctx.fillText(letter, 40, 120);
    const { data } = ctx.getImageData(0, 0, 220, 160);
    const dark = (x, y) => data[(y * 220 + x) * 4 + 3] > 128;
    const box = { left: 220, right: 0, top: 160, bottom: 0 };
    for (let y = 0; y < 160; y += 1) {
      for (let x = 0; x < 220; x += 1) {
        if (dark(x, y)) {
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        }
      }
    }
    const row = (y) => { let n = 0; for (let x = 0; x < 220; x += 1) if (dark(x, y)) n += 1; return n; };
    const firstRun = (axis) => {
      let n = 0;
      if (axis === 'x') { const y = Math.round((box.top + box.bottom) / 2); let x = box.left; while (x < 220 && dark(x, y)) { n += 1; x += 1; } }
      else { const x = Math.round((box.left + box.right) / 2); let y = box.top; while (y < 160 && dark(x, y)) { n += 1; y += 1; } }
      return n;
    };
    return { box, row, firstRun };
  };

  const l = ink('l');
  const cap = ink('I');
  const middle = Math.max(1, cap.row(Math.round((cap.box.top + cap.box.bottom) / 2)));
  const foot = cap.row(Math.max(0, cap.box.bottom - 2));
  const o = ink('o');
  const stem = Math.max(1, o.firstRun('x'));
  return {
    lower: width('abcdefghijklmnopqrstuvwxyz'),
    upper: width('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    xHeight: ascent('x'),
    capHeight: ascent('H'),
    stem: l.row(Math.round((l.box.top + l.box.bottom) / 2)) / size,
    contrast: Math.max(1, o.firstRun('y')) / stem,
    serif: foot / middle > 1.5,
    mono: Math.abs(width('i') - width('m')) < 0.01,
  };
}

/** Lower is more similar. Serif and monospaced are families of their own: crossing them costs a lot. */
export function shapeDistance(a, b) {
  const d = (key, weight) => ((a[key] - b[key]) * weight) ** 2;
  return Math.sqrt(d('lower', 9) + d('upper', 6) + d('xHeight', 4) + d('capHeight', 2) + d('stem', 5) + d('contrast', 0.7)) + (a.serif === b.serif ? 0 : 3) + (a.mono === b.mono ? 0 : 3);
}
