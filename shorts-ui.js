(() => {
  const platform = globalThis.LoopiePlatform;
  const downloader = window.__segmentDownloader;
  const i18n = globalThis.LoopieI18n;
  if (!platform?.mountShortsAction || !downloader) return;

  const t = (key, params) => (i18n ? i18n.t(key, params) : key);

  const HOST_ID = "loopie-shorts-host";
  const MOUNT_THROTTLE_MS = 200;
  const { STATUS } = downloader;

  const CSS_CLASSES = {
    busy: "loopie-shorts--busy",
    open: "loopie-shorts__tooltip--open",
    hidden: "loopie-shorts__error--hidden",
  };

  let hostEl = null;
  let ui = null;
  let mountObserver = null;
  let mountTimerId = null;
  let isOpen = false;
  let error = null;
  let download = downloader.getState();

  function isBusy() {
    return download.status !== STATUS.IDLE;
  }

  function buildTemplate() {
    return `
      <button type="button" class="loopie-shorts__btn" data-ref="btn" aria-haspopup="menu" aria-expanded="false">
        <svg class="loopie-shorts__icon loopie-shorts__icon--download" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" />
        </svg>
        <svg class="loopie-shorts__icon loopie-shorts__icon--cancel" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 7 10 10M17 7 7 17" />
        </svg>
      </button>
      <span class="loopie-shorts__label" data-ref="label"></span>
      <div class="loopie-shorts__tooltip" data-ref="tooltip">
        <div role="menu">
          <button type="button" class="loopie-shorts__item" data-format="video" role="menuitem">
            <span class="loopie-shorts__item-title" data-i18n="downloadVideoTitle"></span>
            <span class="loopie-shorts__item-desc" data-i18n="downloadVideoDesc"></span>
          </button>
          <button type="button" class="loopie-shorts__item" data-format="mp3" role="menuitem">
            <span class="loopie-shorts__item-title" data-i18n="downloadMp3Title"></span>
            <span class="loopie-shorts__item-desc" data-i18n="downloadMp3Desc"></span>
          </button>
        </div>
        <p class="loopie-shorts__error" data-ref="error" role="alert"></p>
        <p class="loopie-shorts__note" data-i18n="shortsRightsNote"></p>
      </div>
    `;
  }

  function getLabel() {
    if (!isBusy()) return t("shortsDownloadBtn");
    if (download.status === STATUS.PREPARING) return "…";
    if (download.status === STATUS.FINALIZING) return "100%";
    return `${getPercent()}%`;
  }

  function getPercent() {
    if (download.status === STATUS.FINALIZING) return 100;
    if (!(download.total > 0)) return 0;
    return Math.min(Math.round((download.elapsed / download.total) * 100), 100);
  }

  function render() {
    if (!ui) return;
    const busy = isBusy();
    const title = t(busy ? "cancelDownloadBtn" : "shortsDownloadTitle");

    hostEl.classList.toggle(CSS_CLASSES.busy, busy);
    hostEl.style.setProperty("--loopie-progress", `${getPercent()}%`);
    ui.btn.title = title;
    ui.btn.setAttribute("aria-label", title);
    ui.btn.setAttribute("aria-expanded", String(isOpen));
    ui.btn.disabled = download.status === STATUS.FINALIZING;
    ui.label.textContent = getLabel();
    ui.tooltip.classList.toggle(CSS_CLASSES.open, isOpen);
    ui.error.textContent = error || "";
    ui.error.classList.toggle(CSS_CLASSES.hidden, !error);
  }

  function setOpen(open, nextError = null) {
    isOpen = open;
    error = nextError;
    render();
  }

  async function handleFormat(format) {
    setOpen(false);
    const result = await downloader.startFullDownload(format);
    if (!result.ok && !result.cancelled) {
      setOpen(true, result.error);
    }
  }

  function handleClick(event) {
    // Keep clicks away from YouTube's own Shorts handlers
    event.stopPropagation();

    const format = event.target.closest("[data-format]")?.dataset.format;
    if (format) {
      void handleFormat(format);
      return;
    }
    if (!ui.btn.contains(event.target)) return;

    if (isBusy()) {
      downloader.cancelDownload();
    } else {
      setOpen(!isOpen);
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape" && isOpen) {
      setOpen(false);
      ui.btn.focus();
    }
    // Stops YouTube from also treating Space / Enter as player shortcuts
    if (["Escape", "Enter", " "].includes(event.key)) {
      event.stopPropagation();
    }
  }

  function createHost() {
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.className = "loopie-shorts";
    hostEl.innerHTML = buildTemplate();
    const get = (name) => hostEl.querySelector(`[data-ref="${name}"]`);
    ui = {
      btn: get("btn"),
      label: get("label"),
      tooltip: get("tooltip"),
      error: get("error"),
    };
    hostEl.addEventListener("click", handleClick);
    hostEl.addEventListener("keydown", handleKeydown);
    hostEl.setAttribute("data-theme", platform.detectTheme());
    i18n?.applyDomTranslations(hostEl);
    render();
  }

  function syncMount() {
    if (!platform.isShortsPage()) {
      mountObserver?.disconnect();
      mountObserver = null;
      hostEl?.remove();
      return;
    }

    if (!hostEl) createHost();
    platform.mountShortsAction(hostEl);

    // YouTube renders the action bar late and may rebuild it at any time
    if (!mountObserver) {
      mountObserver = new MutationObserver(scheduleMount);
      mountObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function scheduleMount() {
    if (mountTimerId !== null) return;
    mountTimerId = setTimeout(() => {
      mountTimerId = null;
      syncMount();
    }, MOUNT_THROTTLE_MS);
  }

  downloader.subscribe((nextDownload) => {
    const hasNewError =
      Boolean(nextDownload.error) && nextDownload.error !== download.error;
    download = nextDownload;
    if (hasNewError && platform.isShortsPage()) {
      setOpen(true, nextDownload.error);
    } else {
      render();
    }
  });

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (isOpen && !hostEl.contains(event.target)) setOpen(false);
    },
    true,
  );

  platform.observeTheme((theme) => hostEl?.setAttribute("data-theme", theme));

  platform.onNavigate(() => {
    setOpen(false);
    syncMount();
  });

  // timeline-ui.js runs i18n.init(); this picks up the saved language
  i18n?.subscribe(() => {
    if (!hostEl) return;
    i18n.applyDomTranslations(hostEl);
    render();
  });

  syncMount();
})();
