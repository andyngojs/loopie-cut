# Kế Hoạch: Tính Năng Caption Đa Ngữ Độc Lập (Chinese + Pinyin + EN/VI + Nhận dạng giọng nói offline) Cho Bilibili & YouTube

## 1. Tổng quan kiến trúc & Nguyên tắc hoạt động

Tính năng Caption hoạt động **độc lập hoàn toàn với giao diện CC của YouTube và Bilibili** (chạy ngay cả khi CC gốc đang tắt hoặc video không có sẵn phụ đề), hiển thị overlay đa dòng ngay trên khung player (kể cả chế độ **Fullscreen**).

### 1.1. Hai nguồn tạo Caption tiếng Trung (Tự động chuyển đổi)
1. **Nguồn ưu tiên 1 — Trích xuất subtitle track trực tiếp (tức thì, 0% CPU)**:
   - **Bilibili**: Gọi `/x/player/wbi/v2` (hoặc `/x/player/v2`) lấy `data.subtitle.subtitles` (ưu tiên `zh-CN`, `ai-zh`, `zh-Hans`, `zh-Hant`) → parse JSON BCC `{ from, to, content }`.
   - **YouTube**: Đọc `captionTracks` từ `playerResponse` (qua `storyboard-bridge.js` ở `MAIN` world, ưu tiên `zh-Hans`/`zh-CN`/`zh-Hant`/`zh`) → tải `fmt=json3`.
2. **Nguồn ưu tiên 2 — Nhận dạng giọng nói offline bằng SenseVoice** (tự động kích hoạt khi video **không có sẵn subtitle** tiếng Trung):
   - Chạy **SenseVoice Small (int8)** qua `sherpa-onnx` (WASM, CPU) trong **Offscreen Document + Web Worker**. Không cần server.
   - Chạy được cả khi video **tắt tiếng** và khi người dùng **chưa click** vào trang.
   - Chi tiết ở mục 1.2 và 1.3.

### 1.2. Vì sao dùng SenseVoice thay cho Whisper

Đo trên giọng đọc tiếng Trung rõ, không có nhạc nền (bộ FLEURS), chạy bằng CPU:

| Model | Dung lượng | Sai chữ (cả câu) | Thời gian xử lý 1s âm thanh |
| --- | --- | --- | --- |
| Whisper tiny (bản đầu) | 41 MB | 35,6% | 0,9s |
| Whisper base | 77 MB | 18,3% | 1,2s |
| Whisper small | 249 MB | 9,9% | 3,8s |
| **SenseVoice Small** | 239 MB | **1,9%** | **0,26s** |

Whisper đo trên 10 câu và chạy 3 model cùng lúc nên có thể chậm hơn thực tế; SenseVoice đo trên 16 câu.

### 1.3. Luồng nhận dạng

1. **Thu âm (`utils/caption-audio.js`)**: đọc thẳng track của `video.captureStream()` bằng `MediaStreamTrackProcessor`, đổi sang 16kHz mono, gửi từng khối 0,25s kèm mốc thời gian video. Không dùng `AudioContext`, vì Chrome treo nó tới khi người dùng click vào trang.
2. **Truyền**: content script nối thẳng tới offscreen page bằng `chrome.runtime.connect({ name: "loopie-asr" })`, không đi qua service worker.
3. **Cắt câu (`offscreen/asr-worker.js`)**: Silero VAD cắt theo khoảng nghỉ. Câu dài quá 5s được cắt tại điểm âm lượng thấp, tối đa 8s. Mỗi câu lấy thêm 0,5s phía trước để không mất chữ đầu.
4. **Hiển thị (`caption-ui.js`)**: lần phát đầu, sub hiện **sau khi câu nói xong** (phải nghe hết câu mới nhận dạng được). Khi lặp đoạn, sub đã lưu hiện **khớp với tiếng**, và đoạn đã nghe không phải nhận dạng lại.
5. **RAM**: khoảng 600 MB khi đang nhận dạng. Worker tự tắt sau 2 phút không có âm thanh; offscreen page tự đóng sau 30s không còn tab nào dùng.

