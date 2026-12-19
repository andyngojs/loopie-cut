(() => {
  const MIN_VIEW_SPAN_SEC = 10;
  const DEFAULT_ZOOM_STEP = 1.6;
  const DEFAULT_FIT_PADDING_RATIO = 0.15;

  function clampNumber(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  /**
   * Computes the maximum zoom level for a video so the narrowest viewport
   * spans at least MIN_VIEW_SPAN_SEC seconds.
   */
  function getMaxZoom(durationSec, minViewSpanSec = MIN_VIEW_SPAN_SEC) {
    if (!Number.isFinite(durationSec) || durationSec <= minViewSpanSec) {
      return 1;
    }
    return durationSec / minViewSpanSec;
  }

  /**
   * Formats zoom factor into a compact label (e.g. "1x", "1.6x", "12x").
   */
  function formatZoomLabel(zoomLevel) {
    if (!Number.isFinite(zoomLevel) || zoomLevel <= 1.02) {
      return "1x";
    }
    if (zoomLevel >= 10) {
      return `${Math.round(zoomLevel)}x`;
    }
    const rounded = Math.round(zoomLevel * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}x` : `${rounded.toFixed(1)}x`;
  }

  /**
   * Normalizes a viewport range so it stays strictly within [0, duration].
   */
  function normalizeViewRange(durationSec, viewStart, viewEnd) {
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: 0 };
    }

    const minSpan = Math.min(MIN_VIEW_SPAN_SEC, durationSec);
    const rawSpan =
      Number.isFinite(viewEnd - viewStart) && viewEnd > viewStart
        ? viewEnd - viewStart
        : durationSec;
    const span = clampNumber(rawSpan, minSpan, durationSec);

    const maxStart = Math.max(durationSec - span, 0);
    const safeStart = clampNumber(
      Number.isFinite(viewStart) ? viewStart : 0,
      0,
      maxStart,
    );
    const safeEnd = Math.min(safeStart + span, durationSec);
    const zoomLevel = span > 0 ? durationSec / span : 1;

    return {
      zoomLevel: zoomLevel < 1.001 ? 1 : zoomLevel,
      viewStart: zoomLevel < 1.001 ? 0 : safeStart,
      viewEnd: zoomLevel < 1.001 ? durationSec : safeEnd,
    };
  }

  /**
   * Zooms to `targetZoom` while keeping `anchorTime` pinned at its current
   * relative horizontal position inside the viewport.
   */
  function computeZoomedRange({
    duration,
    viewStart = 0,
    viewEnd = duration,
    targetZoom = 1,
    anchorTime = null,
  }) {
    if (!Number.isFinite(duration) || duration <= 0) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: 0 };
    }

    const maxZoom = getMaxZoom(duration);
    const clampedZoom = clampNumber(
      Number.isFinite(targetZoom) ? targetZoom : 1,
      1,
      maxZoom,
    );

    if (clampedZoom <= 1.001) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: duration };
    }

    const current = normalizeViewRange(duration, viewStart, viewEnd);
    const currentSpan = current.viewEnd - current.viewStart;
    const nextSpan = duration / clampedZoom;

    const safeAnchor = Number.isFinite(anchorTime)
      ? clampNumber(anchorTime, 0, duration)
      : current.viewStart + currentSpan / 2;

    // Preserve anchor's relative screen position when anchor is inside current view;
    // otherwise center the new viewport on anchorTime.
    const isAnchorInView =
      safeAnchor >= current.viewStart && safeAnchor <= current.viewEnd;
    const anchorRatio =
      isAnchorInView && currentSpan > 0
        ? (safeAnchor - current.viewStart) / currentSpan
        : 0.5;

    const nextStart = safeAnchor - anchorRatio * nextSpan;
    return normalizeViewRange(duration, nextStart, nextStart + nextSpan);
  }

  /**
   * Pans the zoomed viewport by `deltaSec` seconds without changing zoom level.
   */
  function panRange({ duration, viewStart, viewEnd, deltaSec }) {
    if (!Number.isFinite(duration) || duration <= 0) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: 0 };
    }

    const current = normalizeViewRange(duration, viewStart, viewEnd);
    const span = current.viewEnd - current.viewStart;
    const safeDelta = Number.isFinite(deltaSec) ? deltaSec : 0;

    return normalizeViewRange(
      duration,
      current.viewStart + safeDelta,
      current.viewStart + safeDelta + span,
    );
  }

  /**
   * Computes a viewport that frames [startTime, endTime] with symmetric padding.
   */
  function fitSelectionRange({
    duration,
    startTime,
    endTime,
    paddingRatio = DEFAULT_FIT_PADDING_RATIO,
  }) {
    if (!Number.isFinite(duration) || duration <= 0) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: 0 };
    }

    const safeStart = clampNumber(
      Number.isFinite(startTime) ? startTime : 0,
      0,
      duration,
    );
    const safeEnd = clampNumber(
      Number.isFinite(endTime) ? endTime : duration,
      safeStart,
      duration,
    );
    const selectionSpan = safeEnd - safeStart;

    if (selectionSpan <= 0 || selectionSpan >= duration * 0.95) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: duration };
    }

    const minSpan = Math.min(MIN_VIEW_SPAN_SEC, duration);
    const paddedSpan = Math.max(selectionSpan * (1 + paddingRatio * 2), minSpan);

    if (paddedSpan >= duration) {
      return { zoomLevel: 1, viewStart: 0, viewEnd: duration };
    }

    const center = (safeStart + safeEnd) / 2;
    return normalizeViewRange(
      duration,
      center - paddedSpan / 2,
      center + paddedSpan / 2,
    );
  }

  /**
   * Converts a timestamp (seconds) to its percentage position inside [viewStart, viewEnd].
   * May be < 0 or > 100 when outside the current viewport.
   */
  function timeToViewPercent(timeSec, viewStart, viewEnd) {
    const span = viewEnd - viewStart;
    if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(timeSec)) {
      return 0;
    }
    return ((timeSec - viewStart) / span) * 100;
  }

  /**
   * Converts a normalized horizontal track ratio [0, 1] to a timestamp inside [viewStart, viewEnd].
   */
  function viewRatioToTime(ratio, viewStart, viewEnd) {
    const span = viewEnd - viewStart;
    if (!Number.isFinite(span) || span <= 0) return 0;
    const clampedRatio = clampNumber(Number.isFinite(ratio) ? ratio : 0, 0, 1);
    return viewStart + clampedRatio * span;
  }

  const api = {
    MIN_VIEW_SPAN_SEC,
    DEFAULT_ZOOM_STEP,
    DEFAULT_FIT_PADDING_RATIO,
    getMaxZoom,
    formatZoomLabel,
    normalizeViewRange,
    computeZoomedRange,
    panRange,
    fitSelectionRange,
    timeToViewPercent,
    viewRatioToTime,
  };

  globalThis.LoopieTimelineZoom = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
