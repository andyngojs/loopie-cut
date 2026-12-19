# Kế Hoạch: Zoom In / Zoom Out & Pan Cho Thanh Timeline (Hỗ Trợ Video Dài)

## 1. Mục tiêu & Bài toán
Với video dài (30 phút – 3+ tiếng), toàn bộ video bị nén trong thanh track ~800px khiến 1 pixel tương đương nhiều giây, rất khó kéo handle chính xác từng giây.

Tính năng **Zoom In / Zoom Out** sẽ biến thanh timeline thành một **cửa sổ nhìn (viewport `[viewStart, viewEnd]`)** có thể phóng to tới độ chi tiết 10–15 giây trên toàn chiều rộng track, kết hợp thanh cuộn minimap để di chuyển nhanh trên toàn video và tự động cập nhật lại dải ảnh **Storyboard filmstrip** theo đúng khoảng đang zoom.

---

## 2. Thiết kế kiến trúc (Tách module độc lập, dễ maintain)

### 2.1. Module toán học thuần `utils/timeline-zoom.js`
Tách toàn bộ logic tính toán viewport ra module không phụ thuộc DOM (export qua `globalThis.LoopieTimelineZoom` và `module.exports` để chạy unit test bằng Node.js):

- **Hằng số & giới hạn động**:
  - `MIN_VIEW_SPAN_SEC = 10` (mức zoom tối đa cho phép 1 khung nhìn tối thiểu 10 giây; nếu video ngắn hơn 10s thì `maxZoom = 1`, tự ẩn/disable zoom).
  - Bậc zoom (zoom step) theo cấp số nhân (`×1.6` mỗi lần bấm `+`/`−`) để thao tác nhanh trên video dài.
- **Các hàm chính**:
  - `getMaxZoom(durationSec)`: tính mức zoom tối đa theo độ dài video.
  - `computeZoomedRange({ duration, viewStart, viewEnd, targetZoom, anchorTime })`: phóng to / thu nhỏ **neo cố định tại `anchorTime`** (vị trí con trỏ chuột hoặc playhead không bị nhảy lệch khi zoom) và clamp `[viewStart, viewEnd]` trong `[0, duration]`.
  - `panRange({ duration, viewStart, viewEnd, deltaSec })`: dịch chuyển cửa sổ nhìn trái/phải.
  - `fitSelectionRange({ duration, startTime, endTime, paddingRatio = 0.15 })`: zoom vừa khít đoạn đang chọn `[startTime, endTime]` kèm lề 15% hai bên.
  - `timeToViewPercent(timeSec, viewStart, viewEnd)` & `viewRatioToTime(ratio, viewStart, viewEnd)`: chuyển đổi qua lại giữa giây và toạ độ hiển thị `%` trên track.

---

## 3. Thiết kế UI / UX trên Thanh Timeline

### 3.1. Bộ điều khiển Zoom gọn nhẹ (trên header bên phải, cạnh nút Hide/Show)
- **`−` (Zoom Out)**: thu nhỏ 1 bậc (disabled khi `zoom === 1`).
- **Badge mức zoom (`1x`, `4x`, `12x`...)**: click vào để reset nhanh về `1x` (toàn bộ video).
- **`+` (Zoom In)**: phóng to 1 bậc, neo ưu tiên theo tâm đoạn đang chọn (nếu đang chọn đoạn con) hoặc vị trí `playhead` hiện tại.
- **Nút Fit**: phóng to vừa khít đoạn `[startTime, endTime]` hiện tại — cực hữu ích sau khi đã chọn sơ bộ trên video dài rồi muốn tinh chỉnh từng giây.
- **Nhãn thời gian động dưới track**: cập nhật từ `0:00 — duration` thành `formatTime(viewStart)` — `formatTime(mid)` — `formatTime(viewEnd)`.

### 3.2. Tương tác mượt như trình dựng video
1. **Con lăn chuột / Trackpad**:
   - `Ctrl / Cmd + Wheel` (hoặc pinch-to-zoom trên trackpad Mac) khi trỏ vào `.yt-looper__track`: zoom in/out neo đúng ngay vị trí con trỏ chuột.
   - Cuộn ngang (`deltaX`) hoặc `Shift + Wheel` khi đang zoom (`zoom > 1`): trượt (pan) viewport sang trái/phải.
