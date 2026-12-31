const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const pinyinPro = require("../vendor/pinyin-pro.min.js");
const parser = require("../utils/caption-parser.js");
const translatorLib = require("../utils/caption-translator.js");
const audioLib = require("../utils/caption-audio.js");
const { createSampleClock } = require("../offscreen/sample-clock.js");

test("toPinyin converts Chinese text with tone marks and skips non-Chinese", () => {
  assert.equal(parser.hasChineseChars("今天天气真好"), true);
  assert.equal(parser.hasChineseChars("Hello world"), false);
  assert.equal(
    parser.toPinyin("今天天气真好", pinyinPro),
    "jīn tiān tiān qì zhēn hǎo",
  );
  assert.equal(parser.toPinyin("Hello world", pinyinPro), "");
});

test("parseYouTubeJson3 parses cues and resolves overlaps", () => {
  const json3 = {
    events: [
      { tStartMs: 1000, dDurationMs: 4000, segs: [{ utf8: "你好" }, { utf8: "世界" }] },
      { tStartMs: 3500, dDurationMs: 2000, segs: [{ utf8: "欢迎来到\n这里" }] },
      { tStartMs: 6000, dDurationMs: 1000, segs: [{ utf8: "   " }] },
    ],
  };

  const cues = parser.parseYouTubeJson3(json3);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { start: 1, end: 3.5, text: "你好世界" });
  assert.deepEqual(cues[1], { start: 3.5, end: 5.5, text: "欢迎来到 这里" });
});

test("parseBilibiliBcc parses Bilibili subtitle body cleanly", () => {
  const bcc = {
    body: [
      { from: 2.5, to: 5.0, content: "大家好" },
      { from: 5.2, to: 8.1, content: "今天讲一个故事" },
      { from: 9.0, to: 8.0, content: "invalid" },
    ],
  };

  const cues = parser.parseBilibiliBcc(bcc);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { start: 2.5, end: 5.0, text: "大家好" });
  assert.deepEqual(cues[1], { start: 5.2, end: 8.1, text: "今天讲一个故事" });
});

test("pickChineseTrack prioritizes manual Simplified Chinese over ASR", () => {
  const tracks = [
    { languageCode: "en", baseUrl: "https://example.com/en" },
    { languageCode: "ai-zh", subtitle_url: "//example.com/ai-zh" },
    { languageCode: "zh-Hant", baseUrl: "https://example.com/zh-hant" },
    { languageCode: "zh-Hans", baseUrl: "https://example.com/zh-hans" },
  ];

  const picked = parser.pickChineseTrack(tracks);
  assert.equal(picked.languageCode, "zh-Hans");
});

test("findActiveCue binary search and upsertAsrCue work accurately", () => {
  let cues = [
    { start: 1, end: 3, text: "第一句" },
    { start: 5, end: 8, text: "第二句" },
  ];

  assert.equal(parser.findActiveCue(cues, 0.5).cue, null);
  assert.equal(parser.findActiveCue(cues, 2.0).cue.text, "第一句");
  assert.equal(parser.findActiveCue(cues, 4.0).cue, null);
  assert.equal(parser.findActiveCue(cues, 6.5).index, 1);

  cues = parser.upsertAsrCue(cues, { start: 3.2, end: 4.8, text: "新识别" });
  assert.equal(cues.length, 3);
  assert.equal(cues[1].text, "新识别");
});

test("getEffectiveCaptionVisibility follows exact vi, en, and zh rules", () => {
  // vi: Chinese + Pinyin + English (always ON) + toggleable Vietnamese
  assert.deepEqual(
    translatorLib.getEffectiveCaptionVisibility("vi", {
      showEnglish: false,
      showVietnamese: false,
    }),
    { showChinese: true, showPinyin: true, showEnglish: true, showVietnamese: false },
  );
  assert.deepEqual(
    translatorLib.getEffectiveCaptionVisibility("vi", {
      showEnglish: false,
      showVietnamese: true,
    }),
    { showChinese: true, showPinyin: true, showEnglish: true, showVietnamese: true },
  );

  // en: Chinese + Pinyin + toggleable English & Vietnamese
  assert.deepEqual(
    translatorLib.getEffectiveCaptionVisibility("en", {
      showEnglish: true,
      showVietnamese: false,
    }),
    { showChinese: true, showPinyin: true, showEnglish: true, showVietnamese: false },
  );
  assert.deepEqual(
    translatorLib.getEffectiveCaptionVisibility("en", {
      showEnglish: false,
      showVietnamese: true,
    }),
    { showChinese: true, showPinyin: true, showEnglish: false, showVietnamese: true },
  );

  // zh: Chinese + Pinyin + toggleable English & Vietnamese
  assert.deepEqual(
    translatorLib.getEffectiveCaptionVisibility("zh", {
      showEnglish: false,
      showVietnamese: false,
    }),
    { showChinese: true, showPinyin: true, showEnglish: false, showVietnamese: false },
  );
});

