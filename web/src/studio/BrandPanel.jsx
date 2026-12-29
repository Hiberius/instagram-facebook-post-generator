import { placePhotos } from '../../../engine/feed.js';
import { MOODS } from '../../../engine/schema.js';
import { api } from '../api.js';
import { useStrings } from '../i18n.jsx';
import { Choice, ColorField, Field, FileButton, Slider } from '../ui/controls.jsx';
import { Cross } from './Editor.jsx';
import { FontField } from './FontField.jsx';
import { PanelTitle } from './PanelTitle.jsx';

const IMAGES = 'image/png,image/jpeg,image/webp';

export function BrandPanel({ kit, posts, assets, onChange, onPhotos, onLogo, onPlacePhotos, onError }) {
  const { t } = useStrings();
  const { style, colors, fonts } = kit;
  const setStyle = (patch, tag) => onChange({ style: { ...style, ...patch } }, tag);
  const setFont = (role) => (font) => onChange({ fonts: { ...fonts, [role]: font } });
  const choices = (prefix, values) => values.map((value) => ({ value, label: t(`${prefix}.${value}`) }));
  const waiting = placePhotos(posts, kit.photos) !== posts;

  return (
    <div className="brand-panel">
      <PanelTitle name="brand" />
      <Notes kit={kit} />
      <section>
        <h3>{t('brand.colors')}</h3>
        {Object.keys(colors).map((role) => (
          <ColorField key={role} label={t(`color.${role}`)} value={colors[role]} onChange={(value) => onChange({ colors: { ...colors, [role]: value } }, `color-${role}`)} />
        ))}
      </section>

      <section>
        <h3>{t('brand.type')}</h3>
        <FontField label={t('brand.heading')} font={fonts.heading} onChange={setFont('heading')} onError={onError} />
        <FontField label={t('brand.body')} font={fonts.body} onChange={setFont('body')} onError={onError} />
      </section>

      <section>
        <h3>{t('brand.logo')}</h3>
        {kit.logo.light || kit.logo.dark ? (
          <div className="logos">
            {[['light', colors.background], ['dark', colors.contrast]].map(([version, background]) => assets[kit.logo[version]] && (
              <img key={version} style={{ background }} src={api.assetUrl(kit.id, kit.logo[version])} alt={t(`logo.${version}`)} />
            ))}
          </div>
        ) : <p className="hint">{t('logo.none')}</p>}
        <p className="row">
          <FileButton accept={IMAGES} onFiles={onLogo}>{t('logo.replace')}</FileButton>
          {(kit.logo.light || kit.logo.dark) && <button type="button" className="link-button" onClick={() => onChange({ logo: { light: null, dark: null } })}>{t('logo.remove')}</button>}
        </p>
        <Field label={t('brand.name')}>{(props) => <input {...props} value={kit.name} maxLength={80} onChange={(e) => e.target.value.trim() && onChange({ name: e.target.value }, 'name')} />}</Field>
        <Field label={t('brand.website')}>{(props) => <input {...props} value={kit.website} maxLength={300} onChange={(e) => onChange({ website: e.target.value }, 'website')} />}</Field>
      </section>

      <section>
        <h3>{t('brand.photos')}</h3>
        {kit.photos.length ? (
          <ul className="photo-list">
            {kit.photos.filter((id) => assets[id]).map((id, i) => (
              <li key={id}>
                <img src={api.assetUrl(kit.id, id)} alt={t('photos.number', { number: i + 1 })} loading="lazy" decoding="async" />
                <button type="button" className="tool" aria-label={t('photos.remove', { number: i + 1 })} onClick={() => onChange({ photos: kit.photos.filter((x) => x !== id) })}><Cross /></button>
              </li>
            ))}
          </ul>
        ) : <p className="hint">{t('photos.none')}</p>}
        <p className="row">
          <FileButton accept={IMAGES} multiple onFiles={onPhotos}>{t('photos.add')}</FileButton>
          {waiting && <button type="button" className="link-button" onClick={onPlacePhotos}>{t('photos.place')}</button>}
        </p>
        <p className="hint">{t('photos.rights')}</p>
      </section>

      <details className="fine">
        <summary>{t('brand.fine')}</summary>
        <Choice label={t('brand.case')} value={style.case} onChange={(value) => setStyle({ case: value })} options={choices('case', ['none', 'upper', 'lower'])} />
        <Choice label={t('brand.mood')} value={style.mood} onChange={(mood) => setStyle({ mood })} options={choices('mood', MOODS)} />
        <Slider label={t('brand.tracking')} min={-0.08} max={0.3} step={0.005} value={style.tracking} format={(v) => `${Math.round(v * 1000) / 10}%`} onChange={(tracking) => setStyle({ tracking }, 'tracking')} />
        <Slider label={t('brand.lineHeight')} min={0.85} max={1.5} step={0.01} value={style.lineHeight} format={(v) => v.toFixed(2)} onChange={(lineHeight) => setStyle({ lineHeight }, 'lineHeight')} />
        <Choice label={t('brand.align')} value={style.align} onChange={(align) => setStyle({ align })} options={choices('align', ['left', 'center'])} />
        <Choice label={t('brand.button')} value={style.button} onChange={(button) => setStyle({ button })} options={choices('button', ['square', 'rounded', 'pill'])} />
      </details>
    </div>
  );
}

/** What the website reader was not sure about. A note disappears when the problem is solved. */
function Notes({ kit }) {
  const { t } = useStrings();
  const { source, photos, logo, fonts } = kit;
  if (!source) return null;
  const solved = {
    'photos-missing': photos.length > 0,
    'logo-missing': Boolean(logo.light || logo.dark),
    'heading-font-replaced': fonts.heading.source === 'upload',
    'body-font-replaced': fonts.body.source === 'upload',
  };
  const notes = source.notes.filter((note) => !solved[note]).map((note) => {
    const role = note.startsWith('heading') ? 'heading' : 'body';
    return { note, text: t(`note.${note}`, { font: source.requestedFonts[role], used: fonts[role].family }) };
  }).filter(({ note, text }) => text !== `note.${note}` && !(note.endsWith('font-replaced') && !source.requestedFonts[note.split('-')[0]]));
  if (!notes.length) return null;
  return (
    <section className="notes">
      <h3>{t('notes.title')}</h3>
      <ul>{notes.map(({ note, text }) => <li key={note}>{text}</li>)}</ul>
    </section>
  );
}
