import { DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY } from "./preferences-shared";

const storageKey = JSON.stringify(PREFERENCES_STORAGE_KEY);
const defaultLocale = JSON.stringify(DEFAULT_PREFERENCES.locale);
const defaultDirection = JSON.stringify(DEFAULT_PREFERENCES.locale === "ar" ? "rtl" : "ltr");
const defaultDark = DEFAULT_PREFERENCES.theme === "dark" ? "true" : "false";

export const PREFERENCES_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem(${storageKey});var parsed=raw?JSON.parse(raw):null;var theme=parsed&&parsed.theme==="dark"?"dark":"light";var locale=parsed&&parsed.locale==="en"?"en":${defaultLocale};var root=document.documentElement;root.lang=locale;root.dir=locale==="ar"?"rtl":"ltr";root.classList.toggle("dark",theme==="dark");}catch(_){var root=document.documentElement;root.lang=${defaultLocale};root.dir=${defaultDirection};root.classList.toggle("dark",${defaultDark});}})();`;
