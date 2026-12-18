(() => {
  const i18n = globalThis.LoopieI18n;
  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const MIN_LOOP_DELAY_MS = 50;
  const AD_END_SETTLE_MS = 200;
  const BOUNDARY_TOLERANCE_SEC = 0.25;
  const ENFORCE_COOLDOWN_MS = 180;

  const MESSAGE_TYPES = {
    GET_STATUS: "GET_STATUS",
    START_LOOP: "START_LOOP",
    STOP_LOOP: "STOP_LOOP",
    STATE_CHANGED: "STATE_CHANGED",
  };

  let loopTimerId = null;
  let adResumeTimerId = null;
  let activeLoop = null;
  let wasAdPlaying = false;
  let lastUrl = location.href;

  let adObserver = null;
  let observedPlayerEl = null;
  let boundVideoEl = null;
  let isPreviewing = false;
  let lastEnforcedSeekAt = 0;

  const stateListeners = new Set();

  function getPlayerElement() {
    return document.getElementById("movie_player");
  }

  function getVideoElement() {
    const ytPlayer = getPlayerElement();
    return ytPlayer?.querySelector("video") || document.querySelector("video");
  }

  /**
   * Returns true while YouTube is playing a pre-roll, mid-roll, or post-roll ad.
   */
  function isAdPlaying() {
    const ytPlayer = getPlayerElement();
    if (!ytPlayer) {
      return false;
    }

    return (
      ytPlayer.classList.contains("ad-showing") ||
      ytPlayer.classList.contains("ad-interrupting")
    );
  }

  /**
   * Returns a uniform interface for YouTube's #movie_player API (when available)
   * or falls back to the underlying HTML5 <video> element in the isolated world.
   */
  function getPlayer() {
    const ytPlayer = getPlayerElement();
    const video = getVideoElement();

    const hasYouTubeApi =
      ytPlayer &&
      typeof ytPlayer.getCurrentTime === "function" &&
      typeof ytPlayer.seekTo === "function";

    if (hasYouTubeApi) {
      return {
        getCurrentTime: () => ytPlayer.getCurrentTime(),
        seekTo: (time) => ytPlayer.seekTo(time, true),
        getDuration: () =>
          typeof ytPlayer.getDuration === "function"
            ? ytPlayer.getDuration()
            : (video?.duration ?? NaN),
        getPlaybackRate: () =>
          typeof ytPlayer.getPlaybackRate === "function"
            ? ytPlayer.getPlaybackRate()
            : video?.playbackRate || 1,
        isPaused: () =>
          typeof ytPlayer.getPlayerState === "function"
            ? ytPlayer.getPlayerState() !== 1
            : Boolean(video?.paused || video?.ended),
        play: () => {
          if (typeof ytPlayer.playVideo === "function") {
            ytPlayer.playVideo();
            return;
          }
          return video?.play?.();
        },
      };
    }

    if (video) {
      return {
        getCurrentTime: () => video.currentTime,
        seekTo: (time) => {
          video.currentTime = time;
        },
        getDuration: () => video.duration,
        getPlaybackRate: () => video.playbackRate || 1,
        isPaused: () => video.paused || video.ended,
        play: () => video.play?.(),
      };
    }

    return null;
  }

  function notifyStateChange() {
    const status = handleGetStatus();
    stateListeners.forEach((listener) => {
      try {
        listener(status);
      } catch (err) {
        console.warn("Segment Looper listener error:", err);
      }
    });

    try {
      const maybePromise = chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.STATE_CHANGED,
        status,
      });
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch {
      // Popup may not be open; ignore when there is no receiver
    }
  }

  function subscribe(listener) {
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
  }

  function clearTimers() {
    if (loopTimerId !== null) {
      clearTimeout(loopTimerId);
      loopTimerId = null;
    }
    if (adResumeTimerId !== null) {
      clearTimeout(adResumeTimerId);
      adResumeTimerId = null;
    }
  }

  function stopLoop({ silent = false } = {}) {
    clearTimers();
    activeLoop = null;
    if (!silent) {
      notifyStateChange();
    }
  }

  function getLoopTolerance(startTime, endTime) {
    return Math.min(
      BOUNDARY_TOLERANCE_SEC,
      Math.max((endTime - startTime) / 4, 0.05),
    );
  }

  function scheduleLoopTimer(startTime, endTime, currentTime, player) {
    if (loopTimerId !== null) {
      clearTimeout(loopTimerId);
      loopTimerId = null;
    }

    const remaining =
      Number.isFinite(currentTime) &&
      currentTime >= startTime &&
      currentTime < endTime
        ? endTime - currentTime
        : endTime - startTime;

    const playbackRate = player.getPlaybackRate() || 1;
    const delayMs = Math.max(
      (remaining / playbackRate) * 1000,
      MIN_LOOP_DELAY_MS,
    );

    const formattedDelay = globalThis.SegmentLooperUtils
      ? globalThis.SegmentLooperUtils.formatFilenameTime(delayMs / 1000)
      : `${Math.round(delayMs / 1000)}s`;
    console.log(`⏱️ Next loop in ${formattedDelay}`);
    loopTimerId = setTimeout(() => {
      if (!activeLoop) return;
      simpleLoop(startTime, endTime);
    }, delayMs);
  }

  function enforceLoopBounds({ fromSeek = false } = {}) {
    if (!activeLoop || isAdPlaying() || isPreviewing) return;

    const player = getPlayer();
    if (!player) return;

    const currentTime = player.getCurrentTime();
    if (!Number.isFinite(currentTime)) return;

    const { startTime, endTime } = activeLoop;
    const tolerance = getLoopTolerance(startTime, endTime);
    const beforeStart = currentTime < startTime - tolerance;
    const afterEnd = fromSeek
      ? currentTime >= endTime - tolerance
      : currentTime >= endTime;

    if (beforeStart || afterEnd) {
      const now = Date.now();
      if (now - lastEnforcedSeekAt < ENFORCE_COOLDOWN_MS) return;
      lastEnforcedSeekAt = now;
      player.seekTo(startTime);
      scheduleLoopTimer(startTime, endTime, startTime, player);
      return;
    }

    if (fromSeek) {
      scheduleLoopTimer(startTime, endTime, currentTime, player);
    }
  }

  function handleVideoSeek() {
    enforceLoopBounds({ fromSeek: true });
  }

  function handleVideoTimeUpdate() {
    enforceLoopBounds({ fromSeek: false });
  }

  function handleVideoRateChange() {
    if (!activeLoop || isAdPlaying() || isPreviewing) return;
    const player = getPlayer();
    if (!player) return;
    scheduleLoopTimer(
      activeLoop.startTime,
      activeLoop.endTime,
      player.getCurrentTime(),
      player,
    );
  }

  function ensureVideoListeners() {
    const video = getVideoElement();
    if (!video || video === boundVideoEl) return;

    if (boundVideoEl) {
      boundVideoEl.removeEventListener("seeking", handleVideoSeek);
      boundVideoEl.removeEventListener("seeked", handleVideoSeek);
      boundVideoEl.removeEventListener("timeupdate", handleVideoTimeUpdate);
      boundVideoEl.removeEventListener("ratechange", handleVideoRateChange);
    }

    boundVideoEl = video;
    boundVideoEl.addEventListener("seeking", handleVideoSeek);
    boundVideoEl.addEventListener("seeked", handleVideoSeek);
    boundVideoEl.addEventListener("timeupdate", handleVideoTimeUpdate);
    boundVideoEl.addEventListener("ratechange", handleVideoRateChange);
  }

  function simpleLoop(startTime, endTime) {
    console.log("🔁 Start running loop");
    ensureAdObserver();
    ensureVideoListeners();

    const player = getPlayer();
    if (!player) {
      stopLoop();
      return { ok: false, error: t("msgPlayerNotFound") };
    }

    clearTimers();
    activeLoop = { startTime, endTime };

    // Do not count ad time or seek while an ad is playing;
    // the ad observer will resume simpleLoop once the ad finishes.
    if (isAdPlaying()) {
      console.log(">> Ad playing — pausing loop until main video resumes");
      wasAdPlaying = true;
      notifyStateChange();
      return {
        ok: true,
        activeLoop,
        isAdPlaying: true,
        waitingForAd: true,
      };
    }

    const currentTime = player.getCurrentTime();
    const tolerance = getLoopTolerance(startTime, endTime);

    if (currentTime < startTime - tolerance || currentTime >= endTime) {
      lastEnforcedSeekAt = Date.now();
      player.seekTo(startTime);
      scheduleLoopTimer(startTime, endTime, startTime, player);
    } else {
      scheduleLoopTimer(startTime, endTime, currentTime, player);
    }

    notifyStateChange();

    return {
      ok: true,
      activeLoop,
      currentTime,
      isAdPlaying: false,
      waitingForAd: false,
    };
  }

  function seekTo(time) {
    if (isAdPlaying()) return false;
    const player = getPlayer();
    if (!player || !Number.isFinite(time) || time < 0) return false;
    player.seekTo(time);
    return true;
  }

  function handleAdStateChange() {
    const adActiveNow = isAdPlaying();

    if (adActiveNow && !wasAdPlaying) {
      wasAdPlaying = true;
      if (activeLoop) {
        console.log(">> Ad started — pausing loop timer");
        clearTimers();
      }
      notifyStateChange();
      return;
    }

    if (!adActiveNow && wasAdPlaying) {
      wasAdPlaying = false;
      notifyStateChange();
      if (!activeLoop) return;

      console.log(">> Ad ended — resuming main video loop");
      clearTimers();

      // Brief settle delay lets YouTube restore the main video's currentTime
      // before computing the remaining loop timeout.
      adResumeTimerId = setTimeout(() => {
        adResumeTimerId = null;
        if (!activeLoop || isAdPlaying()) return;
        simpleLoop(activeLoop.startTime, activeLoop.endTime);
      }, AD_END_SETTLE_MS);
    }
  }

  function ensureAdObserver() {
    const ytPlayer = getPlayerElement();
    if (!ytPlayer || ytPlayer === observedPlayerEl) {
      return;
    }

    if (adObserver) {
      adObserver.disconnect();
    }

    observedPlayerEl = ytPlayer;
    wasAdPlaying = isAdPlaying();

    adObserver = new MutationObserver(handleAdStateChange);
    adObserver.observe(ytPlayer, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  function handleGetStatus() {
    ensureAdObserver();
    const player = getPlayer();
    const adPlaying = isAdPlaying();

    return {
      ok: true,
      hasPlayer: Boolean(player),
      isAdPlaying: adPlaying,
      currentTime: player && !adPlaying ? player.getCurrentTime() : null,
      duration: player && !adPlaying ? player.getDuration() : null,
      activeLoop,
    };
  }

  function handleStartLoop(message) {
    const startTime = Number(message.startTime);
    const endTime = Number(message.endTime);

    const isValidRange =
      Number.isFinite(startTime) &&
      Number.isFinite(endTime) &&
      startTime >= 0 &&
      endTime > startTime;

    if (!isValidRange) {
      return { ok: false, error: t("msgEndGreaterStart") };
    }

    stopLoop({ silent: true });

    if (!isAdPlaying()) {
      const player = getPlayer();
      if (player?.isPaused()) {
        Promise.resolve(player.play()).catch(() => {});
      }
    }

    return simpleLoop(startTime, endTime);
  }

  window.addEventListener("yt-navigate-finish", () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      stopLoop();
    }
    ensureAdObserver();
    ensureVideoListeners();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    switch (message?.type) {
      case MESSAGE_TYPES.GET_STATUS:
        sendResponse(handleGetStatus());
        break;
      case MESSAGE_TYPES.START_LOOP:
        sendResponse(handleStartLoop(message));
        break;
      case MESSAGE_TYPES.STOP_LOOP:
        stopLoop();
        sendResponse({ ok: true, activeLoop: null });
        break;
      default:
        break;
    }
  });

  // Shared isolated-world bridge for on-page UI (timeline-ui.js)
  window.__segmentLooper = {
    getStatus: handleGetStatus,
    getVideoElement,
    startLoop: (startTime, endTime) => handleStartLoop({ startTime, endTime }),
    stopLoop: () => {
      stopLoop();
      return { ok: true, activeLoop: null };
    },
    seekTo,
    setPreviewing: (value) => {
      isPreviewing = Boolean(value);
    },
    isAdPlaying,
    subscribe,
  };

  ensureAdObserver();
  ensureVideoListeners();
})();