test("createTranslator uses native Translator first, falls back to Google Translate, and caches results", async () => {
  let fallbackCalls = 0;

  // Case 1: Native unavailable -> fallback used + cached on repeat
  const tFallback = translatorLib.createTranslator({
    chromeTranslatorApi: null,
    fallbackTranslate: async (text, target) => {
      fallbackCalls += 1;
      return `${target}:${text}`;
    },
  });

  const [r1, r2] = await Promise.all([
    tFallback.translate("你好", "en"),
    tFallback.translate("你好", "en"),
  ]);
  assert.equal(r1, "en:你好");
  assert.equal(r2, "en:你好");
  assert.equal(fallbackCalls, 1); // deduplicated

  const r3 = await tFallback.translate("你好", "en");
  assert.equal(r3, "en:你好");
  assert.equal(fallbackCalls, 1); // served from LRU cache

  // Case 2: Chrome built-in Translator available -> native used, fallback untouched
  let nativeCalls = 0;
  let fallbackCalled = false;
  const tNative = translatorLib.createTranslator({
    chromeTranslatorApi: {
      availability: async () => "available",
      create: async () => ({
        translate: async (text) => {
          nativeCalls += 1;
          return `native:${text}`;
        },
      }),
    },
    fallbackTranslate: async () => {
      fallbackCalled = true;
      return "should-not-run";
    },
  });

  const res = await tNative.translate("谢谢", "vi");
  assert.equal(res, "native:谢谢");
  assert.equal(nativeCalls, 1);
  assert.equal(fallbackCalled, false);
});

test("downsampleBuffer and encodePcm16 convert PCM audio accurately", () => {
  const input = new Float32Array(48000).fill(0.5);
  const down = audioLib.downsampleBuffer(input, 48000, 16000);
  assert.equal(down.length, 16000);
  assert.ok(Math.abs(down[0] - 0.5) < 0.001);

  const bytes = Buffer.from(
    audioLib.encodePcm16(new Float32Array([0, 1, -1, 2])),
    "base64",
  );
  assert.deepEqual(
    [0, 2, 4, 6].map((offset) => bytes.readInt16LE(offset)),
    [0, 32767, -32767, 32767],
  );
});

test("createCoverage remembers heard ranges without covering the next block", () => {
  const coverage = audioLib.createCoverage();
  coverage.add(10, 10.25);
  assert.equal(coverage.has(10), true);
  assert.equal(coverage.has(10.25), false);

  coverage.add(10.25, 12);
  assert.equal(coverage.has(11), true);
  assert.equal(coverage.has(12.5), false);

  coverage.add(20, 21);
  assert.equal(coverage.has(15), false);
  coverage.add(11.9, 20.1);
  assert.equal(coverage.has(15), true);
});

test("upsertAsrCue replaces repeated speech but keeps close neighbours", () => {
  let cues = parser.upsertAsrCue([], { start: 1, end: 1.5, text: "好" });
  cues = parser.upsertAsrCue(cues, { start: 1.6, end: 2.1, text: "是的" });
  assert.deepEqual(cues.map((c) => c.text), ["好", "是的"]);

  cues = parser.upsertAsrCue(cues, { start: 1.55, end: 2.2, text: "是的呀" });
  assert.deepEqual(cues.map((c) => c.text), ["好", "是的呀"]);
});

test("createSampleClock maps audio samples to video time across gaps and speeds", () => {
  const clock = createSampleClock();
  clock.add(16000, 5, 6); // 1x
  clock.add(16000, 8, 10); // Resumed later, at 2x
  assert.equal(clock.toTime(0), 5);
  assert.equal(clock.toTime(8000), 5.5);
  assert.equal(clock.toTime(16000), 8);
  assert.equal(clock.toTime(24000), 9);
  assert.equal(clock.toTime(32000), 10);

  clock.forgetBefore(16000);
  clock.add(16000, 1, 2);
  assert.equal(clock.toTime(24000), 9);
  assert.equal(clock.toTime(40000), 1.5);
});

test("manifest and offscreen files needed for offline speech recognition are in place", () => {
  const rootDir = path.resolve(__dirname, "..");
  const read = (rel) => fs.readFileSync(path.join(rootDir, rel), "utf8");
  const manifest = JSON.parse(read("manifest.json"));

  assert.ok(manifest.permissions.includes("offscreen"));
  assert.ok(manifest.permissions.includes("unlimitedStorage"));
  assert.equal(manifest.background?.service_worker, "background.js");
  assert.ok(
    manifest.content_security_policy?.extension_pages?.includes("wasm-unsafe-eval"),
  );

  for (const { js } of manifest.content_scripts) {
    assert.equal(new Set(js).size, js.length, "A content script is listed twice");
  }

  const offscreenScripts = fs
    .readdirSync(path.join(rootDir, "offscreen"))
    .filter((name) => name.endsWith(".js"));
  const buildScript = read("scripts/build.mjs");
  for (const name of offscreenScripts) {
    assert.ok(buildScript.includes(`"offscreen/${name}"`), `Not built: ${name}`);
  }

  for (const rel of [
    "offscreen/asr.html",
    "vendor/pinyin-pro.min.js",
    "vendor/sherpa-onnx/sherpa-onnx-wasm-main-vad-asr.js",
    "vendor/sherpa-onnx/sherpa-onnx-wasm-main-vad-asr.wasm",
    "vendor/sherpa-onnx/sherpa-onnx-asr.js",
    "vendor/sherpa-onnx/sherpa-onnx-vad.js",
    "vendor/sherpa-onnx/silero_vad.onnx",
    "vendor/sherpa-onnx/tokens.txt",
  ]) {
    assert.ok(fs.existsSync(path.join(rootDir, rel)), `Missing asset: ${rel}`);
  }
});
