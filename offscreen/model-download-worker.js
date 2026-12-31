importScripts("asr-model.js");

const model = globalThis.LoopieAsrModel;
const MAX_FAILED_ATTEMPTS = 6;
const STALL_TIMEOUT_MS = 30000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function reportProgress(bytes) {
  const progress = Math.floor((bytes / model.SIZE) * 100);
  if (progress === reportProgress.last) return;
  reportProgress.last = progress;
  postMessage({ type: "progress", progress });
}

/** Appends to `file` from where it ends. Returns once the response has been fully written. */
async function fetchRemaining(file) {
  let offset = file.getSize();
  const controller = new AbortController();
  let stallTimer = setTimeout(() => controller.abort(), STALL_TIMEOUT_MS);

  try {
    const res = await fetch(model.URL, {
      headers: offset > 0 ? { Range: `bytes=${offset}-` } : {},
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
    });
    if (!res.ok) throw new Error(`Model download HTTP ${res.status}`);
    if (offset > 0 && res.status !== 206) {
      file.truncate(0);
      offset = 0;
    }

    const reader = res.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => controller.abort(), STALL_TIMEOUT_MS);
      file.write(value, { at: offset });
      offset += value.length;
      reportProgress(offset);
    }
  } finally {
    clearTimeout(stallTimer);
    file.flush();
  }
}

async function matchesHash(file) {
  const bytes = new Uint8Array(model.SIZE);
  file.read(bytes, { at: 0 });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex === model.SHA256;
}

async function download() {
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(model.PARTIAL_NAME, { create: true });
  const file = await handle.createSyncAccessHandle();

  try {
    if (file.getSize() > model.SIZE) file.truncate(0);
    reportProgress(file.getSize());

    let failures = 0;
    for (;;) {
      const sizeBefore = file.getSize();
      let error = null;

      if (sizeBefore < model.SIZE) {
        try {
          await fetchRemaining(file);
        } catch (err) {
          if (err?.name === "QuotaExceededError") throw err;
          error = err;
        }
      }

      if (file.getSize() === model.SIZE) {
        if (await matchesHash(file)) break;
        error = new Error("Model file is corrupted");
        file.truncate(0);
        failures += 1;
      } else {
        if (file.getSize() > model.SIZE) file.truncate(0);
        // A dropped connection that still moved forward is not a reason to give up.
        failures = file.getSize() > sizeBefore ? 1 : failures + 1;
      }

      if (failures >= MAX_FAILED_ATTEMPTS) {
        throw error || new Error("Model download was interrupted");
      }
      await wait(Math.min(1000 * 2 ** failures, 30000));
    }
  } finally {
    file.close();
  }

  await handle.move(model.FILE_NAME);
}

download().then(
  () => postMessage({ type: "done" }),
  (err) => postMessage({ type: "error", error: err?.message || String(err) }),
);
