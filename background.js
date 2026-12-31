const OFFSCREEN_DOCUMENT_PATH = "offscreen/asr.html";
const MODEL_STATE_KEY = "captionModel";

const MESSAGE_TYPES = {
  TRANSLATE_TEXT: "TRANSLATE_TEXT",
  CAPTION_MODEL_ENSURE: "CAPTION_MODEL_ENSURE", // A video needs the model
  CAPTION_MODEL_DOWNLOAD: "CAPTION_MODEL_DOWNLOAD", // The user pressed Download
  CAPTION_MODEL_DELETE: "CAPTION_MODEL_DELETE",
  CAPTION_MODEL_STATE: "CAPTION_MODEL_STATE",
  OFFSCREEN_MODEL_ENSURE: "OFFSCREEN_MODEL_ENSURE",
  OFFSCREEN_MODEL_DELETE: "OFFSCREEN_MODEL_DELETE",
};

let creatingOffscreenPromise = null;

async function hasOffscreenDocument() {
  if (typeof chrome.runtime.getContexts === "function") {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)],
    });
    return contexts.length > 0;
  }
  return false;
}

async function ensureOffscreenDocument() {
  // Checked first: the page already counts as existing while it is still loading
  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return true;
  }

  if (await hasOffscreenDocument()) {
    return true;
  }

  creatingOffscreenPromise = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: ["WORKERS"],
        justification:
          "Download the on-device speech model and run it in a Web Worker for video captions.",
      });
    } catch (err) {
      // Ignore if already created concurrently
      if (!String(err?.message || "").includes("single offscreen document")) {
        throw err;
      }
    } finally {
      creatingOffscreenPromise = null;
    }
  })();

  await creatingOffscreenPromise;
  return true;
}

async function askOffscreen(type) {
  await ensureOffscreenDocument();
  try {
    return await chrome.runtime.sendMessage({ type });
  } catch {
    // The page may have closed itself for being idle just before the message arrived
    await ensureOffscreenDocument();
    return chrome.runtime.sendMessage({ type });
  }
}

async function getModelState() {
  const saved = await chrome.storage.local.get(MODEL_STATE_KEY);
  return saved[MODEL_STATE_KEY] || { status: "missing", progress: 0 };
}

/** Downloads the speech model unless it is already there. A model the user deleted stays deleted. */
async function ensureModel() {
  const state = await getModelState();
  if (state.status === "removed") return { ok: true, state };
  return askOffscreen(MESSAGE_TYPES.OFFSCREEN_MODEL_ENSURE);
}

async function resumeInterruptedDownload() {
  const { status } = await getModelState();
  if (status === "downloading") await ensureModel();
}

const logModelError = (err) => console.warn("Caption model:", err);

chrome.runtime.onInstalled.addListener(() => {
  // On a metered connection, wait until captions actually need the model
  if (navigator.connection?.saveData) return;
  ensureModel().catch(logModelError);
});

chrome.runtime.onStartup.addListener(async () => {
  const { status } = await getModelState();
  if (status === "error") ensureModel().catch(logModelError);
});

// Covers the browser closing, or the extension being turned off, part-way through a download
resumeInterruptedDownload().catch(logModelError);

async function translateViaGoogle(text, sourceLang = "zh-CN", targetLang = "en") {
  const trimmed = String(text || "").trim();
  if (!trimmed) return "";

  const url =
    `https://translate.googleapis.com/translate_a/single` +
    `?client=gtx&sl=${encodeURIComponent(sourceLang)}` +
    `&tl=${encodeURIComponent(targetLang)}&dt=t` +
    `&q=${encodeURIComponent(trimmed)}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Translation HTTP ${res.status}`);
  }

  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    return "";
  }

  return data[0]
    .map((segment) => (Array.isArray(segment) ? segment[0] : ""))
    .filter(Boolean)
    .join("")
    .trim();
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type) return false;

  if (message.type === MESSAGE_TYPES.TRANSLATE_TEXT) {
    (async () => {
      try {
        const translation = await translateViaGoogle(
          message.text,
          message.sourceLang || "zh-CN",
          message.targetLang || "en",
        );
        sendResponse({ ok: true, translation });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || "Translation failed",
        });
      }
    })();
    return true;
  }

  if (message.type === MESSAGE_TYPES.CAPTION_MODEL_STATE) {
    void chrome.storage.local.set({ [MODEL_STATE_KEY]: message.state });
    return false;
  }

  const modelTasks = {
    [MESSAGE_TYPES.CAPTION_MODEL_ENSURE]: ensureModel,
    [MESSAGE_TYPES.CAPTION_MODEL_DOWNLOAD]: () =>
      askOffscreen(MESSAGE_TYPES.OFFSCREEN_MODEL_ENSURE),
    [MESSAGE_TYPES.CAPTION_MODEL_DELETE]: () =>
      askOffscreen(MESSAGE_TYPES.OFFSCREEN_MODEL_DELETE),
  };
  const task = modelTasks[message.type];
  if (!task) return false;

  task().then(sendResponse, (err) =>
    sendResponse({ ok: false, error: err?.message || "Caption model failed" }),
  );
  return true;
});
