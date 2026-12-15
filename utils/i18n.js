(() => {
  const LANGUAGE_STORAGE_KEY = "loopieLanguage";

  const TRANSLATIONS = {
    en: {
      popupSubtitle: "Cut, loop & export YouTube clips",
      startTimeLabel: "Start time",
      endTimeLabel: "End time",
      startPlaceholder: "0:16 or 16",
      endPlaceholder: "6:04 or 364",
      nowBtn: "Now",
      nowBtnTitle: "Use current video time",
      formatHintPrefix: "Format: seconds (",
      formatHintMiddle: ") or",
      onPageTimelineLabel: "On-page timeline UI",
      languageLabel: "Language",
      langAuto: "Auto (Browser)",
      langEn: "English",
      langVi: "Tiếng Việt",
      startLoopBtn: "Start Loop",
      stopBtn: "Stop",
      statusIdle: "Idle",
      statusLooping: "Looping",
      statusPausedAd: "Paused (Ad)",
      statusPaused: "Paused",
      statusRecording: "Downloading",
      msgLoopingRange: "Looping {start} → {end}",
      msgAdWillLoop: "Ad playing — will loop {start} → {end} after ad.",
      msgOpenVideo: "Open a YouTube video to start looping.",
      msgAdCanSetLoop: "Ad is playing — you can still set your loop now.",
      msgOpenYouTubeTab: "Open a YouTube tab (and reload if just installed).",
      msgAdWaitCapture:
        "Ad is playing — wait for the main video to capture time.",
      msgNoCurrentTime: "Could not read current video time.",
      msgInvalidStart: "Please enter a valid start time.",
      msgEndGreaterStart: "End time must be greater than start time.",
      msgExceedsDuration: "End time exceeds video length ({duration}).",
      msgLoopFailed: "Failed to start loop.",
      msgCannotReachReload:
        "Could not reach YouTube player. Reload the tab and try again.",
      msgLoopStopped: "Loop stopped.",
      msgCannotReach: "Could not reach YouTube player.",
      msgPlayerNotFound: "YouTube player not found!",
      hideBtn: "Hide",
      showBtn: "Show",
      dragSegmentTitle: "Drag to move segment",
      ariaStartTime: "Loop start time",
      ariaEndTime: "Loop end time",
      setStartBtn: "Set Start",
      setEndBtn: "Set End",
      resetBtn: "Reset",
      downloadSegmentBtn: "Download segment ▾",
      cancelDownloadBtn: "Cancel download",
      downloadVideoTitle: "Video (MP4)",
      downloadVideoDesc: "Current YouTube quality",
      downloadMp3Title: "Audio (MP3)",
      downloadMp3Desc: "192 kbps audio only",
      loopSegmentBtn: "Loop this segment",
      stopLoopBtn: "Stop loop",
      noticePreparing: "Preparing download{spec}…",
      noticePausedAdDownload:
        "Paused for ad ({progress}{spec}) — will resume automatically.",
      noticePausedUserDownload:
        "Downloading paused ({progress}{spec}) — press play to continue.",
      noticeFinalizing: "Finalizing download 100%{spec}…",
      noticeDownloading: "Downloading segment {progress}{spec}…",
      noticeAdResumeLoop:
        "Ad is playing — loop will resume automatically when the main video continues.",
      noticeAdUnlockTimeline:
        "Ad is playing — timeline will unlock when the main video starts.",
      noticeTimelineUnavailable:
        "Timeline unavailable for this video (loading or live stream).",
      errAlreadyDownloading: "A segment download is already in progress.",
      errInvalidRange: "Invalid segment range.",
      errWaitAdDownload: "Wait for the ad to finish before downloading.",
      errNoMediaRecorder: "Downloading is not supported in this browser.",
      errUnmuteRequired:
        "Unmute the video before downloading so audio is included.",
      errDownloadCancelled: "Download was cancelled.",
      errAdStarted: "An ad started before downloading could begin.",
      errDrmProtected: "Cannot download DRM-protected or restricted video.",
      errCaptureFailed: "Could not download video stream from player.",
      errNoTracks: "No audio/video tracks available to download.",
      errNoAudioTrack: "No audio track available to download MP3.",
      errRecorderInit: "Failed to initialize download.",
      errRecorderError: "Download failed due to a browser processing error.",
      errNoMediaData: "No media data was downloaded.",
      errMp3EncodeFailed: "Failed to convert to MP3.",
      errPlaybackStart: "Could not start video playback for download.",
      errFinalizeFailed: "Failed to finalize video download.",
    },

    vi: {
      popupSubtitle: "Cắt, lặp & tải đoạn video YouTube",
      startTimeLabel: "Thời gian bắt đầu",
      endTimeLabel: "Thời gian kết thúc",
      startPlaceholder: "0:16 hoặc 16",
      endPlaceholder: "6:04 hoặc 364",
      nowBtn: "Hiện tại",
      nowBtnTitle: "Lấy thời gian hiện tại của video",
      formatHintPrefix: "Định dạng: giây (",
      formatHintMiddle: ") hoặc",
      onPageTimelineLabel: "Thanh timeline trên trang",
      languageLabel: "Ngôn ngữ",
      langAuto: "Tự động (Trình duyệt)",
      langEn: "English",
      langVi: "Tiếng Việt",
      startLoopBtn: "Bắt đầu lặp",
      stopBtn: "Dừng",
      statusIdle: "Chờ",
      statusLooping: "Đang lặp",
      statusPausedAd: "Tạm dừng (QC)",
      statusPaused: "Tạm dừng",
      statusRecording: "Đang tải",
      msgLoopingRange: "Đang lặp {start} → {end}",
      msgAdWillLoop:
        "Đang phát quảng cáo — sẽ lặp {start} → {end} sau khi hết QC.",
      msgOpenVideo: "Hãy mở một video YouTube để bắt đầu lặp.",
      msgAdCanSetLoop:
        "Đang phát quảng cáo — bạn vẫn có thể đặt đoạn lặp ngay lúc này.",
      msgOpenYouTubeTab: "Hãy mở tab YouTube (và tải lại trang nếu vừa cài).",
      msgAdWaitCapture:
        "Đang phát quảng cáo — hãy đợi video chính để lấy thời gian.",
      msgNoCurrentTime: "Không thể đọc thời gian hiện tại của video.",
      msgInvalidStart: "Vui lòng nhập thời gian bắt đầu hợp lệ.",
      msgEndGreaterStart: "Thời gian kết thúc phải lớn hơn thời gian bắt đầu.",
      msgExceedsDuration:
        "Thời gian kết thúc vượt quá độ dài video ({duration}).",
      msgLoopFailed: "Không thể bắt đầu lặp.",
      msgCannotReachReload:
        "Không kết nối được trình phát YouTube. Hãy tải lại tab và thử lại.",
      msgLoopStopped: "Đã dừng lặp.",
      msgCannotReach: "Không kết nối được trình phát YouTube.",
      msgPlayerNotFound: "Không tìm thấy YouTube player!",
      hideBtn: "Ẩn",
      showBtn: "Hiện",
      dragSegmentTitle: "Kéo để di chuyển đoạn đã chọn",
      ariaStartTime: "Thời gian bắt đầu lặp",
      ariaEndTime: "Thời gian kết thúc lặp",
      setStartBtn: "Đặt đầu",
      setEndBtn: "Đặt cuối",
      resetBtn: "Đặt lại",
      downloadSegmentBtn: "Tải đoạn này ▾",
      cancelDownloadBtn: "Hủy tải",
      downloadVideoTitle: "Video (MP4)",
      downloadVideoDesc: "Chất lượng YouTube hiện tại",
      downloadMp3Title: "Âm thanh (MP3)",
      downloadMp3Desc: "Chỉ âm thanh 192 kbps",
      loopSegmentBtn: "Lặp đoạn này",
      stopLoopBtn: "Dừng lặp",
      noticePreparing: "Đang chuẩn bị tải{spec}…",
      noticePausedAdDownload:
        "Tạm dừng do quảng cáo ({progress}{spec}) — sẽ tự tiếp tục.",
      noticePausedUserDownload:
        "Đã tạm dừng tải ({progress}{spec}) — bấm phát để tiếp tục.",
      noticeFinalizing: "Đang hoàn tất file tải 100%{spec}…",
      noticeDownloading: "Đang tải đoạn video {progress}{spec}…",
      noticeAdResumeLoop:
        "Đang phát quảng cáo — vòng lặp sẽ tự tiếp tục khi hết quảng cáo.",
      noticeAdUnlockTimeline:
        "Đang phát quảng cáo — thanh timeline sẽ mở khóa khi vào video chính.",
      noticeTimelineUnavailable:
        "Không khả dụng cho video này (đang tải hoặc phát trực tiếp).",
      errAlreadyDownloading: "Đang có tiến trình tải đoạn video khác.",
      errInvalidRange: "Khoảng thời gian không hợp lệ.",
      errWaitAdDownload: "Hãy đợi quảng cáo kết thúc trước khi tải.",
      errNoMediaRecorder: "Trình duyệt không hỗ trợ tải xuống video.",
      errUnmuteRequired: "Hãy bật tiếng video trước khi tải để có âm thanh.",
      errDownloadCancelled: "Đã hủy tải xuống.",
      errAdStarted: "Quảng cáo xuất hiện trước khi bắt đầu tải.",
      errDrmProtected: "Không thể tải video được bảo vệ bản quyền (DRM).",
      errCaptureFailed: "Không thể tải luồng video từ trình phát.",
      errNoTracks: "Không có luồng âm thanh/video để tải.",
      errNoAudioTrack: "Không có luồng âm thanh để tải MP3.",
      errRecorderInit: "Không thể khởi tạo tiến trình tải xuống.",
      errRecorderError: "Quá trình tải gặp lỗi xử lý của trình duyệt.",
      errNoMediaData: "Không tải được dữ liệu media nào.",
      errMp3EncodeFailed: "Không thể chuyển đổi sang MP3.",
      errPlaybackStart: "Không thể phát video để bắt đầu tải.",
      errFinalizeFailed: "Không thể hoàn tất file tải xuống.",
    },
  };

  function detectBrowserLanguage() {
    const raw =
      (typeof chrome !== "undefined" && chrome.i18n?.getUILanguage?.()) ||
      navigator.language ||
      "en";
    return raw.toLowerCase().startsWith("vi") ? "vi" : "en";
  }

  function resolveLanguage(preference) {
    if (preference === "en" || preference === "vi") {
      return preference;
    }
    return detectBrowserLanguage();
  }

  let currentPreference = "auto";
  let currentLang = detectBrowserLanguage();
  const listeners = new Set();

  function setLanguage(preference) {
    currentPreference =
      preference === "en" || preference === "vi" ? preference : "auto";
    const nextLang = resolveLanguage(currentPreference);
    const changed = nextLang !== currentLang;
    currentLang = nextLang;

    if (changed) {
      listeners.forEach((listener) => {
        try {
          listener(currentLang, currentPreference);
        } catch (err) {
          console.warn("LoopieI18n listener error:", err);
        }
      });
    }

    return currentLang;
  }

  function getLanguage() {
    return currentLang;
  }

  function getPreference() {
    return currentPreference;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function t(key, params = {}) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
    const template = dict[key] ?? TRANSLATIONS.en[key] ?? key;

    return template.replace(/\{(\w+)\}/g, (_match, name) =>
      name in params ? String(params[name]) : "",
    );
  }

  function applyDomTranslations(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    root.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.title = t(el.dataset.i18nTitle);
    });
    root.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    });
  }

  async function init() {
    try {
      const saved = await chrome.storage.local.get({
        [LANGUAGE_STORAGE_KEY]: "auto",
      });
      setLanguage(saved[LANGUAGE_STORAGE_KEY]);
    } catch {
      setLanguage("auto");
    }
    return currentLang;
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !(LANGUAGE_STORAGE_KEY in changes)) return;
      setLanguage(changes[LANGUAGE_STORAGE_KEY].newValue);
    });
  }

  globalThis.LoopieI18n = {
    LANGUAGE_STORAGE_KEY,
    detectBrowserLanguage,
    resolveLanguage,
    setLanguage,
    getLanguage,
    getPreference,
    subscribe,
    t,
    applyDomTranslations,
    init,
  };
})();
