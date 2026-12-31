const { parseTime, formatTime, blockContextMenuAndInspect } =
  globalThis.SegmentLooperUtils;
const i18n = globalThis.LoopieI18n;
const { t } = i18n;

const STORAGE_KEY = "segmentLooperInputs";
const TIMELINE_ENABLED_KEY = "showTimelineUI";
const CAPTION_ENABLED_KEY = "captionEnabled";
const CAPTION_SHOW_EN_KEY = "captionShowEnglish";
const CAPTION_SHOW_VI_KEY = "captionShowVietnamese";
const CAPTION_MODEL_KEY = "captionModel";
const CAPTION_MODEL_SIZE = "239 MB";

const MESSAGE_TYPES = {
  GET_STATUS: "GET_STATUS",
  START_LOOP: "START_LOOP",
  STOP_LOOP: "STOP_LOOP",
  STATE_CHANGED: "STATE_CHANGED",
  CAPTION_MODEL_DOWNLOAD: "CAPTION_MODEL_DOWNLOAD",
  CAPTION_MODEL_DELETE: "CAPTION_MODEL_DELETE",
};

const CSS_CLASSES = {
  statusBase: "looper__status",
  statusIdle: "looper__status--idle",
  statusActive: "looper__status--active",
  statusPaused: "looper__status--paused",
  btnBase: "btn",
  btnPrimary: "btn--primary",
  btnStop: "btn--stop",
  messageBase: "looper__message",
  messageModifier: {
    info: "looper__message--info",
    success: "looper__message--success",
    error: "looper__message--error",
  },
};

const dom = {
  form: document.getElementById("loopForm"),
  startInput: document.getElementById("startTime"),
  endInput: document.getElementById("endTime"),
  setStartCurrentBtn: document.getElementById("setStartCurrent"),
  setEndCurrentBtn: document.getElementById("setEndCurrent"),
  timelineToggle: document.getElementById("timelineToggle"),
  captionToggle: document.getElementById("captionToggle"),
  captionOptions: document.getElementById("captionOptions"),
  captionEnOption: document.getElementById("captionEnOption"),
  captionViOption: document.getElementById("captionViOption"),
  captionShowEn: document.getElementById("captionShowEn"),
  captionShowVi: document.getElementById("captionShowVi"),
  captionModelStatus: document.getElementById("captionModelStatus"),
  captionModelBtn: document.getElementById("captionModelBtn"),
  languageSelect: document.getElementById("languageSelect"),
  loopBtn: document.getElementById("loopBtn"),
  statusBadge: document.getElementById("statusBadge"),
  platformRow: document.getElementById("platformRow"),
  platformText: document.getElementById("platformText"),
  messageEl: document.getElementById("message"),
};

let videoDuration = NaN;
let activeLoopState = null;
let isPlayerReady = false;
let activeTabId = null;
let captionModel = null; // { status, progress }, written by background.js

function renderMessage(text, variant = "info") {
  dom.messageEl.textContent = text;
  if (!text) {
    dom.messageEl.className = CSS_CLASSES.messageBase;
    return;
  }

  const modifier = CSS_CLASSES.messageModifier[variant] || "";
  dom.messageEl.className = `${CSS_CLASSES.messageBase} ${modifier}`.trim();
}

function renderLoopState(activeLoop, { isAdPlaying = false } = {}) {
  activeLoopState = activeLoop || null;
  updateControls();

  if (activeLoopState && isAdPlaying) {
    dom.statusBadge.textContent = t("statusPausedAd");
    dom.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusPaused}`;
    dom.loopBtn.textContent = t("stopLoopBtn");
    dom.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnStop}`;
    renderMessage(
      t("msgAdWillLoop", {
        start: formatTime(activeLoopState.startTime),
        end: formatTime(activeLoopState.endTime),
      }),
      "info"
    );
    return;
  }

  if (activeLoopState) {
    dom.statusBadge.textContent = t("statusLooping");
    dom.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusActive}`;
    dom.loopBtn.textContent = t("stopLoopBtn");
    dom.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnStop}`;
    renderMessage(
      t("msgLoopingRange", {
        start: formatTime(activeLoopState.startTime),
        end: formatTime(activeLoopState.endTime),
      }),
      "success"
    );
    return;
  }

  dom.statusBadge.textContent = t("statusIdle");
  dom.statusBadge.className = `${CSS_CLASSES.statusBase} ${CSS_CLASSES.statusIdle}`;
  dom.loopBtn.textContent = t("loopSegmentBtn");
  dom.loopBtn.className = `${CSS_CLASSES.btnBase} ${CSS_CLASSES.btnPrimary}`;
}

