const test = require("node:test");
const assert = require("node:assert/strict");

const base = require("../platforms/base.js");
const youtube = require("../platforms/youtube.js");
const bilibili = require("../platforms/bilibili.js");
const registry = require("../platforms/registry.js");

test("registry resolves YouTube and Bilibili hostnames accurately", () => {
  assert.equal(registry.resolvePlatform("www.youtube.com")?.id, "youtube");
  assert.equal(registry.resolvePlatform("m.youtube.com")?.id, "youtube");
  assert.equal(registry.resolvePlatform("www.bilibili.com")?.id, "bilibili");
  assert.equal(registry.resolvePlatform("m.bilibili.com")?.id, "bilibili");
  assert.equal(registry.resolvePlatform("www.bilibili.tv")?.id, "bilibili");
  assert.equal(registry.resolvePlatform("example.com"), null);
});

test("YouTube adapter detects watch pages and extracts videoId", () => {
  assert.equal(
    youtube.isWatchPage({ pathname: "/watch", search: "?v=MMKgKq4v8Ws" }),
    true,
  );
  assert.equal(
    youtube.getVideoId({ pathname: "/watch", search: "?v=MMKgKq4v8Ws&t=12s" }),
    "MMKgKq4v8Ws",
  );
  assert.equal(youtube.isWatchPage({ pathname: "/", search: "" }), false);
  assert.equal(youtube.getVideoId({ pathname: "/", search: "" }), null);
});

test("Bilibili adapter supports /video/BV, /en/video/BV, multi-part ?p=, /bangumi/play, and bilibili.tv", () => {
  const enUrl = new URL(
    "https://www.bilibili.com/en/video/BV1Gam2z9Eua/?trackid=web_pegasus_0&spm_id_from=333.1007",
  );
  assert.equal(bilibili.isWatchPage(enUrl), true);
  assert.equal(bilibili.getVideoId(enUrl), "BV1Gam2z9Eua");
  assert.equal(bilibili.getBvid(enUrl), "BV1Gam2z9Eua");

  const cnMultiPart = new URL("https://www.bilibili.com/video/BV1xx411c7m9/?p=3");
  assert.equal(bilibili.isWatchPage(cnMultiPart), true);
  assert.equal(bilibili.getVideoId(cnMultiPart), "BV1xx411c7m9_p3");
  assert.equal(bilibili.getBvid(cnMultiPart), "BV1xx411c7m9");

  const bangumi = new URL("https://www.bilibili.com/bangumi/play/ep123456");
  assert.equal(bilibili.isWatchPage(bangumi), true);
  assert.equal(bilibili.getVideoId(bangumi), "ep123456");
  assert.equal(bilibili.getBvid(bangumi), null);

  const biliTv = new URL("https://www.bilibili.tv/en/video/4788123456");
  assert.equal(bilibili.isWatchPage(biliTv), true);
  assert.equal(bilibili.getVideoId(biliTv), "4788123456");

  const home = new URL("https://www.bilibili.com/");
  assert.equal(bilibili.isWatchPage(home), false);
  assert.equal(bilibili.getVideoId(home), null);
});

test("base.resolveFirst and base.parseColorLuminance handle fallbacks cleanly", () => {
  const fakeDoc = {
    querySelector(sel) {
      if (sel === ".fallback-player") return { id: "found" };
      return null;
    },
  };

  const found = base.resolveFirst(
    ["#missing-player", ".fallback-player", "video"],
    fakeDoc,
  );
  assert.deepEqual(found, { id: "found" });

  assert.ok(base.parseColorLuminance("rgb(15, 15, 15)") < 0.2);
  assert.ok(base.parseColorLuminance("rgb(255, 255, 255)") > 0.9);
  assert.equal(base.parseColorLuminance("rgba(0, 0, 0, 0)"), null);
});
