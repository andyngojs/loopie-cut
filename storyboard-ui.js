(() => {
  const sb = globalThis.LoopieStoryboard;
  const platform = globalThis.LoopiePlatform;
  if (!sb) return;

  const EVENT_SPEC = "loopie-storyboard-spec";
  const EVENT_REQUEST = "loopie-storyboard-request";
  const PREVIEW_WIDTH = 160;
  const PREVIEW_HEIGHT = 90;
  const SHORT_VIDEO_SHEET_LIMIT = 6;
  const VIEW_RANGE_DEBOUNCE_MS = 120;

  const CSS = {
    trackHasStoryboard: "yt-looper__track--has-storyboard",
    trackPreviewActive: "yt-looper__track--preview-active",
    filmstrip: "yt-looper__filmstrip",
    tile: "yt-looper__filmstrip-tile",
    preview: "yt-looper__hover-preview",
    previewVisible: "yt-looper__hover-preview--visible",
    previewThumb: "yt-looper__hover-thumb",
    previewTime: "yt-looper__hover-time",
  };

  const cache = sb.createSheetCache();

  let host = null;
  let filmstripEl = null;
  let previewEl = null;
  let previewThumbEl = null;
  let previewTimeEl = null;
  let resizeObserver = null;

  let currentVideoId = null;
  let currentDuration = 0;
  let currentSpecString = null;
  let parsedStoryboard = null;
  let filmstripLevel = null;
  let previewLevel = null;

  let isExternalPreview = false;
  let pendingHoverRaf = null;
  let pendingHoverClientX = null;
  let idlePreloadHandle = null;
  let viewRangeTimerId = null;
  let lastRenderedTrackWidth = 0;
  let activePreviewTime = null;
  let currentViewStart = null;
  let currentViewEnd = null;

  function cancelViewRangeTimer() {
    if (viewRangeTimerId !== null) {
      clearTimeout(viewRangeTimerId);
      viewRangeTimerId = null;
    }
  }

  function getEffectiveViewRange(duration) {
    if (host?.getViewRange) {
      const range = host.getViewRange();
      if (
        range &&
        Number.isFinite(range.viewStart) &&
        Number.isFinite(range.viewEnd) &&
        range.viewEnd > range.viewStart
      ) {
        return { viewStart: range.viewStart, viewEnd: range.viewEnd };
      }
    }
    if (
      Number.isFinite(currentViewStart) &&
      Number.isFinite(currentViewEnd) &&
      currentViewEnd > currentViewStart
    ) {
      return { viewStart: currentViewStart, viewEnd: currentViewEnd };
    }
    return { viewStart: 0, viewEnd: duration };
  }

  function cancelIdlePreload() {
    if (idlePreloadHandle === null) return;
    if (typeof cancelIdleCallback === "function") {
      cancelIdleCallback(idlePreloadHandle);
    } else {
      clearTimeout(idlePreloadHandle);
    }
    idlePreloadHandle = null;
  }

  function getEffectiveDuration() {
    const hostDuration = host?.getDuration ? Number(host.getDuration()) : 0;
    if (Number.isFinite(hostDuration) && hostDuration > 0) {
      return hostDuration;
    }
    return currentDuration > 0 ? currentDuration : 0;
  }

  function applyStyleToEl(el, styleObj) {
    if (!el || !styleObj) return;
    el.style.backgroundImage = styleObj.backgroundImage;
    el.style.backgroundSize = styleObj.backgroundSize;
    el.style.backgroundPosition = styleObj.backgroundPosition;
  }

  function clearFilmstrip() {
    if (filmstripEl) {
      filmstripEl.textContent = "";
    }
    if (host?.trackEl) {
      host.trackEl.classList.remove(CSS.trackHasStoryboard);
    }
    lastRenderedTrackWidth = 0;
  }

  function hidePreview({ force = false } = {}) {
    if (!force && isExternalPreview) return;
    isExternalPreview = false;
    activePreviewTime = null;
    if (previewEl) {
      previewEl.classList.remove(CSS.previewVisible);
    }
    if (host?.trackEl) {
      host.trackEl.classList.remove(CSS.trackPreviewActive);
    }
  }

  function scheduleIdlePreviewPreload(token) {
    cancelIdlePreload();
    if (!parsedStoryboard || !previewLevel) return;
    if (previewLevel.totalSheets > SHORT_VIDEO_SHEET_LIMIT) return;

    const run = () => {
      idlePreloadHandle = null;
      if (token !== cache.getGeneration() || !parsedStoryboard || !previewLevel) {
        return;
      }
      const urls = [];
      for (let i = 0; i < previewLevel.totalSheets; i++) {
        urls.push(sb.buildSheetUrl(parsedStoryboard.baseUrl, previewLevel, i));
      }
      void cache.preloadUrls(urls, token);
    };

    if (typeof requestIdleCallback === "function") {
      idlePreloadHandle = requestIdleCallback(run, { timeout: 2500 });
    } else {
      idlePreloadHandle = setTimeout(run, 800);
    }
  }

  async function renderFilmstrip() {
    if (!host?.trackEl || !filmstripEl || !parsedStoryboard || !filmstripLevel) {
      clearFilmstrip();
      return;
    }

    const duration = getEffectiveDuration();
    if (!duration || duration <= 0) {
      clearFilmstrip();
      return;
    }

    const rect = host.trackEl.getBoundingClientRect();
    const trackWidth = rect.width;
    if (!trackWidth || trackWidth < 32) return;

    const trackHeight = sb.DEFAULT_FILMSTRIP_HEIGHT;
    const aspectRatio = filmstripLevel.width / filmstripLevel.height || 16 / 9;
    const { viewStart, viewEnd } = getEffectiveViewRange(duration);
    const { tileCount, tileWidth, times } = sb.computeFilmstripSamples(
      trackWidth,
      trackHeight,
      duration,
      aspectRatio,
      viewStart,
      viewEnd,
    );

    if (tileCount === 0) {
      clearFilmstrip();
      return;
    }

    const token = cache.getGeneration();
    const frames = times.map((timeSec) =>
      sb.getFrameDescriptor(
        parsedStoryboard.baseUrl,
        filmstripLevel,
        timeSec,
        duration,
      ),
    );
    const neededUrls = frames.map((f) => f?.url).filter(Boolean);

    // Preload only the sheets required for the visible filmstrip tiles
    await cache.preloadUrls(neededUrls, token);
    if (token !== cache.getGeneration() || !host?.trackEl || !filmstripEl) {
      return;
    }

    let loadedCount = 0;
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const tile = document.createElement("div");
      tile.className = CSS.tile;

      if (frame) {
        const entry = cache.get(frame.url);
        if (entry && entry.status === "loaded") {
          loadedCount += 1;
          const styleObj = sb.computeSpriteStyle(
            frame,
            tileWidth,
            trackHeight,
            entry,
          );
          applyStyleToEl(tile, styleObj);
        }
      }

      fragment.appendChild(tile);
    }

    if (loadedCount === 0) {
      clearFilmstrip();
      return;
    }

    filmstripEl.textContent = "";
    filmstripEl.appendChild(fragment);
    host.trackEl.classList.add(CSS.trackHasStoryboard);
    lastRenderedTrackWidth = trackWidth;

    scheduleIdlePreviewPreload(token);
  }

  function positionPreviewCard(timeSec, duration) {
    if (!host?.trackEl || !previewEl || !duration) return;

    const trackWidth = host.trackEl.getBoundingClientRect().width;
    if (!trackWidth) return;

    const { viewStart, viewEnd } = getEffectiveViewRange(duration);
    const span = viewEnd - viewStart || duration;
    const ratio = Math.min(Math.max((timeSec - viewStart) / span, 0), 1);
    const halfCard = PREVIEW_WIDTH / 2;
    const rawX = ratio * trackWidth;
    const clampedX = Math.min(
      Math.max(rawX, halfCard),
      Math.max(trackWidth - halfCard, halfCard),
    );

    previewEl.style.left = `${clampedX.toFixed(1)}px`;
  }

  function renderPreviewFrame(timeSec) {
    if (!host?.trackEl || !previewEl || !previewThumbEl || !previewTimeEl) {
      return;
    }
    if (!parsedStoryboard || !previewLevel) return;

    const duration = getEffectiveDuration();
    if (!duration || duration <= 0) return;

    const clampedTime = Math.min(Math.max(timeSec, 0), duration);
    activePreviewTime = clampedTime;

    positionPreviewCard(clampedTime, duration);
    previewTimeEl.textContent = host.formatTime
      ? host.formatTime(clampedTime)
      : `${Math.floor(clampedTime)}s`;

    const token = cache.getGeneration();
    const frame = sb.getFrameDescriptor(
      parsedStoryboard.baseUrl,
      previewLevel,
      clampedTime,
      duration,
    );
    if (!frame) return;

    const entry = cache.get(frame.url);
    if (entry && entry.status === "loaded") {
      const styleObj = sb.computeSpriteStyle(
        frame,
        PREVIEW_WIDTH,
        PREVIEW_HEIGHT,
        entry,
      );
      applyStyleToEl(previewThumbEl, styleObj);
    } else {
      // Instant fallback to cached filmstrip tier while preview sheet loads
      if (filmstripLevel && filmstripLevel !== previewLevel) {
        const fallbackFrame = sb.getFrameDescriptor(
          parsedStoryboard.baseUrl,
          filmstripLevel,
          clampedTime,
          duration,
        );
        const fallbackEntry = fallbackFrame ? cache.get(fallbackFrame.url) : null;
        if (fallbackEntry && fallbackEntry.status === "loaded") {
          const fallbackStyle = sb.computeSpriteStyle(
            fallbackFrame,
            PREVIEW_WIDTH,
            PREVIEW_HEIGHT,
            fallbackEntry,
          );
          applyStyleToEl(previewThumbEl, fallbackStyle);
        }
      }

      void cache.load(frame.url, token).then((loadedEntry) => {
        if (
          !loadedEntry ||
          token !== cache.getGeneration() ||
          activePreviewTime === null
        ) {
          return;
        }
        // Re-render for the latest hovered time in case pointer moved during fetch
        const latestFrame = sb.getFrameDescriptor(
          parsedStoryboard.baseUrl,
          previewLevel,
          activePreviewTime,
          getEffectiveDuration(),
        );
        if (!latestFrame || latestFrame.url !== loadedEntry.url) return;
        const styleObj = sb.computeSpriteStyle(
          latestFrame,
          PREVIEW_WIDTH,
          PREVIEW_HEIGHT,
          loadedEntry,
        );
        applyStyleToEl(previewThumbEl, styleObj);
      });
    }

    cache.prefetchAround(
      parsedStoryboard.baseUrl,
      previewLevel,
      frame.sheetIndex,
      token,
    );

    previewEl.classList.add(CSS.previewVisible);
    host.trackEl.classList.add(CSS.trackPreviewActive);
  }

  function handleTrackPointerMove(event) {
    if (isExternalPreview) return;
    if (!host || !parsedStoryboard || !previewLevel) return;
    if (host.isDisabled && host.isDisabled()) {
      hidePreview();
      return;
    }

    pendingHoverClientX = event.clientX;
    if (pendingHoverRaf !== null) return;

    pendingHoverRaf = requestAnimationFrame(() => {
      pendingHoverRaf = null;
      if (isExternalPreview || pendingHoverClientX === null || !host) return;
      const timeSec = host.clientXToTime(pendingHoverClientX);
      renderPreviewFrame(timeSec);
    });
  }

  function handleTrackPointerLeave() {
    pendingHoverClientX = null;
    hidePreview();
  }

  function applySpec(videoId, specString, durationSec) {
    if (videoId && currentVideoId && videoId !== currentVideoId) {
      return;
    }

    if (videoId && !currentVideoId) {
      currentVideoId = videoId;
    }

    if (Number.isFinite(durationSec) && durationSec > 0) {
      currentDuration = durationSec;
    }

    if (!specString) {
      currentSpecString = null;
      parsedStoryboard = null;
      filmstripLevel = null;
      previewLevel = null;
      clearFilmstrip();
      hidePreview({ force: true });
      return;
    }

    const duration = getEffectiveDuration();
    const specChanged = specString !== currentSpecString;
    currentSpecString = specString;

    if (specChanged) {
      cache.invalidate();
      cancelIdlePreload();
    }

    parsedStoryboard = sb.parseStoryboardSpec(specString, duration);
    if (!parsedStoryboard) {
      filmstripLevel = null;
      previewLevel = null;
      clearFilmstrip();
      hidePreview({ force: true });
      return;
    }

    filmstripLevel = sb.pickFilmstripLevel(
      parsedStoryboard.levels,
      sb.DEFAULT_FILMSTRIP_HEIGHT,
    );
    previewLevel = sb.pickPreviewLevel(parsedStoryboard.levels);

    void renderFilmstrip();
  }

  async function fetchBilibiliVideoshot(videoId) {
    if (!platform || platform.id !== "bilibili") return;
    const bvid =
      typeof platform.getBvid === "function" ? platform.getBvid() : null;
    if (!bvid) return;

    const token = cache.getGeneration();
    try {
      const url = `https://api.bilibili.com/x/player/videoshot?bvid=${encodeURIComponent(bvid)}&index=1`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) return;
      const json = await res.json();
      if (token !== cache.getGeneration() || currentVideoId !== videoId) return;
      if (json?.code !== 0 || !json?.data) return;

      const parsed = sb.parseBilibiliVideoshot(json.data, getEffectiveDuration());
      if (!parsed) return;

      parsedStoryboard = parsed;
      filmstripLevel = sb.pickFilmstripLevel(
        parsedStoryboard.levels,
        sb.DEFAULT_FILMSTRIP_HEIGHT,
      );
      previewLevel = sb.pickPreviewLevel(parsedStoryboard.levels);
      void renderFilmstrip();
    } catch {
      // Gracefully fall back to solid timeline track when videoshot is unavailable
    }
  }

  function requestSpecFromBridge() {
    if (platform?.id === "bilibili") {
      if (currentVideoId) {
        void fetchBilibiliVideoshot(currentVideoId);
      }
      return;
    }
    window.dispatchEvent(new CustomEvent(EVENT_REQUEST));
  }

  function handleSpecEvent(event) {
    const detail = event?.detail;
    if (!detail) return;
    applySpec(detail.videoId || null, detail.spec || null, detail.duration || 0);
  }

  function detach() {
    cancelIdlePreload();
    cancelViewRangeTimer();
    if (pendingHoverRaf !== null) {
      cancelAnimationFrame(pendingHoverRaf);
      pendingHoverRaf = null;
    }
    pendingHoverClientX = null;

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }

    if (host?.trackEl) {
      host.trackEl.removeEventListener("pointermove", handleTrackPointerMove);
      host.trackEl.removeEventListener("pointerleave", handleTrackPointerLeave);
      host.trackEl.classList.remove(CSS.trackHasStoryboard);
      host.trackEl.classList.remove(CSS.trackPreviewActive);
    }

    if (filmstripEl) {
      filmstripEl.remove();
      filmstripEl = null;
    }
    if (previewEl) {
      previewEl.remove();
      previewEl = null;
      previewThumbEl = null;
      previewTimeEl = null;
    }

    host = null;
    isExternalPreview = false;
    activePreviewTime = null;
    lastRenderedTrackWidth = 0;
  }

  function attach(options) {
    if (!options?.trackEl) return;
    if (host?.trackEl === options.trackEl) return;

    detach();
    host = options;

    filmstripEl = document.createElement("div");
    filmstripEl.className = CSS.filmstrip;
    filmstripEl.setAttribute("aria-hidden", "true");
    host.trackEl.prepend(filmstripEl);

    previewEl = document.createElement("div");
    previewEl.className = CSS.preview;
    previewEl.setAttribute("aria-hidden", "true");

    previewThumbEl = document.createElement("div");
    previewThumbEl.className = CSS.previewThumb;

    previewTimeEl = document.createElement("span");
    previewTimeEl.className = CSS.previewTime;
    previewTimeEl.textContent = "0:00";

    previewEl.appendChild(previewThumbEl);
    previewEl.appendChild(previewTimeEl);
    host.trackEl.appendChild(previewEl);

    host.trackEl.addEventListener("pointermove", handleTrackPointerMove);
    host.trackEl.addEventListener("pointerleave", handleTrackPointerLeave);

    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect?.width || 0;
        if (Math.abs(width - lastRenderedTrackWidth) >= 16) {
          void renderFilmstrip();
        }
      });
      resizeObserver.observe(host.trackEl);
    }

    if (parsedStoryboard && filmstripLevel) {
      void renderFilmstrip();
    } else {
      requestSpecFromBridge();
    }
  }

  function setVideo(videoId, durationSec = 0) {
    const videoChanged = videoId !== currentVideoId;
    if (videoChanged) {
      currentVideoId = videoId || null;
      currentDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
      currentViewStart = null;
      currentViewEnd = null;
      currentSpecString = null;
      parsedStoryboard = null;
      filmstripLevel = null;
      previewLevel = null;
      cache.invalidate();
      cancelIdlePreload();
      cancelViewRangeTimer();
      clearFilmstrip();
      hidePreview({ force: true });
      if (currentVideoId) {
        requestSpecFromBridge();
      }
      return;
    }

    if (
      Number.isFinite(durationSec) &&
      durationSec > 0 &&
      Math.abs(durationSec - currentDuration) > 0.5
    ) {
      currentDuration = durationSec;
      if (currentSpecString) {
        applySpec(currentVideoId, currentSpecString, currentDuration);
      }
    }
  }

  function setViewRange(viewStart, viewEnd) {
    if (!Number.isFinite(viewStart) || !Number.isFinite(viewEnd) || viewEnd <= viewStart) {
      currentViewStart = null;
      currentViewEnd = null;
    } else {
      currentViewStart = viewStart;
      currentViewEnd = viewEnd;
    }

    if (!parsedStoryboard || !filmstripLevel || !host?.trackEl) return;

    cancelViewRangeTimer();
    viewRangeTimerId = setTimeout(() => {
      viewRangeTimerId = null;
      void renderFilmstrip();
    }, VIEW_RANGE_DEBOUNCE_MS);
  }

  function showPreviewAt(timeSec) {
    if (!host || !parsedStoryboard || !previewLevel) return;
    isExternalPreview = true;
    renderPreviewFrame(timeSec);
  }

  window.addEventListener(EVENT_SPEC, handleSpecEvent);

  globalThis.LoopieStoryboardUI = {
    attach,
    detach,
    setVideo,
    setViewRange,
    showPreviewAt,
    hidePreview: () => hidePreview({ force: true }),
    hasStoryboard: () => Boolean(parsedStoryboard && filmstripLevel),
  };
})();
