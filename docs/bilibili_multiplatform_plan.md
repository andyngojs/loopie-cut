# Kế Hoạch: Mở Rộng Hỗ Trợ Bilibili & Kiến Trúc Đa Nền Tảng (Dynamic Platform Adapter)

## 1. Phạm vi & Đánh giá tính khả thi

**Kết luận: Hoàn toàn làm được.**
- **Tên miền hỗ trợ**:
  - YouTube: `*://*.youtube.com/*`
  - Bilibili (TQ & Quốc tế): `*://*.bilibili.com/*` (`www.bilibili.com/video/BV...`, `www.bilibili.com/en/video/BV...`, `www.bilibili.com/bangumi/play/...`, `www.bilibili.com/list/...`, `m.bilibili.com`) và `*://*.bilibili.tv/*` (các link rút gọn `b23.tv` tự redirect sang `bilibili.com`).
- **Tính năng hỗ trợ trên Bilibili**: Đầy đủ Loop, Timeline UI, Zoom/Pan/Minimap, Export (MP4/MP3), Storyboard Preview (`videoshot`), và dòng nhận biết nền tảng đang xem.

### So sánh nhanh YouTube vs Bilibili
| Thành phần | YouTube | Bilibili |
| --- | --- | --- |
| **URL Watch** | `/watch?v=<id>` | `/video/<BV/av>`, `/en/video/<BV/av>`, `/bangumi/play/<ep/ss>`, `/list/...` (hỗ trợ `?p=` nhiều phần) |
| **Video element** | `#movie_player video` | `.bpx-player-video-wrap video`, `.bpx-player-video-wrap bwp-video`, `#bilibili-player video` |
| **Vị trí gắn Timeline UI** | Prepend vào `ytd-watch-flexy #below` | Chèn ngay dưới `#playerWrap` / `#bilibili-player` (hoặc trước `#arc_toolbar_report` / `.video-toolbar-container`) |
| **SPA Navigation** | Sự kiện `yt-navigate-finish` | History API (`popstate`) + theo dõi thay đổi `location.href` (kể cả đổi `?p=`) |
| **Quảng cáo (Ad)** | `#movie_player.ad-showing` / `.ad-interrupting` | Fallback `false`, vẫn hỗ trợ config `adClasses` khi cần |
| **Theme (Light/Dark)** | `html[dark]` | Class/attribute dark mode + fallback đo độ sáng nền (`getComputedStyle(document.body).backgroundColor`) |
| **Storyboard preview** | `playerStoryboardSpecRenderer.spec` (`MAIN` world) | API `https://api.bilibili.com/x/player/videoshot?bvid=...&index=1` (JSON sprite sheet) |
| **Tải đoạn (Export)** | `video.captureStream()` | Hoạt động bình thường với `<video>`; với `<bwp-video>` (WASM) kiểm tra `captureStream` và báo fallback rõ ràng |

---

## 2. Kiến trúc Dynamic Platform Adapter (Dễ maintain khi đổi class name)

Thay vì viết `if (isYouTube) ... else if (isBilibili) ...` rải rác trong `content.js`, `timeline-ui.js`, `segment-downloader.js`, tách toàn bộ khác biệt của từng nền tảng vào **1 tầng Adapter chuẩn hoá**:

```text
platforms/
├── base.js        # Helper chung: resolveFirst(selectors), watchUrlChanges(), detectThemeByLuminance()
├── youtube.js     # Cấu hình SELECTORS + adapter cho YouTube
├── bilibili.js    # Cấu hình SELECTORS + adapter cho Bilibili (bilibili.com + bilibili.tv)
└── registry.js    # Tự động nhận diện nền tảng theo hostname → expose globalThis.LoopiePlatform
```

### 2.1. Tập trung toàn bộ Selector vào 1 object cấu hình duy nhất mỗi nền tảng
Mỗi file nền tảng (`platforms/youtube.js`, `platforms/bilibili.js`) khai báo một bảng `SELECTORS` gồm **mảng fallback theo thứ tự ưu tiên** (từ đặc hiệu nhất đến cấu trúc tổng quát):

```js
// Ví dụ trong platforms/bilibili.js
const SELECTORS = {
  player: ["#bilibili-player", ".bpx-player-container", "#playerWrap", ".bstar-video-player"],
  video: [
    ".bpx-player-video-wrap video",
    "#bilibili-player video",
    ".bpx-player-video-wrap bwp-video",
    "video",
  ],
  mountAnchors: [
    { selector: "#playerWrap", position: "after" },
    { selector: "#bilibili-player", position: "after" },
    { selector: "#arc_toolbar_report", position: "before" },
    { selector: ".video-toolbar-container", position: "before" },
  ],
  lockTargets: [
    ".bpx-player-ctrl-play",
    ".bpx-player-progress-wrap",
    ".bpx-player-video-wrap",
  ],
};
```

> **Lợi ích khi bảo trì:** Sau này YouTube hoặc Bilibili đổi class name, chỉ cần thêm/sửa 1 dòng trong `SELECTORS` của đúng file `platforms/youtube.js` hoặc `platforms/bilibili.js` — **không cần đụng vào bất kỳ file logic cốt lõi nào**.

