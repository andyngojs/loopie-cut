(() => {
  const base =
    globalThis.LoopiePlatformBase ||
    (typeof require === "function" ? require("./base.js") : null);

  /**
   * Central selector configuration for Bilibili (bilibili.com & bilibili.tv).
   * Update this object if Bilibili changes its DOM structure or class names.
   */
  const SELECTORS = {
    player: [
      "#bilibili-player",
      ".bpx-player-container",
      "#playerWrap",
      ".player-wrap",
      ".bstar-video-player",
      ".player-mobile-area",
    ],
    video: [
      ".bpx-player-video-wrap video",
      "#bilibili-player video",
      ".bpx-player-video-wrap bwp-video",
      "#bilibili-player bwp-video",
      ".bstar-video-player video",
      "video",
    ],
    mountAnchors: [
      { selector: "#playerWrap", position: "after" },
      { selector: ".player-wrap", position: "after" },
      { selector: "#bilibili-player", position: "after" },
      { selector: "#arc_toolbar_report", position: "before" },
      { selector: ".video-toolbar-container", position: "before" },
      { selector: ".bstar-video-player", position: "after" },
      { selector: ".video-play__player", position: "after" },
    ],
    adClasses: ["ad-showing", "bpx-state-ad"],
    darkMarkers: [
      { target: "html", attr: "data-theme", value: "dark" },
      { target: "html", attr: "class", contains: "dark" },
      { target: "body", attr: "class", contains: "dark" },
    ],
  };

  const VIDEO_PATH_PATTERNS = [
    // https://www.bilibili.com/video/BV1... or /en/video/BV1... or /video/av123
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?video\/(BV[a-zA-Z0-9]+|av\d+)/i,
    // https://www.bilibili.com/bangumi/play/ep123 or /ss123
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?bangumi\/play\/((?:ep|ss)\d+)/i,
    // https://www.bilibili.com/list/... (watchlater / medialist)
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?list\/[^/]+/i,
    // https://www.bilibili.tv/en/video/123456 or /en/play/123456
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?play\/(\d+(?:\/\d+)?)/i,
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?video\/(\d+)/i,
  ];

  function matchesHost(hostname = "") {
    const host = String(hostname).toLowerCase();
    return (
      host === "bilibili.com" ||
      host.endsWith(".bilibili.com") ||
      host === "bilibili.tv" ||
      host.endsWith(".bilibili.tv")
    );
  }

  function extractRawVideoKey(loc = location) {
    const pathname = loc.pathname || "";
    const params = new URLSearchParams(loc.search || "");

    for (const pattern of VIDEO_PATH_PATTERNS) {
      const match = pathname.match(pattern);
      if (match) {
        if (match[1]) return match[1];
        const bvid = params.get("bvid");
        if (bvid) return bvid;
        return pathname.replace(/\/+$/, "");
      }
    }

    const bvid = params.get("bvid");
    if (bvid) return bvid;
    return null;
  }

  function isWatchPage(loc = location) {
    return Boolean(extractRawVideoKey(loc));
  }

  function getVideoId(loc = location) {
    const rawKey = extractRawVideoKey(loc);
    if (!rawKey) return null;
    const params = new URLSearchParams(loc.search || "");
    const page = params.get("p");
    return page && page !== "1" ? `${rawKey}_p${page}` : rawKey;
  }

  function getBvid(loc = location) {
    const rawKey = extractRawVideoKey(loc);
    if (rawKey && /^BV[a-zA-Z0-9]+$/i.test(rawKey)) {
      return rawKey;
    }
    return null;
  }

  function getPlayerElement(doc = document) {
    return base.resolveFirst(SELECTORS.player, doc);
  }

  function getVideoElement(doc = document) {
    const player = getPlayerElement(doc);
    if (player) {
      const inner =
        player.querySelector("video") || player.querySelector("bwp-video");
      if (inner) return inner;
    }
    return base.resolveFirst(SELECTORS.video, doc);
  }

  function isAdPlaying(doc = document) {
    const player = getPlayerElement(doc);
    if (!player) return false;
    return SELECTORS.adClasses.some((cls) => player.classList.contains(cls));
  }

  function getPlayerApi(doc = document) {
    const video = getVideoElement(doc);
    return base.createHtml5VideoApi(video);
  }

  function mountHost(hostEl, doc = document) {
    const anchor = base.resolveMountAnchor(SELECTORS.mountAnchors, doc);
    if (!anchor) return false;
    return base.mountIntoAnchor(hostEl, anchor);
  }

  function detectTheme(doc = document) {
    if (!doc) return "light";
    for (const marker of SELECTORS.darkMarkers) {
      const target =
        marker.target === "body" ? doc.body : doc.documentElement;
      if (!target) continue;
      const val = target.getAttribute(marker.attr) || "";
      if (marker.value && val.toLowerCase() === marker.value) {
        return "dark";
      }
      if (marker.contains && val.toLowerCase().includes(marker.contains)) {
        return "dark";
      }
    }
    return base.detectThemeByLuminance(globalThis, doc);
  }

  function observeTheme(callback, doc = document) {
    if (typeof MutationObserver !== "function" || !doc?.documentElement) {
      return () => {};
    }
    const observer = new MutationObserver(() => callback(detectTheme(doc)));
    observer.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    if (doc.body) {
      observer.observe(doc.body, {
        attributes: true,
        attributeFilter: ["class", "data-theme", "style"],
      });
    }
    return () => observer.disconnect();
  }

  function onNavigate(callback) {
    return base.createUrlNavigationWatcher(callback);
  }

  function setPlayerLocked(locked, doc = document) {
    const player = getPlayerElement(doc);
    if (player) {
      player.classList.toggle(base.PLAYER_LOCK_CLASS, Boolean(locked));
    }
  }

  function resetPlaybackRateOnLoad(doc = document) {
    return base.resetPlaybackRateOnLoad({
      getVideoElement: () => getVideoElement(doc),
      onBeforeReset: () => {
        // Normalize persisted Bilibili bpx-player speed if present in sessionStorage
        const raw = sessionStorage.getItem("bpx_player_profile");
        if (!raw) return;
        const profile = JSON.parse(raw);
        if (profile?.media && profile.media.playbackRate !== 1) {
          profile.media.playbackRate = 1;
          sessionStorage.setItem("bpx_player_profile", JSON.stringify(profile));
        }
      },
    });
  }

  const adapter = {
    id: "bilibili",
    name: "Bilibili",
    SELECTORS,
    matchesHost,
    isWatchPage,
    getVideoId,
    getBvid,
    getPlayerElement,
    getVideoElement,
    getPlayerApi,
    isAdPlaying,
    mountHost,
    detectTheme,
    observeTheme,
    onNavigate,
    setPlayerLocked,
    resetPlaybackRateOnLoad,
  };

  globalThis.LoopiePlatforms = globalThis.LoopiePlatforms || {};
  globalThis.LoopiePlatforms.bilibili = adapter;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = adapter;
  }
})();
