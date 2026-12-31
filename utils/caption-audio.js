(() => {
  const TARGET_SAMPLE_RATE = 16000;
  const BLOCK_SEC = 0.25;
  const ATTACH_RETRY_MS = 500;
  // Audio frames (about 10 ms each) kept while the page is too busy to read them
  const MAX_BUFFERED_FRAMES = 1000;

  /**
   * Downsamples a mono Float32 PCM buffer from `inputRate` to `targetRate` (16kHz).
   */
  function downsampleBuffer(input, inputRate, targetRate = TARGET_SAMPLE_RATE) {
    if (!input || input.length === 0) return new Float32Array(0);
    if (inputRate === targetRate) return new Float32Array(input);

    const ratio = inputRate / targetRate;
    const outputLength = Math.max(Math.floor(input.length / ratio), 1);
    const output = new Float32Array(outputLength);

    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(Math.floor((i + 1) * ratio), input.length);
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
        count += 1;
      }
      output[i] = count > 0 ? sum / count : 0;
    }
    return output;
  }

  /** Remembers which parts of the video were already sent, so loops are recognized only once. */
  function createCoverage() {
    const JOIN_GAP_SEC = 0.3;
    let ranges = [];

    return {
      add(start, end) {
        if (!(end > start)) return;
        const merged = { start, end };
        ranges = ranges.filter((r) => {
          const apart =
            r.start > merged.end + JOIN_GAP_SEC ||
            r.end < merged.start - JOIN_GAP_SEC;
          if (apart) return true;
          merged.start = Math.min(merged.start, r.start);
          merged.end = Math.max(merged.end, r.end);
          return false;
        });
        ranges.push(merged);
      },
      // The end is exclusive: that is where the next block of the same run starts
      has: (time) => ranges.some((r) => time >= r.start && time < r.end),
    };
  }

  /** Encodes Float32 samples as base64 16-bit PCM, which is small enough to message often. */
  function encodePcm16(samples) {
    const bytes = new Uint8Array(samples.length * 2);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(i * 2, Math.round(s * 32767), true);
    }
    return btoa(String.fromCharCode(...bytes));
  }

  /**
   * Streams the audio of a `<video>` as short 16kHz mono blocks, each with the video time it
   * covers. The samples are read straight from the captured track rather than through an
   * AudioContext, which stays suspended until the user clicks the page. The captured track is
   * unaffected by the player's mute button and volume, so this also works on a muted video.
   *
   * `onBreak` is called when the next block will not follow on from the last one.
   */
  function createAudioCapturer({
    video,
    isAdPlaying = () => false,
    onAudio,
    onBreak,
    onError,
  }) {
    const coverage = createCoverage();
    let running = false;
    let reader = null;
    let capturedTrack = null;
    let attachTimer = null;

    let block = null; // Samples at the track's own rate, BLOCK_SEC long
    let blockRate = 0;
    let filled = 0;
    let blockStart = 0;
    let inRun = false; // Whether blocks were sent since the last break
    let runEnd = 0;
    let quickestDelivery = Infinity;

    function sendBlock(endTime) {
      const startTime = Math.min(blockStart, endTime);
      const samples = downsampleBuffer(block.subarray(0, filled), blockRate);
      filled = 0;
      inRun = true;
      runEnd = endTime;
      coverage.add(startTime, endTime);
      onAudio?.({ pcm: encodePcm16(samples), startTime, endTime });
    }

    function endRun() {
      filled = 0;
      if (!inRun) return;
      inRun = false;
      onBreak?.({ time: runEnd });
    }

    /** The video time a frame belongs to. It is earlier than now if the frame had to wait. */
    function getFrameTime(frame) {
      const delivery = performance.now() - frame.timestamp / 1000;
      quickestDelivery = Math.min(quickestDelivery, delivery);
      const waitedSec = (delivery - quickestDelivery) / 1000;
      return Math.max(video.currentTime - waitedSec * video.playbackRate, 0);
    }

    function resetFrameTime() {
      quickestDelivery = Infinity;
    }

    function handleFrame(frame) {
      const { numberOfFrames, numberOfChannels, sampleRate } = frame;
      if (video.paused || video.seeking) return;
      if (isAdPlaying()) {
        endRun();
        return;
      }

      const now = getFrameTime(frame);
      if (filled === 0) {
        if (coverage.has(now)) {
          endRun();
          return;
        }
        blockStart = now;
      }
      if (blockRate !== sampleRate) {
        blockRate = sampleRate;
        block = new Float32Array(Math.round(sampleRate * BLOCK_SEC));
        filled = 0;
        blockStart = now;
      }

      const mono = new Float32Array(numberOfFrames);
      const plane = new Float32Array(numberOfFrames);
      for (let c = 0; c < numberOfChannels; c++) {
        frame.copyTo(plane, { planeIndex: c, format: "f32-planar" });
        for (let i = 0; i < numberOfFrames; i++) {
          mono[i] += plane[i] / numberOfChannels;
        }
      }

      for (let offset = 0; offset < mono.length; ) {
        const part = mono.subarray(offset, offset + block.length - filled);
        block.set(part, filled);
        filled += part.length;
        offset += part.length;
        if (filled === block.length) {
          sendBlock(now);
          blockStart = now;
        }
      }
    }

    async function readFrames(activeReader) {
      try {
        while (running && reader === activeReader) {
          const { value: frame, done } = await activeReader.read();
          if (done) break;
          try {
            if (running && reader === activeReader) handleFrame(frame);
          } finally {
            frame.close();
          }
        }
      } catch {
        // The track went away, which is handled like it ending
      }
      if (running && reader === activeReader) {
        // The player switched source, for example around an ad
        reader = null;
        endRun();
        scheduleAttach();
      }
    }

    function detach() {
      const activeReader = reader;
      reader = null;
      activeReader?.cancel().catch(() => {});
      capturedTrack?.stop();
      capturedTrack = null;
    }

    function attach() {
      if (!running || reader) return;
      const stream = video.captureStream();
      stream.getVideoTracks().forEach((track) => track.stop());
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState !== "live") {
        scheduleAttach(); // The player has not loaded its audio yet
        return;
      }
      capturedTrack = track;
      reader = new MediaStreamTrackProcessor({
        track,
        maxBufferSize: MAX_BUFFERED_FRAMES,
      }).readable.getReader();
      void readFrames(reader);
    }

    function tryAttach() {
      try {
        attach();
      } catch (err) {
        onError?.(err?.message || "Failed to capture video audio");
        stop();
      }
    }

    function scheduleAttach() {
      clearTimeout(attachTimer);
      attachTimer = setTimeout(tryAttach, ATTACH_RETRY_MS);
    }

    function handleSeeking() {
      endRun();
      resetFrameTime();
    }

    function start() {
      if (running) return true;
      if (
        typeof video?.captureStream !== "function" ||
        typeof MediaStreamTrackProcessor !== "function"
      ) {
        onError?.("Audio capture is not supported on this video player");
        return false;
      }
      running = true;
      video.addEventListener("seeking", handleSeeking);
      video.addEventListener("playing", resetFrameTime);
      tryAttach();
      return running;
    }

    function stop() {
      running = false;
      clearTimeout(attachTimer);
      video?.removeEventListener("seeking", handleSeeking);
      video?.removeEventListener("playing", resetFrameTime);
      detach();
      filled = 0;
      inRun = false;
    }

    return { start, stop, isRunning: () => running };
  }

  const api = {
    TARGET_SAMPLE_RATE,
    downsampleBuffer,
    encodePcm16,
    createCoverage,
    createAudioCapturer,
  };

  globalThis.LoopieCaptionAudio = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