### 2.2. Giao diện chuẩn `globalThis.LoopiePlatform`
Mọi module (`content.js`, `timeline-ui.js`, `segment-downloader.js`, `storyboard-ui.js`) chỉ gọi qua 1 interface thống nhất:
- `id`: `"youtube"` | `"bilibili"`
- `name`: `"YouTube"` | `"Bilibili"`
- `isWatchPage()`: kiểm tra đang ở trang xem video hay không
- `getVideoId()`: trả về ID duy nhất (YouTube: `v`; Bilibili: `BV.../av...` + `_p<n>` nếu có nhiều phần)
- `getPlayerElement()` / `getVideoElement()`
- `getPlayerApi()`: chuẩn hoá `{ getCurrentTime, seekTo, getDuration, getPlaybackRate, isPaused, play }`
- `isAdPlaying()`
- `mountHost(hostEl)`: tự chèn `#segment-looper-host` đúng vị trí (`prepend` / `after` / `before`)
- `detectTheme()` & `observeTheme(cb)`: phát hiện Light/Dark tự động (kèm fallback đo độ sáng nền nếu class đổi)
- `onNavigate(cb)`: lắng nghe chuyển video SPA thống nhất cho cả 2 nền tảng
- `setPlayerLocked(locked)`: khóa control của player gốc khi đang export clip

---

## 3. Thêm dòng nhận biết nền tảng đang xem (YouTube / Bilibili)

Hiển thị rõ ràng ở **cả 2 nơi**:
1. **Trên Timeline UI (`timeline-ui.js`)**:
   - Thêm pill/nhãn nhận diện nền tảng ngay trên header cạnh `LoopieCut` (ví dụ chấm đỏ `YouTube` hoặc chấm hồng-xanh `Bilibili`).
2. **Trên Extension Popup (`index.html` + `popup.js`)**:
   - `content.js` trả thêm `platform: { id, name }` trong `GET_STATUS` và `STATE_CHANGED`.
   - Thêm dòng trạng thái nền tảng ngay dưới header popup (ví dụ: `Watching on: YouTube` / `Đang xem trên: Bilibili`, có hỗ trợ đa ngôn ngữ `en` / `vi` / `zh`).
   - Cập nhật thông báo hướng dẫn trong locales sang hỗ trợ cả YouTube & Bilibili.

---

## 4. Kế hoạch triển khai theo từng bước

### Bước 1: Tạo tầng Platform Adapter (`platforms/`)
- Viết `platforms/base.js`, `platforms/youtube.js`, `platforms/bilibili.js`, `platforms/registry.js`.
- Hỗ trợ đầy đủ URL Bilibili (`bilibili.com/video/...`, `bilibili.com/en/video/...`, `bilibili.com/bangumi/play/...`, `bilibili.tv/...`) và đổi tập `?p=`.
- Viết unit test `tests/platforms.test.js` kiểm tra nhận diện hostname/URL, trích xuất `videoId`, fallback selector, và đo độ sáng theme.

### Bước 2: Refactor các module lõi sang dùng `LoopiePlatform`
- **`content.js`**: dùng `platform.getPlayerApi()`, `platform.isAdPlaying()`, `platform.onNavigate(...)`, và trả `platform: { id, name }` trong `handleGetStatus()`.
- **`timeline-ui.js`**: dùng `platform.mountHost()`, `platform.isWatchPage()`, `platform.getVideoId()`, `platform.observeTheme()`, thêm pill/dòng hiển thị nền tảng.
- **`segment-downloader.js`**: dùng `platform.setPlayerLocked()` và `platform.getVideoElement()`, kiểm tra an toàn `captureStream()` cho `<bwp-video>`.
- **`popup.js`, `index.html`, `assets/css/styles.css`, `utils/locales/*.js`**: hiển thị dòng nhận biết nền tảng đang xem và cập nhật i18n (`en`, `vi`, `zh`).

### Bước 3: Hỗ trợ Storyboard Preview trên Bilibili
- Mở rộng `utils/storyboard.js` thêm `parseBilibiliVideoshot(data, durationSec)` chuẩn hoá JSON `api.bilibili.com/x/player/videoshot` (`image`, `index`, `img_x_len`, `img_y_len`, `img_x_size`, `img_y_size`) sang cùng interface `getFrameDescriptor` với YouTube.
- Cập nhật `storyboard-bridge.js` / `storyboard-ui.js` để tự tải videoshot theo `bvid` (kèm `credentials: "include"` khi cần) trên Bilibili, fallback mượt về thanh timeline mặc định nếu không có.
- Bổ sung unit test cho `parseBilibiliVideoshot` vào `tests/storyboard.test.js`.

### Bước 4: Cập nhật `manifest.json`, CSS & Kiểm thử tự động
- Cập nhật `manifest.json`: thêm `"*://*.bilibili.com/*"` và `"*://*.bilibili.tv/*"` vào `content_scripts.matches`, nạp `platforms/*.js` trước `content.js`.
- Cập nhật CSS player-lock và platform badge trong `assets/css/timeline.css` và `assets/css/styles.css`.
- Chạy đầy đủ unit tests (`tests/platforms.test.js`, `tests/storyboard.test.js`, `tests/timeline-zoom.test.js`) và `node --check` cho tất cả file JS.
