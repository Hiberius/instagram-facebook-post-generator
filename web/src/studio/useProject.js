// The open project: edits with undo, and saving by itself shortly after the last change.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { api } from '../api.js';

/** Browsers finish a request after the page is closed only up to 64 KB. */
const KEEPALIVE_LIMIT = 60_000;

const STEPS_KEPT = 80;
/** Typing a word is one step to undo, not one per letter. */
const SAME_STEP = 900;
const SAVE_AFTER = 500;

const content = ({ kit, posts }) => ({ kit, posts });

function reducer(state, action) {
  switch (action.type) {
    case 'loaded': return { status: 'ready', ...action.project, past: [], future: [], tag: null, at: 0 };
    case 'failed': return { status: 'failed', error: action.error };
    case 'assets': return { ...state, assets: action.assets };
    case 'change': {
      if (state.status !== 'ready') return state;
      const next = { ...content(state), ...action.apply(content(state)) };
      if (next.kit === state.kit && next.posts === state.posts) return state;
      const together = action.tag && action.tag === state.tag && action.at - state.at < SAME_STEP;
      return { ...state, ...next, past: together ? state.past : [...state.past, content(state)].slice(-STEPS_KEPT), future: [], tag: action.tag ?? null, at: action.at };
    }
    case 'undo': {
      if (!state.past?.length) return state;
      return { ...state, ...state.past.at(-1), past: state.past.slice(0, -1), future: [content(state), ...state.future], tag: null };
    }
    case 'redo': {
      if (!state.future?.length) return state;
      return { ...state, ...state.future[0], past: [...state.past, content(state)], future: state.future.slice(1), tag: null };
    }
    default: return state;
  }
}

export function useProject(id) {
  const [state, dispatch] = useReducer(reducer, { status: 'loading' });
  const [stored, setStored] = useState(null);
  const [failed, setFailed] = useState(false);
  const saved = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    let current = true;
    api.project(id).then((project) => {
      if (!current) return;
      saved.current = project;
      setStored(project);
      dispatch({ type: 'loaded', project });
    }, (error) => current && dispatch({ type: 'failed', error }));
    return () => { current = false; };
  }, [id]);

  const isDirty = () => latest.current && saved.current && (latest.current.kit !== saved.current.kit || latest.current.posts !== saved.current.posts);

  /** Throws when it fails: exports must not go on with an old version. */
  const save = useCallback(async (options) => {
    if (!isDirty()) return;
    const sent = latest.current;
    setFailed(false);
    try {
      await api.save(id, sent, options);
      saved.current = sent;
      setStored(sent);
    } catch (error) {
      setFailed(true);
      throw error;
    }
  }, [id]);

  /** For saving in the background: the failure is already shown next to the name. */
  const quietly = useCallback((options) => { save(options).catch(() => {}); }, [save]);

  const { status, kit, posts } = state;
  // Worked out while drawing, so "Saved" goes away together with the edit and never a moment later.
  const pending = stored && status === 'ready' && (kit !== stored.kit || posts !== stored.posts);
  const saving = failed ? 'failed' : pending ? 'saving' : 'saved';
  useEffect(() => {
    if (status !== 'ready') return undefined;
    latest.current = { kit, posts };
    if (!isDirty()) return undefined;
    const timer = setTimeout(quietly, SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [status, kit, posts, quietly]);

  // Nothing is lost when the page is closed or left right after an edit.
  useEffect(() => {
    const fits = () => new Blob([JSON.stringify(latest.current)]).size < KEEPALIVE_LIMIT;
    const leave = () => quietly({ keepalive: fits() });
    // A project too big to be saved while closing: the browser asks before leaving, and saving goes on meanwhile.
    const ask = (event) => {
      if (!isDirty() || fits()) return;
      quietly();
      event.preventDefault();
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', ask);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', ask);
      quietly();
    };
  }, [quietly]);

  const change = useCallback((apply, tag) => dispatch({ type: 'change', apply, tag, at: Date.now() }), []);
  const setAssets = useCallback((assets) => dispatch({ type: 'assets', assets }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  return { ...state, saving, save, saveQuietly: quietly, change, setAssets, undo, redo, canUndo: Boolean(state.past?.length), canRedo: Boolean(state.future?.length) };
}
