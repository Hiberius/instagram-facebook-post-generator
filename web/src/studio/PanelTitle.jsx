import { useStrings } from '../i18n.jsx';

/** What a column is for, in one line. The buttons on small screens use the same names. Children: what only a mouse can do. */
export function PanelTitle({ name, children }) {
  const { t } = useStrings();
  return (
    <header className="panel-title">
      <h2>{t(`panel.${name}`)}</h2>
      <p>{t(`panel.${name}.what`)}{children && <span className="with-mouse"> {children}</span>}</p>
    </header>
  );
}
