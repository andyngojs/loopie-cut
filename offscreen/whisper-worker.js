import {
  pipeline,
  env,
} from "../vendor/transformers/transformers.min.js";

const MODEL_ID = "Xenova/whisper-tiny";

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL(
  "../vendor/transformers/",
  import.meta.url,
).href;
env.backends.onnx.wasm.numThreads = 1;

let transcriberPromise = null;

async function detectDevice() {
  try {
    if (typeof navigator !== "undefined" && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return "webgpu";
    }
  } catch {
    // Fallback to WASM
  }
  return "wasm";
}

async function getTranscriber() {
  if (transcriberPromise) return transcriberPromise;

  transcriberPromise = (async () => {
    const device = await detectDevice();
    self.postMessage({
      type: "progress",
      status: "loading",
      progress: 0,
      file: `${MODEL_ID} (${device})`,
    });

    const asr = await pipeline("automatic-speech-recognition", MODEL_ID, {
      device,
      dtype: device === "webgpu" ? "fp32" : "q8",
      progress_callback: (info) => {
        if (!info) return;
        self.postMessage({
          type: "progress",
          status: info.status || "downloading",
          progress:
            typeof info.progress === "number" ? Math.round(info.progress) : 0,
          file: info.file || "",
        });
      },
    });

    self.postMessage({
      type: "progress",
      status: "ready",
      progress: 100,
      file: MODEL_ID,
    });

    return asr;
  })().catch((err) => {
    transcriberPromise = null;
    throw err;
  });

  return transcriberPromise;
}

self.addEventListener("message", async (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "warmup") {
    try {
      await getTranscriber();
      self.postMessage({ id: msg.id, ok: true });
    } catch (err) {
      self.postMessage({
        id: msg.id,
        ok: false,
        error: err?.message || "Failed to load Whisper model",
      });
    }
    return;
  }

  if (msg.type === "transcribe") {
    try {
      const asr = await getTranscriber();
      const audio =
        msg.pcm instanceof Float32Array
          ? msg.pcm
          : new Float32Array(msg.pcm || []);

      if (audio.length === 0) {
        self.postMessage({ id: msg.id, ok: true, text: "" });
        return;
      }

      const output = await asr(audio, {
        language: msg.language || "chinese",
        task: "transcribe",
        chunk_length_s: 10,
        stride_length_s: 1,
      });

      const text = String(output?.text || "").trim();
      self.postMessage({
        id: msg.id,
        ok: true,
        text,
        startTime: msg.startTime,
        endTime: msg.endTime,
      });
    } catch (err) {
      self.postMessage({
        id: msg.id,
        ok: false,
        error: err?.message || "Whisper inference failed",
      });
    }
  }
});
