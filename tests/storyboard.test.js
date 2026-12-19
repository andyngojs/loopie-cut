const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sb = require("../utils/storyboard.js");

const SAMPLE_SPEC = [
  "https://i.ytimg.com/sb/MMKgKq4v8Ws/storyboard3_L$L/$N.jpg?sqp=-oaymwENSDfyq4qpAwVwAcABBqLzl_8DBgi51snYBg==",
  "48#27#100#10#10#0#default#rs$AOn4CLAAA000",
  "80#45#183#10#10#2000#M$M#rs$AOn4CLBBB111",
  "160#90#183#5#5#2000#M$M#rs$AOn4CLCCC222",
  "320#180#183#3#3#2000#M$M#rs$AOn4CLCCgVVWPHgIk4oceHRlQwF-Ij43Xg",
].join("|");

test("parseStoryboardSpec parses all levels and computes sheet counts & fallback interval", () => {
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);
  assert.ok(parsed);
  assert.equal(parsed.levels.length, 4);

  const [l0, l1, l2, l3] = parsed.levels;
  assert.equal(l0.levelIndex, 0);
  assert.equal(l0.width, 48);
  assert.equal(l0.height, 27);
  assert.equal(l0.totalSheets, 1);
  assert.equal(l0.intervalMs, 3660); // 366s / 100 frames

  assert.equal(l1.levelIndex, 1);
  assert.equal(l1.framesPerSheet, 100);
  assert.equal(l1.totalSheets, 2);
  assert.equal(l1.intervalMs, 2000);

  assert.equal(l2.levelIndex, 2);
  assert.equal(l2.framesPerSheet, 25);
  assert.equal(l2.totalSheets, 8);

  assert.equal(l3.levelIndex, 3);
  assert.equal(l3.framesPerSheet, 9);
  assert.equal(l3.totalSheets, 21);
});

test("parseStoryboardSpec returns null on invalid or empty input", () => {
  assert.equal(sb.parseStoryboardSpec(null), null);
  assert.equal(sb.parseStoryboardSpec(""), null);
  assert.equal(sb.parseStoryboardSpec("not-a-url|160#90#10#5#5#1000#M$M#rs$x"), null);
  assert.equal(sb.parseStoryboardSpec("https://i.ytimg.com/sb/x|bad#fields"), null);
});

test("buildSheetUrl matches real YouTube storyboard3_L3/M3.jpg?sqp=...&sigh=rs%24... format", () => {
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);
  const l3 = parsed.levels[3];
  const url = sb.buildSheetUrl(parsed.baseUrl, l3, 3);

  assert.equal(
    url,
    "https://i.ytimg.com/sb/MMKgKq4v8Ws/storyboard3_L3/M3.jpg?sqp=-oaymwENSDfyq4qpAwVwAcABBqLzl_8DBgi51snYBg==&sigh=rs%24AOn4CLCCgVVWPHgIk4oceHRlQwF-Ij43Xg",
  );

  const l0Url = sb.buildSheetUrl(parsed.baseUrl, parsed.levels[0], 0);
  assert.ok(l0Url.includes("/storyboard3_L0/default.jpg?"));
  assert.ok(l0Url.endsWith("&sigh=rs%24AOn4CLAAA000"));
});

test("pickFilmstripLevel and pickPreviewLevel choose optimal tiers", () => {
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);

  const filmstrip = sb.pickFilmstripLevel(parsed.levels, 48);
  assert.equal(filmstrip.levelIndex, 1); // 80x45, only 2 sheets vs 8 sheets for L2

  const preview = sb.pickPreviewLevel(parsed.levels);
  assert.equal(preview.levelIndex, 2); // 160x90 crisp hover preview
});

test("getFrameDescriptor maps timestamps to accurate sheet, row, and col", () => {
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);
  const l2 = parsed.levels[2]; // 5x5 = 25 frames/sheet, 2000ms interval

  // t = 0s -> frame 0 -> sheet 0, row 0, col 0
  const f0 = sb.getFrameDescriptor(parsed.baseUrl, l2, 0, 366);
  assert.equal(f0.frameIndex, 0);
  assert.equal(f0.sheetIndex, 0);
  assert.equal(f0.row, 0);
  assert.equal(f0.col, 0);

  // t = 54s -> frame 27 -> sheet 1 (25..49), indexInSheet 2 -> row 0, col 2
  const f27 = sb.getFrameDescriptor(parsed.baseUrl, l2, 54, 366);
  assert.equal(f27.frameIndex, 27);
  assert.equal(f27.sheetIndex, 1);
  assert.equal(f27.row, 0);
  assert.equal(f27.col, 2);
  assert.ok(f27.url.includes("/storyboard3_L2/M1.jpg?"));

  // t = 9999s (beyond end) -> clamped to last frame 182
  const fEnd = sb.getFrameDescriptor(parsed.baseUrl, l2, 9999, 366);
  assert.equal(fEnd.frameIndex, 182);
  assert.equal(fEnd.sheetIndex, 7);
  assert.equal(fEnd.row, 1);
  assert.equal(fEnd.col, 2);
});

