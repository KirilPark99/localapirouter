import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { Language, LanguageInfo, SUPPORTED_LANGUAGES, TranslationSchema } from "./types";
import { translations } from "./translations";
import { translateUi, UiValues } from "./ui";

interface I18nContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: TranslationSchema;
  tr: (source: string, values?: UiValues) => string;
  currentLanguage: LanguageInfo;
  languages: LanguageInfo[];
  dir: "ltr" | "rtl";
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

const STORAGE_KEY = "myairouter_lang";

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved as Language;
    }
    // Default is strictly English
    return "en";
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem(STORAGE_KEY, lang);
  };

  const currentLanguage = useMemo(() => {
    return SUPPORTED_LANGUAGES.find((l) => l.code === language) || SUPPORTED_LANGUAGES[0];
  }, [language]);

  const dir = currentLanguage.dir;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const t = useMemo(() => {
    const selected = translations[language] || translations.en;
    return { ...selected, nav: { ...translations.en.nav, ...selected.nav, groups: { ...translations.en.nav.groups, ...selected.nav.groups } } };
  }, [language]);

  const tr = useMemo(() => (source: string, values?: UiValues) => translateUi(language, source, values), [language]);

  return (
    <I18nContext.Provider
      value={{
        language,
        setLanguage,
        t,
        tr,
        currentLanguage,
        languages: SUPPORTED_LANGUAGES,
        dir,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = (): I18nContextType => {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return context;
};
