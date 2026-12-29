import { useRef } from 'react';
import { api } from '../api.js';
import { useStrings } from '../i18n.jsx';
import { Slider } from '../ui/controls.jsx';

const clamp = (v) => Math.min(1, Math.max(0, v));
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Which photo, and which part of it must stay visible in every size. */
export function PhotoFrame({ kit, assets, photo, onChange, children }) {
  const { t } = useStrings();
  const area = useRef(null);
  const asset = photo.asset ? assets[photo.asset] : null;
  const x = photo.x ?? asset?.focus.x ?? 0.5;
  const y = photo.y ?? asset?.focus.y ?? 0.5;

  const point = (event) => {
    const box = area.current.getBoundingClientRect();
    onChange({ x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) }, 'frame');
  };
  const onKeyDown = (event) => {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    onChange({ x: clamp(x + step[0] * 0.02), y: clamp(y + step[1] * 0.02) }, 'frame');
  };

  return (
    <fieldset className="photo-frame">
      <legend>{t('post.photo')}</legend>
      <div className="photo-choice">
        {kit.photos.filter((id) => assets[id]).map((id, i) => (
          <button key={id} type="button" aria-pressed={photo.asset === id} aria-label={t('photos.number', { number: i + 1 })} onClick={() => onChange({ asset: id, x: null, y: null, zoom: 1 })}>
            <img src={api.assetUrl(kit.id, id)} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
        {children}
      </div>
      {asset && (
        <>
          <p className="label" id="frame-label">{t('post.frame')}</p>
          <button
            ref={area} type="button" className="frame-area" aria-labelledby="frame-label" aria-describedby="frame-hint" style={{ aspectRatio: `${asset.width} / ${asset.height}` }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); point(e); }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && point(e)}
            onKeyDown={onKeyDown}
          >
            <img src={api.assetUrl(kit.id, asset.id)} alt="" draggable="false" />
            <i style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
          </button>
          <p className="hint" id="frame-hint">{t('post.frameHint')}</p>
          <Slider label={t('post.zoom')} min={1} max={3} step={0.05} value={photo.zoom} format={(v) => `${Math.round(v * 100)}%`} onChange={(zoom) => onChange({ zoom }, 'zoom')} />
        </>
      )}
    </fieldset>
  );
}
