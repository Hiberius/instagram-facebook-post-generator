import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { LanguageSwitch, useErrorText, useStrings } from '../i18n.jsx';
import { ConfirmButton, FileButton } from '../ui/controls.jsx';
import { PostImage } from '../ui/PostImage.jsx';

const STEPS = ['opening', 'reading', 'styling', 'photos', 'composing'];
const open = (id) => { window.location.hash = `#/brand/${id}`; };
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function Start() {
  const { t } = useStrings();
  const errorText = useErrorText();
  const [kits, setKits] = useState([]);
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const refresh = useCallback(() => api.state().then((s) => setKits(s.kits), setError), []);
  useEffect(() => { refresh(); }, [refresh]);
  // Someone who opened another brand while waiting must not be pulled away from it.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  const read = async (url) => {
    setError(null);
    setJob({ url, step: 'opening' });
    try {
      const { job: id } = await api.startReading(url);
      for (;;) {
        await pause(350);
        if (!here.current) return undefined;
        const state = await api.reading(id);
        if (state.status === 'done') return open(state.kit);
        if (state.status === 'failed') throw Object.assign(new Error(state.error), { code: state.error });
        setJob({ url, step: state.step });
      }
    } catch (failure) {
      setJob(null);
      return setError(failure);
    }
  };

  return (
    <div className="start">
      <header className="start-bar">
        <p className="app-name">Instagram &amp; Facebook Post Generator</p>
        <LanguageSwitch />
      </header>
      <main className="start-main">
        <section className="start-form" aria-labelledby="start-title">
          <h1 id="start-title">{t('start.title')}</h1>
          {job ? <Progress job={job} /> : <AddressForm onRead={read} error={error && errorText(error)} />}
          {!job && <OtherWays onError={setError} highlight={['site-blocked', 'site-unreadable', 'site-empty', 'site-closed'].includes(error?.code)} />}
        </section>
        <figure className="sample">
          <div className="sample-sheet">
            {Array.from({ length: 9 }, (_, i) => <img key={i} src={`/samples/${i + 1}.webp`} alt="" width="432" height="540" decoding="async" />)}
          </div>
          <figcaption>{t('start.sample')}</figcaption>
        </figure>
      </main>
      {kits.length > 0 && (
        <section className="saved" aria-labelledby="saved-title">
          <h2 id="saved-title">{t('start.saved')}</h2>
          <ul>{kits.map((kit) => <SavedBrand key={kit.id} summary={kit} onRemoved={refresh} onError={setError} />)}</ul>
        </section>
      )}
    </div>
  );
}

function AddressForm({ onRead, error }) {
  const { t } = useStrings();
  const input = useRef(null);
  const submit = (event) => {
    event.preventDefault();
    const url = input.current.value.trim();
    if (url) onRead(url);
    else input.current.focus();
  };
  return (
    <form className="address" onSubmit={submit} noValidate>
      <p className="lead">{t('start.intro')}</p>
      <label htmlFor="address">{t('start.url')}</label>
      <div className="address-row">
        <input ref={input} id="address" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck="false" maxLength={300} placeholder={t('start.placeholder')} aria-invalid={Boolean(error)} aria-describedby={error ? 'address-error' : undefined} />
        <button type="submit" className="button is-main">{t('start.go')}</button>
      </div>
      {error && <p className="error" id="address-error" role="alert">{error}</p>}
    </form>
  );
}

function OtherWays({ onError, highlight }) {
  const { t, language } = useStrings();
  const [name, setName] = useState('');
  const [accent, setAccent] = useState('#1f5f4a');
  const nameInput = useRef(null);
  const create = async (work) => {
    if (!name.trim()) return nameInput.current.focus();
    try {
      return open((await work()).kit);
    } catch (error) {
      return onError(error);
    }
  };
  return (
    <details className="other-ways" open={highlight || undefined}>
      <summary>{t('start.other')}</summary>
      <div className="other-grid">
        <div className="field">
          <label htmlFor="brand-name">{t('start.name')}</label>
          <input ref={nameInput} id="brand-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <FileButton accept="image/png,image/jpeg,image/webp" onFiles={([file]) => create(() => api.createFromImage(file, { name: name.trim(), language }))}>{t('start.screenshot')}</FileButton>
        <div className="from-color">
          <input type="color" value={accent} aria-label={t('start.color')} onChange={(e) => setAccent(e.target.value.toLowerCase())} />
          <button type="button" className="button" onClick={() => create(() => api.createFromColor({ name: name.trim(), accent, language }))}>{t('start.fromColor')}</button>
        </div>
      </div>
    </details>
  );
}

function Progress({ job }) {
  const { t } = useStrings();
  const current = STEPS.indexOf(job.step);
  return (
    <div className="progress">
      <p className="lead">{t('read.title', { url: job.url })}</p>
      <ol>
        {STEPS.map((step, i) => (
          <li key={step} className={i < current ? 'is-done' : i === current ? 'is-now' : ''} aria-current={i === current ? 'step' : undefined}>{t(`read.${step}`)}</li>
        ))}
      </ol>
      <p className="visually-hidden" role="status">{t(`read.${job.step}`)}</p>
    </div>
  );
}

function SavedBrand({ summary, onRemoved, onError }) {
  const { t } = useStrings();
  const [project, setProject] = useState(null);
  useEffect(() => {
    let current = true;
    api.project(summary.id).then((p) => current && setProject(p), () => {});
    return () => { current = false; };
  }, [summary.id, summary.updatedAt]);
  const remove = () => api.remove(summary.id).then(onRemoved, onError);
  return (
    <li className="saved-brand">
      <a href={`#/brand/${summary.id}`} aria-label={t('start.open', { name: summary.name })}>
        <span className="strip">{(project?.posts ?? []).slice(0, 3).map((post) => <PostImage key={post.id} kit={project.kit} post={post} format="portrait" width={240} />)}</span>
        <span className="palette">{Object.entries(summary.colors).map(([role, color]) => <i key={role} style={{ background: color }} />)}</span>
        <strong>{summary.name}</strong>
      </a>
      <p><span>{t('start.posts', { count: summary.posts })}</span><ConfirmButton question={t('start.deleteSure')} onConfirm={remove}>{t('start.delete')}</ConfirmButton></p>
    </li>
  );
}
