const MESSAGE_TYPES = {
  OFFSCREEN_WHISPER_WARMUP: "OFFSCREEN_WHISPER_WARMUP",
  OFFSCREEN_WHISPER_TRANSCRIBE: "OFFSCREEN_WHISPER_TRANSCRIBE",
  WHISPER_PROGRESS: "WHISPER_PROGRESS",
};

let worker = null;
let jobIdCounter = 0;
let activeTabId = null;
const pendingJobs = new Map();
const jobQueue = [];
let isProcessingQueue = false;

function ensureWorker() {
  if (worker) return worker;

  worker = new Worker(chrome.runtime.getURL("offscreen/whisper-worker.js"), {
    type: "module",
  });

  worker.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === "progress") {
      if (activeTabId) {
        chrome.runtime
          .sendMessage({
            type: MESSAGE_TYPES.WHISPER_PROGRESS,
            tabId: activeTabId,
            status: msg.status,
            progress: msg.progress,
            file: msg.file,
          })
          .catch(() => {});
      }
      return;
    }

    const pending = pendingJobs.get(msg.id);
    if (!pending) return;
    pendingJobs.delete(msg.id);

    if (msg.ok) {
      pending.resolve(msg);
    } else {
      pending.resolve({ ok: false, error: msg.error || "Whisper worker error" });
    }
  });

  worker.addEventListener("error", (err) => {
    pendingJobs.forEach((pending) => {
      pending.resolve({
        ok: false,
        error: err?.message || "Whisper worker crashed",
      });
    });
    pendingJobs.clear();
    worker = null;
  });

  return worker;
}

function runWorkerJob(payload, tabId) {
  return new Promise((resolve) => {
    jobQueue.push({ payload, tabId, resolve });
    void drainQueue();
  });
}

async function drainQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  while (jobQueue.length > 0) {
    const { payload, tabId, resolve } = jobQueue.shift();
    activeTabId = tabId || activeTabId;

    const w = ensureWorker();
    const id = ++jobIdCounter;

    const result = await new Promise((jobResolve) => {
      pendingJobs.set(id, { resolve: jobResolve });
      w.postMessage({ ...payload, id });
    });

    resolve(result);
  }

  isProcessingQueue = false;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type) return false;

  if (message.type === MESSAGE_TYPES.OFFSCREEN_WHISPER_WARMUP) {
    (async () => {
      const res = await runWorkerJob(
        { type: "warmup", language: message.language || "chinese" },
        message.tabId,
      );
      sendResponse(res);
    })();
    return true;
  }

  if (message.type === MESSAGE_TYPES.OFFSCREEN_WHISPER_TRANSCRIBE) {
    (async () => {
      const res = await runWorkerJob(
        {
          type: "transcribe",
          pcm: message.pcm,
          startTime: message.startTime,
          endTime: message.endTime,
          language: message.language || "chinese",
        },
        message.tabId,
      );
      sendResponse(res);
    })();
    return true;
  }

  return false;
});
