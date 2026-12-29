import { useEffect, useId, useRef, useState } from 'react';
import { useStrings } from '../i18n.jsx';

export function Field({ label, hint, children }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

/** A small set of choices, all visible. Built on radio buttons, so the keyboard works by itself. */
export function Choice({ label, value, options, onChange, compact = false }) {
  const name = useId();
  return (
    <fieldset className={`choice ${compact ? 'is-compact' : ''}`}>
      <legend className={compact ? 'visually-hidden' : ''}>{label}</legend>
      <div className="choice-row">
        {options.map((option) => (
          <label key={option.value} className="choice-option" title={option.title}>
            <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Slider({ label, value, min, max, step, onChange, format = String }) {
  return (
    <Field label={label}>
      {(props) => (
        <div className="slider">
          <input {...props} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
          <output htmlFor={props.id}>{format(value)}</output>
        </div>
      )}
    </Field>
  );
}

const HEX = /^#?([0-9a-f]{6})$/i;

export function ColorField({ label, value, onChange }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const id = useId();
  const commit = (text) => {
    setDraft(text);
    const hex = text.trim().match(HEX)?.[1];
    if (hex) onChange(`#${hex.toLowerCase()}`);
  };
  return (
    <div className="color-field">
      <input type="color" value={value} aria-label={label} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      <label htmlFor={id}>{label}</label>
      <input id={id} className="hex" value={draft} maxLength={7} spellCheck="false" autoComplete="off" aria-invalid={!HEX.test(draft.trim())} onChange={(e) => commit(e.target.value)} onBlur={() => setDraft(value)} />
    </div>
  );
}

export function FileButton({ children, accept, multiple = false, onFiles, disabled, className = 'button' }) {
  const input = useRef(null);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => input.current.click()}>{children}</button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => {
        const files = [...e.target.files];
        e.target.value = '';
        if (files.length) onFiles(files);
      }} />
    </>
  );
}

/** Asks once more in the same place before doing something that cannot be undone. */
export function ConfirmButton({ children, question, onConfirm, className = 'link-button' }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <button type="button" className={`${className} ${asking ? 'is-asking' : ''}`} onClick={() => (asking ? onConfirm() : setAsking(true))}>
      {asking ? question : children}
    </button>
  );
}

export function Dialog({ title, onClose, children, className = '' }) {
  const { t } = useStrings();
  const ref = useRef(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    // By the time React removes the dialog the browser can no longer give the focus back: it is done here.
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog ref={ref} className={`dialog ${className}`} aria-labelledby={heading} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-inner">
        <header>
          <h2 id={heading}>{title}</h2>
          <button type="button" className="link-button" onClick={onClose}>{t('close')}</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
