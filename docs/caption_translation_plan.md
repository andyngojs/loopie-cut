# Kế Hoạch: Tính Năng Caption Đa Ngữ Độc Lập (Chinese + Pinyin + EN/VI + Offline Whisper) Cho Bilibili & YouTube

## 1. Tổng quan kiến trúc & Nguyên tắc hoạt động

Tính năng Caption hoạt động **độc lập hoàn toàn với giao diện CC của YouTube và Bilibili** (chạy ngay cả khi CC gốc đang tắt hoặc video không có sẵn phụ đề), hiển thị overlay đa dòng ngay trên khung player (kể cả chế độ **Fullscreen**).

### 1.1. Hai nguồn tạo Caption tiếng Trung (Tự động chuyển đổi)
1. **Nguồn ưu tiên 1 — Trích xuất subtitle track trực tiếp (tức thì, 0% CPU)**:
   - **Bilibili**: Gọi `/x/player/wbi/v2` (hoặc `/x/player/v2`) lấy `data.subtitle.subtitles` (ưu tiên `zh-CN`, `ai-zh`, `zh-Hans`, `zh-Hant`) → parse JSON BCC `{ from, to, content }`.
   - **YouTube**: Đọc `captionTracks` từ `playerResponse` (qua `storyboard-bridge.js` ở `MAIN` world, ưu tiên `zh-Hans`/`zh-CN`/`zh-Hant`/`zh`) → tải `fmt=json3`.
2. **Nguồn ưu tiên 2 — Offline On-Device Whisper (WASM / WebGPU)** (tự động kích hoạt khi video **không có sẵn subtitle** hoặc người dùng chọn chế độ ASR):
   - Thu âm thanh trực tiếp từ `<video>.captureStream()` qua `AudioContext` + `AudioWorklet` (resample về **16kHz mono Float32 PCM**, không làm mất tiếng hay giật video gốc) theo từng đoạn **5–10 giây** (có overlap nhẹ 0.5s để không cắt đứt từ).
   - Chạy mô hình **Whisper quantized (`whisper-tiny` / `whisper-base`)** bằng **WebGPU** (ưu tiên nếu trình duyệt hỗ trợ) hoặc **WASM** bên trong **Offscreen Document + Web Worker** (`offscreen/whisper.html` + `offscreen/whisper-worker.js`).
   - Lần đầu sử dụng tải model ~40–75MB và lưu cache vĩnh viễn trên máy (Browser Cache / IndexedDB); các lần sau chạy **100% offline, miễn phí, không cần server**.
   - **Tuân thủ chặt MV3 Offscreen Document**:
     - `manifest.json` khai báo `"permissions": ["storage", "offscreen"]`, `"background": { "service_worker": "background.js" }`, và `"content_security_policy": { "extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" }`.
     - Offscreen Document chỉ dùng `chrome.runtime.sendMessage` / `onMessage` + Web APIs; `background.js` đảm nhiệm việc tạo/quản lý vòng đời duy nhất 1 Offscreen Document (có state locking tránh tạo trùng) và định tuyến PCM chunk ↔ kết quả nhận dạng giữa tab và Offscreen Worker.

---

## 2. Xử lý Pinyin & Dịch Đa Ngữ (EN / VI)

### 2.1. Pinyin có thanh điệu (100% Offline)
- Bundle `vendor/pinyin-pro.min.js` (~150KB) chuyển chữ Hán sang Pinyin có dấu thanh điệu (`今天天气真好` → `jīn tiān tiān qì zhēn hǎo`), hỗ trợ đa âm tự (polyphonic), độ trễ `< 1ms/câu`.

### 2.2. Engine dịch có Fallback tự động (`utils/caption-translator.js`)
1. **Ưu tiên 1 — Chrome Built-in `Translator` API (`self.Translator`, Chrome 138+)**:
   - Chạy on-device, miễn phí, không cần mạng sau khi tải gói ngôn ngữ (`zh → en`, `zh → vi`).
   - Khởi tạo trong sự kiện click bật nút **Caption ON** để thỏa điều kiện user gesture của Chrome.
2. **Ưu tiên 2 — Fallback Google Translate qua Background Service Worker (`background.js`)**:
   - Khi trình duyệt không có `self.Translator` hoặc cặp ngôn ngữ chưa sẵn sàng, content script gửi message `TRANSLATE_TEXT` sang `background.js` gọi `https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=<en|vi>&dt=t&q=...` (khai báo `host_permissions: ["https://translate.googleapis.com/*"]` để không bị CORS).
3. **Cache LRU + Lookahead**:
   - Cache bản dịch theo `(targetLang, text)` trong RAM + LRU → khi người dùng **Loop lặp đoạn**, bản dịch hiện ra tức thì (0ms, không gọi lại mạng).
   - Tự dịch trước 2–3 câu kế tiếp khi dùng subtitle track.

### 2.3. Quy tắc hiển thị theo ngôn ngữ Extension (`LoopieI18n`)
Luôn hiển thị **Tiếng Trung (Chinese)** + **Pinyin** khi bật Caption, kết hợp các tuỳ chọn dòng dịch độc lập:

