const VENDOR = "../vendor/sherpa-onnx/";
const SAMPLE_RATE = 16000;
const WINDOW = 512; // The VAD reads audio in steps of this many samples

// Speech without a pause can go on for 20 seconds, which is too long to wait for a caption and
// too long to read. After SOFT_LIMIT_SEC it is cut at the next quiet moment.
const SOFT_LIMIT_SEC = 5;
const HARD_LIMIT_SEC = 8;
const QUIET_RATIO = 0.2;

// The VAD notices speech slightly late and drops soft first syllables, so each sentence is
// recognized together with the audio just before it.
const LEAD_IN = 0.5 * SAMPLE_RATE;
const HISTORY = 16 * SAMPLE_RATE; // Must hold the longest speech plus its lead-in

importScripts("asr-model.js", "sample-clock.js");

const model = globalThis.LoopieAsrModel;
const { createSampleClock } = globalThis.LoopieSampleClock;

const sessions = new Map(); // session id -> see getSession()
let recognizer = null;
let runtime = null;

async function fetchAsset(name) {
  const res = await fetch(VENDOR + name);
  return new Uint8Array(await res.arrayBuffer());
}

/** The runtime expects one buffer holding the model, the VAD and the vocabulary, in that order. */
async function buildPackage() {
  const [vad, tokens] = await Promise.all([
    fetchAsset("silero_vad.onnx"),
    fetchAsset("tokens.txt"),
  ]);
  const bytes = new Uint8Array(model.SIZE + vad.length + tokens.length);

  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(model.FILE_NAME);
  const file = await handle.createSyncAccessHandle();
  try {
    file.read(bytes.subarray(0, model.SIZE), { at: 0 });
  } finally {
    file.close();
  }

  bytes.set(vad, model.SIZE);
  bytes.set(tokens, model.SIZE + vad.length);
  return { bytes, vad };
}

async function load() {
  const { bytes, vad } = await buildPackage();

  runtime = globalThis.Module = {
    locateFile: (name) => VENDOR + name,
    getPreloadedPackage: () => bytes.buffer,
  };
  const ready = new Promise((resolve, reject) => {
    runtime.onRuntimeInitialized = resolve;
    runtime.onAbort = (reason) => reject(new Error(String(reason)));
  });
  importScripts(
    `${VENDOR}sherpa-onnx-wasm-main-vad-asr.js`,
    `${VENDOR}sherpa-onnx-asr.js`,
    `${VENDOR}sherpa-onnx-vad.js`,
  );
  await ready;

  recognizer = new OfflineRecognizer(
    {
      modelConfig: {
        senseVoice: {
          model: "/sense-voice.onnx",
          language: "zh",
          useInverseTextNormalization: 0,
        },
        tokens: "/tokens.txt",
        numThreads: 1,
        debug: 0,
      },
    },
    runtime,
  );

  // The recognizer keeps its own copy. Drop the 240 MB package, but keep the small VAD file,
  // which is read again for every session.
  delete runtime.getPreloadedPackage;
  for (const name of ["/sense-voice.onnx", "/silero_vad.onnx", "/tokens.txt"]) {
    runtime.FS_unlink(name);
  }
  runtime.FS_createDataFile("/", "silero_vad.onnx", vad, true, false, true);
}

function getSession(id) {
  let session = sessions.get(id);
  if (!session) {
    session = {
      clock: createSampleClock(),
      pending: new Float32Array(0), // Less than one window, waiting for more audio
      fed: 0, // Samples given to the VAD in total
      history: new Float32Array(HISTORY), // The latest audio, as a ring buffer
      lastEnd: 0, // Where the previous sentence ended, or the audio last broke off
      base: 0, // Value of `fed` when the VAD was last reset; it counts from there
      speechStart: 0,
      loudness: 0,
      windows: 0,
      vad: createVad(runtime, {
        sileroVad: {
          model: "/silero_vad.onnx",
          threshold: 0.5,
          minSilenceDuration: 0.3,
          minSpeechDuration: 0.25,
          maxSpeechDuration: HARD_LIMIT_SEC,
          windowSize: WINDOW,
        },
        sampleRate: SAMPLE_RATE,
        numThreads: 1,
        provider: "cpu",
        debug: 0,
        bufferSizeInSeconds: 60,
      }),
    };
    sessions.set(id, session);
  }
  return session;
}

