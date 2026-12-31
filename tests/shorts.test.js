const test = require("node:test");
const assert = require("node:assert/strict");

require("../utils/helpers.js");
const youtube = require("../platforms/youtube.js");

const { hasLoopedBack } = globalThis.SegmentLooperUtils;

function withLocation(pathname, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", {
    value: { pathname, search: "" },
    configurable: true,
  });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, "location", original);
    else delete globalThis.location;
  }
}

test("Shorts URLs are detected without being treated as watch pages", () => {
  const short = new URL("https://www.youtube.com/shorts/dy508i7SCqk?feature=share");
  assert.equal(youtube.isShortsPage(short), true);
  assert.equal(youtube.getShortsId(short), "dy508i7SCqk");
  assert.equal(youtube.isWatchPage(short), false);

  for (const path of ["/watch?v=dy508i7SCqk", "/", "/shorts/", "/@name/shorts"]) {
    const url = new URL(path, "https://www.youtube.com");
    assert.equal(youtube.isShortsPage(url), false, path);
  }
});

test("Shorts pages use #shorts-player and never the hidden watch player", () => {
  const shortVideo = { id: "short" };
  const watchVideo = { id: "watch" };
  const elements = {
    "#shorts-player": { querySelector: () => shortVideo },
    "#movie_player": { querySelector: () => watchVideo },
    video: watchVideo,
  };
  const doc = { querySelector: (selector) => elements[selector] || null };

  withLocation("/shorts/dy508i7SCqk", () => {
    assert.equal(youtube.getVideoElement(doc), shortVideo);
    delete elements["#shorts-player"];
    assert.equal(youtube.getVideoElement(doc), null);
  });
  withLocation("/watch", () => {
    assert.equal(youtube.getVideoElement(doc), watchVideo);
  });
});

test("Share item is found by label in any language, then by position", () => {
  const bar = (labels) => [
    { tag: "like-button-view-model", label: labels[0] },
    { tag: "button-view-model", label: labels[1] },
    { tag: "toggle-button-view-model", label: labels[2] },
    { tag: "button-view-model", label: labels[3] },
    { tag: "button-view-model", label: labels[4] },
    { tag: "pivot-button-view-model", label: labels[5] },
  ];
  const vi = bar(["Thích", "Xem 1 bình luận", "Lưu", "Chia sẻ", "Phối lại", ""]);

  assert.equal(youtube.findShareItemIndex(vi, "Chia sẻ"), 3);
  assert.equal(youtube.findShareItemIndex(vi, "something else"), 3);
  assert.equal(youtube.findShareItemIndex(vi, undefined), 3);
  // Comments missing: the label still wins over the position
  assert.equal(youtube.findShareItemIndex([vi[0], vi[3], vi[4]], "Chia sẻ"), 1);
  // Unknown layout: last item
  assert.equal(youtube.findShareItemIndex([{ tag: "x" }, { tag: "y" }], ""), 1);
});

test("hasLoopedBack only reports a wrap from the end to the start", () => {
  assert.equal(hasLoopedBack(29.2, 0.1, 29.4), true);
  assert.equal(hasLoopedBack(10, 10.25, 29.4), false);
  assert.equal(hasLoopedBack(12, 0, 29.4), false);
  assert.equal(hasLoopedBack(29.2, 28.9, 29.4), false);
});

test("every locale has the Shorts strings", () => {
  for (const lang of ["en", "vi", "zh"]) {
    require(`../utils/locales/${lang}.js`);
    const dict = globalThis.LoopieI18nLocales[lang];
    for (const key of ["shortsDownloadBtn", "shortsDownloadTitle", "shortsRightsNote"]) {
      assert.ok(dict[key], `${lang}.${key}`);
    }
  }
});
