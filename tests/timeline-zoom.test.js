const test = require("node:test");
const assert = require("node:assert/strict");

const zoom = require("../utils/timeline-zoom.js");

test("getMaxZoom returns 1 for short videos and scales dynamically for long videos", () => {
  assert.equal(zoom.getMaxZoom(0), 1);
  assert.equal(zoom.getMaxZoom(8), 1);
  assert.equal(zoom.getMaxZoom(10), 1);
  assert.equal(zoom.getMaxZoom(600), 60); // 10 min -> 60x (10s window)
  assert.equal(zoom.getMaxZoom(10800), 1080); // 3 hours -> 1080x (10s window)
});

test("formatZoomLabel formats zoom factors cleanly", () => {
  assert.equal(zoom.formatZoomLabel(1), "1x");
  assert.equal(zoom.formatZoomLabel(1.01), "1x");
  assert.equal(zoom.formatZoomLabel(1.6), "1.6x");
  assert.equal(zoom.formatZoomLabel(4), "4x");
  assert.equal(zoom.formatZoomLabel(12.4), "12x");
});

test("computeZoomedRange preserves anchor position inside the viewport", () => {
  const duration = 3600; // 1 hour
  // Zoom 4x anchored at 900s (25% of full track)
  const next = zoom.computeZoomedRange({
    duration,
    viewStart: 0,
    viewEnd: duration,
    targetZoom: 4,
    anchorTime: 900,
  });

  assert.equal(next.zoomLevel, 4);
  assert.equal(next.viewEnd - next.viewStart, 900);
  // 900s must still sit at 25% of the zoomed viewport
  const pctAfter = zoom.timeToViewPercent(900, next.viewStart, next.viewEnd);
  assert.ok(Math.abs(pctAfter - 25) < 0.001);
});

test("computeZoomedRange clamps to [0, duration] and resets cleanly to 1x", () => {
  const duration = 600;
  // Zooming out from [0, 60] anchored near right edge (50s) tries to push viewStart < 0 -> clamped to 0
  const clampedStart = zoom.computeZoomedRange({
    duration,
    viewStart: 0,
    viewEnd: 60,
    targetZoom: 2,
    anchorTime: 50,
  });
  assert.equal(clampedStart.viewStart, 0);
  assert.equal(clampedStart.viewEnd, 300);

  // Zooming out from [540, 600] anchored near left edge (550s) tries to push viewEnd > 600 -> clamped to 600
  const clampedEnd = zoom.computeZoomedRange({
    duration,
    viewStart: 540,
    viewEnd: 600,
    targetZoom: 2,
    anchorTime: 550,
  });
  assert.equal(clampedEnd.viewStart, 300);
  assert.equal(clampedEnd.viewEnd, 600);

  const backToOne = zoom.computeZoomedRange({
    duration,
    viewStart: clampedStart.viewStart,
    viewEnd: clampedStart.viewEnd,
    targetZoom: 0.5,
    anchorTime: 30,
  });
  assert.deepEqual(backToOne, { zoomLevel: 1, viewStart: 0, viewEnd: 600 });
});

test("panRange shifts viewport without changing zoom level and clamps at edges", () => {
  const duration = 1200;
  const panned = zoom.panRange({
    duration,
    viewStart: 200,
    viewEnd: 400,
    deltaSec: 150,
  });
  assert.equal(panned.viewStart, 350);
  assert.equal(panned.viewEnd, 550);
  assert.equal(panned.zoomLevel, 6);

  const clampedRight = zoom.panRange({
    duration,
    viewStart: 900,
    viewEnd: 1100,
    deltaSec: 500,
  });
  assert.equal(clampedRight.viewStart, 1000);
  assert.equal(clampedRight.viewEnd, 1200);

  const clampedLeft = zoom.panRange({
    duration,
    viewStart: 50,
    viewEnd: 250,
    deltaSec: -300,
  });
  assert.equal(clampedLeft.viewStart, 0);
  assert.equal(clampedLeft.viewEnd, 200);
});

test("fitSelectionRange frames selection with padding and respects min span", () => {
  const duration = 3600;
  const fitted = zoom.fitSelectionRange({
    duration,
    startTime: 1000,
    endTime: 1100,
    paddingRatio: 0.15,
  });
  // 100s * 1.3 = 130s centered on 1050s -> [985, 1115]
  assert.ok(Math.abs(fitted.viewStart - 985) < 0.001);
  assert.ok(Math.abs(fitted.viewEnd - 1115) < 0.001);

  // Tiny 2s selection respects MIN_VIEW_SPAN_SEC (10s)
  const tiny = zoom.fitSelectionRange({
    duration,
    startTime: 500,
    endTime: 502,
  });
  assert.ok(Math.abs(tiny.viewEnd - tiny.viewStart - 10) < 0.001);

  // Full range returns 1x
  const full = zoom.fitSelectionRange({
    duration,
    startTime: 0,
    endTime: duration,
  });
  assert.deepEqual(full, { zoomLevel: 1, viewStart: 0, viewEnd: duration });
});

test("timeToViewPercent and viewRatioToTime convert accurately", () => {
  assert.equal(zoom.timeToViewPercent(150, 100, 200), 50);
  assert.equal(zoom.timeToViewPercent(50, 100, 200), -50);
  assert.equal(zoom.timeToViewPercent(250, 100, 200), 150);

  assert.equal(zoom.viewRatioToTime(0, 100, 200), 100);
  assert.equal(zoom.viewRatioToTime(0.5, 100, 200), 150);
  assert.equal(zoom.viewRatioToTime(1, 100, 200), 200);
  assert.equal(zoom.viewRatioToTime(2, 100, 200), 200);
});
