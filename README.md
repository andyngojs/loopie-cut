# LoopieCut

> Cut, loop, and download any YouTube moment with an on-page timeline—ad-free loop timing, MP4 & MP3 export.

A Manifest V3 Chrome Extension that lets you **trim**, **loop**, and **download (MP4 / MP3)** any segment of a YouTube video directly below the player or from the extension popup.

---

## Features

1. **Precision Segment Looping (`simpleLoop`)**
   - Enter start and end times in seconds (`16`, `364`) or `mm:ss` / `hh:mm:ss` (`0:16`, `6:04`).
   - Quick **Now** buttons to capture the current video timestamp.
   - Automatically accounts for YouTube's active `playbackRate`.
2. **Ad-Aware Loop Timing**
   - Watches `#movie_player` via `MutationObserver` (`ad-showing` / `ad-interrupting`).
   - Pauses the loop timer when an ad plays so **ad duration is never counted** and ads are never seeked.
   - Automatically resumes looping the main video once the ad finishes.
3. **On-Page Timeline Editor**
   - Injected directly below the YouTube player (`ytd-watch-flexy #below`) and automatically adapts to YouTube's Light/Dark theme.
   - Drag the **Start** handle, **End** handle, or **selected window** to reposition the segment; track click seeks the video; live playhead tracks playback.
   - Includes **Set Start**, **Set End**, **Reset**, **Hide / Show**, and **Loop this segment** controls.
   - Can be toggled on or off from the extension popup.
4. **Segment Download (MP4 & MP3)**
   - **Download segment ▾** dropdown supports:
     - **Video (MP4)**: Matches the active YouTube player's resolution (`720p`, `1080p`, `1440p`, `4K`, etc.) with scaled bitrate (up to 35 Mbps), falling back to WebM if needed.
     - **Audio (MP3)**: Extracts the audio track and encodes a 192 kbps `.mp3` file using `lamejs`.
   - Displays percentage progress (`0%`–`100%`) and locks YouTube's native play button, progress bar, and playback/seek shortcuts while downloading.
5. **Multi-Language Support (i18n)**
   - Defaults to the browser's UI language (`Auto (Browser)`).
   - Switchable between **English** and **Tiếng Việt** in the popup, syncing live across open YouTube tabs.
6. **UI Protection & Persistence**
   - Blocks right-click context menu and inspect shortcuts (`F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl+U`) on the extension popup (and right-click on the on-page timeline bar).
   - Persists inputs and preferences in `chrome.storage.local`.

---

## Project Structure

```text
segment-loopie/
├── manifest.json              # Chrome Extension Manifest V3 configuration
├── index.html                 # Popup UI (BEM: looper__*, btn--*)
├── popup.js                   # Popup controller, storage persistence & tab messaging
├── content.js                 # Core loop engine (simpleLoop), ad observer & shared bridge
├── segment-downloader.js      # MP4 / MP3 segment download engine & player lock
├── timeline-ui.js             # On-page timeline trimmer injected below YouTube player
├── assets/
│   └── css/
│       ├── styles.css         # Popup styles (BEM + Light/Dark theme)
│       └── timeline.css       # On-page timeline & player-lock styles (BEM)
├── utils/
│   ├── helpers.js             # Shared helpers (time parsing/formatting, MIME, download, guards)
│   └── i18n.js                # Internationalization (Auto / EN / VI)
└── vendor/
    └── lame.min.js            # Bundled MP3 encoder (192 kbps)
```

---

## Architecture & Flows

### 1. Loop & Ad-Handling Flow (`content.js`)

```mermaid
flowchart TD
    A["User clicks Start Loop / Loop this segment"] --> B["simpleLoop(startTime, endTime)"]
    B --> C{"Is an ad playing?"}
    C -- "Yes" --> D["Pause timer & keep activeLoop"]
    D --> E["MutationObserver waits for ad end"]
    E --> F["Wait 200ms for main video currentTime to settle"]
    F --> B
    C -- "No" --> G{"currentTime within [start, end]?"}
    G -- "Outside range" --> H["Seek to startTime, timeout = end - start"]
    G -- "Inside range" --> I["timeout = end - currentTime"]
    H --> J["Scale by playbackRate -> setTimeout(simpleLoop)"]
    I --> J
```

### 2. Popup, Storage & On-Page Timeline Sync

```mermaid
flowchart LR
    Popup["Popup (index.html + popup.js)"] <-- "chrome.tabs.sendMessage\n(GET_STATUS / START_LOOP / STOP_LOOP)" --> Content["content.js\n(window.__segmentLooper)"]
    Popup -- "chrome.storage.local\n(showTimelineUI, loopieLanguage)" --> Storage[("Chrome Storage")]
    Storage -- "chrome.storage.onChanged" --> Timeline["timeline-ui.js"]
    Content <-- "subscribe() & direct API" --> Timeline
```

### 3. Segment Download Flow (`segment-downloader.js`)

```mermaid
flowchart TD
    A["User selects Video (MP4) or Audio (MP3)"] --> B["Validate: no ad, unmuted, non-DRM"]
    B --> C["Stop active loop & lock YouTube player + shortcuts"]
    C --> D["Seek to startTime & set playbackRate = 1x"]
    D --> E["Capture media stream & collect chunks"]
    E --> F{"Playback event?"}
    F -- "Ad interrupts" --> G["Pause capture -> wait for ad end -> resume"]
    F -- "timeupdate reaches endTime" --> H["Pause video & stop capture"]
    H --> I{"Selected format?"}
    I -- "MP4 / WebM" --> J["Build Blob & download .mp4/.webm"]
    I -- "MP3" --> K["Decode audio & encode 192kbps via lamejs -> download .mp3"]
    J --> L["Unlock YouTube player & restore playbackRate"]
    K --> L
```

---

## Installation & Usage (Local Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `segment-loopie` folder.
4. Open any video on `youtube.com/watch?v=...`:
   - **On YouTube**: Drag the **Start** / **End** handles on the **LoopieCut** bar below the video and click **Loop this segment** or **Download segment ▾**.
   - **In the Popup**: Enter start/end times, toggle the on-page timeline UI, or switch the language (`Auto (Browser)` / `English` / `Tiếng Việt`).

---

© Andy — [fb.com/nBaDong](https://fb.com/nBaDong)