function updateControls() {
  // The range cannot be edited while it is looping
  const isLooping = Boolean(activeLoopState);
  dom.startInput.disabled = isLooping;
  dom.endInput.disabled = isLooping;
  dom.setStartCurrentBtn.disabled = isLooping || !isPlayerReady;
  dom.setEndCurrentBtn.disabled = isLooping || !isPlayerReady;
  dom.loopBtn.disabled = !isPlayerReady;
}

function setControlsEnabled(enabled) {
  isPlayerReady = enabled;
  updateControls();
}

async function saveInputs() {
  try {
    await chrome.storage.local.set({
      [STORAGE_KEY]: {
        start: dom.startInput.value,
        end: dom.endInput.value,
      },
    });
  } catch (err) {
    console.warn("Could not save inputs:", err);
  }
}

function renderCaptionOptions() {
  if (!dom.captionOptions || !dom.captionToggle) return;
  const enabled = Boolean(dom.captionToggle.checked);
  dom.captionOptions.classList.toggle(
    "looper__caption-options--hidden",
    !enabled,
  );
  // In Vietnamese UI, English is always shown by default and Vietnamese is toggleable.
  // In English & Chinese UI, both English and Vietnamese are toggleable.
  const isVi = i18n.getLanguage() === "vi";
  dom.captionEnOption?.classList.toggle("looper__checkbox--hidden", isVi);
}

function renderCaptionModel() {
  const status = captionModel?.status;
  const views = {
    downloading: ["captionModelStatusDownloading", "captionModelCancel"],
    ready: ["captionModelStatusReady", "captionModelDelete"],
    error: ["captionModelStatusError", "captionModelRetry"],
  };
  const [statusKey, buttonKey] = views[status] || [
    "captionModelStatusMissing",
    "captionModelDownload",
  ];
  dom.captionModelStatus.textContent = t(statusKey, {
    progress: `${captionModel?.progress || 0}%`,
    size: CAPTION_MODEL_SIZE,
  });
  dom.captionModelBtn.textContent = t(buttonKey);
}

async function handleCaptionModelClick() {
  const hasFiles = ["ready", "downloading"].includes(captionModel?.status);
  try {
    await chrome.runtime.sendMessage({
      type: hasFiles
        ? MESSAGE_TYPES.CAPTION_MODEL_DELETE
        : MESSAGE_TYPES.CAPTION_MODEL_DOWNLOAD,
    });
  } catch (err) {
    console.warn("Could not update the speech model:", err);
  }
}

async function restoreInputs() {
  try {
    const saved = await chrome.storage.local.get({
      [STORAGE_KEY]: null,
      [TIMELINE_ENABLED_KEY]: true,
      [CAPTION_ENABLED_KEY]: false,
      [CAPTION_SHOW_EN_KEY]: true,
      [CAPTION_SHOW_VI_KEY]: false,
      [CAPTION_MODEL_KEY]: null,
    });

    captionModel = saved[CAPTION_MODEL_KEY];
    renderCaptionModel();

    dom.timelineToggle.checked = Boolean(saved[TIMELINE_ENABLED_KEY]);
    if (dom.captionToggle) {
      dom.captionToggle.checked = Boolean(saved[CAPTION_ENABLED_KEY]);
    }
    if (dom.captionShowEn) {
      dom.captionShowEn.checked = Boolean(saved[CAPTION_SHOW_EN_KEY]);
    }
    if (dom.captionShowVi) {
      dom.captionShowVi.checked = Boolean(saved[CAPTION_SHOW_VI_KEY]);
    }
    renderCaptionOptions();

    if (!saved[STORAGE_KEY]) return;

    dom.startInput.value = saved[STORAGE_KEY].start ?? "";
    dom.endInput.value = saved[STORAGE_KEY].end ?? "";
  } catch (err) {
    console.warn("Could not restore inputs:", err);
  }
}

