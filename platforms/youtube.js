(() => {
  const base =
    globalThis.LoopiePlatformBase ||
    (typeof require === "function" ? require("./base.js") : null);

  /**
   * Central selector configuration for YouTube.
   * Update this object if YouTube changes its DOM structure or class names.
   */
  const SELECTORS = {
    player: ["#movie_player", ".html5-video-player"],
    video: ["#movie_player video", ".html5-video-player video", "video"],
    mountAnchors: [
      { selector: "ytd-watch-flexy #below", position: "prepend" },
      { selector: "#below", position: "prepend" },
      { selector: "#primary-inner", position: "prepend" },
    ],
    adClasses: ["ad-showing", "ad-interrupting"],
  };

  function matchesHost(hostname = "") {
    const host = String(hostname).toLowerCase();
    return host === "youtube.com" || host.endsWith(".youtube.com");
  }

  function isWatchPage(loc = location) {
    return loc.pathname === "/watch";
  }

  function getVideoId(loc = location) {
    if (!isWatchPage(loc)) return null;
    return new URLSearchParams(loc.search).get("v") || null;
  }

  function getPlayerElement(doc = document) {
    return base.resolveFirst(SELECTORS.player, doc);
  }

  function getVideoElement(doc = document) {
    const player = getPlayerElement(doc);
    return (
      (player && player.querySelector("video")) ||
      base.resolveFirst(SELECTORS.video, doc)
    );
  }

  function isAdPlaying(doc = document) {
    const player = getPlayerElement(doc);
    if (!player) return false;
    return SELECTORS.adClasses.some((cls) => player.classList.contains(cls));
  }

  function getPlayerApi(doc = document) {
    const ytPlayer = getPlayerElement(doc);
    const video = getVideoElement(doc);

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

    return base.createHtml5VideoApi(video);
  }

  function mountHost(hostEl, doc = document) {
    const anchor = base.resolveMountAnchor(SELECTORS.mountAnchors, doc);
    if (!anchor) return false;
    return base.mountIntoAnchor(hostEl, anchor);
  }

  function detectTheme(doc = document) {
    if (doc?.documentElement?.hasAttribute("dark")) {
      return "dark";
    }
    return "light";
  }

  function observeTheme(callback, doc = document) {
    if (typeof MutationObserver !== "function" || !doc?.documentElement) {
      return () => {};
    }
    const observer = new MutationObserver(() => callback(detectTheme(doc)));
    observer.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["dark"],
    });
    return () => observer.disconnect();
  }

  function onNavigate(callback) {
    const handler = () => callback(location.href);
    window.addEventListener("yt-navigate-finish", handler);
    return () => window.removeEventListener("yt-navigate-finish", handler);
  }

  function setPlayerLocked(locked, doc = document) {
    const player = getPlayerElement(doc);
    if (player) {
      player.classList.toggle(base.PLAYER_LOCK_CLASS, Boolean(locked));
    }
  }

  const adapter = {
    id: "youtube",
    name: "YouTube",
    SELECTORS,
    matchesHost,
    isWatchPage,
    getVideoId,
    getPlayerElement,
    getVideoElement,
    getPlayerApi,
    isAdPlaying,
    mountHost,
    detectTheme,
    observeTheme,
    onNavigate,
    setPlayerLocked,
  };

  globalThis.LoopiePlatforms = globalThis.LoopiePlatforms || {};
  globalThis.LoopiePlatforms.youtube = adapter;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = adapter;
  }
})();
