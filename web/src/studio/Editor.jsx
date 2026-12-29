import { useCallback, useRef, useState } from 'react';
import { captionOf, hasSampleText } from '../../../engine/feed.js';
import { BASE_LAYOUTS, MAX_ITEMS, MAX_TITLE, THEMES } from '../../../engine/schema.js';
import { buildThemes } from '../../../engine/themes.js';
import { useStrings } from '../i18n.jsx';
import { Choice, ConfirmButton, Field, FileButton, Slider } from '../ui/controls.jsx';
import { PostImage } from '../ui/PostImage.jsx';
import { PhotoFrame } from './PhotoFrame.jsx';
import { FIELDS, withLayout } from './posts.js';

export function Editor({ kit, post, posts, format, assets, actions, onPhotos }) {
  const { t } = useStrings();
  const [issues, setIssues] = useState([]);
  const onIssues = useCallback((_, found) => setIssues(found), []);
  const fields = FIELDS[post.layout];
  const setText = (patch, tag) => {
    const text = { ...post.text, ...patch };
    // The mark goes away with the last sample line. A caption nobody touched follows the words of the post.
    const placeholder = post.placeholder && hasSampleText(text);
    const follows = post.caption === (post.placeholder ? '' : captionOf(post));
    actions.set({ text, placeholder, ...(follows && { caption: placeholder ? '' : captionOf({ ...post, text }) }) }, tag);
  };

  return (
    <div className="editor">
      <div className="editor-preview" data-format={format}><PostImage kit={kit} post={post} format={format} width={960} onIssues={onIssues} /></div>
      <Checks issues={issues} />
      {post.layout !== 'point' && (
        <Choice label={t('post.layout')} value={post.layout} onChange={(layout) => actions.set(withLayout(post, layout, kit, posts))} options={BASE_LAYOUTS.map((value) => ({ value, label: t(`layout.${value}`) }))} />
      )}
      {!(post.layout === 'photo' && post.photo.asset) && <ThemeChoice kit={kit} value={post.theme} onChange={(theme) => actions.set({ theme })} />}

      {fields.includes('eyebrow') && (
        <Field label={t(post.layout === 'point' ? 'post.number' : 'post.eyebrow')}>
          {(props) => <input {...props} value={post.text.eyebrow} maxLength={80} onChange={(e) => setText({ eyebrow: e.target.value }, 'eyebrow')} />}
        </Field>
      )}
      <TitleField label={t(post.layout === 'quote' ? 'post.quote' : 'post.title')} value={post.text.title} onChange={(title) => setText({ title }, 'title')} />
      {fields.includes('body') && (
        <Field label={t('post.body')}>
          {(props) => <textarea {...props} rows={3} maxLength={500} value={post.text.body} onChange={(e) => setText({ body: e.target.value }, 'body')} />}
        </Field>
      )}
      {fields.includes('author') && (
        <Field label={t('post.author')}>
          {(props) => <input {...props} value={post.text.author} maxLength={100} onChange={(e) => setText({ author: e.target.value }, 'author')} />}
        </Field>
      )}
      {fields.includes('cta') && (
        <Field label={t('post.cta')}>
          {(props) => <input {...props} value={post.text.cta} maxLength={60} onChange={(e) => setText({ cta: e.target.value }, 'cta')} />}
        </Field>
      )}
      {fields.includes('items') && <Items items={post.text.items} onChange={(items, tag) => setText({ items }, tag)} />}
      {fields.includes('items') && post.text.items.length > 0 && <button type="button" className="button" onClick={actions.carousel}>{t('post.carousel')}</button>}

      {fields.includes('photo') && (
        <PhotoFrame kit={kit} assets={assets} photo={post.photo} onChange={(patch, tag) => actions.set({ photo: { ...post.photo, ...patch } }, tag)}>
          <FileButton className="link-button" accept="image/png,image/jpeg,image/webp" onFiles={async ([file]) => {
            const [asset] = await onPhotos([file]);
            if (asset) actions.set({ photo: { asset, x: null, y: null, zoom: 1 } });
          }}>{t('photos.add')}</FileButton>
        </PhotoFrame>
      )}

      <Slider label={t('post.scale')} min={0.6} max={1.4} step={0.05} value={post.scale} format={(v) => `${Math.round(v * 100)}%`} onChange={(scale) => actions.set({ scale }, 'scale')} />
      <Choice label={t('post.align')} value={post.align} onChange={(align) => actions.set({ align })} options={['auto', 'left', 'center'].map((value) => ({ value, label: t(`align.${value}`) }))} />
      <label className="check"><input type="checkbox" checked={post.brand} onChange={(e) => actions.set({ brand: e.target.checked })} />{t('post.brand')}</label>

      <Caption value={post.caption} onChange={(caption) => actions.set({ caption }, 'caption')} />

      <div className="editor-actions">
        <button type="button" className="link-button" onClick={() => actions.move(-1)}>{t('post.earlier')}</button>
        <button type="button" className="link-button" onClick={() => actions.move(1)}>{t('post.later')}</button>
        <button type="button" className="link-button" onClick={actions.duplicate}>{t('post.duplicate')}</button>
        <button type="button" className="link-button" onClick={actions.remove}>{t('post.delete')}</button>
      </div>
    </div>
  );
}

