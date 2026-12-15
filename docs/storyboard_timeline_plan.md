# Kế Hoạch: Preload & Hiển Thị Ảnh Preview (Storyboard) Trên Timeline Extension

## 1. Đánh giá tính khả thi

**Kết luận: Hoàn toàn làm được (100% khả thi)**, nhẹ, nhanh, không cần backend và **không cần xin thêm permission nào trong `manifest.json`**.

| Tiêu chí | Đánh giá |
| --- | --- |
| **Nguồn dữ liệu** | Có sẵn ngay trong trang YouTube (`playerResponse.storyboards.playerStoryboardSpecRenderer.spec`) — chính là dữ liệu YouTube dùng để tạo URL `i.ytimg.com/sb/...` mà bạn đã inspect. |
| **CORS / CSP** | Extension inject UI trực tiếp vào DOM của `youtube.com`. Ảnh từ `i.ytimg.com` được CSP của YouTube cho phép sẵn, dùng chung HTTP cache với player gốc và render qua CSS sprite (`background-image` / `background-position`) nên không vướng CORS. |
| **Quyền hạn (MV3)** | Không cần thêm `host_permissions` hay `scripting`. Chỉ cần khai báo thêm 1 content script nhỏ chạy ở `"world": "MAIN"` trong `manifest.json` để đọc dữ liệu từ `#movie_player`. |
| **Hiệu năng** | Rất tốt nếu áp dụng chiến lược chọn tier thông minh + lazy-load/cache thay vì preload toàn bộ ảnh phân giải cao cho video dài. |

### Các giới hạn thực tế cần nắm rõ
1. **Độ mịn theo giây phụ thuộc vào YouTube**: YouTube không tạo 1 frame cho mỗi giây với mọi video. Khoảng cách giữa 2 frame (`intervalMs`) phụ thuộc độ dài video (thường 1–2s với video ngắn, 5–10s với video dài). Preview sẽ hiển thị frame gần nhất giống hệt player gốc của YouTube.
2. **Video không có storyboard**: Livestream, video mới upload chưa render xong storyboard, hoặc lúc đang phát quảng cáo (`isAdPlaying`) sẽ không có `playerStoryboardSpecRenderer`. Cần fallback mượt về nền track hiện tại.
3. **Video rất dài (1–10 tiếng)**: Tier phân giải cao (`L2`/`L3`) có thể có hàng chục đến hàng trăm sheet ảnh. Không nên tải hết toàn bộ ngay lập tức.

---

## 2. Cơ chế hoạt động của YouTube Storyboard API

### 2.1. Cách lấy `spec` trong Chrome Extension MV3
Content script hiện tại ([content.js](../content.js), [timeline-ui.js](../timeline-ui.js)) chạy ở **ISOLATED world**, nên không thể truy cập trực tiếp `window.ytInitialPlayerResponse` hay `#movie_player.getPlayerResponse()`.

Giải pháp chuẩn MV3 (tương thích SPA navigation của YouTube):
- Thêm file nhỏ `storyboard-bridge.js` chạy ở `"world": "MAIN"`.
- Khi trang load hoặc nhận sự kiện `yt-navigate-finish` / request từ isolated world, bridge đọc:
  1. `document.getElementById("movie_player")?.getPlayerResponse()` (ưu tiên — luôn cập nhật khi chuyển video SPA).
  2. Fallback: `window.ytInitialPlayerResponse` (khi tải trang lần đầu).
- Kiểm tra `videoDetails.videoId` khớp với `?v=` hiện tại để tránh lấy nhầm spec của video cũ lúc vừa chuyển trang, rồi gửi `{ videoId, spec }` sang isolated world qua `window.dispatchEvent(new CustomEvent(...))`.

### 2.2. Giải mã chuỗi `spec` và URL bạn đã inspect
Ví dụ URL bạn inspect:
```text
https://i.ytimg.com/sb/MMKgKq4v8Ws/storyboard3_L3/M3.jpg?sqp=-oaymwENSDfyq4qpAwVwAcABBqLzl_8DBgi51snYBg==&sigh=rs%24AOn4CLCCgVVWPHgIk4oceHRlQwF-Ij43Xg
```

Chuỗi `spec` trong `playerStoryboardSpecRenderer.spec` có định dạng phân tách bằng `|`:
```text
<baseUrl>|<level0>|<level1>|<level2>|<level3>
```
- **`parts[0]` (`baseUrl`)**:
  `https://i.ytimg.com/sb/VIDEO_ID/storyboard3_L$L/$N.jpg?sqp=...`
