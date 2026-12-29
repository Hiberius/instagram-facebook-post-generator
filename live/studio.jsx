import { createRoot } from 'react-dom/client';
import { StringsProvider } from '../web/src/i18n.jsx';
import { Studio } from '../web/src/studio/Studio.jsx';

export function open(id) {
  const root = createRoot(document.getElementById('studio'));
  root.render(<StringsProvider><Studio key={id} id={id} /></StringsProvider>);
  return () => root.unmount();
}
