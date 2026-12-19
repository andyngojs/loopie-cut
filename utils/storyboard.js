(() => {
  const DEFAULT_FILMSTRIP_HEIGHT = 48;
  const MIN_FILMSTRIP_TILES = 4;
  const MAX_FILMSTRIP_TILES = 24;
  const DEFAULT_CACHE_MAX_ENTRIES = 48;

  function clampNumber(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  /**
   * Parses YouTube's `playerStoryboardSpecRenderer.spec` string into structured levels.
   * Format: `<baseUrl>|<level0>|<level1>|...`
   * Each level: `width#height#totalFrames#cols#rows#intervalMs#nameTemplate#sigh`
   */
  function parseStoryboardSpec(spec, durationSec = 0) {
    if (typeof spec !== "string" || !spec.includes("|")) {
      return null;
    }

    const parts = spec.split("|");
    const baseUrl = parts[0]?.trim();
    if (!baseUrl || !baseUrl.startsWith("http")) {
      return null;
    }

    const levels = [];

    for (let i = 1; i < parts.length; i++) {
      const fields = parts[i].split("#");
      if (fields.length < 8) continue;

      const width = Number(fields[0]);
      const height = Number(fields[1]);
      const totalFrames = Number(fields[2]);
      const cols = Number(fields[3]);
      const rows = Number(fields[4]);
      const rawIntervalMs = Number(fields[5]);
      const nameTemplate = fields[6];
      const sigh = fields.slice(7).join("#");

      if (
        !Number.isFinite(width) ||
        width <= 0 ||
        !Number.isFinite(height) ||
        height <= 0 ||
        !Number.isFinite(totalFrames) ||
        totalFrames <= 0 ||
        !Number.isFinite(cols) ||
        cols <= 0 ||
        !Number.isFinite(rows) ||
        rows <= 0 ||
        !nameTemplate
      ) {
        continue;
      }

      const framesPerSheet = cols * rows;
      const totalSheets = Math.ceil(totalFrames / framesPerSheet);
      const intervalMs =
        Number.isFinite(rawIntervalMs) && rawIntervalMs > 0
          ? rawIntervalMs
          : durationSec > 0
            ? (durationSec * 1000) / totalFrames
            : 0;

      levels.push({
        levelIndex: i - 1,
        width,
        height,
        totalFrames,
        cols,
        rows,
        intervalMs,
        nameTemplate,
        sigh,
        framesPerSheet,
        totalSheets,
      });
    }

    if (levels.length === 0) {
      return null;
    }

    return { baseUrl, levels };
  }

  /**
   * Normalizes Bilibili's `/x/player/videoshot` JSON `data` payload into the
   * unified storyboard structure consumed by `getFrameDescriptor` and `storyboard-ui.js`.
   */
  function parseBilibiliVideoshot(data, durationSec = 0) {
    if (!data || typeof data !== "object") return null;

    const rawImages = Array.isArray(data.image) ? data.image : [];
    const sheetUrls = rawImages
      .filter((u) => typeof u === "string" && u.trim())
      .map((u) => (u.startsWith("//") ? `https:${u}` : u));

    if (sheetUrls.length === 0) return null;

    const cols = Number(data.img_x_len) || 10;
    const rows = Number(data.img_y_len) || 10;
    const width = Number(data.img_x_size) || 160;
    const height = Number(data.img_y_size) || 90;
    if (cols <= 0 || rows <= 0 || width <= 0 || height <= 0) return null;

    const framesPerSheet = cols * rows;
    const rawTimestamps = Array.isArray(data.index)
      ? data.index.map(Number).filter((n) => Number.isFinite(n) && n >= 0)
      : [];

    const maxCapacity = sheetUrls.length * framesPerSheet;
    const totalFrames =
      rawTimestamps.length > 0
        ? Math.min(rawTimestamps.length, maxCapacity)
        : maxCapacity;

    const intervalMs =
      durationSec > 0 && totalFrames > 0
        ? (durationSec * 1000) / totalFrames
        : 0;

    return {
      baseUrl: "bilibili://videoshot",
      provider: "bilibili",
      levels: [
        {
          levelIndex: 0,
          width,
          height,
          totalFrames,
          cols,
          rows,
          intervalMs,
          nameTemplate: "",
          sigh: "",
          framesPerSheet,
          totalSheets: sheetUrls.length,
          sheetUrls,
          timestamps: rawTimestamps.length > 0 ? rawTimestamps.slice(0, totalFrames) : null,
        },
      ],
    };
  }

  /**
   * Builds the direct sprite-sheet URL for a given level and sheet index.
   */
  function buildSheetUrl(baseUrl, level, sheetIndex) {
    if (!level) return "";
    const safeSheet = clampNumber(
      Math.floor(sheetIndex),
      0,
      Math.max(level.totalSheets - 1, 0),
    );

    if (Array.isArray(level.sheetUrls)) {
      return level.sheetUrls[safeSheet] || "";
    }

    if (!baseUrl) return "";
    const sheetName = level.nameTemplate.replace("$M", String(safeSheet));
    let url = baseUrl
      .replace("$L", String(level.levelIndex))
      .replace("$N", sheetName);

    if (level.sigh) {
      const separator = url.includes("?") ? "&" : "?";
      url += `${separator}sigh=${encodeURIComponent(level.sigh)}`;
    }

    return url;
  }

  /**
   * Picks the best storyboard tier for the timeline filmstrip background.
   * Balances sharpness (~80x45 or ~160x90) with minimal sheet downloads.
   */
  function pickFilmstripLevel(levels, targetHeight = DEFAULT_FILMSTRIP_HEIGHT) {
    if (!Array.isArray(levels) || levels.length === 0) return null;

    // Prefer a level whose height is >= targetHeight (e.g. 45-90px) and <= 120px
    const sweetSpot = levels.filter(
      (lvl) => lvl.height >= Math.floor(targetHeight * 0.85) && lvl.height <= 120,
    );
    if (sweetSpot.length > 0) {
      // Among sweet-spot tiers, prefer the one with fewer sheets (faster preload)
      return sweetSpot.reduce((best, cur) =>
        cur.totalSheets < best.totalSheets ? cur : best,
      );
    }

    // Fallback: smallest level that is at least targetHeight, or the highest available
    const tallEnough = levels.filter((lvl) => lvl.height >= targetHeight);
    if (tallEnough.length > 0) {
      return tallEnough.reduce((best, cur) =>
        cur.height < best.height ? cur : best,
      );
    }

    return levels[levels.length - 1];
  }

  /**
   * Picks the best storyboard tier for the floating hover/drag preview card.
   * Prefers ~160x90 (L2) for crisp preview without oversized downloads.
   */
  function pickPreviewLevel(levels) {
    if (!Array.isArray(levels) || levels.length === 0) return null;

    const preferred = levels.filter(
      (lvl) => lvl.width >= 120 && lvl.width <= 240,
    );
    if (preferred.length > 0) {
      return preferred[preferred.length - 1];
    }

    const mediumOrUp = levels.filter((lvl) => lvl.width <= 320);
    if (mediumOrUp.length > 0) {
      return mediumOrUp[mediumOrUp.length - 1];
    }

    return levels[levels.length - 1];
  }

  function findClosestTimestampIndex(timestamps, targetSec) {
    let lo = 0;
    let hi = timestamps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (timestamps[mid] < targetSec) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (
      lo > 0 &&
      Math.abs(timestamps[lo - 1] - targetSec) <=
        Math.abs(timestamps[lo] - targetSec)
    ) {
      return lo - 1;
    }
    return lo;
  }

  /**
   * Maps a video timestamp (seconds) to its sprite sheet URL and grid cell coordinates.
   */
  function getFrameDescriptor(baseUrl, level, timeSec, durationSec = 0) {
    if (!level) return null;
    if (!baseUrl && !Array.isArray(level.sheetUrls)) return null;

    const safeTime = Number.isFinite(timeSec) ? Math.max(timeSec, 0) : 0;
    let frameIndex = 0;

    if (Array.isArray(level.timestamps) && level.timestamps.length > 0) {
      frameIndex = clampNumber(
        findClosestTimestampIndex(level.timestamps, safeTime),
        0,
        level.totalFrames - 1,
      );
    } else {
      const effectiveIntervalMs =
        level.intervalMs > 0
          ? level.intervalMs
          : durationSec > 0
            ? (durationSec * 1000) / level.totalFrames
            : 1000;

      const rawFrameIndex =
        effectiveIntervalMs > 0
          ? Math.floor((safeTime * 1000) / effectiveIntervalMs)
          : 0;
      frameIndex = clampNumber(rawFrameIndex, 0, level.totalFrames - 1);
    }

    const sheetIndex = Math.floor(frameIndex / level.framesPerSheet);
    const indexInSheet = frameIndex % level.framesPerSheet;
    const row = Math.floor(indexInSheet / level.cols);
    const col = indexInSheet % level.cols;
    const url = buildSheetUrl(baseUrl, level, sheetIndex);

    return {
      frameIndex,
      sheetIndex,
      row,
      col,
      url,
      width: level.width,
      height: level.height,
      cols: level.cols,
      rows: level.rows,
    };
  }

  /**
   * Computes CSS background properties to display a single sprite frame cleanly
   * inside a target box (targetWidth x targetHeight) using "cover" scaling,
   * accurately handling cropped final sprite sheets via naturalWidth/naturalHeight.
   */
  function computeSpriteStyle(frame, targetWidth, targetHeight, naturalDims = null) {
    if (!frame || !frame.url || targetWidth <= 0 || targetHeight <= 0) {
      return null;
    }

    const scale = Math.max(
      targetWidth / frame.width,
      targetHeight / frame.height,
    );

    const renderedFrameW = frame.width * scale;
    const renderedFrameH = frame.height * scale;

    const sheetPixelW =
      naturalDims && naturalDims.naturalWidth > 0
        ? naturalDims.naturalWidth
        : frame.cols * frame.width;
    const sheetPixelH =
      naturalDims && naturalDims.naturalHeight > 0
        ? naturalDims.naturalHeight
        : frame.rows * frame.height;

    const bgWidth = sheetPixelW * scale;
    const bgHeight = sheetPixelH * scale;

    const cropOffsetX = (renderedFrameW - targetWidth) / 2;
    const cropOffsetY = (renderedFrameH - targetHeight) / 2;

    const posX = -(frame.col * renderedFrameW + cropOffsetX);
    const posY = -(frame.row * renderedFrameH + cropOffsetY);

    return {
      backgroundImage: `url("${frame.url}")`,
      backgroundSize: `${bgWidth.toFixed(2)}px ${bgHeight.toFixed(2)}px`,
      backgroundPosition: `${posX.toFixed(2)}px ${posY.toFixed(2)}px`,
    };
  }

  /**
   * Computes evenly spaced filmstrip tile timestamps for the given track dimensions.
   * Supports an optional zoomed window [rangeStartSec, rangeEndSec]; defaults to [0, durationSec].
   */
  function computeFilmstripSamples(
    trackWidth,
    trackHeight,
    durationSec,
    aspectRatio = 16 / 9,
    rangeStartSec = 0,
    rangeEndSec = durationSec,
  ) {
    const startSec = Number.isFinite(rangeStartSec)
      ? Math.max(rangeStartSec, 0)
      : 0;
    const endSec = Number.isFinite(rangeEndSec)
      ? Math.min(rangeEndSec, durationSec)
      : durationSec;
    const spanSec = endSec - startSec;

    if (
      !Number.isFinite(trackWidth) ||
      trackWidth <= 0 ||
      !Number.isFinite(trackHeight) ||
      trackHeight <= 0 ||
      !Number.isFinite(durationSec) ||
      durationSec <= 0 ||
      !Number.isFinite(spanSec) ||
      spanSec <= 0
    ) {
      return { tileCount: 0, tileWidth: 0, times: [] };
    }

    const idealTileWidth = Math.max(trackHeight * aspectRatio, 48);
    const rawCount = Math.round(trackWidth / idealTileWidth);
    const tileCount = clampNumber(
      rawCount,
      MIN_FILMSTRIP_TILES,
      MAX_FILMSTRIP_TILES,
    );
    const tileWidth = trackWidth / tileCount;
    const times = [];

    for (let i = 0; i < tileCount; i++) {
      // Sample midpoint of each tile's time range within [startSec, endSec]
      const ratio = (i + 0.5) / tileCount;
      times.push(startSec + ratio * spanSec);
    }

    return { tileCount, tileWidth, times };
  }

  /**
   * Lightweight LRU-capped sprite sheet image preloader & cache with generation tokens.
   */
  function createSheetCache({
    maxEntries = DEFAULT_CACHE_MAX_ENTRIES,
    ImageCtor = typeof Image !== "undefined" ? Image : null,
  } = {}) {
    const entries = new Map();
    let generation = 0;

    function pruneIfNeeded() {
      while (entries.size > maxEntries) {
        const oldestKey = entries.keys().next().value;
        entries.delete(oldestKey);
      }
    }

    function invalidate() {
      generation += 1;
      entries.clear();
      return generation;
    }

    function getGeneration() {
      return generation;
    }

    function get(url) {
      const entry = entries.get(url);
      if (!entry) return null;
      // Refresh LRU order
      entries.delete(url);
      entries.set(url, entry);
      return entry;
    }

    function load(url, token = generation) {
      if (!url || !ImageCtor) {
        return Promise.resolve(null);
      }
      if (token !== generation) {
        return Promise.resolve(null);
      }

      const existing = get(url);
      if (existing) {
        if (existing.status === "loaded") {
          return Promise.resolve(existing);
        }
        if (existing.status === "loading" && existing.promise) {
          return existing.promise;
        }
        if (existing.status === "error") {
          return Promise.resolve(null);
        }
      }

      const entry = {
        url,
        status: "loading",
        naturalWidth: 0,
        naturalHeight: 0,
        promise: null,
      };

      entry.promise = new Promise((resolve) => {
        const img = new ImageCtor();
        img.decoding = "async";

        img.onload = () => {
          if (token !== generation) {
            resolve(null);
            return;
          }
          entry.status = "loaded";
          entry.naturalWidth = img.naturalWidth || img.width || 0;
          entry.naturalHeight = img.naturalHeight || img.height || 0;
          entry.promise = null;
          resolve(entry);
        };

        img.onerror = () => {
          if (token !== generation) {
            resolve(null);
            return;
          }
          entry.status = "error";
          entry.promise = null;
          resolve(null);
        };

        img.src = url;
      });

      entries.set(url, entry);
      pruneIfNeeded();
      return entry.promise;
    }

    function preloadUrls(urls, token = generation) {
      if (!Array.isArray(urls) || urls.length === 0) {
        return Promise.resolve([]);
      }
      const unique = Array.from(new Set(urls.filter(Boolean)));
      return Promise.all(unique.map((url) => load(url, token)));
    }

    function prefetchAround(baseUrl, level, sheetIndex, token = generation) {
      if (!baseUrl || !level) return;
      const neighbors = [sheetIndex - 1, sheetIndex + 1].filter(
        (idx) => idx >= 0 && idx < level.totalSheets,
      );
      neighbors.forEach((idx) => {
        const url = buildSheetUrl(baseUrl, level, idx);
        if (url && !entries.has(url)) {
          void load(url, token);
        }
      });
    }

    return {
      get,
      load,
      preloadUrls,
      prefetchAround,
      invalidate,
      getGeneration,
      size: () => entries.size,
    };
  }

  const api = {
    DEFAULT_FILMSTRIP_HEIGHT,
    parseStoryboardSpec,
    parseBilibiliVideoshot,
    buildSheetUrl,
    pickFilmstripLevel,
    pickPreviewLevel,
    getFrameDescriptor,
    computeSpriteStyle,
    computeFilmstripSamples,
    createSheetCache,
  };

  globalThis.LoopieStoryboard = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