| Ngôn ngữ Extension | Mặc định hiển thị | Tuỳ chọn bật/tắt (Options) |
| --- | --- | --- |
| **`vi` (Tiếng Việt)** | **Tiếng Trung + Pinyin + English** | Option bật/tắt **Vietnamese** |
| **`en` (English)** | **Tiếng Trung + Pinyin** | Option bật/tắt **English** và **Vietnamese** |
| **`zh` (中文)** | **Tiếng Trung + Pinyin** | Option bật/tắt **English** và **Vietnamese** |

*(Các trạng thái `captionEnabled`, `captionShowEnglish`, `captionShowVietnamese` lưu trong `chrome.storage.local` và đồng bộ real-time qua `chrome.storage.onChanged`.)*

---

## 3. UI Overlay & Nút Bật/Tắt Caption (ON/OFF)

1. **Nút `CC` (ON/OFF) trên Timeline UI (`timeline-ui.js`)**:
   - Đặt gọn trên header (cạnh cụm nút Zoom) — bật sáng màu accent khi ON, hiển thị trạng thái nhỏ khi đang tải model Whisper (`Downloading model 45%...` / `Listening...`).
2. **Công tắc trong Extension Popup (`index.html` + `popup.js`)**:
   - Công tắc chính **Caption (ON/OFF)**.
   - Các checkbox/toggle dòng dịch theo quy tắc ngôn ngữ ở mục 2.3 (**English**, **Vietnamese**).
3. **Overlay phụ đề trên khung Player (`caption-ui.js` + `assets/css/caption.css`)**:
   - Gắn vào `platform.getPlayerElement()` nên tự giữ vị trí khi vào **Fullscreen** trên cả YouTube và Bilibili.
   - Bố cục rõ ràng trên nền tối bán trong suốt (`rgba(15, 15, 15, 0.8)` + `backdrop-filter: blur(4px)`):
     - Dòng 1: **Pinyin** (nhỏ, sáng dịu)
     - Dòng 2: **Chữ Hán (Chinese)** (to, đậm, rõ nét)
     - Dòng 3: **English** (khi bật)
     - Dòng 4: **Vietnamese** (khi bật)
   - Tự ẩn khi tắt CC hoặc khi `isAdPlaying === true`.

---

## 4. Cấu trúc Module Độc Lập & Lộ trình Triển khai

```text
background.js                     # Service Worker MV3: quản lý Offscreen Whisper + Fallback Google Translate
offscreen/
├── whisper.html                  # Offscreen document host cho Web Worker
├── whisper.js                    # Bridge nhận PCM chunk từ background → đẩy sang Worker
└── whisper-worker.js             # Chạy Whisper (WebGPU / WASM) nhận dạng tiếng Trung
vendor/
└── pinyin-pro.min.js             # Chuyển Hanzi → Pinyin offline
utils/
├── caption-parser.js             # Parse YouTube json3 & Bilibili BCC JSON → [{ start, end, text }]
├── caption-audio.js              # Thu audio 16kHz PCM từ <video>.captureStream() theo chunk 5–10s
└── caption-translator.js         # Chrome Translator API + Fallback Google Translate + LRU cache
caption-ui.js                     # Controller độc lập render overlay + sync video + i18n/storage
assets/css/caption.css            # Stylesheet riêng cho overlay phụ đề và nút CC
```

### Thứ tự triển khai từng bước
1. **Bước 1 — Background Service Worker & Bộ dịch (`background.js`, `utils/caption-translator.js`, `manifest.json`)**:
   - Dựng `background.js` xử lý `TRANSLATE_TEXT` (Google Translate fallback) và quản lý vòng đời Offscreen Document (có state locking).
   - Viết `utils/caption-translator.js` (Chrome `self.Translator` → fallback `background.js`, LRU cache, lookahead).
2. **Bước 2 — Parser Subtitle & Pinyin (`utils/caption-parser.js`, `vendor/pinyin-pro.min.js`, `storyboard-bridge.js`)**:
   - Parse YouTube `json3` & Bilibili BCC JSON; binary search cue theo `currentTime`.
   - Mở rộng `storyboard-bridge.js` gửi thêm `captionTracks` cho YouTube; bổ sung hàm lấy subtitle track cho Bilibili.
3. **Bước 3 — Offline On-Device Whisper (`utils/caption-audio.js`, `offscreen/whisper.html`, `offscreen/whisper.js`, `offscreen/whisper-worker.js`)**:
   - Thu audio 16kHz mono PCM theo chunk 5–10s từ `<video>.captureStream()` không làm gián đoạn phát video.
   - Tích hợp Whisper WASM/WebGPU chạy trong Offscreen Worker, báo tiến độ tải model lần đầu về UI.
4. **Bước 4 — Overlay UI, Nút ON/OFF & i18n (`caption-ui.js`, `assets/css/caption.css`, `timeline-ui.js`, `index.html`, `popup.js`, `utils/locales/*.js`)**:
   - Dựng overlay 4 dòng (Pinyin / Chinese / English / Vietnamese), nút `CC` trên Timeline và bộ toggle trên Popup theo đúng quy tắc `vi` / `en` / `zh`.
5. **Bước 5 — Unit Tests & Build Check (`tests/caption.test.js`)**:
   - Viết và chạy test tự động cho parser (YouTube json3 + Bilibili BCC), Pinyin, quy tắc hiển thị theo ngôn ngữ `vi`/`en`/`zh`, LRU cache & fallback của translator, và kiểm tra toàn vẹn `manifest.json` + syntax tất cả file JS.
