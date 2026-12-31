(() => {
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  /**
   * Parses seconds ("16", "364.5"), mm:ss ("6:04"), or hh:mm:ss ("1:02:30")
   * into total seconds. Returns NaN if invalid.
   */
  function parseTime(raw) {
    const value = String(raw ?? "").trim();
    if (!value) return NaN;

    if (/^\d+(\.\d+)?$/.test(value)) {
      return Number(value);
    }

    const parts = value.split(":");
    if (parts.length < 2 || parts.length > 3) {
      return NaN;
    }

    const numbers = parts.map((part) =>
      /^\d+(\.\d+)?$/.test(part) ? Number(part) : NaN
    );
    if (numbers.some((num) => !Number.isFinite(num) || num < 0)) {
      return NaN;
    }

    if (parts.length === 2) {
      const [minutes, seconds] = numbers;
      return seconds < 60 ? minutes * 60 + seconds : NaN;
    }

    const [hours, minutes, seconds] = numbers;
    return minutes < 60 && seconds < 60
      ? hours * 3600 + minutes * 60 + seconds
      : NaN;
  }

  /**
   * Formats seconds into mm:ss or hh:mm:ss.
   */
  function formatTime(totalSeconds) {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";

    const rounded = Math.floor(totalSeconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const seconds = rounded % 60;

    const paddedSec = String(seconds).padStart(2, "0");
    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSec}`;
    }
    return `${minutes}:${paddedSec}`;
  }

  /**
   * Formats seconds into a filename-safe timestamp (e.g. "0m16s", "1h02m30s").
   */
  function formatFilenameTime(totalSeconds) {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0m00s";

    const rounded = Math.floor(totalSeconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const seconds = rounded % 60;

    const paddedSec = String(seconds).padStart(2, "0");
    if (hours > 0) {
      return `${hours}h${String(minutes).padStart(2, "0")}m${paddedSec}s`;
    }
    return `${minutes}m${paddedSec}s`;
  }

  // ---------------------------------------------------------------------------
  // Filename & Download Helpers
  // ---------------------------------------------------------------------------

  function sanitizeFilename(rawTitle, fallback = "youtube-segment") {
    const cleaned = String(rawTitle ?? "")
      .replace(/\s*-\s*YouTube\s*$/i, "")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);

    return cleaned || fallback;
  }

  /**
   * Detects a looping video wrapping from its end back to its start.
   * A backwards jump from anywhere else (seek, source change) is not a wrap.
   */
  function hasLoopedBack(previousTime, currentTime, endTime) {
    const NEAR_END_SEC = 1;
    return (
      currentTime < previousTime && previousTime >= endTime - NEAR_END_SEC &&
      currentTime < endTime / 2
    );
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 10_000);
  }

  /**
   * Matches target video bitrate to the active YouTube video's resolution.
   */
  function getVideoBitrateForHeight(height) {
    if (!Number.isFinite(height) || height <= 0) return 8_000_000;
    if (height >= 2160) return 35_000_000;
    if (height >= 1440) return 16_000_000;
    if (height >= 1080) return 8_000_000;
    if (height >= 720) return 5_000_000;
    return 2_500_000;
  }

  /**
   * Picks the best natively supported MediaRecorder container & codec,
   * preferring MP4 (H.264 + AAC) with automatic WebM fallback.
   */
  function pickSupportedRecorderMime() {
    const candidates = [
      { mimeType: 'video/mp4;codecs="avc1,mp4a.40.2"', extension: "mp4", label: "MP4" },
      { mimeType: "video/mp4;codecs=avc1", extension: "mp4", label: "MP4" },
      { mimeType: "video/mp4", extension: "mp4", label: "MP4" },
      { mimeType: "video/webm;codecs=vp9,opus", extension: "webm", label: "WebM" },
      { mimeType: "video/webm;codecs=vp8,opus", extension: "webm", label: "WebM" },
      { mimeType: "video/webm", extension: "webm", label: "WebM" },
    ];

    if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
      for (const candidate of candidates) {
        if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
          return candidate;
        }
      }
    }

    return { mimeType: "", extension: "webm", label: "WebM" };
  }

  /**
   * Picks the best natively supported audio-only MediaRecorder MIME type.
   */
  function pickSupportedAudioRecorderMime() {
    const candidates = [
      { mimeType: "audio/webm;codecs=opus", extension: "webm", label: "Audio" },
      { mimeType: "audio/webm", extension: "webm", label: "Audio" },
      { mimeType: "audio/mp4", extension: "m4a", label: "Audio" },
    ];

    if (
      typeof MediaRecorder !== "undefined" &&
      typeof MediaRecorder.isTypeSupported === "function"
    ) {
      for (const candidate of candidates) {
        if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
          return candidate;
        }
      }
    }

    return { mimeType: "", extension: "webm", label: "Audio" };
  }

  function float32ToInt16(float32Array) {
    const int16 = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i += 1) {
      const sample = clamp(float32Array[i], -1, 1);
      int16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    return int16;
  }

  /**
   * Decodes a recorded audio Blob and encodes it into a standard MP3 Blob
   * using the bundled lamejs encoder.
   */
  async function encodeAudioBlobToMp3(audioBlob, kbps = 192) {
    const encoderLib = globalThis.lamejs;
    if (!encoderLib || typeof encoderLib.Mp3Encoder !== "function") {
      throw new Error("MP3 encoder library is not loaded.");
    }

    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Web Audio API is not supported in this browser.");
    }

    const audioCtx = new AudioCtx();
    try {
      const arrayBuffer = await audioBlob.arrayBuffer();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      const channels = Math.min(audioBuffer.numberOfChannels, 2);
      const sampleRate = audioBuffer.sampleRate;
      const encoder = new encoderLib.Mp3Encoder(channels, sampleRate, kbps);

      const leftPcm = float32ToInt16(audioBuffer.getChannelData(0));
      const rightPcm =
        channels > 1 ? float32ToInt16(audioBuffer.getChannelData(1)) : null;

      const blockSize = 1152;
      const mp3Chunks = [];

      for (let i = 0; i < leftPcm.length; i += blockSize) {
        const leftChunk = leftPcm.subarray(i, i + blockSize);
        const mp3Buf =
          channels > 1
            ? encoder.encodeBuffer(leftChunk, rightPcm.subarray(i, i + blockSize))
            : encoder.encodeBuffer(leftChunk);

        if (mp3Buf.length > 0) {
          mp3Chunks.push(mp3Buf);
        }
      }

      const flushed = encoder.flush();
      if (flushed.length > 0) {
        mp3Chunks.push(flushed);
      }

      return new Blob(mp3Chunks, { type: "audio/mpeg" });
    } finally {
      await audioCtx.close();
    }
  }

  function isInspectShortcut(event) {
    const key = (event.key || "").toUpperCase();
    const ctrlOrMeta = event.ctrlKey || event.metaKey;

    if (event.key === "F12") return true;
    if (ctrlOrMeta && event.shiftKey && (key === "I" || key === "J" || key === "C")) {
      return true;
    }
    if (event.metaKey && event.altKey && (key === "I" || key === "J" || key === "C" || key === "U")) {
      return true;
    }
    if (event.ctrlKey && key === "U") return true;

    return false;
  }

  function blockContextMenuAndInspect(target = document, { blockKeyboard = true } = {}) {
    target.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    if (blockKeyboard) {
      target.addEventListener("keydown", (event) => {
        if (isInspectShortcut(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
      });
    }
  }

  globalThis.SegmentLooperUtils = {
    clamp,
    parseTime,
    formatTime,
    formatFilenameTime,
    sanitizeFilename,
    hasLoopedBack,
    triggerBlobDownload,
    getVideoBitrateForHeight,
    pickSupportedRecorderMime,
    pickSupportedAudioRecorderMime,
    encodeAudioBlobToMp3,
    blockContextMenuAndInspect,
  };
})();
