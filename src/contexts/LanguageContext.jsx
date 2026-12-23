import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { getLang, setCurrentLang, translate, applyDocumentLangMeta, SUPPORTED_LANGS } from '../utils/i18n';

const LanguageContext = createContext({
  lang: 'ko',
  setLang: () => {},
  toggleLang: () => {},
  t: (key, vars) => translate(key, vars, 'ko')
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => getLang());

  useEffect(() => {
    applyDocumentLangMeta(lang);
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const safe = setCurrentLang(nextLang);
    setLangState(safe);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const idx = SUPPORTED_LANGS.indexOf(prev);
      const next = SUPPORTED_LANGS[(idx + 1) % SUPPORTED_LANGS.length];
      return setCurrentLang(next);
    });
  }, []);

  const t = useCallback(
    (key, vars) => translate(key, vars, lang),
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