async function saveCaptionSetting(key, value) {
  try {
    await chrome.storage.local.set({ [key]: Boolean(value) });
  } catch (err) {
    console.warn("Could not save caption setting:", err);
  }
}

async function saveTimelineToggle(enabled) {
  try {
    await chrome.storage.local.set({ [TIMELINE_ENABLED_KEY]: enabled });
  } catch (err) {
    console.warn("Could not save timeline setting:", err);
  }
}

async function saveLanguagePreference(preference) {
  i18n.setLanguage(preference);
  document.documentElement.lang = i18n.getLanguage();
  i18n.applyDomTranslations(document);
  renderCaptionOptions();
  renderCaptionModel();

  try {
    await chrome.storage.local.set({
      [i18n.LANGUAGE_STORAGE_KEY]: preference,
    });
  } catch (err) {
    console.warn("Could not save language setting:", err);
  }

  await refreshTabStatus();
}

async function sendToActiveTab(payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    activeTabId = null;
    throw new Error("No active tab found.");
  }
  activeTabId = tab.id;
  return await chrome.tabs.sendMessage(tab.id, payload);
}

function renderPlatform(platform) {
  if (!dom.platformRow || !dom.platformText) return;
  if (platform?.id && platform?.name) {
    dom.platformRow.className = `looper__platform looper__platform--${platform.id}`;
    dom.platformText.textContent = t("watchingOnLabel", {
      platform: platform.name,
    });
  } else {
    dom.platformRow.className = "looper__platform looper__platform--unknown";
    dom.platformText.textContent = t("platformUnsupported");
  }
}

function applyTabStatus(response) {
  renderPlatform(response?.platform || null);

  if (!response?.hasPlayer) {
    setControlsEnabled(false);
    renderLoopState(null);
    renderMessage(t("msgOpenVideo"), "error");
    return;
  }

  videoDuration = response.isAdPlaying ? NaN : Number(response.duration);
  setControlsEnabled(true);

  if (response.activeLoop) {
    dom.startInput.value = formatTime(response.activeLoop.startTime);
    dom.endInput.value = formatTime(response.activeLoop.endTime);
    renderLoopState(response.activeLoop, {
      isAdPlaying: Boolean(response.isAdPlaying),
    });
  } else if (response.isAdPlaying) {
    renderLoopState(null);
    renderMessage(t("msgAdCanSetLoop"), "info");
  } else {
    renderLoopState(null);
    renderMessage("");
  }
}

async function refreshTabStatus() {
  try {
    const response = await sendToActiveTab({ type: MESSAGE_TYPES.GET_STATUS });
    applyTabStatus(response);
  } catch {
    renderPlatform(null);
    setControlsEnabled(false);
    renderLoopState(null);
    renderMessage(t("msgOpenYouTubeTab"), "error");
  }
}

async function syncWithActiveTab() {
  await i18n.init();
  dom.languageSelect.value = i18n.getPreference();
  document.documentElement.lang = i18n.getLanguage();
  i18n.applyDomTranslations(document);

  await restoreInputs();
  await refreshTabStatus();
}

