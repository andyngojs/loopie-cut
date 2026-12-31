# LoopieCut

A browser extension that lets you **trim**, **loop**, and **download (MP4 / MP3)** any segment of a YouTube video directly below the player or from the extension popup.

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
5. **YouTube Shorts Download (MP4 & MP3)**
   - Adds a **Download** button under **Share** in the Shorts action bar; clicking it opens a tooltip with **MP4** and **MP3**.
   - Captures the whole Short once in real time, with progress on the button. Click again or swipe to another Short to cancel.
6. **Chinese Captions (Chinese + Pinyin + English / Vietnamese)**
   - Uses the video's own Chinese subtitles when available. Otherwise it recognizes the speech on your device with [SenseVoice](https://github.com/FunAudioLLM/SenseVoice), including on muted videos.
   - The first time a sentence plays, its caption appears just after it was spoken. When the segment loops, captions are in sync.
   - The speech model (239 MB) downloads in the background after installing. The popup shows its progress and can delete it; uninstalling the extension removes it too.
7. **Multi-Language Support (i18n)**
   - Defaults to the browser's UI language (`Auto (Browser)`).
   - Switchable between **English** and **Tiếng Việt** in the popup, syncing live across open YouTube tabs.
8. **UI Protection & Persistence**
   - Blocks right-click context menu and inspect shortcuts (`F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl+U`) on the extension popup (and right-click on the on-page timeline bar).
   - Persists inputs and preferences in `chrome.storage.local`.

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

If you find this project useful, please consider giving it a ⭐ **Star** and a **Follow**!

© Andy