### 1.4. Vòng đời model (239 MB)

| Lúc | Việc xảy ra |
| --- | --- |
| Cài hoặc cập nhật extension | `background.js` tải ngầm model. Bỏ qua nếu trình duyệt bật tiết kiệm dữ liệu; khi đó model tải lúc cần dùng |
| Mất mạng hoặc đóng trình duyệt giữa chừng | Tải tiếp từ chỗ dừng (HTTP Range) |
| Tải xong | Kiểm tra SHA-256 rồi mới đưa vào dùng |
| Người dùng bấm **Xoá** trong popup | Xoá file và không tự tải lại, tới khi bấm **Tải** |
| Gỡ extension | Chrome tự xoá file, vì model nằm trong OPFS (vùng lưu trữ riêng của extension). Extension không chạy được code lúc bị gỡ |

- Model lấy từ Hugging Face, ghim cứng một revision trong `offscreen/asr-model.js`.
- Trạng thái lưu ở `chrome.storage.local` khoá `captionModel`: `missing`, `downloading`, `ready`, `error`, `removed`.
- Quyền `unlimitedStorage` để Chrome không tự dọn model khi ổ đĩa gần đầy.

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
   - Đặt gọn trên header (cạnh cụm nút Zoom) — bật sáng màu accent khi ON, hiển thị trạng thái nhỏ khi đang tải model (`Đang tải model giọng nói (45%)…` / `Đang nghe…`).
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
background.js                     # Service Worker MV3: tải ngầm model, quản lý Offscreen + Fallback Google Translate
offscreen/
├── asr.html, asr.js              # Offscreen page: điều phối tải model và nhận kết nối từ các tab
├── asr-model.js                  # URL, dung lượng, SHA-256 của model và chỗ lưu file
├── model-download-worker.js      # Tải model vào OPFS, tải tiếp khi bị ngắt, kiểm tra SHA-256
├── asr-worker.js                 # Silero VAD cắt câu + SenseVoice nhận dạng
└── sample-clock.js               # Quy đổi vị trí âm thanh về mốc thời gian video
vendor/
├── pinyin-pro.min.js             # Chuyển Hanzi → Pinyin offline
└── sherpa-onnx/                  # Runtime WASM, Silero VAD, từ vựng (nguồn và giấy phép trong README.md)
utils/
├── caption-parser.js             # Parse YouTube json3 & Bilibili BCC JSON → [{ start, end, text }]
├── caption-audio.js              # Thu audio 16kHz PCM từ <video>.captureStream(), kể cả khi tắt tiếng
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
3. **Bước 3 — Nhận dạng giọng nói offline (`utils/caption-audio.js`, `offscreen/*`, `vendor/sherpa-onnx/`)**:
   - Tải ngầm model khi cài, thu âm cả khi tắt tiếng, cắt câu và nhận dạng như mục 1.3 và 1.4.
4. **Bước 4 — Overlay UI, Nút ON/OFF & i18n (`caption-ui.js`, `assets/css/caption.css`, `timeline-ui.js`, `index.html`, `popup.js`, `utils/locales/*.js`)**:
   - Dựng overlay 4 dòng (Pinyin / Chinese / English / Vietnamese), nút `CC` trên Timeline và bộ toggle trên Popup theo đúng quy tắc `vi` / `en` / `zh`.
5. **Bước 5 — Unit Tests & Build Check (`tests/caption.test.js`)**:
   - Viết và chạy test tự động cho parser (YouTube json3 + Bilibili BCC), Pinyin, quy tắc hiển thị theo ngôn ngữ `vi`/`en`/`zh`, LRU cache & fallback của translator, và kiểm tra toàn vẹn `manifest.json` + syntax tất cả file JS.
