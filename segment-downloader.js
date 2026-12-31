(() => {
  const platform = globalThis.LoopiePlatform;
  const looper = window.__segmentLooper;
  const utils = globalThis.SegmentLooperUtils;
  const i18n = globalThis.LoopieI18n;
  if (!platform || !looper || !utils) return;
  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const AUDIO_BITRATE_BPS = 192_000;
  const SEEK_TOLERANCE_SEC = 0.15;
  const END_THRESHOLD_SEC = 0.05;
  const SEEK_TIMEOUT_MS = 3000;
  const PLAYER_LOCK_CLASS = "yt-looper-player-locked";
  const BLOCKED_PLAYER_KEYS = new Set([
    " ",
    "k",
    "K",
    "j",
    "J",
    "l",
    "L",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "0",
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
  ]);

  const DOWNLOAD_STATUS = {
    IDLE: "idle",
    PREPARING: "preparing",
    RECORDING: "downloading",
    PAUSED_AD: "paused_ad",
    PAUSED_USER: "paused_user",
    FINALIZING: "finalizing",
  };

  const state = {
    status: DOWNLOAD_STATUS.IDLE,
    startTime: 0,
    endTime: 0,
    elapsed: 0,
    total: 0,
    qualityLabel: "",
    error: null,
  };

  let session = null;
  let lastUrl = location.href;
  const listeners = new Set();

  function getState() {
    return { ...state };
  }

  function notify() {
    const snapshot = getState();
    listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn("Segment Downloader listener error:", err);
      }
    });
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function setState(patch) {
    Object.assign(state, patch);
    notify();
  }

  function resetState(error = null) {
    unlockPlayerControls();
    setState({
      status: DOWNLOAD_STATUS.IDLE,
      startTime: 0,
      endTime: 0,
      elapsed: 0,
      total: 0,
      qualityLabel: "",
      error,
    });
  }

  function waitForSeek(video, targetTime) {
    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - targetTime) <= SEEK_TOLERANCE_SEC) {
        resolve();
        return;
      }

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        video.removeEventListener("seeked", done);
        resolve();
      };

      const timeoutId = setTimeout(done, SEEK_TIMEOUT_MS);
      video.addEventListener("seeked", done, { once: true });
      video.currentTime = targetTime;
    });
  }

  function captureVideoStream(video) {
    if (typeof video.captureStream === "function") {
      return video.captureStream();
    }
    if (typeof video.mozCaptureStream === "function") {
      return video.mozCaptureStream();
    }
    return null;
  }

  function buildRecorderOptions(video, mime, isAudioOnly) {
    const options = isAudioOnly
      ? { audioBitsPerSecond: AUDIO_BITRATE_BPS }
      : {
          videoBitsPerSecond: utils.getVideoBitrateForHeight(video.videoHeight),
          audioBitsPerSecond: AUDIO_BITRATE_BPS,
        };

    if (mime.mimeType) {
      options.mimeType = mime.mimeType;
    }

    return options;
  }

  function buildOutputFilename({ title, fullVideoId }, elapsed, extension) {
    if (fullVideoId) {
      const fallback = `youtube-short-${fullVideoId}`;
      return `${utils.sanitizeFilename(title, fallback)}.${extension}`;
    }
    const baseName = utils.sanitizeFilename(title);
    const elapsedLabel = utils.formatFilenameTime(elapsed);
    return `${baseName}_${elapsedLabel}.${extension}`;
  }

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      Boolean(target.isContentEditable)
    );
  }

  function handleLockedKeydown(event) {
    if (isEditableTarget(event.target)) return;
    if (BLOCKED_PLAYER_KEYS.has(event.key)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function lockPlayerControls() {
    platform.setPlayerLocked(true);
    window.addEventListener("keydown", handleLockedKeydown, true);
  }

  function unlockPlayerControls() {
    platform.setPlayerLocked(false);
    window.removeEventListener("keydown", handleLockedKeydown, true);
  }

  function cleanupSession() {
    unlockPlayerControls();
    if (!session) return;

    const current = session;
    session = null;

    if (current.video) {
      current.video.removeEventListener("timeupdate", current.onTimeUpdate);
      current.video.removeEventListener("pause", current.onVideoPause);
      current.video.removeEventListener("play", current.onVideoPlay);
      current.video.removeEventListener("ended", current.onVideoEnded);
      current.video.removeEventListener("emptied", current.onVideoEmptied);
      current.video.playbackRate = current.originalPlaybackRate;
      current.video.loop = current.originalLoop;
    }

    if (current.stream) {
      current.stream.getTracks().forEach((track) => track.stop());
    }
  }

  function finishRecording() {
    if (!session || session.stopping) return;
    session.stopping = true;

    setState({ status: DOWNLOAD_STATUS.FINALIZING });

    if (session.recorder && session.recorder.state !== "inactive") {
      try {
        session.recorder.stop();
      } catch (err) {
        console.warn("Error stopping MediaRecorder:", err);
        cleanupSession();
        resetState(t("errFinalizeFailed"));
      }
    } else {
      cleanupSession();
      resetState();
    }
  }

  function cancelDownload() {
    if (!session) {
      if (state.status !== DOWNLOAD_STATUS.IDLE) {
        resetState();
      }
      return;
    }

    const current = session;
    current.cancelled = true;
    current.stopping = true;

    if (current.recorder && current.recorder.state !== "inactive") {
      try {
        current.recorder.stop();
      } catch {
        // Ignore stop errors during cancellation
      }
    }

    cleanupSession();
    resetState();
  }

  /**
   * Records [startTime, endTime]. When fullVideoId is set, the whole looping
   * video (a Short) is recorded once and playback resumes afterwards.
   */
  async function startDownload(
    startTime,
    endTime,
    format = "video",
    { fullVideoId = null } = {},
  ) {
    if (session || state.status !== DOWNLOAD_STATUS.IDLE) {
      return { ok: false, error: t("errAlreadyDownloading") };
    }

    const isMp3 = format === "mp3";

    const start = Number(startTime);
    const end = Number(endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      return { ok: false, error: t("errInvalidRange") };
    }

    if (looper.isAdPlaying()) {
      const error = t("errWaitAdDownload");
      resetState(error);
      return { ok: false, error };
    }

    const video = looper.getVideoElement();
    if (!video) {
      const error = t("msgPlayerNotFound");
      resetState(error);
      return { ok: false, error };
    }

    if (typeof MediaRecorder === "undefined") {
      const error = t("errNoMediaRecorder");
      resetState(error);
      return { ok: false, error };
    }

    if (video.muted || video.volume === 0) {
      const error = t("errUnmuteRequired");
      resetState(error);
      return { ok: false, error };
    }

    // Stop any active loop so simpleLoop does not seek during downloading
    looper.stopLoop();
    lockPlayerControls();

    const mime = isMp3
      ? utils.pickSupportedAudioRecorderMime()
      : utils.pickSupportedRecorderMime();
    const height = video.videoHeight || 0;
    const qualityLabel = isMp3
      ? "MP3 192kbps"
      : height
        ? `${height}p ${mime.label}`
        : mime.label;
    const total = end - start;

    setState({
      status: DOWNLOAD_STATUS.PREPARING,
      startTime: start,
      endTime: end,
      elapsed: 0,
      total,
      qualityLabel,
      error: null,
    });

    // Read the title now: it changes if the user navigates while finalizing
    const naming = { title: document.title, fullVideoId };
    const originalPlaybackRate = video.playbackRate || 1;
    video.playbackRate = 1;

    await waitForSeek(video, start);

    // Guard against cancellation or ad starting during seek
    if (state.status !== DOWNLOAD_STATUS.PREPARING) {
      video.playbackRate = originalPlaybackRate;
      return { ok: false, cancelled: true, error: t("errDownloadCancelled") };
    }

    if (looper.isAdPlaying()) {
      video.playbackRate = originalPlaybackRate;
      const error = t("errAdStarted");
      resetState(error);
      return { ok: false, error };
    }

    let stream;
    try {
      stream = captureVideoStream(video);
    } catch (err) {
      video.playbackRate = originalPlaybackRate;
      const error =
        err?.name === "SecurityError"
          ? t("errDrmProtected")
          : t("errCaptureFailed");
      resetState(error);
      return { ok: false, error };
    }

    if (!stream || stream.getTracks().length === 0) {
      video.playbackRate = originalPlaybackRate;
      const error = t("errNoTracks");
      resetState(error);
      return { ok: false, error };
    }

    let recordStream = stream;
    if (isMp3) {
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((track) => track.stop());
        video.playbackRate = originalPlaybackRate;
        const error = t("errNoAudioTrack");
        resetState(error);
        return { ok: false, error };
      }
      recordStream = new MediaStream(audioTracks);
    }

    let recorder;
    try {
      recorder = new MediaRecorder(
        recordStream,
        buildRecorderOptions(video, mime, isMp3)
      );
    } catch {
      try {
        recorder = new MediaRecorder(recordStream);
      } catch {
        stream.getTracks().forEach((track) => track.stop());
        video.playbackRate = originalPlaybackRate;
        const error = t("errRecorderInit");
        resetState(error);
        return { ok: false, error };
      }
    }

    const chunks = [];
    let previousTime = start;

    const currentSession = {
      video,
      stream,
      recorder,
      mime,
      startTime: start,
      endTime: end,
      originalPlaybackRate,
      originalLoop: video.loop,
      cancelled: false,
      stopping: false,
      onTimeUpdate: () => {
        if (!session || session.stopping || looper.isAdPlaying()) return;
        const { currentTime } = video;
        if (fullVideoId && utils.hasLoopedBack(previousTime, currentTime, end)) {
          finishRecording();
          return;
        }
        previousTime = currentTime;
        // YouTube turns looping back on; keep it off so "ended" fires on time
        if (fullVideoId) video.loop = false;

        const elapsed = utils.clamp(currentTime - start, 0, total);
        setState({ elapsed });

        // A full video stops on "ended" so its last frames are kept
        if (!fullVideoId && currentTime >= end - END_THRESHOLD_SEC) {
          video.pause();
          finishRecording();
        }
      },
      onVideoPause: () => {
        // Browsers also fire "pause" right before "ended"
        if (!session || session.stopping || looper.isAdPlaying() || video.ended) return;
        if (recorder.state === "recording") {
          recorder.pause();
          setState({ status: DOWNLOAD_STATUS.PAUSED_USER });
        }
      },
      onVideoPlay: () => {
        if (!session || session.stopping || looper.isAdPlaying()) return;
        if (recorder.state === "paused") {
          recorder.resume();
          setState({ status: DOWNLOAD_STATUS.RECORDING });
        }
      },
      onVideoEnded: () => {
        if (!session || session.stopping || looper.isAdPlaying()) return;
        finishRecording();
      },
      onVideoEmptied: () => {
        // The player loaded another video into the same element (e.g. a swipe)
        if (fullVideoId) cancelDownload();
      },
    };

    session = currentSession;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      cleanupSession();
      resetState(t("errRecorderError"));
    };

    recorder.onstop = async () => {
      const wasCancelled = currentSession.cancelled;
      const recordedElapsed = state.elapsed > 0 ? state.elapsed : total;
      cleanupSession();

      if (fullVideoId && !wasCancelled) {
        Promise.resolve(video.play()).catch(() => {});
      }

      if (wasCancelled) {
        resetState();
        return;
      }

      if (chunks.length === 0) {
        resetState(t("errNoMediaData"));
        return;
      }

      if (isMp3) {
        setState({ status: DOWNLOAD_STATUS.FINALIZING });
        try {
          const rawAudioBlob = new Blob(chunks, {
            type: recorder.mimeType || mime.mimeType || "audio/webm",
          });
          const mp3Blob = await utils.encodeAudioBlobToMp3(rawAudioBlob, 192);
          const filename = buildOutputFilename(naming, recordedElapsed, "mp3");
          utils.triggerBlobDownload(mp3Blob, filename);
          resetState();
        } catch (err) {
          console.warn("MP3 encoding failed:", err);
          resetState(t("errMp3EncodeFailed"));
        }
        return;
      }

      const blobType = recorder.mimeType || mime.mimeType || "video/mp4";
      const extension = blobType.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: blobType });
      const filename = buildOutputFilename(naming, recordedElapsed, extension);

      utils.triggerBlobDownload(blob, filename);
      resetState();
    };

    video.addEventListener("timeupdate", currentSession.onTimeUpdate);
    video.addEventListener("pause", currentSession.onVideoPause);
    video.addEventListener("play", currentSession.onVideoPlay);
    video.addEventListener("ended", currentSession.onVideoEnded);
    video.addEventListener("emptied", currentSession.onVideoEmptied);
    if (fullVideoId) video.loop = false;

    try {
      recorder.start(250);
      await video.play();
      setState({ status: DOWNLOAD_STATUS.RECORDING });
      return { ok: true, qualityLabel };
    } catch {
      cancelDownload();
      const error = t("errPlaybackStart");
      resetState(error);
      return { ok: false, error };
    }
  }

  /**
   * Records the current Short from start to finish.
   */
  function startFullDownload(format = "video") {
    const fullVideoId = platform.getShortsId?.();
    const duration = looper.getVideoElement()?.duration;
    if (!fullVideoId || !Number.isFinite(duration)) {
      return Promise.resolve({ ok: false, error: t("msgPlayerNotFound") });
    }
    return startDownload(0, duration, format, { fullVideoId });
  }

  looper.subscribe((looperStatus) => {
    if (!session || session.stopping) return;

    if (looperStatus.isAdPlaying) {
      // The player may already have paused the recorder just before the ad
      if (session.recorder.state === "recording") {
        session.recorder.pause();
      }
      if (session.recorder.state === "paused") {
        setState({ status: DOWNLOAD_STATUS.PAUSED_AD });
      }
      return;
    }

    if (
      state.status === DOWNLOAD_STATUS.PAUSED_AD &&
      session.recorder.state === "paused"
    ) {
      session.recorder.resume();
      setState({ status: DOWNLOAD_STATUS.RECORDING });
    }
  });

  platform.onNavigate(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      cancelDownload();
    }
  });

  window.__segmentDownloader = {
    STATUS: DOWNLOAD_STATUS,
    startDownload,
    startFullDownload,
    cancelDownload,
    getState,
    subscribe,
  };
})();
