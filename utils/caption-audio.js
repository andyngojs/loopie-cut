(() => {
  const TARGET_SAMPLE_RATE = 16000;
  const CHUNK_DURATION_SEC = 6;
  const OVERLAP_DURATION_SEC = 0.5;
  const MIN_RMS_THRESHOLD = 0.004;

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

  function computeRms(samples) {
    if (!samples || samples.length === 0) return 0;
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      sumSq += samples[i] * samples[i];
    }
    return Math.sqrt(sumSq / samples.length);
  }

  /**
   * Captures live audio from an HTML5 `<video>` via `captureStream()` without
   * muting playback, emitting 16kHz mono Float32 PCM chunks every ~6 seconds.
   */
  function createAudioChunkCapturer({
    video,
    isAdPlaying = () => false,
    chunkSec = CHUNK_DURATION_SEC,
    overlapSec = OVERLAP_DURATION_SEC,
    onChunk,
    onError,
  }) {
    let audioCtx = null;
    let stream = null;
    let sourceNode = null;
    let processorNode = null;
    let muteGainNode = null;
    let isRunning = false;

    const targetSamplesPerChunk = Math.floor(TARGET_SAMPLE_RATE * chunkSec);
    const overlapSamples = Math.floor(TARGET_SAMPLE_RATE * overlapSec);

    let buffer = new Float32Array(0);
    let chunkStartTime = 0;

    function concatFloat32(a, b) {
      const out = new Float32Array(a.length + b.length);
      out.set(a, 0);
      out.set(b, a.length);
      return out;
    }

    function resetBuffer() {
      buffer = new Float32Array(0);
      chunkStartTime = Number.isFinite(video?.currentTime)
        ? video.currentTime
        : 0;
    }

    function handleSeeked() {
      resetBuffer();
    }

    function start() {
      if (isRunning) return true;
      if (!video) {
        onError?.("Video element not found");
        return false;
      }

      const captureFn = video.captureStream || video.mozCaptureStream;
      if (typeof captureFn !== "function") {
        onError?.("Audio capture is not supported on this video player");
        return false;
      }

      try {
        stream = captureFn.call(video);
        const audioTracks = stream.getAudioTracks();
        if (!audioTracks || audioTracks.length === 0) {
          onError?.("No audio track available for Whisper transcription");
          stop();
          return false;
        }

        const audioStream = new MediaStream(audioTracks);
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioCtx();
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }

        sourceNode = audioCtx.createMediaStreamSource(audioStream);
        processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
        muteGainNode = audioCtx.createGain();
        muteGainNode.gain.value = 0;

        resetBuffer();

        processorNode.onaudioprocess = (event) => {
          if (!isRunning || video.paused || video.ended || isAdPlaying()) {
            return;
          }

          const inputData = event.inputBuffer.getChannelData(0);
          const downsampled = downsampleBuffer(
            inputData,
            audioCtx.sampleRate,
            TARGET_SAMPLE_RATE,
          );

          if (buffer.length === 0) {
            chunkStartTime = Math.max(
              (video.currentTime || 0) - downsampled.length / TARGET_SAMPLE_RATE,
              0,
            );
          }

          buffer = concatFloat32(buffer, downsampled);

          if (buffer.length >= targetSamplesPerChunk) {
            const chunk = buffer.slice(0, targetSamplesPerChunk);
            const endTime = video.currentTime || chunkStartTime + chunkSec;
            const startTime = chunkStartTime;

            // Keep brief overlap tail so words at boundaries aren't cut off
            buffer = buffer.slice(
              Math.max(targetSamplesPerChunk - overlapSamples, 0),
            );
            chunkStartTime = Math.max(endTime - overlapSec, 0);

            if (computeRms(chunk) >= MIN_RMS_THRESHOLD) {
              onChunk?.({
                pcm: Array.from(chunk),
                sampleRate: TARGET_SAMPLE_RATE,
                startTime,
                endTime,
              });
            }
          }
        };

        sourceNode.connect(processorNode);
        processorNode.connect(muteGainNode);
        muteGainNode.connect(audioCtx.destination);
        video.addEventListener("seeked", handleSeeked);

        isRunning = true;
        return true;
      } catch (err) {
        onError?.(err?.message || "Failed to capture video audio");
        stop();
        return false;
      }
    }

    function stop() {
      isRunning = false;
      if (video) {
        video.removeEventListener("seeked", handleSeeked);
      }
      if (processorNode) {
        processorNode.onaudioprocess = null;
        try {
          processorNode.disconnect();
        } catch {
          // Ignore
        }
        processorNode = null;
      }
      if (sourceNode) {
        try {
          sourceNode.disconnect();
        } catch {
          // Ignore
        }
        sourceNode = null;
      }
      if (muteGainNode) {
        try {
          muteGainNode.disconnect();
        } catch {
          // Ignore
        }
        muteGainNode = null;
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      buffer = new Float32Array(0);
    }

    return {
      start,
      stop,
      isRunning: () => isRunning,
    };
  }

  const api = {
    TARGET_SAMPLE_RATE,
    CHUNK_DURATION_SEC,
    downsampleBuffer,
    computeRms,
    createAudioChunkCapturer,
  };

  globalThis.LoopieCaptionAudio = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
