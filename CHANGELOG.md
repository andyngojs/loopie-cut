# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- YouTube Shorts download (`shorts-ui.js`, `assets/css/shorts.css`): a **Download** button under **Share** in the Shorts action bar opens a tooltip with **MP4** and **MP3**, shows progress while the whole Short is captured, and cancels on click or swipe.

- Chinese captions (`caption-ui.js`, `background.js`, `offscreen/`): an overlay with Chinese, Pinyin, and English / Vietnamese translations. Uses the video's own Chinese subtitles when available, and otherwise recognizes the speech on the device with SenseVoice, including on muted videos. Captions of a looping segment are recognized once and then shown in sync.
- Background download of the 239 MB speech model on install, with resume, integrity check, and progress and **Download** / **Delete** controls in the popup. Chrome removes the model when the extension is uninstalled.

### Fixed

- Pause segment capture during ads and while the video is paused, so neither ends up in the downloaded file.
- Disable the popup's start / end time inputs and **Now** buttons while a segment is looping.
- Resolve the visible Shorts player instead of the hidden watch-page player on `/shorts/` pages.
- Show the finalizing state while a download is being processed, and stop cancelling during preparation from throwing an error.

## [1.1.0] - 2026-12-19

### Added

- Multi-platform support for **Bilibili** (`bilibili.com` including `/video/BV...`, `/en/video/BV...`, `/bangumi/play/...`, and `bilibili.tv`) via a dynamic Platform Adapter layer (`platforms/base.js`, `platforms/youtube.js`, `platforms/bilibili.js`, `platforms/registry.js`) with centralized fallback `SELECTORS` for easy maintenance.
- Active platform indicator (`YouTube` / `Bilibili`) displayed on both the on-page timeline header and the extension popup, with updated `en` / `vi` / `zh` (`哔哩哔哩（Bilibili）`) localizations.
- Bilibili Storyboard preview support (`parseBilibiliVideoshot` via `/x/player/videoshot`) integrated into the timeline filmstrip, hover/drag preview, and zoom viewport, plus unit tests (`tests/platforms.test.js`).
- Timeline Zoom In / Zoom Out & Pan (`utils/timeline-zoom.js`) with header zoom controls (`−`, `1x`, `+`, `Fit`), `Ctrl/Cmd + Wheel` cursor-anchored zoom, `Shift + Wheel` / horizontal pan, edge auto-pan while dragging handles, minimap scrollbar, and viewport-synced Storyboard filmstrip + unit tests (`tests/timeline-zoom.test.js`).
- Standalone YouTube Storyboard preview module (`storyboard-bridge.js`, `utils/storyboard.js`, `storyboard-ui.js`, `assets/css/storyboard.css`) adding a responsive filmstrip track and floating frame + timestamp preview on hover/drag, with smart sheet caching/prefetching and fallback when unavailable.
- Unified **Loop this segment** / **Stop loop** toggle button in the popup synced in real time with the on-page timeline (`STATE_CHANGED`).

### Fixed

- Reset persisted playback speed back to **1x (Normal)** on page load/reload for both YouTube (`movie_player.setPlaybackRate(1)` + clearing `yt-player-playback-rate`) and Bilibili (`bpx_player_profile` + HTML5 video rate) without interfering with manual speed changes afterwards.
- Auto-return to `startTime` when seeking outside an active loop (before start or after end via YouTube player, shortcuts, or extension timeline), while allowing handle drag previews.
- Reschedule the active loop timer when seeking inside the loop range or changing `playbackRate`.

## [1.0.0] - 2026-12-15

### Added

- Precision YouTube segment looping (`simpleLoop`) supporting seconds (`16`, `364`) and `mm:ss` / `hh:mm:ss` (`0:16`, `6:04`) formats, with quick **Now** buttons in the extension popup.
- Ad-aware loop timing that monitors `#movie_player` (`ad-showing` / `ad-interrupting`), pauses the loop timer during ads, and resumes automatically once the main video returns.
- Playback rate awareness so loop intervals scale automatically with YouTube's active `playbackRate`.
- On-page timeline editor injected below the YouTube player (`ytd-watch-flexy #below`) with Light/Dark theme adaptation, draggable Start/End handles and selection window, live playhead, **Set Start**, **Set End**, **Reset**, **Hide / Show**, and **Loop this segment** controls.
- Client-side **Video (MP4 / WebM)** segment export matching YouTube's active resolution (up to 4K, adaptive bitrate up to 35 Mbps) with live `0%–100%` progress and player/shortcut locking during capture.
- Client-side **Audio (MP3)** segment export encoding 192 kbps `.mp3` files locally using bundled `lamejs`.
- Multi-language UI (`i18n`) supporting **English (`en`)**, **Tiếng Việt (`vi`)**, and **中文 (`zh`)** with automatic browser language detection (`Auto (Browser)`), modularized locale files under `utils/locales/`, and live sync across open YouTube tabs.
- Popup persistence via `chrome.storage.local` (`showTimelineUI`, `loopieLanguage`, and loop inputs).
- Automated extension build and ZIP packaging pipeline (`scripts/build.mjs`, `npm run build`, `npm run clean`) outputting minified `dist/` and `release/loopie-cut-v1.0.0.zip` with SHA-256 verification.
- Product landing page with an interactive timeline demo on the `docs` branch (`https://andyngojs.github.io/loopie-cut/`).
