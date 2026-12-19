(() => {
  const EVENT_SPEC = "loopie-storyboard-spec";
  const EVENT_REQUEST = "loopie-storyboard-request";
  const MAX_RETRIES = 12;
  const RETRY_DELAY_MS = 350;

  let retryTimerId = null;
  let lastDispatchedKey = null;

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

    return {
      videoId,
      spec: isLive ? null : spec,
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
          duration: parsed.duration,
          matched: true,
        };
      }
    }

    return { videoId: urlVideoId, spec: null, duration: 0, matched: false };
  }

  function dispatchSpec(payload, { force = false } = {}) {
    const key = `${payload.videoId || ""}|${payload.spec || ""}`;
    if (!force && key === lastDispatchedKey) return;
    lastDispatchedKey = key;

    window.dispatchEvent(
      new CustomEvent(EVENT_SPEC, {
        detail: {
          videoId: payload.videoId,
          spec: payload.spec,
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

  publishWhenReady({ force: true, attempt: 0 });
})();
