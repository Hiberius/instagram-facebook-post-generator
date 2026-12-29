// Pictures of posts, drawn by the server with the same code that makes the final files.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const PARALLEL = 4;
const KEPT = 150;
const known = new Map();
const waiting = [];
let active = 0;

function next() {
  while (active < PARALLEL && waiting.length) {
    const { task, signal, resolve, reject } = waiting.shift();
    if (signal.aborted) continue;
    active += 1;
    task().then(resolve, reject).finally(() => {
      active -= 1;
      next();
    });
  }
}
const inTurn = (task, signal) => new Promise((resolve, reject) => {
  waiting.push({ task, signal, resolve, reject });
  next();
});

const AGAIN = [400, 1500, 4000];
/** On a weak connection a photo or a font can get lost: it is asked again before the post is given up. A refusal of the server is final. */
async function insist(task, signal) {
  for (const pause of AGAIN) {
    try {
      return await task();
    } catch (error) {
      if (signal.aborted || (error.status >= 400 && error.status < 500)) throw error;
      await new Promise((resolve) => { setTimeout(resolve, pause); });
      if (signal.aborted) throw error;
    }
  }
  return task();
}

/** Only what changes the picture: editing a caption must not draw it again. */
const drawn = ({ kit, post, format, width }) => {
  const { id, name, website, colors, fonts, style, logo } = kit;
  const { caption: _caption, carousel, ...visible } = post;
  return JSON.stringify([id, name, website, colors, fonts, style, logo, visible, carousel?.index, carousel?.total, format, width]);
};

export function usePreview({ kit, post, format, width, wait = false }) {
  const key = drawn({ kit, post, format, width });
  const [state, setState] = useState({ url: null, issues: [], failed: false });

  useEffect(() => {
    if (wait) return undefined;
    const controller = new AbortController();
    let url;
    const show = ({ blob, issues }) => {
      url = URL.createObjectURL(blob);
      setState({ url, issues, failed: false });
    };
    const load = async () => {
      if (known.has(key)) return show(known.get(key));
      const result = await inTurn(() => insist(() => api.render(kit.id, { kit, post, format, width }, controller.signal), controller.signal), controller.signal);
      // A picture with a stand-in font is temporary: it is asked again next time.
      if (!result.issues.some((x) => x.code === 'font-offline')) known.set(key, result);
      if (known.size > KEPT) known.delete(known.keys().next().value);
      return controller.signal.aborted ? null : show(result);
    };
    // While someone types, only the last version is drawn.
    const timer = setTimeout(() => load().catch((error) => {
      if (error.name !== 'AbortError' && !controller.signal.aborted) setState((s) => ({ ...s, failed: true }));
    }), known.has(key) ? 0 : 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
      // The old picture stays on screen until the new one is ready.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    // `key` describes everything that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wait]);

  return state;
}
