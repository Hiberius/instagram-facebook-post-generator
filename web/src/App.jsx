import { useEffect, useState } from 'react';
import { StringsProvider } from './i18n.jsx';
import { Start } from './start/Start.jsx';
import { Studio } from './studio/Studio.jsx';

const kitInAddress = () => window.location.hash.match(/^#\/brand\/([a-z0-9-]{1,64})$/)?.[1] ?? null;

export function App() {
  const [kit, setKit] = useState(kitInAddress);
  useEffect(() => {
    const update = () => setKit(kitInAddress());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return <StringsProvider>{kit ? <Studio key={kit} id={kit} /> : <Start />}</StringsProvider>;
}
