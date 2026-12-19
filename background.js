const OFFSCREEN_DOCUMENT_PATH = "offscreen/whisper.html";

const MESSAGE_TYPES = {
  TRANSLATE_TEXT: "TRANSLATE_TEXT",
  WHISPER_WARMUP: "WHISPER_WARMUP",
  WHISPER_TRANSCRIBE: "WHISPER_TRANSCRIBE",
  OFFSCREEN_WHISPER_WARMUP: "OFFSCREEN_WHISPER_WARMUP",
  OFFSCREEN_WHISPER_TRANSCRIBE: "OFFSCREEN_WHISPER_TRANSCRIBE",
  WHISPER_PROGRESS: "WHISPER_PROGRESS",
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
  if (await hasOffscreenDocument()) {
    return true;
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return true;
  }

  creatingOffscreenPromise = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: ["WORKERS"],
        justification:
          "Run on-device Whisper WASM/WebGPU speech-to-text inside a Web Worker for video captions.",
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

async function forwardProgressToTab(tabId, payload) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: MESSAGE_TYPES.WHISPER_PROGRESS,
      ...payload,
    });
  } catch {
    // Tab may have closed or navigated away
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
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

  if (message.type === MESSAGE_TYPES.WHISPER_WARMUP) {
    const tabId = sender?.tab?.id || null;
    (async () => {
      try {
        await ensureOffscreenDocument();
        const result = await chrome.runtime.sendMessage({
          type: MESSAGE_TYPES.OFFSCREEN_WHISPER_WARMUP,
          language: message.language || "zh",
          tabId,
        });
        sendResponse(result || { ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || "Failed to initialize Whisper",
        });
      }
    })();
    return true;
  }

  if (message.type === MESSAGE_TYPES.WHISPER_TRANSCRIBE) {
    const tabId = sender?.tab?.id || null;
    (async () => {
      try {
        await ensureOffscreenDocument();
        const result = await chrome.runtime.sendMessage({
          type: MESSAGE_TYPES.OFFSCREEN_WHISPER_TRANSCRIBE,
          pcm: message.pcm,
          sampleRate: message.sampleRate || 16000,
          startTime: message.startTime,
          endTime: message.endTime,
          language: message.language || "zh",
          tabId,
        });
        sendResponse(result || { ok: false, error: "Empty Whisper response" });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || "Whisper transcription failed",
        });
      }
    })();
    return true;
  }

  if (message.type === MESSAGE_TYPES.WHISPER_PROGRESS) {
    if (message.tabId) {
      void forwardProgressToTab(message.tabId, {
        status: message.status,
        progress: message.progress,
        file: message.file,
      });
    }
    return false;
  }

  return false;
});
