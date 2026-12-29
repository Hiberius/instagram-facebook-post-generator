import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { strings } from './strings.js';

const Context = createContext(null);
const KEY = 'ifpg-language';

function preferred() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && strings[saved]) return saved;
  } catch { /* private window: use the browser language */ }
  return navigator.language?.toLowerCase().startsWith('it') ? 'it' : 'en';
}

export function StringsProvider({ children }) {
  const [language, setLanguage] = useState(preferred);
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(KEY, language); } catch { /* not saved, still works */ }
  }, [language]);
  const t = useCallback((key, values = {}) => {
    const text = strings[language][key] ?? strings.en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
  }, [language]);
  const value = useMemo(() => ({ language, setLanguage, t }), [language, t]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useStrings = () => useContext(Context);

/** Server errors come as short codes. Unknown ones get a general sentence. */
export function useErrorText() {
  const { t } = useStrings();
  return (error) => {
    const key = `error.${error?.code ?? 'internal'}`;
    const text = t(key);
    return text === key ? t('error.internal') : text;
  };
}

export function LanguageSwitch() {
  const { language, setLanguage, t } = useStrings();
  return (
    <div className="language" role="group" aria-label={t('language')}>
      {Object.keys(strings).map((code) => (
        <button key={code} type="button" lang={code} aria-pressed={language === code} onClick={() => setLanguage(code)}>{code.toUpperCase()}</button>
      ))}
    </div>
  );
}