- **Mỗi `<level>` (ứng với `$L = 0, 1, 2, 3...`)** phân tách bằng `#`:
  `width#height#totalFrames#cols#rows#intervalMs#nameTemplate#sigh`
  - `width`, `height`: kích thước pixel của 1 ô ảnh nhỏ (ví dụ `48×27`, `80×45`, `160×90`, `320×180`).
  - `totalFrames`: tổng số frame của tier đó.
  - `cols`, `rows`: số cột và số hàng trong 1 ảnh lớn (sprite sheet), ví dụ `5×5 = 25` frame/ảnh hoặc `10×10 = 100` frame/ảnh.
  - `intervalMs`: khoảng thời gian giữa 2 frame tính bằng ms (nếu `0` thì tính bằng `(duration * 1000) / totalFrames`).
  - `nameTemplate`: mẫu tên file thay cho `$N` (ví dụ `default` ở L0, `M$M` ở L1/L2/L3 → `M0`, `M1`, `M2`, `M3`...).
  - `sigh`: chữ ký gắn vào query `&sigh=${encodeURIComponent(sigh)}` (ký tự `$` thành `%24`).

### 2.3. Công thức ánh xạ `timeSec` → toạ độ frame trên sprite sheet
1. `effectiveIntervalMs = intervalMs > 0 ? intervalMs : (duration * 1000) / totalFrames`
2. `frameIndex = clamp(Math.floor((timeSec * 1000) / effectiveIntervalMs), 0, totalFrames - 1)`
3. `framesPerSheet = cols * rows`
4. `sheetIndex = Math.floor(frameIndex / framesPerSheet)` → tạo URL bằng cách thay `$L` = `levelIndex`, `$N` = `nameTemplate.replace("$M", sheetIndex)`, gắn `&sigh=...`.
5. `indexInSheet = frameIndex % framesPerSheet`
6. `row = Math.floor(indexInSheet / cols)`, `col = indexInSheet % cols`
7. **Xử lý sheet cuối bị cắt ngắn**: Đọc `img.naturalWidth` và `img.naturalHeight` sau khi preload `Image` để tính đúng `background-size` và `background-position` theo tỉ lệ thực tế, tránh méo ảnh ở sheet cuối.

---

## 3. Chiến lược hiển thị & Preload tối ưu

Kết hợp **2 lớp hiển thị** trên thanh timeline của [timeline-ui.js](../timeline-ui.js):

### Lớp 1: Filmstrip (dải ảnh nền liên tục trên thanh track)
- Hiển thị các frame đại diện trải đều từ `0:00` đến cuối video bên trong `.yt-looper__track` (tăng chiều cao track lên khoảng `44px–48px` khi có storyboard để nhìn rõ ảnh).
- Số lượng ô (tiles) tính tự động theo chiều rộng thực tế của `.yt-looper__track` (dùng `ResizeObserver`, ví dụ track rộng ~850px, mỗi ô tỉ lệ 16:9 rộng ~80px → ~10–12 ô).
- **Chọn tier tối ưu**: Ưu tiên `L1` (80×45) hoặc `L2` (160×90) — chỉ preload đúng các `sheetIndex` mà 10–12 ô này cần (thường chỉ **1–4 ảnh** dù video dài hàng tiếng).

### Lớp 2: Hover / Drag Preview Card (khung ảnh nổi khi rê chuột hoặc kéo handle)
- Khi hover trên track hoặc khi đang kéo `handleStart` / `handleEnd`, hiển thị 1 thẻ preview nổi phía trên vị trí con trỏ gồm **ảnh frame rõ nét** (ưu tiên `L2` 160×90, fallback `L1`) + **mốc thời gian** (`formatTime`).
- **Preload thông minh (On-demand + Prefetch lân cận)**:
  - Khi người dùng hover vào `sheetIndex = M`, tải sheet `M` (nếu chưa có trong cache) và âm thầm prefetch `M - 1`, `M + 1` để kéo qua lại mượt không khựng.
  - Nếu video ngắn (tổng số sheet ≤ 6), có thể preload toàn bộ tier preview sau khi trang rảnh (`requestIdleCallback`).
  - Giới hạn cache theo `videoId` và huỷ preload cũ ngay khi chuyển video mới (`yt-navigate-finish`).

