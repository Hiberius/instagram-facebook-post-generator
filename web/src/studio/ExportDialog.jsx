import { useState } from 'react';
import { FORMAT_IDS, FORMATS } from '../../../engine/formats.js';
import { MAX_IMAGES } from '../../../engine/schema.js';
import { api } from '../api.js';
import { useErrorText, useStrings } from '../i18n.jsx';
import { Choice, Dialog } from '../ui/controls.jsx';
import { finished, latest } from './posts.js';

const LATEST = 9;

export function ExportDialog({ id, posts, selected, format, onSave, onClose }) {
  const { t } = useStrings();
  const errorText = useErrorText();
  const ready = finished(posts);
  const waiting = posts.length - ready.length;
  // A post with sample text must not end up online by accident.
  const [which, setWhich] = useState(waiting && ready.length ? 'ready' : 'all');
  const [formats, setFormats] = useState([format]);
  const [type, setType] = useState('png');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(null);
  const [problems, setProblems] = useState([]);
  const last = latest(posts, LATEST);
  const chosen = { all: posts, ready, latest: last, one: selected ? [selected] : [] }[which];
  const tooMany = chosen.length * formats.length > MAX_IMAGES;

  const toggle = (name) => setFormats((now) => (now.includes(name) ? now.filter((f) => f !== name) : FORMAT_IDS.filter((f) => f === name || now.includes(f))));
  const go = async () => {
    setWorking(true);
    setError(null);
    try {
      await onSave();
      const found = await api.download(id, { posts: chosen.map((p) => p.id), formats, type });
      if (!found.length) return onClose();
      setProblems(found);
      return setWorking(false);
    } catch (failure) {
      setError(failure);
      return setWorking(false);
    }
  };
  const options = [
    { value: 'all', label: t('export.all', { count: posts.length }) },
    ...(waiting && ready.length ? [{ value: 'ready', label: t('export.ready', { count: ready.length }) }] : []),
    ...(last.length < posts.length ? [{ value: 'latest', label: t('export.latest', { count: LATEST }) }] : []),
    ...(selected ? [{ value: 'one', label: t('export.one') }] : []),
  ];

  if (problems.length) {
    return (
      <Dialog title={t('export.check')} onClose={onClose}>
        <p role="status">{t('export.problems')}</p>
        <ul className="problems">{problems.map((p, i) => <li key={`${p.format}-${i}`}><strong>{p.number}. {t(`layout.${p.layout}`)}, {t(`format.${p.format}`)}</strong> {t(`issue.${p.code}`)}</li>)}</ul>
      </Dialog>
    );
  }
  return (
    <Dialog title={t('export.title')} onClose={onClose}>
      <Choice label={t('export.which')} value={which} onChange={setWhich} options={options} />
      {waiting > 0 && which === 'all' && <p className="error">{t('export.sample', { count: waiting })}</p>}
      <fieldset className="formats">
        <legend>{t('export.formats')}</legend>
        {FORMAT_IDS.map((name) => (
          <label key={name} className="check"><input type="checkbox" checked={formats.includes(name)} onChange={() => toggle(name)} />{t(`format.${name}`)}<small>{FORMATS[name].width} × {FORMATS[name].height}</small></label>
        ))}
      </fieldset>
      <Choice label={t('export.type')} value={type} onChange={setType} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} />
      {tooMany && <p className="error" role="alert">{t('export.many', { count: MAX_IMAGES })}</p>}
      {error && <p className="error" role="alert">{errorText(error)}</p>}
      <button type="button" className="button is-main" disabled={working || !formats.length || !chosen.length || tooMany} onClick={go}>
        {working ? t('export.working', { count: chosen.length * formats.length }) : t('export.go')}
      </button>
    </Dialog>
  );
}
