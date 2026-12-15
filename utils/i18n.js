(() => {
  const LANGUAGE_STORAGE_KEY = "loopieLanguage";

  const TRANSLATIONS = globalThis.LoopieI18nLocales || {};

  function isSupportedLanguage(lang) {
    return Boolean(lang && Object.prototype.hasOwnProperty.call(TRANSLATIONS, lang));
  }

  function detectBrowserLanguage() {
    const raw = (
      (typeof chrome !== "undefined" && chrome.i18n?.getUILanguage?.()) ||
      navigator.language ||
      "en"
    ).toLowerCase();
    if (raw.startsWith("vi") && isSupportedLanguage("vi")) return "vi";
    if (raw.startsWith("zh") && isSupportedLanguage("zh")) return "zh";
    return "en";
  }

  function resolveLanguage(preference) {
    if (isSupportedLanguage(preference)) {
      return preference;
    }
    return detectBrowserLanguage();
  }

  let currentPreference = "auto";
  let currentLang = detectBrowserLanguage();
  const listeners = new Set();

  function setLanguage(preference) {
    currentPreference = isSupportedLanguage(preference) ? preference : "auto";
    const nextLang = resolveLanguage(currentPreference);
    const changed = nextLang !== currentLang;
    currentLang = nextLang;

    if (changed) {
      listeners.forEach((listener) => {
        try {
          listener(currentLang, currentPreference);
        } catch (err) {
          console.warn("LoopieI18n listener error:", err);
        }
      });
    }

    return currentLang;
  }

  function getLanguage() {
    return currentLang;
  }

  function getPreference() {
    return currentPreference;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function t(key, params = {}) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
    const template = dict[key] ?? TRANSLATIONS.en[key] ?? key;

    return template.replace(/\{(\w+)\}/g, (_match, name) =>
      name in params ? String(params[name]) : "",
    );
  }

  function applyDomTranslations(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    root.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.title = t(el.dataset.i18nTitle);
    });
    root.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    });
  }

  async function init() {
    try {
      const saved = await chrome.storage.local.get({
        [LANGUAGE_STORAGE_KEY]: "auto",
      });
      setLanguage(saved[LANGUAGE_STORAGE_KEY]);
    } catch {
      setLanguage("auto");
    }
    return currentLang;
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !(LANGUAGE_STORAGE_KEY in changes)) return;
      setLanguage(changes[LANGUAGE_STORAGE_KEY].newValue);
    });
  }

  globalThis.LoopieI18n = {
    LANGUAGE_STORAGE_KEY,
    detectBrowserLanguage,
    resolveLanguage,
    setLanguage,
    getLanguage,
    getPreference,
    subscribe,
    t,
    applyDomTranslations,
    init,
  };
})();
