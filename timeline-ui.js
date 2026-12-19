(() => {
  const looper = window.__segmentLooper;
  const downloader = window.__segmentDownloader;
  const storyboardUI = globalThis.LoopieStoryboardUI;
  const utils = globalThis.SegmentLooperUtils;
  const i18n = globalThis.LoopieI18n;
  if (!looper || !utils) return;

  const { clamp, formatTime } = utils;
  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const HOST_ID = "segment-looper-host";
  const MIN_SEGMENT_SEC = 1;
  const TIMELINE_ENABLED_KEY = "showTimelineUI";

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
  let pendingSeekRaf = null;
  let pendingSeekTime = null;

  let hostEl = null;
  let ui = null;
  let boundVideoEl = null;
  let mountObserver = null;
  let themeObserver = null;
  let isDownloadMenuOpen = false;

  function isWatchPage() {
    return location.pathname === "/watch";
  }

  function getVideoId() {
    return new URLSearchParams(location.search).get("v");
  }

  function toPercent(seconds) {
    if (!state.duration || state.duration <= 0) return 0;
    return clamp((seconds / state.duration) * 100, 0, 100);
  }

  function clientXToTime(clientX) {
    const rect = ui.track.getBoundingClientRect();
    if (!rect.width || !state.duration) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return ratio * state.duration;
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
            <span class="yt-looper__range" data-ref="rangeText">0:00 – 0:00</span>
            <span class="yt-looper__status yt-looper__status--idle" data-ref="statusBadge">Idle</span>
          </div>
          <button type="button" class="yt-looper__btn yt-looper__btn--icon" data-ref="collapseBtn">
            ${t("hideBtn")}
          </button>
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

            <div class="yt-looper__scale">
              <span>0:00</span>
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
      rangeText: get("rangeText"),
      statusBadge: get("statusBadge"),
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

  function syncTheme() {
    if (!hostEl) return;
    const isDark = document.documentElement.hasAttribute("dark");
    hostEl.setAttribute("data-theme", isDark ? "dark" : "light");
  }

  function ensureThemeObserver() {
    if (themeObserver) return;
    themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["dark"],
    });
  }

  function getMountContainer() {
    return (
      document.querySelector("ytd-watch-flexy #below") ||
      document.querySelector("#below")
    );
  }

  function mountWidget() {
    if (!state.isEnabled || !isWatchPage()) return false;

    const container = getMountContainer();
    if (!container) return false;

    const existing = document.getElementById(HOST_ID);
    if (existing) {
      if (existing.parentElement !== container) {
        container.prepend(existing);
      }
      syncTheme();
      return true;
    }

    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.innerHTML = buildTemplate();
    ui = queryRefs(hostEl);

    bindUIEvents();
    syncTheme();
    ensureThemeObserver();

    container.prepend(hostEl);
    storyboardUI?.attach({
      trackEl: ui.track,
      getDuration: () => state.duration,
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
    ui.playhead.style.left = `${toPercent(state.currentTime)}%`;
  }

  function renderSelection() {
    if (!ui) return;

    const hasDuration = Number.isFinite(state.duration) && state.duration > 0;
    const startPct = hasDuration ? toPercent(state.startTime) : 0;
    const endPct = hasDuration ? toPercent(state.endTime) : 100;
    const widthPct = Math.max(endPct - startPct, 0);

    ui.selection.style.left = `${startPct}%`;
    ui.selection.style.width = `${widthPct}%`;
    ui.dimLeft.style.width = `${startPct}%`;
    ui.dimRight.style.width = `${Math.max(100 - endPct, 0)}%`;

    const startText = formatTime(state.startTime);
    const endText = formatTime(state.endTime);
    const lengthText = formatTime(Math.max(state.endTime - state.startTime, 0));

    ui.tooltipStart.textContent = startText;
    ui.tooltipEnd.textContent = endText;
    ui.rangeText.textContent = hasDuration
      ? `${startText} – ${endText} (${lengthText})`
      : "0:00 – 0:00";
    ui.durationLabel.textContent = hasDuration ? formatTime(state.duration) : "0:00";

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

  function renderAll() {
    renderSelection();
    renderPlayhead();
    renderControlsAndStatus();
  }

  function resetForNewVideo(videoId) {
    state.videoId = videoId;
    state.duration = 0;
    state.startTime = 0;
    state.endTime = 0;
    state.currentTime = 0;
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
    } else {
      state.endTime = clamp(state.endTime, MIN_SEGMENT_SEC, duration);
      state.startTime = clamp(
        state.startTime,
        0,
        Math.max(state.endTime - MIN_SEGMENT_SEC, 0)
      );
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
    const video =
      document.querySelector("#movie_player video") ||
      document.querySelector("video");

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

  function handlePointerMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;

    const minGap = Math.min(MIN_SEGMENT_SEC, state.duration);

    if (dragState.mode === "start") {
      const targetTime = clientXToTime(event.clientX);
      state.startTime = clamp(targetTime, 0, Math.max(state.endTime - minGap, 0));
      schedulePreviewSeek(state.startTime);
      storyboardUI?.showPreviewAt(state.startTime);
    } else if (dragState.mode === "end") {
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

      const deltaSeconds =
        ((event.clientX - dragState.originX) / rect.width) * state.duration;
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

  window.addEventListener("yt-navigate-finish", () => {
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
