import { useEffect, useId, useState } from 'react';
import { api } from '../api.js';
import { useStrings } from '../i18n.jsx';
import { FileButton } from '../ui/controls.jsx';

const nearest = (weights, wanted) => [...weights].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];

export function FontField({ label, font, onChange, onError }) {
  const { t } = useStrings();
  const id = useId();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [weights, setWeights] = useState([font.weight]);
  // The list of open source fonts comes from the internet: it is asked for only when somebody wants to change the font.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || font.source === 'upload') return undefined;
    const controller = new AbortController();
    api.fonts(font.family, controller.signal).then(({ fonts }) => {
      const same = fonts.find((f) => f.id === font.id);
      if (same) setWeights(same.weights);
    }, () => {});
    return () => controller.abort();
  }, [open, font.id, font.family, font.source]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setFound(null);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => api.fonts(query.trim(), controller.signal).then((r) => setFound(r.fonts.slice(0, 12)), (e) => e.name !== 'AbortError' && onError(e)), 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, onError]);

  const choose = (choice) => {
    onChange({ id: choice.id, family: choice.family, weight: nearest(choice.weights, font.weight), source: choice.source });
    setQuery('');
  };
  const upload = ([file]) => api.uploadFont(file).then(({ font: uploaded }) => onChange(uploaded), onError);

  return (
    <details className="font-field" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><span>{label}</span><strong>{font.family}</strong></summary>
      {font.source !== 'upload' && (
        <p className="row">
          <label htmlFor={`${id}-weight`}>{t('font.weight')}</label>
          <select id={`${id}-weight`} value={font.weight} onChange={(e) => onChange({ ...font, weight: Number(e.target.value) })}>
            {[...new Set([...weights, font.weight])].sort((a, b) => a - b).map((w) => <option key={w}>{w}</option>)}
          </select>
        </p>
      )}
      <label htmlFor={id}>{t('font.search')}</label>
      <input id={id} type="search" data-own-undo value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
      {found && (found.length
        ? <ul className="font-list">{found.map((f) => <li key={f.id}><button type="button" onClick={() => choose(f)}>{f.family}</button></li>)}</ul>
        : <p className="hint" role="status">{t('font.none')}</p>)}
      <FileButton className="link-button" accept=".ttf,.otf,.woff,.woff2" onFiles={upload}>{t('font.upload')}</FileButton>
    </details>
  );
}
