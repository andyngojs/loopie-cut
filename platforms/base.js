(() => {
  const PLAYER_LOCK_CLASS = "yt-looper-player-locked";

  function resolveFirst(selectors, root = document) {
    if (!root || !Array.isArray(selectors)) return null;
    for (const selector of selectors) {
      if (!selector) continue;
      try {
        const el = root.querySelector(selector);
        if (el) return el;
      } catch {
        // Ignore invalid selectors
      }
    }
    return null;
  }

  function resolveMountAnchor(anchors, root = document) {
    if (!root || !Array.isArray(anchors)) return null;
    for (const entry of anchors) {
      if (!entry?.selector) continue;
      try {
        const el = root.querySelector(entry.selector);
        if (el) {
          return { element: el, position: entry.position || "prepend" };
        }
      } catch {
        // Ignore invalid selectors
      }
    }
    return null;
  }

  function mountIntoAnchor(hostEl, anchor) {
    if (!hostEl || !anchor?.element) return false;
    const { element, position } = anchor;

    if (position === "after") {
      if (hostEl.previousElementSibling !== element) {
        element.insertAdjacentElement("afterend", hostEl);
      }
      return true;
    }

    if (position === "before") {
      if (hostEl.nextElementSibling !== element) {
        element.insertAdjacentElement("beforebegin", hostEl);
      }
      return true;
    }

    if (hostEl.parentElement !== element) {
      element.prepend(hostEl);
    }
    return true;
  }

  /**
   * Parses an rgb/rgba CSS color string and returns relative luminance (0..1),
   * or null if transparent / unparseable.
   */
  function parseColorLuminance(cssColor) {
    if (typeof cssColor !== "string") return null;
    const match = cssColor.match(
      /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i,
    );
    if (!match) return null;
    const alpha = match[4] !== undefined ? Number(match[4]) : 1;
    if (!Number.isFinite(alpha) || alpha < 0.1) return null;

    const r = Number(match[1]) / 255;
    const g = Number(match[2]) / 255;
    const b = Number(match[3]) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function detectThemeByLuminance(win = globalThis, doc = document) {
    try {
      if (typeof win.getComputedStyle !== "function" || !doc) return "light";
      const candidates = [doc.body, doc.documentElement].filter(Boolean);
      for (const el of candidates) {
        const bg = win.getComputedStyle(el).backgroundColor;
        const lum = parseColorLuminance(bg);
        if (lum !== null) {
          return lum < 0.45 ? "dark" : "light";
        }
      }
    } catch {
      // Ignore
    }
    return "light";
  }

  function createHtml5VideoApi(video) {
    if (!video) return null;
    return {
      getCurrentTime: () => video.currentTime,
      seekTo: (time) => {
        video.currentTime = time;
      },
      getDuration: () => video.duration,
      getPlaybackRate: () => video.playbackRate || 1,
      isPaused: () => Boolean(video.paused || video.ended),
      play: () => video.play?.(),
    };
  }

  /**
   * Generic SPA navigation watcher using popstate, hashchange, and a lightweight
   * href polling fallback (catches pushState/replaceState from isolated world).
   */
  function createUrlNavigationWatcher(callback, { intervalMs = 600 } = {}) {
    let lastHref = location.href;

    const check = () => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        callback(lastHref);
      }
    };

    window.addEventListener("popstate", check);
    window.addEventListener("hashchange", check);
    const timerId = setInterval(check, intervalMs);

    return () => {
      window.removeEventListener("popstate", check);
      window.removeEventListener("hashchange", check);
      clearInterval(timerId);
    };
  }

  /**
   * Resets HTML5 video playbackRate to 1x during the initial page bootstrap window
   * without interfering with manual speed changes afterwards.
   */
  function resetPlaybackRateOnLoad({
    getVideoElement,
    onBeforeReset = null,
    windowMs = 3500,
    intervalMs = 300,
  }) {
    try {
      onBeforeReset?.();
    } catch {
      // Ignore storage or platform hook errors
    }

    const deadline = Date.now() + windowMs;

    const applyNormalRate = () => {
      if (Date.now() > deadline) return;
      try {
        const video = getVideoElement?.();
        if (video && video.playbackRate !== 1) {
          video.playbackRate = 1;
        }
      } catch {
        // Ignore transient video errors during bootstrap
      }
    };

    applyNormalRate();

    const timerId = setInterval(() => {
      applyNormalRate();
      if (Date.now() > deadline) {
        clearInterval(timerId);
      }
    }, intervalMs);

    return () => clearInterval(timerId);
  }

  const api = {
    PLAYER_LOCK_CLASS,
    resolveFirst,
    resolveMountAnchor,
    mountIntoAnchor,
    parseColorLuminance,
    detectThemeByLuminance,
    createHtml5VideoApi,
    createUrlNavigationWatcher,
    resetPlaybackRateOnLoad,
  };

  globalThis.LoopiePlatformBase = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