async function fillWithCurrentTime(targetInput) {
  try {
    const response = await sendToActiveTab({ type: MESSAGE_TYPES.GET_STATUS });
    if (!response?.hasPlayer) {
      renderMessage(t("msgPlayerNotFound"), "error");
      return;
    }

    if (response.isAdPlaying) {
      renderMessage(t("msgAdWaitCapture"), "info");
      return;
    }

    if (!Number.isFinite(response.currentTime)) {
      renderMessage(t("msgNoCurrentTime"), "error");
      return;
    }

    targetInput.value = formatTime(response.currentTime);
    await saveInputs();
    renderMessage("");
  } catch {
    renderMessage(t("msgNoCurrentTime"), "error");
  }
}

function validateRange(startTime, endTime) {
  if (!Number.isFinite(startTime) || startTime < 0) {
    return { valid: false, field: dom.startInput, error: t("msgInvalidStart") };
  }

  if (!Number.isFinite(endTime) || endTime <= startTime) {
    return { valid: false, field: dom.endInput, error: t("msgEndGreaterStart") };
  }

  if (Number.isFinite(videoDuration) && videoDuration > 0 && endTime > videoDuration) {
    return {
      valid: false,
      field: dom.endInput,
      error: t("msgExceedsDuration", { duration: formatTime(videoDuration) }),
    };
  }

  return { valid: true };
}

async function handleFormSubmit(event) {
  event.preventDefault();

  if (activeLoopState) {
    await handleStopClick();
    return;
  }

  const startTime = parseTime(dom.startInput.value);
  const endTime = parseTime(dom.endInput.value);
  const validation = validateRange(startTime, endTime);

  if (!validation.valid) {
    renderMessage(validation.error, "error");
    validation.field.focus();
    return;
  }

  await saveInputs();

  try {
    const response = await sendToActiveTab({
      type: MESSAGE_TYPES.START_LOOP,
      startTime,
      endTime,
    });

    if (!response?.ok) {
      renderMessage(response?.error || t("msgLoopFailed"), "error");
      return;
    }

    renderLoopState(response.activeLoop, {
      isAdPlaying: Boolean(response.isAdPlaying || response.waitingForAd),
    });
  } catch {
    renderMessage(t("msgCannotReachReload"), "error");
  }
}

async function handleStopClick() {
  try {
    await sendToActiveTab({ type: MESSAGE_TYPES.STOP_LOOP });
    renderLoopState(null);
    renderMessage(t("msgLoopStopped"), "info");
  } catch {
    renderMessage(t("msgCannotReach"), "error");
  }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== MESSAGE_TYPES.STATE_CHANGED) return;
  if (activeTabId !== null && sender.tab?.id !== activeTabId) return;
  applyTabStatus(message.status);
});

dom.startInput.addEventListener("input", () => void saveInputs());
dom.endInput.addEventListener("input", () => void saveInputs());
dom.timelineToggle.addEventListener("change", (event) => {
  void saveTimelineToggle(event.target.checked);
});
dom.captionToggle?.addEventListener("change", (event) => {
  renderCaptionOptions();
  void saveCaptionSetting(CAPTION_ENABLED_KEY, event.target.checked);
});
dom.captionShowEn?.addEventListener("change", (event) => {
  void saveCaptionSetting(CAPTION_SHOW_EN_KEY, event.target.checked);
});
dom.captionShowVi?.addEventListener("change", (event) => {
  void saveCaptionSetting(CAPTION_SHOW_VI_KEY, event.target.checked);
});
dom.captionModelBtn.addEventListener("click", () => void handleCaptionModelClick());
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !(CAPTION_MODEL_KEY in changes)) return;
  captionModel = changes[CAPTION_MODEL_KEY].newValue;
  renderCaptionModel();
});
dom.languageSelect.addEventListener("change", (event) => {
  void saveLanguagePreference(event.target.value);
});
dom.setStartCurrentBtn.addEventListener("click", () => void fillWithCurrentTime(dom.startInput));
dom.setEndCurrentBtn.addEventListener("click", () => void fillWithCurrentTime(dom.endInput));
dom.form.addEventListener("submit", (event) => void handleFormSubmit(event));

blockContextMenuAndInspect(document);

document.addEventListener("DOMContentLoaded", () => void syncWithActiveTab());
