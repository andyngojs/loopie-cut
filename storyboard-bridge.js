(() => {
  const EVENT_SPEC = "loopie-storyboard-spec";
  const EVENT_REQUEST = "loopie-storyboard-request";
  const MAX_RETRIES = 12;
  const RETRY_DELAY_MS = 350;
  const SPEED_RESET_WINDOW_MS = 3500;

  let retryTimerId = null;
  let lastDispatchedKey = null;

  /**
   * Resets YouTube's persisted playback rate back to 1x (Normal) once on page
   * load/reload without interfering with manual speed changes afterwards.
   */
  function resetYouTubePlaybackRateOnLoad() {
    try {
      sessionStorage.removeItem("yt-player-playback-rate");
    } catch {
      // Ignore storage restrictions
    }

    const deadline = Date.now() + SPEED_RESET_WINDOW_MS;

    const applyNormalRate = () => {
      if (Date.now() > deadline) return;

      try {
        const player = document.getElementById("movie_player");
        if (player && typeof player.setPlaybackRate === "function") {
          const current =
            typeof player.getPlaybackRate === "function"
              ? player.getPlaybackRate()
              : 1;
          if (current !== 1) {
            player.setPlaybackRate(1);
          }
        }

        const video =
          player?.querySelector("video") || document.querySelector("video");
        if (video && video.playbackRate !== 1) {
          video.playbackRate = 1;
        }
      } catch {
        // Ignore transient player errors during bootstrap
      }
    };

    applyNormalRate();

    const checkInterval = setInterval(() => {
      applyNormalRate();
      if (Date.now() > deadline) {
        clearInterval(checkInterval);
      }
    }, 300);
  }

  function getUrlVideoId() {
    if (location.pathname !== "/watch") return null;
    return new URLSearchParams(location.search).get("v");
  }

  function extractFromPlayerResponse(response) {
    if (!response || typeof response !== "object") return null;

    const videoId = response.videoDetails?.videoId || null;
    const isLive = Boolean(response.videoDetails?.isLiveContent && response.videoDetails?.isLive);
    const lengthSeconds = Number(response.videoDetails?.lengthSeconds);
    const spec =
      response.storyboards?.playerStoryboardSpecRenderer?.spec || null;
    const rawCaptionTracks =
      response.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const captionTracks = Array.isArray(rawCaptionTracks)
      ? rawCaptionTracks
          .filter((t) => t && t.baseUrl)
          .map((t) => ({
            baseUrl: t.baseUrl,
            languageCode: t.languageCode || "",
            kind: t.kind || "",
            name: t.name?.simpleText || "",
          }))
      : [];

    return {
      videoId,
      spec: isLive ? null : spec,
      captionTracks,
      duration: Number.isFinite(lengthSeconds) && lengthSeconds > 0 ? lengthSeconds : 0,
      isLive,
    };
  }

  function readCurrentStoryboard() {
    const urlVideoId = getUrlVideoId();
    if (!urlVideoId) {
      return { videoId: null, spec: null, duration: 0, matched: true };
    }

    const candidates = [];

    try {
      const player = document.getElementById("movie_player");
      if (player && typeof player.getPlayerResponse === "function") {
        const res = player.getPlayerResponse();
        if (res) candidates.push(res);
      }
    } catch {
      // Ignore transient player errors
    }

    try {
      if (window.ytInitialPlayerResponse) {
        candidates.push(window.ytInitialPlayerResponse);
      }
    } catch {
      // Ignore
    }

    for (const candidate of candidates) {
      const parsed = extractFromPlayerResponse(candidate);
      if (parsed && parsed.videoId === urlVideoId) {
        return {
          videoId: parsed.videoId,
          spec: parsed.spec,
          captionTracks: parsed.captionTracks || [],
          duration: parsed.duration,
          matched: true,
        };
      }
    }

    return {
      videoId: urlVideoId,
      spec: null,
      captionTracks: [],
      duration: 0,
      matched: false,
    };
  }

  function dispatchSpec(payload, { force = false } = {}) {
    const key = `${payload.videoId || ""}|${payload.spec || ""}|${(payload.captionTracks || []).length}`;
    if (!force && key === lastDispatchedKey) return;
    lastDispatchedKey = key;

    window.dispatchEvent(
      new CustomEvent(EVENT_SPEC, {
        detail: {
          videoId: payload.videoId,
          spec: payload.spec,
          captionTracks: payload.captionTracks || [],
          duration: payload.duration,
        },
      }),
    );
  }

  function clearRetry() {
    if (retryTimerId !== null) {
      clearTimeout(retryTimerId);
      retryTimerId = null;
    }
  }

  function publishWhenReady({ force = false, attempt = 0 } = {}) {
    clearRetry();

    const result = readCurrentStoryboard();
    if (result.matched) {
      dispatchSpec(result, { force });
      return;
    }

    if (attempt < MAX_RETRIES) {
      retryTimerId = setTimeout(() => {
        retryTimerId = null;
        publishWhenReady({ force, attempt: attempt + 1 });
      }, RETRY_DELAY_MS);
    } else {
      dispatchSpec(
        { videoId: result.videoId, spec: null, duration: 0 },
        { force },
      );
    }
  }

  window.addEventListener(EVENT_REQUEST, () => {
    publishWhenReady({ force: true, attempt: 0 });
  });

  window.addEventListener("yt-navigate-finish", () => {
    lastDispatchedKey = null;
    publishWhenReady({ force: true, attempt: 0 });
  });

  window.addEventListener("yt-player-updated", () => {
    publishWhenReady({ force: false, attempt: 0 });
  });

  resetYouTubePlaybackRateOnLoad();
  publishWhenReady({ force: true, attempt: 0 });
})();
