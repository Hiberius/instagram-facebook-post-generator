import { useState } from 'react';
import { api } from '../api.js';
import { useErrorText, useStrings } from '../i18n.jsx';
import { Choice, Dialog, Field } from '../ui/controls.jsx';

const MOST = 12;

export function WriteDialog({ id, ai, posts, onSave, onWritten, onClose }) {
  const { t } = useStrings();
  const errorText = useErrorText();
  const writable = posts.filter((p) => p.layout !== 'quote' && !p.carousel);
  const sample = writable.filter((p) => p.placeholder);
  const [which, setWhich] = useState(sample.length ? 'sample' : 'all');
  const [brief, setBrief] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(null);

  if (!ai) return <Dialog title={t('write.title')} onClose={onClose}><p>{t('write.off')}</p><p>{t('write.how')}</p></Dialog>;

  const go = async () => {
    setWorking(true);
    setError(null);
    const before = (which === 'sample' ? sample : writable).slice(0, MOST);
    try {
      await onSave();
      const { posts: written } = await api.write(id, { posts: before.map((p) => p.id), brief });
      onWritten(before, written);
      onClose();
    } catch (failure) {
      setError(failure);
      setWorking(false);
    }
  };
  const options = [
    ...(sample.length ? [{ value: 'sample', label: t('write.sample', { count: Math.min(MOST, sample.length) }) }] : []),
    { value: 'all', label: t('write.all', { count: Math.min(MOST, writable.length) }) },
  ];
  return (
    <Dialog title={t('write.title')} onClose={onClose}>
      <Field label={t('write.brief')} hint={t('write.briefHint')}>{(props) => <textarea {...props} rows={5} maxLength={1000} value={brief} onChange={(e) => setBrief(e.target.value)} />}</Field>
      <Choice label={t('write.which')} value={which} onChange={setWhich} options={options} />
      <p className="hint">{t('write.sent', { model: ai.model })}</p>
      {error && <p className="error" role="alert">{errorText(error)}</p>}
      <button type="button" className="button is-main" disabled={working || !writable.length} onClick={go}>{t(working ? 'write.working' : 'write.go')}</button>
    </Dialog>
  );
}
