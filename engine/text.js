// Text measuring, balanced wrapping and fitting. `measure(font, text)` comes from the canvas in use.

/** Splits "Free your *back*" into words, marking the ones between asterisks for the accent color. */
export function parseWords(text) {
  const words = [];
  let accent = false;
  for (const raw of String(text ?? '').split(/(\*|\s+)/)) {
    if (raw === '*') accent = !accent;
    else if (/^\s+$/.test(raw)) {
      if (/\n/.test(raw)) words.push({ text: '\n', accent: false, breaks: true });
      else if (words.length) words[words.length - 1].space = true;
    } else if (raw) {
      const last = words[words.length - 1];
      // Punctuation glued to an accented word stays on the same line as that word.
      const glued = last && !last.space && !last.breaks;
      words.push({ text: raw, accent, glued: Boolean(glued) });
    }
  }
  return words;
}

export const plainText = (text) => String(text ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();

export function applyCase(text, mode) {
  if (mode === 'upper') return text.toLocaleUpperCase();
  if (mode === 'lower') return text.toLocaleLowerCase();
  return text;
}

const SHORT_PHRASE = 14;

/** Words that must stay on one line: glued punctuation, and short accented phrases such as "*every day*". */
function groupWords(words) {
  const groups = [];
  words.forEach((word, i) => {
    const last = groups[groups.length - 1];
    const previous = words[i - 1];
    if (word.glued && last) return last.parts.push(word);
    const phrase = word.accent && previous?.accent && !previous.breaks && !word.breaks && last && lineText([last]).length + word.text.length < SHORT_PHRASE;
    if (phrase) return last.parts.push({ ...word, text: ` ${word.text}` });
    return groups.push({ parts: [word], breaks: word.breaks });
  });
  return groups;
}

const lineText = (groups) => groups.map((g) => g.parts.map((p) => p.text).join('')).join(' ');

function greedy(groups, maxWidth, width) {
  const lines = [];
  let current = [];
  for (const group of groups) {
    if (group.breaks) {
      lines.push(current);
      current = [];
    } else if (current.length && width(lineText([...current, group])) > maxWidth) {
      lines.push(current);
      current = [group];
    } else current = [...current, group];
  }
  lines.push(current);
  return lines.filter((line) => line.length);
}

/** Groups between two line breaks written by hand. */
const paragraphs = (groups) => groups.reduce((all, group) => (group.breaks ? [...all, []] : [...all.slice(0, -1), [...all.at(-1), group]]), [[]]).filter((part) => part.length);

/** Of all the ways to set the groups on this many lines, the one with the most similar lengths: no word left alone on top. */
function evenLines(groups, count, maxWidth, width) {
  // For each position, the best way to set everything before it on the lines used so far.
  let ways = new Map([[0, { cost: 0, lines: [] }]]);
  for (let used = 1; used <= count; used += 1) {
    const next = new Map();
    for (const [start, way] of ways) {
      for (let end = start + 1; end <= groups.length - (count - used); end += 1) {
        const line = groups.slice(start, end);
        const length = width(lineText(line));
        if (length > maxWidth && line.length > 1) break;
        const cost = way.cost + length ** 2;
        if (cost < (next.get(end)?.cost ?? Infinity)) next.set(end, { cost, lines: [...way.lines, line] });
      }
    }
    ways = next;
  }
  return ways.get(groups.length)?.lines;
}

/** Wraps to the fewest lines, then makes those lines similar in length. */
export function wrapBalanced(text, maxWidth, width) {
  return paragraphs(groupWords(parseWords(text))).flatMap((groups) => {
    const fewest = greedy(groups, maxWidth, width);
    return fewest.length < 2 ? fewest : evenLines(groups, fewest.length, maxWidth, width) ?? fewest;
  });
}

const LONG_WORD_LIMIT = 0.6;

/**
 * Finds the largest size at which the text fits the box. With `compact` below 1, letters may shrink
 * down to that share of the size when this saves a line: a photo wants less text on it.
 * The first baseline is placed from the cap height, so capitals touch the top of the box exactly.
 */
export function fitText({ compact = 1, ...options }) {
  return compact < 1 ? withFewerLines(options, compact) : largest(options);
}

function largest({ text, font, measure, maxWidth, maxHeight, maxSize, minSize, lineHeight = 1.1, tracking = 0, maxLines = 99, balance = true }) {
  const layout = (size) => {
    const width = (value) => measure(font, size, tracking * size, value).width;
    const lines = balance ? wrapBalanced(text, maxWidth, width) : greedy(groupWords(parseWords(text)), maxWidth, width);
    const { cap, descent } = measure(font, size, 0, 'Hg');
    const pitch = size * lineHeight;
    const height = lines.length ? cap + pitch * (lines.length - 1) + descent : 0;
    const widest = Math.max(0, ...lines.map((line) => width(lineText(line))));
    return { size, lines, cap, descent, pitch, height, widest, width };
  };
  const fits = (l) => l.lines.length <= maxLines && l.height <= maxHeight + 0.5 && l.widest <= maxWidth + 0.5;

  let best = layout(minSize);
  // A single very long word may go below the usual minimum: smaller is better than cut.
  if (best.widest > maxWidth) {
    const reduced = layout(minSize * Math.max(LONG_WORD_LIMIT, (maxWidth / best.widest) * 0.995));
    if (fits(reduced)) best = reduced;
  }
  const overflow = !fits(best);
  if (!overflow) {
    let low = best.size;
    let high = Math.max(minSize, maxSize);
    for (let i = 0; i < 11 && high - low > 0.5; i += 1) {
      const middle = (low + high) / 2;
      const attempt = layout(middle);
      if (fits(attempt)) {
        best = attempt;
        low = middle;
      } else high = middle;
    }
  }
  return {
    size: best.size,
    cap: best.cap,
    descent: best.descent,
    pitch: best.pitch,
    height: best.height,
    width: best.widest,
    overflow,
    lines: best.lines.map((groups) => ({ text: lineText(groups), width: best.width(lineText(groups)), runs: toRuns(groups) })),
  };
}

/** The same text on fewer lines, never fewer than two, if the letters stay large enough. */
function withFewerLines(options, compact) {
  const usual = largest(options);
  for (let maxLines = 2; maxLines < usual.lines.length; maxLines += 1) {
    const shorter = largest({ ...options, maxLines });
    if (!shorter.overflow && shorter.size >= usual.size * compact) return shorter;
  }
  return usual;
}

/** Joins neighbouring words of the same color, so kerning and spaces stay the font's own. */
function toRuns(groups) {
  const runs = [];
  groups.forEach((group, index) => {
    group.parts.forEach((part, partIndex) => {
      const lead = index > 0 && partIndex === 0 ? ' ' : '';
      const last = runs[runs.length - 1];
      if (last && last.accent === part.accent) last.text += lead + part.text;
      else runs.push({ text: lead + part.text, accent: part.accent });
    });
  });
  return runs;
}
