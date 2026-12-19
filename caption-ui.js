(() => {
  const platform = globalThis.LoopiePlatform;
  const parser = globalThis.LoopieCaptionParser;
  const translatorLib = globalThis.LoopieCaptionTranslator;
  const audioLib = globalThis.LoopieCaptionAudio;
  const looper = window.__segmentLooper;
  const i18n = globalThis.LoopieI18n;
  if (!platform || !parser || !translatorLib) return;

  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const STORAGE_KEYS = {
    ENABLED: "captionEnabled",
    SHOW_EN: "captionShowEnglish",
    SHOW_VI: "captionShowVietnamese",
  };

  const EVENT_SPEC = "loopie-storyboard-spec";
  const EVENT_REQUEST = "loopie-storyboard-request";
  const OVERLAY_ID = "loopie-caption-overlay";
  const LOOKAHEAD_CUES = 3;

  const translator = translatorLib.createTranslator();
  const stateListeners = new Set();

  const state = {
    enabled: false,
    showEnglish: true,
    showVietnamese: false,
    videoId: null,
    mode: "idle", // "idle" | "loading" | "track" | "whisper"
    statusText: "",
    cues: [],
    activeCueIndex: -1,
    activeCueText: "",
  };

  let youtubeCaptionTracks = [];
  let overlayEl = null;
  let els = null;
  let boundVideoEl = null;
  let audioCapturer = null;
  let loadGeneration = 0;
  let renderSeq = 0;

  function notifyListeners() {
    const snapshot = {
      enabled: state.enabled,
      showEnglish: state.showEnglish,
      showVietnamese: state.showVietnamese,
      mode: state.mode,
      statusText: state.statusText,
    };
    stateListeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (err) {
        console.warn("LoopieCaptionUI listener error:", err);
      }
    });
  }

  function getVisibility() {
    const lang = i18n ? i18n.getLanguage() : "en";
    return translatorLib.getEffectiveCaptionVisibility(lang, {
      showEnglish: state.showEnglish,
      showVietnamese: state.showVietnamese,
    });
  }

  function ensureOverlayMounted() {
    const playerEl = platform.getPlayerElement();
    if (!playerEl) return false;

    if (overlayEl && overlayEl.parentElement === playerEl) {
      return true;
    }

    if (overlayEl) {
      overlayEl.remove();
    }

    // Ensure player container is a positioning context for the overlay
    const computedPos = window.getComputedStyle(playerEl).position;
    if (computedPos === "static") {
      playerEl.style.position = "relative";
    }

    overlayEl = document.createElement("div");
    overlayEl.id = OVERLAY_ID;
    overlayEl.className = "loopie-caption loopie-caption--hidden";
    overlayEl.setAttribute("aria-live", "polite");
    overlayEl.innerHTML = `
      <div class="loopie-caption__box">
        <div class="loopie-caption__status loopie-caption__status--hidden" data-ref="status"></div>
        <div class="loopie-caption__line loopie-caption__pinyin" data-ref="pinyin"></div>
        <div class="loopie-caption__line loopie-caption__zh" data-ref="zh"></div>
        <div class="loopie-caption__line loopie-caption__en" data-ref="en"></div>
        <div class="loopie-caption__line loopie-caption__vi" data-ref="vi"></div>
      </div>
    `;

    els = {
      status: overlayEl.querySelector('[data-ref="status"]'),
      pinyin: overlayEl.querySelector('[data-ref="pinyin"]'),
      zh: overlayEl.querySelector('[data-ref="zh"]'),
      en: overlayEl.querySelector('[data-ref="en"]'),
      vi: overlayEl.querySelector('[data-ref="vi"]'),
    };

    playerEl.appendChild(overlayEl);
    return true;
  }

  function setStatus(text) {
    state.statusText = text || "";
    if (els?.status) {
      els.status.textContent = state.statusText;
      els.status.classList.toggle(
        "loopie-caption__status--hidden",
        !state.statusText,
      );
    }
    updateOverlayVisibility();
    notifyListeners();
  }

  function updateOverlayVisibility() {
    if (!overlayEl) return;
    const adPlaying = Boolean(looper?.isAdPlaying?.());
    const hasContent = Boolean(state.activeCueText || state.statusText);
    const shouldShow =
      state.enabled && platform.isWatchPage() && !adPlaying && hasContent;
    overlayEl.classList.toggle("loopie-caption--hidden", !shouldShow);
  }

  function clearLines() {
    state.activeCueIndex = -1;
    state.activeCueText = "";
    if (!els) return;
    els.pinyin.textContent = "";
    els.zh.textContent = "";
    els.en.textContent = "";
    els.vi.textContent = "";
    updateOverlayVisibility();
  }

  async function renderCueText(text, cueIndex = -1) {
    if (!ensureOverlayMounted() || !els) return;

    const cleaned = String(text || "").trim();
    if (!cleaned) {
      clearLines();
      return;
    }

    state.activeCueText = cleaned;
    const seq = ++renderSeq;
    const vis = getVisibility();

    const pinyinStr = vis.showPinyin ? parser.toPinyin(cleaned) : "";
    els.pinyin.textContent = pinyinStr;
    els.pinyin.style.display = pinyinStr ? "" : "none";

    els.zh.textContent = cleaned;
    els.zh.style.display = "";

    els.en.style.display = vis.showEnglish ? "" : "none";
    els.vi.style.display = vis.showVietnamese ? "" : "none";

    if (!vis.showEnglish) els.en.textContent = "";
    if (!vis.showVietnamese) els.vi.textContent = "";

    updateOverlayVisibility();

    // Prefetch upcoming cues for smooth zero-delay transitions
    if (cueIndex >= 0 && state.cues.length > cueIndex + 1) {
      const nextTexts = state.cues
        .slice(cueIndex + 1, cueIndex + 1 + LOOKAHEAD_CUES)
        .map((c) => c.text);
      if (vis.showEnglish) translator.prefetch(nextTexts, "en");
      if (vis.showVietnamese) translator.prefetch(nextTexts, "vi");
    }

    const tasks = [];
    if (vis.showEnglish) {
      const cachedEn = translator.getCached("en", cleaned);
      if (cachedEn !== null) {
        els.en.textContent = cachedEn;
      } else {
        els.en.textContent = "…";
        tasks.push(
          translator.translate(cleaned, "en").then((res) => {
            if (seq === renderSeq && els?.en) {
              els.en.textContent = res || "";
            }
          }),
        );
      }
    }

    if (vis.showVietnamese) {
      const cachedVi = translator.getCached("vi", cleaned);
      if (cachedVi !== null) {
        els.vi.textContent = cachedVi;
      } else {
        els.vi.textContent = "…";
        tasks.push(
          translator.translate(cleaned, "vi").then((res) => {
            if (seq === renderSeq && els?.vi) {
              els.vi.textContent = res || "";
            }
          }),
        );
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  function handleVideoTimeUpdate() {
    if (!state.enabled || !boundVideoEl || looper?.isAdPlaying?.()) {
      updateOverlayVisibility();
      return;
    }

    const currentTime = boundVideoEl.currentTime;
    const { cue, index } = parser.findActiveCue(state.cues, currentTime);

    if (!cue) {
      if (state.activeCueText) {
        clearLines();
      }
      return;
    }

    if (index !== state.activeCueIndex || cue.text !== state.activeCueText) {
      state.activeCueIndex = index;
      void renderCueText(cue.text, index);
    }
  }

  function bindVideoElement() {
    const video = platform.getVideoElement();
    if (!video || video === boundVideoEl) return;

    if (boundVideoEl) {
      boundVideoEl.removeEventListener("timeupdate", handleVideoTimeUpdate);
      boundVideoEl.removeEventListener("seeked", handleVideoTimeUpdate);
    }

    boundVideoEl = video;
    boundVideoEl.addEventListener("timeupdate", handleVideoTimeUpdate);
    boundVideoEl.addEventListener("seeked", handleVideoTimeUpdate);
  }

  function stopWhisperCapture() {
    if (audioCapturer) {
      audioCapturer.stop();
      audioCapturer = null;
    }
  }

  async function fetchYouTubeChineseCues(gen) {
    const track = parser.pickChineseTrack(youtubeCaptionTracks);
    if (!track?.baseUrl) return null;

    try {
      const sep = track.baseUrl.includes("?") ? "&" : "?";
      const url = track.baseUrl.includes("fmt=")
        ? track.baseUrl
        : `${track.baseUrl}${sep}fmt=json3`;
      const res = await fetch(url);
      if (!res.ok || gen !== loadGeneration) return null;
      const json = await res.json();
      if (gen !== loadGeneration) return null;
      const cues = parser.parseYouTubeJson3(json);
      return cues.length > 0 ? cues : null;
    } catch {
      return null;
    }
  }

  async function fetchBilibiliChineseCues(gen) {
    const bvid =
      typeof platform.getBvid === "function" ? platform.getBvid() : null;
    if (!bvid) return null;

    try {
      const viewRes = await fetch(
        `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`,
        { credentials: "include" },
      );
      if (!viewRes.ok || gen !== loadGeneration) return null;
      const viewJson = await viewRes.json();
      const pages = viewJson?.data?.pages;
      const pageNum = Number(new URLSearchParams(location.search).get("p")) || 1;
      const cid =
        (Array.isArray(pages) && pages[pageNum - 1]?.cid) ||
        viewJson?.data?.cid;
      if (!cid || gen !== loadGeneration) return null;

      let subTracks = [];
      for (const endpoint of [
        `https://api.bilibili.com/x/player/wbi/v2?bvid=${encodeURIComponent(bvid)}&cid=${cid}`,
        `https://api.bilibili.com/x/player/v2?bvid=${encodeURIComponent(bvid)}&cid=${cid}`,
      ]) {
        try {
          const pRes = await fetch(endpoint, { credentials: "include" });
          if (!pRes.ok) continue;
          const pJson = await pRes.json();
          const list = pJson?.data?.subtitle?.subtitles;
          if (Array.isArray(list) && list.length > 0) {
            subTracks = list;
            break;
          }
        } catch {
          // Try fallback endpoint
        }
      }

      if (gen !== loadGeneration || subTracks.length === 0) return null;

      const track = parser.pickChineseTrack(subTracks);
      const rawUrl = track?.subtitle_url;
      if (!rawUrl) return null;

      const subUrl = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
      const subRes = await fetch(subUrl);
      if (!subRes.ok || gen !== loadGeneration) return null;
      const bccJson = await subRes.json();
      if (gen !== loadGeneration) return null;

      const cues = parser.parseBilibiliBcc(bccJson);
      return cues.length > 0 ? cues : null;
    } catch {
      return null;
    }
  }

  async function startOfflineWhisper(gen) {
    if (!audioLib) {
      setStatus(t("captionWhisperUnsupported"));
      return;
    }

    const video = platform.getVideoElement();
    if (!video) return;

    state.mode = "whisper";
    setStatus(t("captionWhisperLoading"));

    try {
      const warmupRes = await chrome.runtime.sendMessage({
        type: "WHISPER_WARMUP",
        language: "chinese",
      });
      if (gen !== loadGeneration || !state.enabled) return;
      if (!warmupRes?.ok) {
        setStatus(t("captionWhisperError"));
        return;
      }
    } catch {
      if (gen === loadGeneration && state.enabled) {
        setStatus(t("captionWhisperError"));
      }
      return;
    }

    setStatus(t("captionWhisperListening"));

    stopWhisperCapture();
    audioCapturer = audioLib.createAudioChunkCapturer({
      video,
      isAdPlaying: () => Boolean(looper?.isAdPlaying?.()),
      onChunk: async ({ pcm, sampleRate, startTime, endTime }) => {
        if (gen !== loadGeneration || !state.enabled) return;
        try {
          const res = await chrome.runtime.sendMessage({
            type: "WHISPER_TRANSCRIBE",
            pcm,
            sampleRate,
            startTime,
            endTime,
            language: "chinese",
          });
          if (gen !== loadGeneration || !state.enabled) return;
          if (res?.ok && res.text) {
            setStatus("");
            state.cues = parser.upsertAsrCue(state.cues, {
              start: startTime,
              end: endTime + 1.5,
              text: res.text,
            });
            state.activeCueIndex = -1;
            void renderCueText(res.text, -1);
          }
        } catch {
          // Ignore transient chunk errors
        }
      },
      onError: () => {
        if (gen === loadGeneration && state.enabled) {
          setStatus(t("captionWhisperError"));
        }
      },
    });

    audioCapturer.start();
  }

  async function startForCurrentVideo() {
    const gen = ++loadGeneration;
    stopWhisperCapture();
    clearLines();
    state.cues = [];

    if (!state.enabled || !platform.isWatchPage()) {
      state.mode = "idle";
      setStatus("");
      return;
    }

    ensureOverlayMounted();
    bindVideoElement();

    state.mode = "loading";
    setStatus(t("captionLoading"));

    const cues =
      platform.id === "youtube"
        ? await fetchYouTubeChineseCues(gen)
        : await fetchBilibiliChineseCues(gen);

    if (gen !== loadGeneration || !state.enabled) return;

    if (cues && cues.length > 0) {
      state.mode = "track";
      state.cues = cues;
      setStatus("");
      handleVideoTimeUpdate();
      return;
    }

    // No built-in Chinese subtitle track -> fall back to Offline On-Device Whisper
    await startOfflineWhisper(gen);
  }

  async function setEnabled(enabled, { fromUserGesture = false } = {}) {
    const next = Boolean(enabled);
    state.enabled = next;

    if (next && fromUserGesture) {
      const vis = getVisibility();
      const targets = [];
      if (vis.showEnglish) targets.push("en");
      if (vis.showVietnamese) targets.push("vi");
      if (targets.length > 0) {
        void translator.warmup(targets);
      }
    }

    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.ENABLED]: next });
    } catch {
      // Ignore storage write errors
    }

    if (next) {
      void startForCurrentVideo();
    } else {
      loadGeneration += 1;
      stopWhisperCapture();
      clearLines();
      state.mode = "idle";
      setStatus("");
    }

    notifyListeners();
  }

  function toggle() {
    return setEnabled(!state.enabled, { fromUserGesture: true });
  }

  function subscribe(listener) {
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
  }

  // Listen for YouTube captionTracks from storyboard-bridge.js
  window.addEventListener(EVENT_SPEC, (event) => {
    const detail = event?.detail;
    if (!detail) return;
    if (Array.isArray(detail.captionTracks)) {
      youtubeCaptionTracks = detail.captionTracks;
      if (state.enabled && state.mode !== "track" && youtubeCaptionTracks.length > 0) {
        void startForCurrentVideo();
      }
    }
  });

  // Listen for Whisper model download progress from background.js
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type !== "WHISPER_PROGRESS" || !state.enabled) return;
      if (state.mode !== "whisper") return;

      if (message.status === "ready") {
        setStatus(t("captionWhisperListening"));
      } else if (typeof message.progress === "number" && message.progress > 0) {
        setStatus(
          t("captionWhisperProgress", { progress: `${message.progress}%` }),
        );
      }
    });
  }

  // Sync preferences with Popup & other tabs
  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;

      let prefsChanged = false;
      if (STORAGE_KEYS.SHOW_EN in changes) {
        state.showEnglish = Boolean(changes[STORAGE_KEYS.SHOW_EN].newValue);
        prefsChanged = true;
      }
      if (STORAGE_KEYS.SHOW_VI in changes) {
        state.showVietnamese = Boolean(changes[STORAGE_KEYS.SHOW_VI].newValue);
        prefsChanged = true;
      }

      if (STORAGE_KEYS.ENABLED in changes) {
        const nextEnabled = Boolean(changes[STORAGE_KEYS.ENABLED].newValue);
        if (nextEnabled !== state.enabled) {
          void setEnabled(nextEnabled);
        }
      } else if (prefsChanged && state.enabled && state.activeCueText) {
        void renderCueText(state.activeCueText, state.activeCueIndex);
      }
    });
  }

  if (i18n) {
    i18n.subscribe(() => {
      if (state.enabled && state.activeCueText) {
        void renderCueText(state.activeCueText, state.activeCueIndex);
      }
    });
  }

  if (looper) {
    looper.subscribe(() => {
      updateOverlayVisibility();
    });
  }

  platform.onNavigate(() => {
    const nextId = platform.getVideoId();
    if (nextId !== state.videoId) {
      state.videoId = nextId;
      youtubeCaptionTracks = [];
      if (platform.id === "youtube") {
        window.dispatchEvent(new CustomEvent(EVENT_REQUEST));
      }
      if (state.enabled) {
        void startForCurrentVideo();
      } else {
        clearLines();
      }
    }
  });

  async function init() {
    state.videoId = platform.getVideoId();
    try {
      const saved = await chrome.storage.local.get({
        [STORAGE_KEYS.ENABLED]: false,
        [STORAGE_KEYS.SHOW_EN]: true,
        [STORAGE_KEYS.SHOW_VI]: false,
      });
      state.enabled = Boolean(saved[STORAGE_KEYS.ENABLED]);
      state.showEnglish = Boolean(saved[STORAGE_KEYS.SHOW_EN]);
      state.showVietnamese = Boolean(saved[STORAGE_KEYS.SHOW_VI]);
    } catch {
      // Use defaults
    }

    notifyListeners();
    if (state.enabled) {
      if (platform.id === "youtube") {
        window.dispatchEvent(new CustomEvent(EVENT_REQUEST));
      }
      void startForCurrentVideo();
    }
  }

  globalThis.LoopieCaptionUI = {
    STORAGE_KEYS,
    toggle,
    setEnabled,
    isEnabled: () => state.enabled,
    getState: () => ({
      enabled: state.enabled,
      showEnglish: state.showEnglish,
      showVietnamese: state.showVietnamese,
      mode: state.mode,
      statusText: state.statusText,
    }),
    subscribe,
  };

  void init();
})();
