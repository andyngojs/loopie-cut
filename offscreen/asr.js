/**
 * Hosts the model download and the speech recognition worker. Video tabs connect here directly
 * with a port, so audio does not have to pass through the service worker.
 */
(() => {
  const model = globalThis.LoopieAsrModel;
  const PORT_NAME = "loopie-asr";
  // A loaded model takes several hundred MB of RAM, so it is released when nobody is using it.
  const WORKER_IDLE_MS = 120000;
  const PAGE_IDLE_MS = 30000;

  const ports = new Map(); // session id -> port
  let nextSession = 1;
  let asrWorker = null;
  let asrReady = false;
  let workerIdleTimer = null;
  let pageIdleTimer = null;
  let downloadWorker = null;
  let modelState = { status: "missing", progress: 0 };

  function publish(state) {
    modelState = state;
    chrome.runtime
      .sendMessage({ type: "CAPTION_MODEL_STATE", state })
      .catch(() => {});
  }

  function touchPage() {
    clearTimeout(pageIdleTimer);
    pageIdleTimer = setTimeout(() => {
      if (ports.size > 0 || downloadWorker) touchPage();
      else window.close();
    }, PAGE_IDLE_MS);
  }

  /* ---------- Model download ---------- */

  function stopDownload() {
    downloadWorker?.terminate();
    downloadWorker = null;
  }

  async function ensureModel() {
    touchPage();
    if (downloadWorker) return modelState;
    if (await model.isDownloaded()) {
      publish({ status: "ready", progress: 100 });
      return modelState;
    }
    if (downloadWorker) return modelState; // Another request got here first

    downloadWorker = new Worker("model-download-worker.js");
    publish({ status: "downloading", progress: 0 });

    const fail = (error) => {
      stopDownload();
      publish({ status: "error", progress: 0, error });
      touchPage();
    };
    downloadWorker.onerror = (event) => fail(event.message || "Worker failed");
    downloadWorker.onmessage = ({ data }) => {
      if (data.type === "progress") {
        publish({ status: "downloading", progress: data.progress });
      } else if (data.type === "done") {
        stopDownload();
        publish({ status: "ready", progress: 100 });
        touchPage();
      } else if (data.type === "error") {
        fail(data.error);
      }
    };
    return modelState;
  }

  async function deleteModel() {
    touchPage();
    stopDownload();
    stopAsrWorker();
    // Published first: tabs read it when their port closes, to know not to reconnect.
    publish({ status: "removed", progress: 0 });
    for (const [session, port] of ports) {
      ports.delete(session);
      port.disconnect();
    }
    await model.removeFiles();
    return modelState;
  }

  /* ---------- Speech recognition ---------- */

  function stopAsrWorker() {
    clearTimeout(workerIdleTimer);
    asrWorker?.terminate();
    asrWorker = null;
    asrReady = false;
  }

  function broadcast(message) {
    for (const port of ports.values()) port.postMessage(message);
  }

  function getAsrWorker() {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = setTimeout(stopAsrWorker, WORKER_IDLE_MS);
    if (asrWorker) return asrWorker;

    asrWorker = new Worker("asr-worker.js");
    asrWorker.onerror = (event) => {
      broadcast({ type: "error", error: event.message || "Worker failed" });
      stopAsrWorker();
    };
    asrWorker.onmessage = ({ data }) => {
      if (data.type === "ready") {
        asrReady = true;
        broadcast({ type: "ready" });
      } else if (data.type === "cue") {
        ports.get(data.session)?.postMessage(data);
      } else if (data.type === "error") {
        broadcast(data);
        if (!asrReady) stopAsrWorker();
      }
    };
    return asrWorker;
  }

  function decodePcm(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Int16Array(bytes.buffer);
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT_NAME) return;
    const session = nextSession++;
    ports.set(session, port);

    port.onMessage.addListener((message) => {
      if (message?.type === "audio") {
        const pcm = decodePcm(message.pcm);
        getAsrWorker().postMessage(
          {
            type: "audio",
            session,
            pcm,
            startTime: message.startTime,
            endTime: message.endTime,
          },
          [pcm.buffer],
        );
      } else if (message?.type === "flush") {
        // Nothing to flush if the worker was released
        asrWorker?.postMessage({ type: "flush", session, time: message.time });
      }
    });

    port.onDisconnect.addListener(() => {
      ports.delete(session);
      asrWorker?.postMessage({ type: "close", session });
      if (ports.size === 0) touchPage();
    });

    getAsrWorker();
    if (asrReady) port.postMessage({ type: "ready" });
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const task =
      message?.type === "OFFSCREEN_MODEL_ENSURE"
        ? ensureModel
        : message?.type === "OFFSCREEN_MODEL_DELETE"
          ? deleteModel
          : null;
    if (!task) return false;

    task().then(
      (state) => sendResponse({ ok: true, state }),
      (err) => sendResponse({ ok: false, error: err?.message || String(err) }),
    );
    return true;
  });

  touchPage();
})();
