(() => {
  const platform = globalThis.LoopiePlatform;
  const looper = window.__segmentLooper;
  const downloader = window.__segmentDownloader;
  const storyboardUI = globalThis.LoopieStoryboardUI;
  const captionUI = globalThis.LoopieCaptionUI;
  const zoomUtil = globalThis.LoopieTimelineZoom;
  const utils = globalThis.SegmentLooperUtils;
  const i18n = globalThis.LoopieI18n;
  if (!platform || !looper || !utils) return;

  const { clamp, formatTime } = utils;
  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const HOST_ID = "segment-looper-host";
  const MIN_SEGMENT_SEC = 1;
  const TIMELINE_ENABLED_KEY = "showTimelineUI";
  const EDGE_AUTOPAN_PX = 24;

  const CSS_CLASSES = {
    rootCollapsed: "yt-looper--collapsed",
    statusBase: "yt-looper__status",
    statusIdle: "yt-looper__status--idle",
    statusActive: "yt-looper__status--active",
    statusPaused: "yt-looper__status--paused",
    statusRecording: "yt-looper__status--recording",
    timelineDisabled: "yt-looper__timeline--disabled",
    noticeHidden: "yt-looper__notice--hidden",
    noticeError: "yt-looper__notice--error",
    handleDragging: "yt-looper__handle--dragging",
    handleHidden: "yt-looper__handle--hidden",
    selectionHidden: "yt-looper__selection--hidden",
    playheadHidden: "yt-looper__playhead--hidden",
    minimapHidden: "yt-looper__minimap--hidden",
    zoomBadgeActive: "yt-looper__zoom-badge--active",
    btnBase: "yt-looper__btn",
    btnPrimary: "yt-looper__btn--primary",
    btnStop: "yt-looper__btn--stop",
    btnDownload: "yt-looper__btn--download",
    dropdownOpen: "yt-looper__dropdown-menu--open",
  };

  const state = {
    videoId: null,
    duration: 0,
    startTime: 0,
    endTime: 0,
    currentTime: 0,
    zoomLevel: 1,
    viewStart: 0,
    viewEnd: 0,
    activeLoop: null,
    isAdPlaying: false,
    isCollapsed: false,
    isEnabled: true,
    hasInitializedRange: false,
    download: downloader
      ? downloader.getState()
      : { status: "idle", elapsed: 0, total: 0, qualityLabel: "", error: null },
  };

  let dragState = null;
  let minimapDragState = null;
  let pendingSeekRaf = null;
  let pendingSeekTime = null;

  let hostEl = null;
  let ui = null;
  let boundVideoEl = null;
  let mountObserver = null;
  let stopThemeObserver = null;
  let isDownloadMenuOpen = false;

  function isWatchPage() {
    return platform.isWatchPage();
  }

  function getVideoId() {
    return platform.getVideoId();
  }

  function getViewRange() {
    if (!state.duration || state.duration <= 0) {
      return { viewStart: 0, viewEnd: 0 };
    }
    const viewEnd =
      state.viewEnd > state.viewStart && state.viewEnd <= state.duration
        ? state.viewEnd
        : state.duration;
    const viewStart = clamp(state.viewStart, 0, Math.max(viewEnd - 0.01, 0));
    return { viewStart, viewEnd };
  }

  function toFullPercent(seconds) {
    if (!state.duration || state.duration <= 0) return 0;
    return clamp((seconds / state.duration) * 100, 0, 100);
  }

  function toViewPercent(seconds) {
    const { viewStart, viewEnd } = getViewRange();
    if (zoomUtil) {
      return zoomUtil.timeToViewPercent(seconds, viewStart, viewEnd);
    }
    const span = viewEnd - viewStart;
    if (!span || span <= 0) return 0;
    return ((seconds - viewStart) / span) * 100;
  }

  function clientXToTime(clientX) {
    const rect = ui.track.getBoundingClientRect();
    if (!rect.width || !state.duration) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const { viewStart, viewEnd } = getViewRange();
    if (zoomUtil) {
      return zoomUtil.viewRatioToTime(ratio, viewStart, viewEnd);
    }
    return viewStart + ratio * (viewEnd - viewStart);
  }

  function applyViewRange(nextRange) {
    if (!nextRange || !state.duration) return;
    state.zoomLevel = nextRange.zoomLevel;
    state.viewStart = nextRange.viewStart;
    state.viewEnd = nextRange.viewEnd;
    storyboardUI?.setViewRange(state.viewStart, state.viewEnd);
    renderSelection();
    renderPlayhead();
    renderZoomControls();
  }

  function resetZoom() {
    state.zoomLevel = 1;
    state.viewStart = 0;
    state.viewEnd = state.duration > 0 ? state.duration : 0;
    storyboardUI?.setViewRange(state.viewStart, state.viewEnd);
  }

  function schedulePreviewSeek(seconds) {
    pendingSeekTime = seconds;
    if (pendingSeekRaf !== null) return;

    pendingSeekRaf = requestAnimationFrame(() => {
      pendingSeekRaf = null;
      if (pendingSeekTime !== null) {
        looper.seekTo(pendingSeekTime);
        state.currentTime = pendingSeekTime;
        renderPlayhead();
        pendingSeekTime = null;
      }
    });
  }

  function buildTemplate() {
    return `
      <section class="yt-looper" aria-label="LoopieCut">
        <header class="yt-looper__header">
          <div class="yt-looper__meta">
            <span class="yt-looper__title">LoopieCut</span>
            <span
              class="yt-looper__platform yt-looper__platform--${platform.id}"
              data-ref="platformBadge"
              title="${t("watchingOnLabel", { platform: platform.name })}"
            >
              <span class="yt-looper__platform-dot" aria-hidden="true"></span>
              <span data-ref="platformText">${t("watchingOnLabel", { platform: platform.name })}</span>
            </span>
            <span class="yt-looper__range" data-ref="rangeText">0:00 – 0:00</span>
            <span class="yt-looper__status yt-looper__status--idle" data-ref="statusBadge">Idle</span>
          </div>
          <div class="yt-looper__header-actions">
            <button
              type="button"
              class="yt-looper__btn yt-looper__btn--cc"
              data-ref="captionBtn"
              title="${t("captionBtnTitle")}"
              data-i18n-title="captionBtnTitle"
              aria-pressed="false"
            >
              CC
            </button>
            <div class="yt-looper__zoom-group" data-ref="zoomGroup">
              <button
                type="button"
                class="yt-looper__zoom-btn"
                data-ref="zoomOutBtn"
                title="${t("zoomOutTitle")}"
                data-i18n-title="zoomOutTitle"
                aria-label="${t("zoomOutTitle")}"
                data-i18n-aria-label="zoomOutTitle"
              >
                −
              </button>
              <button
                type="button"
                class="yt-looper__zoom-btn yt-looper__zoom-badge"
                data-ref="zoomResetBtn"
                title="${t("zoomResetTitle")}"
                data-i18n-title="zoomResetTitle"
              >
                1x
              </button>
              <button
                type="button"
                class="yt-looper__zoom-btn"
                data-ref="zoomInBtn"
                title="${t("zoomInTitle")}"
                data-i18n-title="zoomInTitle"
                aria-label="${t("zoomInTitle")}"
                data-i18n-aria-label="zoomInTitle"
              >
                +
              </button>
              <button
                type="button"
                class="yt-looper__zoom-btn"
                data-ref="zoomFitBtn"
                title="${t("zoomFitTitle")}"
                data-i18n-title="zoomFitTitle"
                data-i18n="zoomFitBtn"
              >
                ${t("zoomFitBtn")}
              </button>
            </div>
            <button type="button" class="yt-looper__btn yt-looper__btn--icon" data-ref="collapseBtn">
              ${t("hideBtn")}
            </button>
          </div>
        </header>

        <div class="yt-looper__body">
          <p class="yt-looper__notice yt-looper__notice--hidden" data-ref="notice"></p>

          <div class="yt-looper__timeline" data-ref="timeline">
            <div class="yt-looper__track" data-ref="track">
              <div class="yt-looper__dim yt-looper__dim--left" data-ref="dimLeft"></div>
              <div class="yt-looper__dim yt-looper__dim--right" data-ref="dimRight"></div>

              <div
                class="yt-looper__selection"
                data-ref="selection"
                title="${t("dragSegmentTitle")}"
                data-i18n-title="dragSegmentTitle"
              >
                <div
                  class="yt-looper__handle yt-looper__handle--start"
                  data-ref="handleStart"
                  role="slider"
                  aria-label="${t("ariaStartTime")}"
                  data-i18n-aria-label="ariaStartTime"
                  tabindex="0"
                >
                  <span class="yt-looper__tooltip" data-ref="tooltipStart">0:00</span>
                </div>

                <div
                  class="yt-looper__handle yt-looper__handle--end"
                  data-ref="handleEnd"
                  role="slider"
                  aria-label="${t("ariaEndTime")}"
                  data-i18n-aria-label="ariaEndTime"
                  tabindex="0"
                >
                  <span class="yt-looper__tooltip" data-ref="tooltipEnd">0:00</span>
                </div>
              </div>

              <div class="yt-looper__playhead" data-ref="playhead"></div>
            </div>

            <div class="yt-looper__minimap yt-looper__minimap--hidden" data-ref="minimap">
              <div class="yt-looper__minimap-selection" data-ref="minimapSelection"></div>
              <div class="yt-looper__minimap-playhead" data-ref="minimapPlayhead"></div>
              <div class="yt-looper__minimap-viewport" data-ref="minimapViewport"></div>
            </div>

            <div class="yt-looper__scale">
              <span data-ref="scaleStart">0:00</span>
              <span data-ref="scaleMid"></span>
              <span data-ref="durationLabel">0:00</span>
            </div>
          </div>

          <div class="yt-looper__controls">
            <div class="yt-looper__quick-actions">
              <button type="button" class="yt-looper__btn yt-looper__btn--ghost" data-ref="setStartBtn" data-i18n="setStartBtn">
                ${t("setStartBtn")}
              </button>
              <button type="button" class="yt-looper__btn yt-looper__btn--ghost" data-ref="setEndBtn" data-i18n="setEndBtn">
                ${t("setEndBtn")}
              </button>
              <button type="button" class="yt-looper__btn yt-looper__btn--ghost" data-ref="resetBtn" data-i18n="resetBtn">
                ${t("resetBtn")}
              </button>
            </div>

            <div class="yt-looper__primary-actions">
              <div class="yt-looper__dropdown" data-ref="downloadDropdown">
                <button
                  type="button"
                  class="yt-looper__btn yt-looper__btn--download"
                  data-ref="downloadBtn"
                  aria-haspopup="menu"
                  aria-expanded="false"
                >
                  ${t("downloadSegmentBtn")}
                </button>
                <div
                  class="yt-looper__dropdown-menu"
                  data-ref="downloadMenu"
                  role="menu"
                >
                  <button
                    type="button"
                    class="yt-looper__dropdown-item"
                    data-ref="downloadVideoBtn"
                    role="menuitem"
                  >
                    <span class="yt-looper__dropdown-title" data-i18n="downloadVideoTitle">${t("downloadVideoTitle")}</span>
                    <span class="yt-looper__dropdown-desc" data-i18n="downloadVideoDesc">${t("downloadVideoDesc")}</span>
                  </button>
                  <button
                    type="button"
                    class="yt-looper__dropdown-item"
                    data-ref="downloadMp3Btn"
                    role="menuitem"
                  >
                    <span class="yt-looper__dropdown-title" data-i18n="downloadMp3Title">${t("downloadMp3Title")}</span>
                    <span class="yt-looper__dropdown-desc" data-i18n="downloadMp3Desc">${t("downloadMp3Desc")}</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                class="yt-looper__btn yt-looper__btn--primary"
                data-ref="loopBtn"
              >
                ${t("loopSegmentBtn")}
              </button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function queryRefs(root) {
    const get = (name) => root.querySelector(`[data-ref="${name}"]`);
    return {
      root: root.querySelector(".yt-looper"),
      platformBadge: get("platformBadge"),
      platformText: get("platformText"),
      rangeText: get("rangeText"),
      statusBadge: get("statusBadge"),
      captionBtn: get("captionBtn"),
      zoomOutBtn: get("zoomOutBtn"),
      zoomResetBtn: get("zoomResetBtn"),
      zoomInBtn: get("zoomInBtn"),
      zoomFitBtn: get("zoomFitBtn"),
      collapseBtn: get("collapseBtn"),
      notice: get("notice"),
      timeline: get("timeline"),
      track: get("track"),
      dimLeft: get("dimLeft"),
      dimRight: get("dimRight"),
      selection: get("selection"),
      handleStart: get("handleStart"),
      handleEnd: get("handleEnd"),
      tooltipStart: get("tooltipStart"),
      tooltipEnd: get("tooltipEnd"),
      playhead: get("playhead"),
      minimap: get("minimap"),
      minimapSelection: get("minimapSelection"),
      minimapPlayhead: get("minimapPlayhead"),
      minimapViewport: get("minimapViewport"),
      scaleStart: get("scaleStart"),
      scaleMid: get("scaleMid"),
      durationLabel: get("durationLabel"),
      setStartBtn: get("setStartBtn"),
      setEndBtn: get("setEndBtn"),
      resetBtn: get("resetBtn"),
      downloadDropdown: get("downloadDropdown"),
      downloadBtn: get("downloadBtn"),
      downloadMenu: get("downloadMenu"),
      downloadVideoBtn: get("downloadVideoBtn"),
      downloadMp3Btn: get("downloadMp3Btn"),
      loopBtn: get("loopBtn"),
    };
  }

  function syncTheme(detectedTheme = null) {
    if (!hostEl) return;
    const theme = detectedTheme || platform.detectTheme();
    hostEl.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
  }

  function ensureThemeObserver() {
    if (stopThemeObserver) return;
    stopThemeObserver = platform.observeTheme((theme) => syncTheme(theme));
  }

  function mountWidget() {
    if (!state.isEnabled || !isWatchPage()) return false;

    const existing = document.getElementById(HOST_ID);
    if (existing) {
      if (!platform.mountHost(existing)) return false;
      syncTheme();
      return true;
    }

    const tempHost = document.createElement("div");
    tempHost.id = HOST_ID;
    tempHost.setAttribute("data-platform", platform.id);
    if (!platform.mountHost(tempHost)) return false;

    hostEl = tempHost;
    hostEl.innerHTML = buildTemplate();
    ui = queryRefs(hostEl);

    bindUIEvents();
    syncTheme();
    ensureThemeObserver();

    storyboardUI?.attach({
      trackEl: ui.track,
      getDuration: () => state.duration,
      getViewRange,
      clientXToTime,
      isDisabled: () => state.isAdPlaying || !state.duration || isDownloadBusy(),
      formatTime,
    });
    storyboardUI?.setVideo(state.videoId, state.duration);
    return true;
  }

  function unmountWidget() {
    if (mountObserver) {
      mountObserver.disconnect();
      mountObserver = null;
    }
    if (stopThemeObserver) {
      stopThemeObserver();
      stopThemeObserver = null;
    }
    storyboardUI?.detach();
    setDownloadMenuOpen(false);
    document.removeEventListener("click", handleDocumentClick);
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      ui = null;
    }
  }

  function scheduleMount() {
    if (!state.isEnabled || !isWatchPage()) {
      unmountWidget();
      return;
    }

    if (mountWidget()) {
      bindVideoElement();
      refreshFromPlayer();
      return;
    }

    if (mountObserver) {
      mountObserver.disconnect();
    }

    mountObserver = new MutationObserver(() => {
      if (mountWidget()) {
        mountObserver.disconnect();
        mountObserver = null;
        bindVideoElement();
        refreshFromPlayer();
      }
    });

    mountObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  function renderPlayhead() {
    if (!ui) return;
    const viewPct = toViewPercent(state.currentTime);
    const isOutOfView = viewPct < 0 || viewPct > 100;
    ui.playhead.classList.toggle(CSS_CLASSES.playheadHidden, isOutOfView);
    if (!isOutOfView) {
      ui.playhead.style.left = `${viewPct}%`;
    }
    if (ui.minimapPlayhead) {
      ui.minimapPlayhead.style.left = `${toFullPercent(state.currentTime)}%`;
    }
  }

  function renderZoomControls() {
    if (!ui || !zoomUtil) return;
    const hasDuration = Number.isFinite(state.duration) && state.duration > 0;
    const canEdit = hasDuration && !state.isAdPlaying && !isDownloadBusy();
    const maxZoom = zoomUtil.getMaxZoom(state.duration);
    const canZoom = canEdit && maxZoom > 1.05;
    const isZoomed = state.zoomLevel > 1.01;
    const hasSubSelection =
      hasDuration &&
      (state.startTime > 0.5 || state.endTime < state.duration - 0.5);

    ui.zoomOutBtn.disabled = !canZoom || !isZoomed;
    ui.zoomInBtn.disabled = !canZoom || state.zoomLevel >= maxZoom - 0.01;
    ui.zoomResetBtn.disabled = !canZoom || !isZoomed;
    ui.zoomResetBtn.textContent = zoomUtil.formatZoomLabel(state.zoomLevel);
    ui.zoomResetBtn.classList.toggle(CSS_CLASSES.zoomBadgeActive, isZoomed);
    ui.zoomFitBtn.disabled = !canZoom || !hasSubSelection;
  }

  function renderSelection() {
    if (!ui) return;

    const hasDuration = Number.isFinite(state.duration) && state.duration > 0;
    const { viewStart, viewEnd } = getViewRange();

    const rawStartPct = hasDuration ? toViewPercent(state.startTime) : 0;
    const rawEndPct = hasDuration ? toViewPercent(state.endTime) : 100;
    const isSelectionInView = !hasDuration || (rawEndPct >= 0 && rawStartPct <= 100);

    const visibleStartPct = clamp(rawStartPct, 0, 100);
    const visibleEndPct = clamp(rawEndPct, 0, 100);
    const widthPct = Math.max(visibleEndPct - visibleStartPct, 0);

    ui.selection.classList.toggle(CSS_CLASSES.selectionHidden, !isSelectionInView);
    ui.selection.style.left = `${visibleStartPct}%`;
    ui.selection.style.width = `${widthPct}%`;

    ui.handleStart.classList.toggle(
      CSS_CLASSES.handleHidden,
      hasDuration && (rawStartPct < -0.5 || rawStartPct > 100.5),
    );
    ui.handleEnd.classList.toggle(
      CSS_CLASSES.handleHidden,
      hasDuration && (rawEndPct < -0.5 || rawEndPct > 100.5),
    );

    ui.dimLeft.style.width = `${isSelectionInView ? visibleStartPct : 100}%`;
    ui.dimRight.style.width = `${isSelectionInView ? Math.max(100 - visibleEndPct, 0) : 0}%`;

    const startText = formatTime(state.startTime);
    const endText = formatTime(state.endTime);
    const lengthText = formatTime(Math.max(state.endTime - state.startTime, 0));

    ui.tooltipStart.textContent = startText;
    ui.tooltipEnd.textContent = endText;
    ui.rangeText.textContent = hasDuration
      ? `${startText} – ${endText} (${lengthText})`
      : "0:00 – 0:00";

    ui.scaleStart.textContent = hasDuration ? formatTime(viewStart) : "0:00";
    ui.scaleMid.textContent =
      hasDuration && state.zoomLevel > 1.01
        ? formatTime((viewStart + viewEnd) / 2)
        : "";
    ui.durationLabel.textContent = hasDuration ? formatTime(viewEnd) : "0:00";

    const showMinimap = hasDuration && state.zoomLevel > 1.01;
    ui.minimap.classList.toggle(CSS_CLASSES.minimapHidden, !showMinimap);
    if (showMinimap) {
      const fullStartPct = toFullPercent(state.startTime);
      const fullEndPct = toFullPercent(state.endTime);
      const vpStartPct = toFullPercent(viewStart);
      const vpEndPct = toFullPercent(viewEnd);

      ui.minimapSelection.style.left = `${fullStartPct}%`;
      ui.minimapSelection.style.width = `${Math.max(fullEndPct - fullStartPct, 0)}%`;
      ui.minimapViewport.style.left = `${vpStartPct}%`;
      ui.minimapViewport.style.width = `${Math.max(vpEndPct - vpStartPct, 2)}%`;
    }

    ui.handleStart.setAttribute("aria-valuemin", "0");
    ui.handleStart.setAttribute("aria-valuemax", String(Math.floor(state.duration)));
    ui.handleStart.setAttribute("aria-valuenow", String(Math.floor(state.startTime)));

    ui.handleEnd.setAttribute("aria-valuemin", "0");
    ui.handleEnd.setAttribute("aria-valuemax", String(Math.floor(state.duration)));
    ui.handleEnd.setAttribute("aria-valuenow", String(Math.floor(state.endTime)));
  }

  function isDownloadBusy() {
    return Boolean(state.download && state.download.status !== "idle");
  }

  function setNotice(text, { isError = false } = {}) {
    ui.notice.textContent = text;
    ui.notice.classList.toggle(CSS_CLASSES.noticeHidden, !text);
    ui.notice.classList.toggle(CSS_CLASSES.noticeError, Boolean(text && isError));
  }

  function renderControlsAndStatus() {
    if (!ui) return;

    const hasDuration = Number.isFinite(state.duration) && state.duration > 0;
    const dl = state.download;
    const downloading = isDownloadBusy();
    const canEdit = hasDuration && !state.isAdPlaying && !downloading;

    ui.timeline.classList.toggle(CSS_CLASSES.timelineDisabled, !canEdit);
    ui.setStartBtn.disabled = !canEdit;
    ui.setEndBtn.disabled = !canEdit;
    ui.resetBtn.disabled = !canEdit;

    // Notice banner priority: active download > download error > ad > unavailable
    if (downloading) {
      const percent =
        dl.total > 0 ? clamp(Math.round((dl.elapsed / dl.total) * 100), 0, 100) : 0;
      const progress = `${percent}%`;
      const spec = dl.qualityLabel ? ` (${dl.qualityLabel})` : "";

      if (dl.status === "preparing") {
        setNotice(t("noticePreparing", { spec }));
      } else if (dl.status === "paused_ad") {
        setNotice(t("noticePausedAdDownload", { progress, spec }));
      } else if (dl.status === "paused_user") {
        setNotice(t("noticePausedUserDownload", { progress, spec }));
      } else if (dl.status === "finalizing") {
        setNotice(t("noticeFinalizing", { spec }));
      } else {
        setNotice(t("noticeDownloading", { progress, spec }));
      }
    } else if (dl?.error) {
      setNotice(dl.error, { isError: true });
    } else if (state.isAdPlaying) {
      setNotice(
        state.activeLoop
          ? t("noticeAdResumeLoop")
          : t("noticeAdUnlockTimeline")
      );
    } else if (!hasDuration) {
      setNotice(t("noticeTimelineUnavailable"));
    } else {
      setNotice("");
    }

    // Download button state
    if (!downloader) {
      ui.downloadBtn.disabled = true;
      setDownloadMenuOpen(false);
    } else if (downloading) {
      setDownloadMenuOpen(false);
      ui.downloadBtn.textContent = t("cancelDownloadBtn");
      ui.downloadBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnStop}`;
      ui.downloadBtn.disabled = dl.status === "finalizing";
    } else {
      ui.downloadBtn.textContent = t("downloadSegmentBtn");
      ui.downloadBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnDownload}`;
      ui.downloadBtn.disabled =
        !hasDuration || state.isAdPlaying || state.endTime <= state.startTime;
    }

    // Status badge & Loop button
    if (downloading) {
      const badgeLabel =
        dl.status === "paused_ad"
          ? t("statusPausedAd")
          : dl.status === "paused_user"
            ? t("statusPaused")
            : t("statusRecording");
      const badgeMod =
        dl.status === "paused_ad" || dl.status === "paused_user"
          ? CSS_CLASSES.statusPaused
          : CSS_CLASSES.statusRecording;

      ui.statusBadge.textContent = badgeLabel;
      ui.statusBadge.className = `${CSS_CLASSES.statusBase} ${badgeMod}`;
      ui.loopBtn.textContent = t("loopSegmentBtn");
      ui.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnPrimary}`;
      ui.loopBtn.disabled = true;
      return;
    }

    if (state.activeLoop && state.isAdPlaying) {
      ui.statusBadge.textContent = t("statusPausedAd");
      ui.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusPaused}`;
      ui.loopBtn.textContent = t("stopLoopBtn");
      ui.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnStop}`;
      ui.loopBtn.disabled = false;
      return;
    }

    if (state.activeLoop) {
      ui.statusBadge.textContent = t("statusLooping");
      ui.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusActive}`;
      ui.loopBtn.textContent = t("stopLoopBtn");
      ui.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnStop}`;
      ui.loopBtn.disabled = false;
      return;
    }

    ui.statusBadge.textContent = t("statusIdle");
    ui.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusIdle}`;
    ui.loopBtn.textContent = t("loopSegmentBtn");
    ui.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnPrimary}`;
    ui.loopBtn.disabled = !hasDuration || state.endTime <= state.startTime;
  }

  function renderCaptionButton() {
    if (!ui?.captionBtn) return;
    if (!captionUI) {
      ui.captionBtn.style.display = "none";
      return;
    }
    const enabled = captionUI.isEnabled();
    ui.captionBtn.classList.toggle("yt-looper__btn--cc-active", enabled);
    ui.captionBtn.setAttribute("aria-pressed", String(enabled));
  }

  function renderAll() {
    renderSelection();
    renderPlayhead();
    renderControlsAndStatus();
    renderZoomControls();
    renderCaptionButton();
  }

  function resetForNewVideo(videoId) {
    state.videoId = videoId;
    state.duration = 0;
    state.startTime = 0;
    state.endTime = 0;
    state.currentTime = 0;
    state.zoomLevel = 1;
    state.viewStart = 0;
    state.viewEnd = 0;
    state.activeLoop = null;
    state.hasInitializedRange = false;
    storyboardUI?.setVideo(videoId, 0);
  }

  function applyDuration(duration) {
    if (!Number.isFinite(duration) || duration <= 0) return;

    const changed = Math.abs(state.duration - duration) > 0.5;
    state.duration = duration;

    if (!state.hasInitializedRange || changed) {
      state.startTime = 0;
      state.endTime = duration;
      state.hasInitializedRange = true;
      resetZoom();
    } else {
      state.endTime = clamp(state.endTime, MIN_SEGMENT_SEC, duration);
      state.startTime = clamp(
        state.startTime,
        0,
        Math.max(state.endTime - MIN_SEGMENT_SEC, 0)
      );
      if (state.viewEnd <= state.viewStart || state.viewEnd > duration) {
        resetZoom();
      }
    }

    storyboardUI?.setVideo(state.videoId, duration);
  }

  function refreshFromPlayer() {
    const status = looper.getStatus();
    state.isAdPlaying = Boolean(status.isAdPlaying);
    state.activeLoop = status.activeLoop || null;

    if (!state.isAdPlaying) {
      if (Number.isFinite(status.duration) && status.duration > 0) {
        applyDuration(status.duration);
      }
      if (Number.isFinite(status.currentTime)) {
        state.currentTime = status.currentTime;
      }
    }

    if (state.activeLoop) {
      state.startTime = state.activeLoop.startTime;
      state.endTime = state.activeLoop.endTime;
      state.hasInitializedRange = true;
    }

    renderAll();
  }

  function handleVideoTimeUpdate() {
    if (looper.isAdPlaying() || dragState) return;
    if (!boundVideoEl) return;

    state.currentTime = boundVideoEl.currentTime;
    renderPlayhead();
  }

  function handleVideoMetadata() {
    if (looper.isAdPlaying() || !boundVideoEl) return;
    if (Number.isFinite(boundVideoEl.duration) && boundVideoEl.duration > 0) {
      applyDuration(boundVideoEl.duration);
      renderAll();
    }
  }

  function bindVideoElement() {
    const video = platform.getVideoElement();

    if (!video || video === boundVideoEl) return;

    if (boundVideoEl) {
      boundVideoEl.removeEventListener("timeupdate", handleVideoTimeUpdate);
      boundVideoEl.removeEventListener("loadedmetadata", handleVideoMetadata);
      boundVideoEl.removeEventListener("durationchange", handleVideoMetadata);
    }

    boundVideoEl = video;
    boundVideoEl.addEventListener("timeupdate", handleVideoTimeUpdate);
    boundVideoEl.addEventListener("loadedmetadata", handleVideoMetadata);
    boundVideoEl.addEventListener("durationchange", handleVideoMetadata);
  }

  function beginDrag(mode, event, captureTarget) {
    if (state.isAdPlaying || !state.duration) return;

    event.preventDefault();
    event.stopPropagation();

    captureTarget.setPointerCapture(event.pointerId);

    dragState = {
      mode,
      pointerId: event.pointerId,
      captureTarget,
      originX: event.clientX,
      initialStart: state.startTime,
      initialEnd: state.endTime,
    };

    if (mode === "start") {
      looper.setPreviewing?.(true);
      ui.handleStart.classList.add(CSS_CLASSES.handleDragging);
    } else if (mode === "end") {
      looper.setPreviewing?.(true);
      ui.handleEnd.classList.add(CSS_CLASSES.handleDragging);
    }
  }

  function maybeAutoPanNearEdge(clientX) {
    if (!zoomUtil || state.zoomLevel <= 1.01 || !state.duration) return;
    const rect = ui.track.getBoundingClientRect();
    if (!rect.width) return;

    const { viewStart, viewEnd } = getViewRange();
    const viewSpan = viewEnd - viewStart;
    if (viewSpan <= 0) return;

    let deltaSec = 0;
    if (clientX < rect.left + EDGE_AUTOPAN_PX && viewStart > 0) {
      deltaSec = -viewSpan * 0.04;
    } else if (clientX > rect.right - EDGE_AUTOPAN_PX && viewEnd < state.duration) {
      deltaSec = viewSpan * 0.04;
    }

    if (deltaSec !== 0) {
      const next = zoomUtil.panRange({
        duration: state.duration,
        viewStart,
        viewEnd,
        deltaSec,
      });
      state.zoomLevel = next.zoomLevel;
      state.viewStart = next.viewStart;
      state.viewEnd = next.viewEnd;
      storyboardUI?.setViewRange(state.viewStart, state.viewEnd);
    }
  }

  function handlePointerMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    const minGap = Math.min(MIN_SEGMENT_SEC, state.duration);

    if (dragState.mode === "start") {
      maybeAutoPanNearEdge(event.clientX);
      const targetTime = clientXToTime(event.clientX);
      state.startTime = clamp(targetTime, 0, Math.max(state.endTime - minGap, 0));
      schedulePreviewSeek(state.startTime);
      storyboardUI?.showPreviewAt(state.startTime);
    } else if (dragState.mode === "end") {
      maybeAutoPanNearEdge(event.clientX);
      const targetTime = clientXToTime(event.clientX);
      state.endTime = clamp(
        targetTime,
        Math.min(state.startTime + minGap, state.duration),
        state.duration
      );
      schedulePreviewSeek(state.endTime);
      storyboardUI?.showPreviewAt(state.endTime);
    } else if (dragState.mode === "move") {
      const rect = ui.track.getBoundingClientRect();
      if (!rect.width) return;

      const { viewStart, viewEnd } = getViewRange();
      const viewSpan = viewEnd - viewStart || state.duration;
      const deltaSeconds =
        ((event.clientX - dragState.originX) / rect.width) * viewSpan;
      const segmentLength = dragState.initialEnd - dragState.initialStart;

      const nextStart = clamp(
        dragState.initialStart + deltaSeconds,
        0,
        Math.max(state.duration - segmentLength, 0)
      );
      state.startTime = nextStart;
      state.endTime = nextStart + segmentLength;
    }

    renderSelection();
    renderPlayhead();
    renderZoomControls();
  }

  function endDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    const { captureTarget, pointerId } = dragState;
    if (captureTarget.hasPointerCapture(pointerId)) {
      captureTarget.releasePointerCapture(pointerId);
    }

    ui.handleStart.classList.remove(CSS_CLASSES.handleDragging);
    ui.handleEnd.classList.remove(CSS_CLASSES.handleDragging);
    dragState = null;
    looper.setPreviewing?.(false);
    storyboardUI?.hidePreview();

    // If a loop is already running, immediately adopt the adjusted range
    if (state.activeLoop) {
      looper.startLoop(state.startTime, state.endTime);
    } else {
      renderControlsAndStatus();
    }
  }

  function handleTrackPointerDown(event) {
    if (state.isAdPlaying || !state.duration) return;
    if (event.target !== ui.track) return;

    let targetTime = clientXToTime(event.clientX);
    if (
      state.activeLoop &&
      (targetTime < state.activeLoop.startTime ||
        targetTime >= state.activeLoop.endTime)
    ) {
      targetTime = state.activeLoop.startTime;
    }

    looper.seekTo(targetTime);
    state.currentTime = targetTime;
    renderPlayhead();
  }

  function handleSetStartNow() {
    if (state.isAdPlaying || !state.duration) return;
    const status = looper.getStatus();
    if (!Number.isFinite(status.currentTime)) return;

    const minGap = Math.min(MIN_SEGMENT_SEC, state.duration);
    state.startTime = clamp(status.currentTime, 0, Math.max(state.endTime - minGap, 0));

    if (state.activeLoop) {
      looper.startLoop(state.startTime, state.endTime);
    } else {
      renderAll();
    }
  }

  function handleSetEndNow() {
    if (state.isAdPlaying || !state.duration) return;
    const status = looper.getStatus();
    if (!Number.isFinite(status.currentTime)) return;

    const minGap = Math.min(MIN_SEGMENT_SEC, state.duration);
    state.endTime = clamp(
      status.currentTime,
      Math.min(state.startTime + minGap, state.duration),
      state.duration
    );

    if (state.activeLoop) {
      looper.startLoop(state.startTime, state.endTime);
    } else {
      renderAll();
    }
  }

  function handleResetRange() {
    if (state.isAdPlaying || !state.duration) return;
    state.startTime = 0;
    state.endTime = state.duration;

    if (state.activeLoop) {
      looper.stopLoop();
    } else {
      renderAll();
    }
  }

  function setDownloadMenuOpen(open) {
    isDownloadMenuOpen = open;
    if (!ui?.downloadMenu || !ui?.downloadBtn) return;
    ui.downloadMenu.classList.toggle(CSS_CLASSES.dropdownOpen, open);
    ui.downloadBtn.setAttribute("aria-expanded", String(open));
  }

  function handleDocumentClick(event) {
    if (!isDownloadMenuOpen || !ui?.downloadDropdown) return;
    if (!ui.downloadDropdown.contains(event.target)) {
      setDownloadMenuOpen(false);
    }
  }

  function handleDownloadToggle(event) {
    event.stopPropagation();
    if (!downloader) return;

    if (isDownloadBusy()) {
      downloader.cancelDownload();
      return;
    }

    if (state.endTime <= state.startTime) return;
    setDownloadMenuOpen(!isDownloadMenuOpen);
  }

  function handleDownloadFormat(format) {
    setDownloadMenuOpen(false);
    if (!downloader || isDownloadBusy() || state.endTime <= state.startTime) {
      return;
    }
    void downloader.startDownload(state.startTime, state.endTime, format);
  }

  function handleLoopToggle() {
    if (state.activeLoop) {
      looper.stopLoop();
      return;
    }

    if (state.endTime <= state.startTime) return;
    looper.startLoop(state.startTime, state.endTime);
  }

  function getDefaultZoomAnchor() {
    const hasSubSelection =
      state.startTime > 0.5 || state.endTime < state.duration - 0.5;
    if (hasSubSelection) {
      return (state.startTime + state.endTime) / 2;
    }
    return Number.isFinite(state.currentTime) ? state.currentTime : state.duration / 2;
  }

  function handleZoomByFactor(factor, anchorTime = null) {
    if (!zoomUtil || !state.duration || state.isAdPlaying || isDownloadBusy()) return;
    const { viewStart, viewEnd } = getViewRange();
    const next = zoomUtil.computeZoomedRange({
      duration: state.duration,
      viewStart,
      viewEnd,
      targetZoom: state.zoomLevel * factor,
      anchorTime: anchorTime !== null ? anchorTime : getDefaultZoomAnchor(),
    });
    applyViewRange(next);
  }

  function handleZoomReset() {
    if (!zoomUtil || !state.duration) return;
    applyViewRange({ zoomLevel: 1, viewStart: 0, viewEnd: state.duration });
  }

  function handleZoomFit() {
    if (!zoomUtil || !state.duration || state.isAdPlaying || isDownloadBusy()) return;
    const next = zoomUtil.fitSelectionRange({
      duration: state.duration,
      startTime: state.startTime,
      endTime: state.endTime,
    });
    applyViewRange(next);
  }

  function handleTrackWheel(event) {
    if (!zoomUtil || !state.duration || state.isAdPlaying || isDownloadBusy()) return;

    // Ctrl/Cmd + Wheel (or macOS trackpad pinch) -> zoom anchored at cursor
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const anchorTime = clientXToTime(event.clientX);
      const factor = event.deltaY < 0 ? 1.25 : 1 / 1.25;
      handleZoomByFactor(factor, anchorTime);
      return;
    }

    // Horizontal wheel or Shift + Wheel while zoomed -> pan viewport
    const isHorizontalIntent =
      event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (state.zoomLevel > 1.01 && isHorizontalIntent) {
      event.preventDefault();
      const { viewStart, viewEnd } = getViewRange();
      const viewSpan = viewEnd - viewStart;
      const rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY;
      const rect = ui.track.getBoundingClientRect();
      const deltaSec = rect.width > 0 ? (rawDelta / rect.width) * viewSpan : 0;
      const next = zoomUtil.panRange({
        duration: state.duration,
        viewStart,
        viewEnd,
        deltaSec,
      });
      applyViewRange(next);
    }
  }

  function handleMinimapPointerDown(event) {
    if (!zoomUtil || state.zoomLevel <= 1.01 || !state.duration) return;
    event.preventDefault();
    ui.minimap.setPointerCapture(event.pointerId);

    const rect = ui.minimap.getBoundingClientRect();
    const { viewStart, viewEnd } = getViewRange();
    const viewSpan = viewEnd - viewStart;

    const isOnThumb = event.target === ui.minimapViewport;
    if (!isOnThumb && rect.width > 0) {
      // Jump viewport center directly to clicked position on minimap
      const clickRatio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const centerTime = clickRatio * state.duration;
      const next = zoomUtil.normalizeViewRange(
        state.duration,
        centerTime - viewSpan / 2,
        centerTime + viewSpan / 2,
      );
      applyViewRange(next);
    }

    minimapDragState = {
      pointerId: event.pointerId,
      originX: event.clientX,
      initialViewStart: state.viewStart,
    };
  }

  function handleMinimapPointerMove(event) {
    if (!minimapDragState || event.pointerId !== minimapDragState.pointerId) return;
    const rect = ui.minimap.getBoundingClientRect();
    if (!rect.width || !state.duration) return;

    const { viewStart, viewEnd } = getViewRange();
    const viewSpan = viewEnd - viewStart;
    const deltaTime =
      ((event.clientX - minimapDragState.originX) / rect.width) * state.duration;
    const next = zoomUtil.normalizeViewRange(
      state.duration,
      minimapDragState.initialViewStart + deltaTime,
      minimapDragState.initialViewStart + deltaTime + viewSpan,
    );
    applyViewRange(next);
  }

  function handleMinimapPointerUp(event) {
    if (!minimapDragState || event.pointerId !== minimapDragState.pointerId) return;
    if (ui.minimap.hasPointerCapture(event.pointerId)) {
      ui.minimap.releasePointerCapture(event.pointerId);
    }
    minimapDragState = null;
  }

  function handleCollapseToggle() {
    state.isCollapsed = !state.isCollapsed;
    ui.root.classList.toggle(CSS_CLASSES.rootCollapsed, state.isCollapsed);
    ui.collapseBtn.textContent = state.isCollapsed ? t("showBtn") : t("hideBtn");
  }

  function bindUIEvents() {
    ui.handleStart.addEventListener("pointerdown", (e) =>
      beginDrag("start", e, ui.handleStart)
    );
    ui.handleEnd.addEventListener("pointerdown", (e) =>
      beginDrag("end", e, ui.handleEnd)
    );
    ui.selection.addEventListener("pointerdown", (e) => {
      if (e.target === ui.selection) {
        beginDrag("move", e, ui.selection);
      }
    });

    ui.track.addEventListener("pointerdown", handleTrackPointerDown);
    ui.track.addEventListener("wheel", handleTrackWheel, { passive: false });

    ui.minimap.addEventListener("pointerdown", handleMinimapPointerDown);
    ui.minimap.addEventListener("pointermove", handleMinimapPointerMove);
    ui.minimap.addEventListener("pointerup", handleMinimapPointerUp);
    ui.minimap.addEventListener("pointercancel", handleMinimapPointerUp);

    ui.zoomOutBtn.addEventListener("click", () =>
      handleZoomByFactor(1 / (zoomUtil?.DEFAULT_ZOOM_STEP || 1.6)),
    );
    ui.zoomInBtn.addEventListener("click", () =>
      handleZoomByFactor(zoomUtil?.DEFAULT_ZOOM_STEP || 1.6),
    );
    ui.zoomResetBtn.addEventListener("click", handleZoomReset);
    ui.zoomFitBtn.addEventListener("click", handleZoomFit);
    ui.captionBtn?.addEventListener("click", () => {
      void captionUI?.toggle();
    });

    [ui.handleStart, ui.handleEnd, ui.selection].forEach((el) => {
      el.addEventListener("pointermove", handlePointerMove);
      el.addEventListener("pointerup", endDrag);
      el.addEventListener("pointercancel", endDrag);
    });

    ui.setStartBtn.addEventListener("click", handleSetStartNow);
    ui.setEndBtn.addEventListener("click", handleSetEndNow);
    ui.resetBtn.addEventListener("click", handleResetRange);
    ui.downloadBtn.addEventListener("click", handleDownloadToggle);
    ui.downloadVideoBtn.addEventListener("click", () => handleDownloadFormat("video"));
    ui.downloadMp3Btn.addEventListener("click", () => handleDownloadFormat("mp3"));
    ui.loopBtn.addEventListener("click", handleLoopToggle);
    ui.collapseBtn.addEventListener("click", handleCollapseToggle);
    utils.blockContextMenuAndInspect(ui.root, { blockKeyboard: false });
    document.addEventListener("click", handleDocumentClick);
  }

  looper.subscribe((status) => {
    state.isAdPlaying = Boolean(status.isAdPlaying);
    state.activeLoop = status.activeLoop || null;

    if (!state.isAdPlaying && Number.isFinite(status.duration) && status.duration > 0) {
      applyDuration(status.duration);
    }

    if (state.activeLoop) {
      state.startTime = state.activeLoop.startTime;
      state.endTime = state.activeLoop.endTime;
      state.hasInitializedRange = true;
    }

    renderAll();
  });

  if (downloader) {
    downloader.subscribe((dlState) => {
      state.download = dlState;
      renderControlsAndStatus();
    });
  }

  if (captionUI) {
    captionUI.subscribe(() => {
      renderCaptionButton();
    });
  }

  platform.onNavigate(() => {
    const nextVideoId = getVideoId();
    if (nextVideoId !== state.videoId) {
      resetForNewVideo(nextVideoId);
    }
    scheduleMount();
  });

  async function initTimelinePreference() {
    if (i18n) {
      await i18n.init();
      i18n.subscribe(() => {
        if (!hostEl || !ui) return;
        i18n.applyDomTranslations(hostEl);
        ui.collapseBtn.textContent = state.isCollapsed ? t("showBtn") : t("hideBtn");
        if (ui.platformText) {
          const label = t("watchingOnLabel", { platform: platform.name });
          ui.platformText.textContent = label;
          ui.platformBadge?.setAttribute("title", label);
        }
        renderControlsAndStatus();
      });
    }

    try {
      const saved = await chrome.storage.local.get({
        [TIMELINE_ENABLED_KEY]: true,
      });
      state.isEnabled = Boolean(saved[TIMELINE_ENABLED_KEY]);
    } catch (err) {
      console.warn("Could not read timeline setting:", err);
      state.isEnabled = true;
    }

    scheduleMount();
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !(TIMELINE_ENABLED_KEY in changes)) return;

    state.isEnabled = Boolean(changes[TIMELINE_ENABLED_KEY].newValue);
    if (state.isEnabled) {
      scheduleMount();
    } else {
      unmountWidget();
    }
  });

  state.videoId = getVideoId();
  void initTimelinePreference();
})();