2. **Thanh Minimap / Scrollbar (chỉ hiện khi `zoom > 1`)**:
   - Nằm ngay dưới `.yt-looper__track` (cao ~8–10px), đại diện cho toàn bộ `[0, duration]`.
   - Hiển thị vạch màu accent cho đoạn đang chọn `[startTime, endTime]`, vị trí playhead, và **thanh trượt viewport** (`[viewStart, viewEnd]`) có thể kéo trực tiếp hoặc click để nhảy tức thì tới bất kỳ đoạn nào của video 2 tiếng.
3. **Auto-pan khi kéo handle sát mép**:
   - Khi đang zoom và kéo `handleStart` / `handleEnd` sát mép trái/phải track (trong khoảng ~24px), tự động cuộn nhẹ viewport về hướng đó để người dùng mở rộng đoạn chọn vượt ngoài khung nhìn hiện tại.
4. **Hiển thị khi selection / playhead nằm ngoài vùng zoom**:
   - Phần `.yt-looper__selection` tự clip gọn trong `[0%, 100%]`.
   - Handle nào nằm ngoài `[viewStart, viewEnd]` sẽ tạm ẩn để không đè ra ngoài track; `playhead` cũng tự ẩn khi `currentTime` ngoài viewport.

---

## 4. Đồng bộ với Module Storyboard (`utils/storyboard.js` & `storyboard-ui.js`)

Khi người dùng zoom vào đoạn `[12:30 – 13:30]` của video 2 tiếng, thanh filmstrip cũng cập nhật để hiển thị đúng các khung hình trong đoạn 1 phút đó:
- Mở rộng `computeFilmstripSamples` hỗ trợ lấy mẫu trong khoảng `[rangeStartSec, rangeEndSec]` (tương thích ngược hoàn toàn).
- Thêm method `storyboardUI.setViewRange(viewStart, viewEnd)` (debounce ~120ms khi đang cuộn/zoom liên tục để không gọi tải ảnh thừa).
- Cập nhật `positionPreviewCard(timeSec)` trong `storyboard-ui.js` để tính vị trí `%` theo `[viewStart, viewEnd]` thay vì `[0, duration]`.

---

## 5. Kế hoạch triển khai từng bước

1. **Bước 1 — Module Zoom thuần (`utils/timeline-zoom.js`)**
   - Viết đầy đủ các hàm tính toán viewport, neo zoom, pan, fit selection, chuyển đổi toạ độ.
   - Viết unit test `tests/timeline-zoom.test.js` kiểm tra video ngắn (<10s), trung bình, dài (3 tiếng), giữ nguyên `anchorTime`, clamp biên và fit selection.
2. **Bước 2 — Đồng bộ Storyboard theo Viewport (`utils/storyboard.js` & `storyboard-ui.js`)**
   - Hỗ trợ lấy mẫu filmstrip theo `[viewStart, viewEnd]` và debounce re-render khi zoom/pan.
   - Bổ sung test case mới vào `tests/storyboard.test.js`.
3. **Bước 3 — Tích hợp UI, Minimap & Tương tác (`timeline-ui.js`, `assets/css/timeline.css`, `manifest.json`, `utils/locales/*.js`)**
   - Thêm state `zoomLevel`, `viewStart`, `viewEnd` (reset về `1x` khi đổi video mới).
   - Render thanh Zoom controls + Minimap scrollbar + nhãn thời gian động.
   - Gắn sự kiện wheel zoom/pan, kéo minimap, auto-pan khi kéo handle sát mép.
   - Thêm chuỗi i18n (`en`, `vi`, `zh`) cho tooltip/nút Zoom In, Zoom Out, Reset Zoom, Fit Selection.
   - Khai báo `utils/timeline-zoom.js` trong `manifest.json`.
4. **Bước 4 — Kiểm thử tự động & Kiểm tra edge cases**
   - Chạy `node --test tests/*.test.js` và `node --check` cho toàn bộ file JS.
   - Kiểm tra các kịch bản: video ngắn 8s (không lỗi chia 0), video dài 2–3 tiếng, chuyển video SPA (reset zoom về `1x`), đổi Light/Dark theme và Theater Mode, kéo handle vượt mép khi đang zoom.