function Checks({ issues }) {
  const { t } = useStrings();
  if (!issues.length) return <p className="checks is-fine">{t('post.ready')}</p>;
  return <ul className="checks">{issues.map((x) => <li key={x.code + (x.role ?? '')} className={`is-${x.level}`}>{t(`issue.${x.code}`)}</li>)}</ul>;
}

function ThemeChoice({ kit, value, onChange }) {
  const { t } = useStrings();
  const themes = buildThemes(kit.colors);
  return (
    <fieldset className="choice themes">
      <legend>{t('post.theme')}</legend>
      <div className="choice-row">
        {THEMES.map((name) => (
          <label key={name} title={t(`theme.${name}`)}>
            <input type="radio" name="theme" checked={value === name} aria-label={t(`theme.${name}`)} onChange={() => onChange(name)} />
            <span style={{ background: themes[name].background, color: themes[name].text }}><b style={{ color: themes[name].emphasis }}>A</b>a</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TitleField({ label, value, onChange }) {
  const { t } = useStrings();
  const input = useRef(null);
  const color = () => {
    const { selectionStart: from, selectionEnd: to } = input.current;
    const words = value.slice(from, to).replace(/\*/g, '').trim();
    const colored = `${value.slice(0, from)}*${words}*${value.slice(to)}`;
    if (words && colored.length <= MAX_TITLE) onChange(colored);
    input.current.focus();
  };
  return (
    <Field label={label} hint={t('post.titleHint')}>
      {(props) => (
        <>
          <textarea {...props} ref={input} rows={3} maxLength={MAX_TITLE} value={value} onChange={(e) => onChange(e.target.value)} />
          <button type="button" className="link-button" onMouseDown={(e) => e.preventDefault()} onClick={color}>{t('post.colorWords')}</button>
        </>
      )}
    </Field>
  );
}

function Items({ items, onChange }) {
  const { t } = useStrings();
  const set = (i, patch) => onChange(items.map((item, k) => (k === i ? { ...item, ...patch } : item)), `item-${i}-${Object.keys(patch)[0]}`);
  return (
    <fieldset className="items">
      <legend>{t('post.items')}</legend>
      {items.map((item, i) => (
        // Points have no identity of their own: their place in the list is what matters.
        // eslint-disable-next-line react/no-array-index-key
        <div className="item" key={i}>
          <input aria-label={t('post.item', { number: i + 1 })} placeholder={t('post.item', { number: i + 1 })} value={item.title} maxLength={120} onChange={(e) => set(i, { title: e.target.value })} />
          <input aria-label={t('post.detail', { number: i + 1 })} placeholder={t('post.detail', { number: i + 1 })} value={item.detail} maxLength={200} onChange={(e) => set(i, { detail: e.target.value })} />
          <button type="button" className="tool" aria-label={t('post.removeItem', { number: i + 1 })} onClick={() => onChange(items.filter((_, k) => k !== i))}><Cross /></button>
        </div>
      ))}
      {items.length < MAX_ITEMS && <button type="button" className="link-button" onClick={() => onChange([...items, { title: '', detail: '' }])}>{t('post.addItem')}</button>}
    </fieldset>
  );
}

function Caption({ value, onChange }) {
  const { t } = useStrings();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <Field label={t('post.caption')} hint={t('post.captionHint')}>
      {(props) => (
        <>
          <textarea {...props} rows={5} maxLength={2200} value={value} onChange={(e) => onChange(e.target.value)} />
          {value && <button type="button" className="link-button" onClick={copy}>{t(copied ? 'post.copied' : 'post.copy')}</button>}
        </>
      )}
    </Field>
  );
}

export const Cross = () => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.8" /></svg>;
