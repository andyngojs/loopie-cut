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
    shortsPlayer: ["#shorts-player"],
    shortsActionBar: "ytd-shorts reel-action-bar-view-model",
    shortsPlayerShareBtn: "#shorts-player .ytp-share-button",
  };

  const SHORTS_PATH_PATTERN = /^\/shorts\/([\w-]+)/;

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

  function getShortsId(loc = globalThis.location) {
    return loc?.pathname?.match(SHORTS_PATH_PATTERN)?.[1] || null;
  }

  function isShortsPage(loc = globalThis.location) {
    return Boolean(getShortsId(loc));
  }

  /**
   * Shorts pages also contain a hidden, empty #movie_player, so the Shorts
   * player must be resolved on its own instead of through SELECTORS.player.
   */
  function getPlayerElement(doc = document) {
    return base.resolveFirst(
      isShortsPage() ? SELECTORS.shortsPlayer : SELECTORS.player,
      doc,
    );
  }

  function getVideoElement(doc = document) {
    const player = getPlayerElement(doc);
    const video = player && player.querySelector("video");
    if (video || isShortsPage()) return video || null;
    return base.resolveFirst(SELECTORS.video, doc);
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

  /**
   * Finds the Share item among the Shorts action bar items.
   * The label is localized by YouTube, so it is compared with the player's own
   * Share button first, then falls back to the known item order
   * (like, comments, save, share, remix).
   */
  function findShareItemIndex(items, shareLabel) {
    const normalize = (value) => String(value || "").trim().toLowerCase();
    const expected = normalize(shareLabel);
    if (expected) {
      const index = items.findIndex((item) => normalize(item.label) === expected);
      if (index !== -1) return index;
    }

    const buttonIndexes = items
      .map((item, index) => (item.tag === "button-view-model" ? index : -1))
      .filter((index) => index !== -1);
    return buttonIndexes[1] ?? items.length - 1;
  }

  /**
   * Places hostEl directly under the Share button of the Shorts action bar.
   */
  function mountShortsAction(hostEl, doc = document) {
    const bars = [...doc.querySelectorAll(SELECTORS.shortsActionBar)];
    const bar =
      bars.find((el) => el.getBoundingClientRect().height > 0) || bars[0];
    if (!bar) return false;

    const items = [...bar.children].filter((el) => el !== hostEl);
    if (items.length === 0) return false;

    const shareIndex = findShareItemIndex(
      items.map((el) => ({
        tag: el.tagName.toLowerCase(),
        label: el.querySelector("[aria-label]")?.getAttribute("aria-label"),
      })),
      doc
        .querySelector(SELECTORS.shortsPlayerShareBtn)
        ?.getAttribute("aria-label"),
    );
    return base.mountIntoAnchor(hostEl, {
      element: items[shareIndex],
      position: "after",
    });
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
    isShortsPage,
    getShortsId,
    findShareItemIndex,
    mountShortsAction,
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