function recognize(samples) {
  const stream = recognizer.createStream();
  try {
    stream.acceptWaveform(SAMPLE_RATE, samples);
    recognizer.decode(stream);
    return recognizer.getResult(stream).text;
  } finally {
    stream.free();
  }
}

function readHistory({ history }, from, to) {
  const out = new Float32Array(to - from);
  for (let i = 0; i < out.length; i++) out[i] = history[(from + i) % HISTORY];
  return out;
}

function emitFinishedSpeech(id, session) {
  const { vad, clock } = session;
  while (!vad.isEmpty()) {
    const { start, samples } = vad.front();
    vad.pop();
    const from = session.base + start;
    const to = Math.min(from + samples.length, session.fed);
    const leadIn = Math.max(from - LEAD_IN, session.lastEnd, session.fed - HISTORY, 0);
    session.lastEnd = to;
    const text = recognize(readHistory(session, Math.min(leadIn, from), to));
    postMessage({
      type: "cue",
      session: id,
      start: clock.toTime(from),
      end: clock.toTime(to),
      text,
    });
    clock.forgetBefore(to);
  }
}

/** Ends the current speech here, whether or not there is a pause. */
function finishSpeech(id, session) {
  session.vad.flush();
  emitFinishedSpeech(id, session);
  session.vad.reset();
  session.base = session.fed;
  session.clock.forgetBefore(session.fed);
}

function startMeasuring(session) {
  session.speechStart = session.fed;
  session.loudness = 0;
  session.windows = 0;
}

function shouldCut(session, window) {
  if (!session.vad.isDetected()) {
    startMeasuring(session);
    return false;
  }
  let energy = 0;
  for (const s of window) energy += s * s;
  const loudness = Math.sqrt(energy / window.length);
  session.loudness += loudness;
  session.windows += 1;

  const seconds = (session.fed - session.speechStart) / SAMPLE_RATE;
  if (seconds > HARD_LIMIT_SEC) return true;
  const average = session.loudness / session.windows;
  return seconds > SOFT_LIMIT_SEC && loudness < average * QUIET_RATIO;
}

function feed(id, session, samples) {
  const audio = new Float32Array(session.pending.length + samples.length);
  audio.set(session.pending);
  audio.set(samples, session.pending.length);

  let offset = 0;
  for (; offset + WINDOW <= audio.length; offset += WINDOW) {
    const window = audio.subarray(offset, offset + WINDOW);
    session.vad.acceptWaveform(window);
    for (let i = 0; i < WINDOW; i++) {
      session.history[(session.fed + i) % HISTORY] = window[i];
    }
    session.fed += WINDOW;
    emitFinishedSpeech(id, session);
    if (shouldCut(session, window)) {
      finishSpeech(id, session);
      startMeasuring(session);
    }
  }
  session.pending = audio.slice(offset);
}

function handle(message) {
  const id = message.session;

  if (message.type === "audio") {
    const session = getSession(id);
    const samples = Float32Array.from(message.pcm, (s) => s / 32768);
    session.clock.add(samples.length, message.startTime, message.endTime);
    feed(id, session, samples);
  } else if (message.type === "flush") {
    const session = sessions.get(id);
    if (!session) return;
    // Pad to a full window, so the last sound before the break is heard too
    if (session.pending.length > 0) {
      const padding = WINDOW - session.pending.length;
      session.clock.add(padding, message.time, message.time);
      feed(id, session, new Float32Array(padding));
    }
    finishSpeech(id, session);
    startMeasuring(session);
    session.lastEnd = session.fed;
  } else if (message.type === "close") {
    sessions.get(id)?.vad.free();
    sessions.delete(id);
  }
}

const loaded = load();
loaded.then(
  () => postMessage({ type: "ready" }),
  (err) => postMessage({ type: "error", error: err?.message || String(err) }),
);

// Messages that arrive while the model is loading wait for it, in order.
let queue = loaded.catch(() => {});
onmessage = ({ data }) => {
  queue = queue.then(() => {
    if (!recognizer) return;
    try {
      handle(data);
    } catch (err) {
      postMessage({ type: "error", error: err?.message || String(err) });
    }
  });
};
