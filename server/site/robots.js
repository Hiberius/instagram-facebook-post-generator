// Minimal robots.txt reader. The page the person pasted is opened as any visitor would;
// the extra pages the app chooses on its own are opened only if the site allows it.
// The file is written by strangers: no regular expressions, because a crafted line can make them run for hours.

const MAX_LINE = 500;
const MAX_RULES = 500;
const MAX_WILDCARDS = 8;

function parseLine(raw) {
  const line = raw.slice(0, MAX_LINE).split('#')[0];
  const colon = line.indexOf(':');
  return colon < 0 ? ['', ''] : [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
}

export function parseRobots(text) {
  const groups = [];
  let current = null;
  let open = false;
  for (const raw of String(text).slice(0, 200_000).split('\n')) {
    const [name, value] = parseLine(raw);
    if (!name) continue;
    if (name === 'user-agent') {
      if (!open) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      open = true;
    } else {
      open = false;
      if (current && value && (name === 'allow' || name === 'disallow')) current.rules.push({ allow: name === 'allow', path: value });
    }
  }
  return groups.filter((g) => g.agents.includes('*')).flatMap((g) => g.rules).slice(0, MAX_RULES);
}

/** `*` stands for anything, and a final `$` for the end of the path. */
function matches(rule, path) {
  const toEnd = rule.endsWith('$');
  const [first, ...rest] = (toEnd ? rule.slice(0, -1) : rule).split('*');
  if (!path.startsWith(first)) return false;
  let at = first.length;
  if (!rest.length) return !toEnd || at === path.length;
  const last = rest.pop();
  for (const part of rest) {
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return toEnd ? path.length - last.length >= at && path.endsWith(last) : path.indexOf(last, at) >= 0;
}

export function isAllowedByRobots(rules, path) {
  let best = { length: -1, allow: true };
  for (const rule of rules) {
    const { length } = rule.path;
    if (length < best.length || (length === best.length && !rule.allow)) continue;
    if (rule.path.split('*').length - 1 > MAX_WILDCARDS) continue;
    if (matches(rule.path, path)) best = { length, allow: rule.allow };
  }
  return best.allow;
}