test("computeSpriteStyle handles full sheets and cropped final sheets accurately", () => {
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);
  const l2 = parsed.levels[2]; // 160x90, 5x5
  const frame = sb.getFrameDescriptor(parsed.baseUrl, l2, 54, 366); // row 0, col 2

  // Exact 160x90 target on full 800x450 sheet -> scale = 1
  const fullStyle = sb.computeSpriteStyle(frame, 160, 90, {
    naturalWidth: 800,
    naturalHeight: 450,
  });
  assert.equal(fullStyle.backgroundSize, "800.00px 450.00px");
  assert.equal(fullStyle.backgroundPosition, "-320.00px 0.00px");

  // Cropped final sheet (only 2 rows tall = 180px) rendered at 160x90
  const croppedFrame = sb.getFrameDescriptor(parsed.baseUrl, l2, 365, 366); // row 1, col 2
  const croppedStyle = sb.computeSpriteStyle(croppedFrame, 160, 90, {
    naturalWidth: 800,
    naturalHeight: 180,
  });
  assert.equal(croppedStyle.backgroundSize, "800.00px 180.00px");
  assert.equal(croppedStyle.backgroundPosition, "-320.00px -90.00px");
});

test("computeFilmstripSamples scales tile count cleanly across track widths", () => {
  const narrow = sb.computeFilmstripSamples(320, 48, 200, 16 / 9);
  assert.equal(narrow.tileCount, 4);
  assert.equal(narrow.times.length, 4);

  const standard = sb.computeFilmstripSamples(850, 48, 200, 16 / 9);
  assert.equal(standard.tileCount, 10);
  assert.equal(standard.times[0], 10); // midpoint of first 20s slice
  assert.equal(standard.times[9], 190);

  // Zoomed viewport [100, 150] on a 200s video samples strictly within [100, 150]
  const zoomed = sb.computeFilmstripSamples(850, 48, 200, 16 / 9, 100, 150);
  assert.equal(zoomed.tileCount, 10);
  assert.equal(zoomed.times[0], 102.5);
  assert.equal(zoomed.times[9], 147.5);
});

test("createSheetCache deduplicates, caches, invalidates on video switch, and prefetches neighbors", async () => {
  const requestedUrls = [];

  class FakeImage {
    set src(url) {
      requestedUrls.push(url);
      this._src = url;
      queueMicrotask(() => {
        this.naturalWidth = 800;
        this.naturalHeight = 450;
        this.onload?.();
      });
    }
  }

  const cache = sb.createSheetCache({ maxEntries: 10, ImageCtor: FakeImage });
  const token = cache.getGeneration();

  const url0 = "https://i.ytimg.com/sb/test/storyboard3_L2/M0.jpg";
  const [a, b] = await Promise.all([
    cache.load(url0, token),
    cache.load(url0, token),
  ]);
  assert.equal(requestedUrls.length, 1); // deduplicated
  assert.equal(a.naturalWidth, 800);
  assert.equal(b.status, "loaded");

  // Prefetch neighbors around sheet 1 (should load M2; M0 is already cached)
  const parsed = sb.parseStoryboardSpec(SAMPLE_SPEC, 366);
  const l2 = parsed.levels[2];
  const m0 = sb.buildSheetUrl(parsed.baseUrl, l2, 0);
  await cache.load(m0, token);
  const countBeforePrefetch = requestedUrls.length;
  cache.prefetchAround(parsed.baseUrl, l2, 1, token);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(requestedUrls.length, countBeforePrefetch + 1); // only M2 fetched

  // Invalidate on video change clears cache and rejects stale token
  const nextToken = cache.invalidate();
  assert.equal(cache.size(), 0);
  assert.notEqual(nextToken, token);
  const stale = await cache.load(url0, token);
  assert.equal(stale, null);
});

test("parseBilibiliVideoshot normalizes Bilibili videoshot JSON and maps timestamps", () => {
  const biliData = {
    img_x_len: 10,
    img_y_len: 10,
    img_x_size: 160,
    img_y_size: 90,
    image: [
      "//i0.hdslb.com/bfs/videoshot/12345.jpg",
      "//i0.hdslb.com/bfs/videoshot/12345-1.jpg",
    ],
    index: [0, 5, 12, 20, 35],
  };

  const parsed = sb.parseBilibiliVideoshot(biliData, 40);
  assert.ok(parsed);
  assert.equal(parsed.provider, "bilibili");
  assert.equal(parsed.levels.length, 1);

  const lvl = parsed.levels[0];
  assert.equal(lvl.totalFrames, 5);
  assert.equal(lvl.width, 160);
  assert.equal(lvl.height, 90);
  assert.equal(
    sb.buildSheetUrl(parsed.baseUrl, lvl, 0),
    "https://i0.hdslb.com/bfs/videoshot/12345.jpg",
  );

  // Closest to 13s is index[2] = 12s -> frameIndex 2 -> row 0, col 2
  const frame = sb.getFrameDescriptor(parsed.baseUrl, lvl, 13, 40);
  assert.equal(frame.frameIndex, 2);
  assert.equal(frame.row, 0);
  assert.equal(frame.col, 2);
  assert.equal(frame.url, "https://i0.hdslb.com/bfs/videoshot/12345.jpg");
});

test("manifest.json is valid and all referenced extension assets exist", () => {
  const rootDir = path.resolve(__dirname, "..");
  const manifestPath = path.join(rootDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(Array.isArray(manifest.content_scripts));

  const mainWorldScript = manifest.content_scripts.find(
    (entry) => entry.world === "MAIN",
  );
  assert.ok(mainWorldScript, "MAIN-world storyboard-bridge.js must be declared");
  assert.ok(mainWorldScript.js.includes("storyboard-bridge.js"));

  for (const cs of manifest.content_scripts) {
    for (const file of [...(cs.js || []), ...(cs.css || [])]) {
      const fullPath = path.join(rootDir, file);
      assert.ok(fs.existsSync(fullPath), `Missing manifest asset: ${file}`);
    }
  }
});
