(() => {
  const DEFAULT_MAX_CACHE = 600;

  /**
   * Computes which translation lines are active based on the current extension
   * language (`vi`, `en`, `zh`) and user preferences.
   *
   * Rules:
   * - Chinese + Pinyin are always shown when captions are enabled.
   * - `vi`: English is always shown + user toggle for Vietnamese.
   * - `en`: User toggles for English and Vietnamese.
   * - `zh`: User toggles for English and Vietnamese.
   */
  function getEffectiveCaptionVisibility(extensionLang, prefs = {}) {
    const showEnglishPref = Boolean(prefs.showEnglish);
    const showVietnamesePref = Boolean(prefs.showVietnamese);

    if (extensionLang === "vi") {
      return {
        showChinese: true,
        showPinyin: true,
        showEnglish: true,
        showVietnamese: showVietnamesePref,
      };
    }

    return {
      showChinese: true,
      showPinyin: true,
      showEnglish: showEnglishPref,
      showVietnamese: showVietnamesePref,
    };
  }

  async function defaultFallbackTranslate(text, targetLang) {
    if (
      typeof chrome === "undefined" ||
      !chrome.runtime ||
      typeof chrome.runtime.sendMessage !== "function"
    ) {
      return "";
    }

    const res = await chrome.runtime.sendMessage({
      type: "TRANSLATE_TEXT",
      text,
      sourceLang: "zh-CN",
      targetLang,
    });
    if (res?.ok && typeof res.translation === "string") {
      return res.translation;
    }
    return "";
  }

  /**
   * Creates a caption translator with Chrome Built-in `self.Translator` API
   * (on-device, Chrome 138+) as primary engine and background Google Translate
   * as automatic fallback, plus LRU caching & in-flight deduplication.
   */
  function createTranslator({
    maxCache = DEFAULT_MAX_CACHE,
    chromeTranslatorApi = typeof self !== "undefined" ? self.Translator : null,
    fallbackTranslate = defaultFallbackTranslate,
  } = {}) {
    const cache = new Map();
    const inFlight = new Map();
    const nativeInstances = new Map();
    const nativeFailed = new Set();

    function cacheKey(targetLang, text) {
      return `${targetLang}:${text}`;
    }

    function getCached(targetLang, text) {
      const key = cacheKey(targetLang, text);
      if (!cache.has(key)) return null;
      const val = cache.get(key);
      cache.delete(key);
      cache.set(key, val);
      return val;
    }

    function setCached(targetLang, text, value) {
      const key = cacheKey(targetLang, text);
      if (cache.has(key)) {
        cache.delete(key);
      }
      cache.set(key, value);
      while (cache.size > maxCache) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
      }
    }

    async function getNativeTranslator(targetLang) {
      if (
        !chromeTranslatorApi ||
        typeof chromeTranslatorApi.create !== "function" ||
        nativeFailed.has(targetLang)
      ) {
        return null;
      }

      if (nativeInstances.has(targetLang)) {
        return nativeInstances.get(targetLang);
      }

      try {
        if (typeof chromeTranslatorApi.availability === "function") {
          const status = await chromeTranslatorApi.availability({
            sourceLanguage: "zh",
            targetLanguage: targetLang,
          });
          if (status === "unavailable") {
            nativeFailed.add(targetLang);
            return null;
          }
        }

        const instance = await chromeTranslatorApi.create({
          sourceLanguage: "zh",
          targetLanguage: targetLang,
        });
        nativeInstances.set(targetLang, instance);
        return instance;
      } catch {
        // Likely requires user gesture or unsupported pair; fall back gracefully
        nativeFailed.add(targetLang);
        return null;
      }
    }

    /**
     * Call inside a user click gesture (e.g., turning Caption ON) so Chrome's
     * built-in Translator API can download on-device language packs if needed.
     */
    async function warmup(targetLangs = ["en", "vi"]) {
      nativeFailed.clear();
      await Promise.all(
        targetLangs.map((lang) => getNativeTranslator(lang).catch(() => null)),
      );
    }

    async function translate(text, targetLang) {
      const normalized = String(text || "").trim();
      if (!normalized || !targetLang) return "";

      const cached = getCached(targetLang, normalized);
      if (cached !== null) return cached;

      const key = cacheKey(targetLang, normalized);
      if (inFlight.has(key)) {
        return inFlight.get(key);
      }

      const promise = (async () => {
        try {
          let result = "";
          const native = await getNativeTranslator(targetLang);
          if (native && typeof native.translate === "function") {
            try {
              result = String(await native.translate(normalized)).trim();
            } catch {
              nativeFailed.add(targetLang);
            }
          }

          if (!result && typeof fallbackTranslate === "function") {
            result = String(
              await fallbackTranslate(normalized, targetLang),
            ).trim();
          }

          if (result) {
            setCached(targetLang, normalized, result);
          }
          return result;
        } catch {
          return "";
        } finally {
          inFlight.delete(key);
        }
      })();

      inFlight.set(key, promise);
      return promise;
    }

    function prefetch(texts, targetLang) {
      if (!Array.isArray(texts) || !targetLang) return;
      texts.forEach((line) => {
        const trimmed = String(line || "").trim();
        if (trimmed && getCached(targetLang, trimmed) === null) {
          void translate(trimmed, targetLang);
        }
      });
    }

    return {
      translate,
      prefetch,
      warmup,
      getCached,
      cacheSize: () => cache.size,
      clearCache: () => cache.clear(),
    };
  }

  const api = {
    getEffectiveCaptionVisibility,
    createTranslator,
  };

  globalThis.LoopieCaptionTranslator = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