---

## 4. Kế hoạch triển khai chi tiết

### Bước 1: Tạo MAIN-world bridge (`storyboard-bridge.js`) & cập nhật `manifest.json`
- Tạo file mới `storyboard-bridge.js` khai báo trong [manifest.json](../manifest.json) với `"world": "MAIN"` và `"run_at": "document_idle"`.
- Trích xuất `playerStoryboardSpecRenderer.spec` từ `#movie_player.getPlayerResponse()` (fallback `window.ytInitialPlayerResponse`), kèm `videoId` và `duration`.
- Bắt sự kiện `yt-navigate-finish` và lắng nghe sự kiện yêu cầu refresh từ isolated world để gửi dữ liệu qua `CustomEvent`.

### Bước 2: Tạo module quản lý Storyboard (`utils/storyboard.js`)
- Parse chuỗi `spec` thành danh sách `levels` (width, height, totalFrames, cols, rows, intervalMs, nameTemplate, sigh).
- Viết hàm chọn tier tự động:
  - `pickFilmstripLevel(levels)` (ưu tiên ảnh nhỏ/vừa đủ nét cho track 44–48px).
  - `pickPreviewLevel(levels)` (ưu tiên ảnh 160×90 cho hover tooltip).
- Viết bộ `SheetCache` (Map URL → `{ img, naturalWidth, naturalHeight, status }`) hỗ trợ:
  - Preload theo danh sách `sheetIndex` với `AbortController` / token huỷ khi đổi `videoId`.
  - Tính toán CSS sprite styles (`backgroundImage`, `backgroundSize`, `backgroundPosition`) cho một `timeSec` và kích thước khung đích `(targetW, targetH)`.

### Bước 3: Tích hợp vào UI Timeline ([timeline-ui.js](../timeline-ui.js) & [assets/css/timeline.css](../assets/css/timeline.css))
- **Cấu trúc DOM mới trong `.yt-looper__track`**:
  - `.yt-looper__filmstrip` (`z-index: 0`, `overflow: hidden`, `border-radius: 6px`): chứa các ô `.yt-looper__filmstrip-tile`.
  - `.yt-looper__hover-preview` (`z-index: 10`, nổi phía trên track): chứa `.yt-looper__hover-thumb` + `.yt-looper__hover-time`, tự clamp vị trí trái/phải để không tràn ra ngoài mép track.
- **Điều chỉnh CSS**:
  - Thêm class modifier `.yt-looper__track--has-storyboard` (tăng chiều cao lên `48px`).
  - Tinh chỉnh độ mờ của `.yt-looper__dim` và `.yt-looper__selection` để vùng được chọn nhìn rõ ảnh filmstrip, vùng ngoài bị tối đi rõ rệt.
- **Tương tác & vòng đời**:
  - Lắng nghe `pointermove` / `pointerleave` trên `.yt-looper__track` để cập nhật hover preview theo `requestAnimationFrame`.
  - Khi kéo `handleStart` / `handleEnd`, cập nhật preview card theo mốc đang kéo (và ẩn tooltip text cũ nếu bị chồng).
  - Dùng `ResizeObserver` trên `ui.track` để render lại số lượng ô filmstrip khi đổi kích thước cửa sổ hoặc bật/tắt Theater Mode.
  - Khi `resetForNewVideo(videoId)` chạy: xoá filmstrip cũ, huỷ preload đang dở, yêu cầu spec mới từ bridge.

### Bước 4: Kiểm thử & xử lý edge cases
- [ ] Tải trang video trực tiếp (hard reload) → filmstrip hiện ra và hover preview khớp khung hình thực tế.
- [ ] Chuyển video qua SPA navigation (click video gợi ý, nút Back/Forward) → filmstrip cập nhật đúng video mới, không bị dính ảnh video cũ.
- [ ] Video ngắn (< 1 phút), video trung bình (5–20 phút), video dài (> 2 tiếng) → kiểm tra network tab đảm bảo không spam tải hàng chục sheet không cần thiết.
- [ ] Video đang phát quảng cáo (`isAdPlaying`) và Livestream → không lỗi console, fallback về thanh timeline mặc định.
- [ ] Chuyển đổi Light/Dark theme và Theater Mode / Default Mode trên YouTube → layout & vị trí preview card không bị lệch hay tràn khung.
