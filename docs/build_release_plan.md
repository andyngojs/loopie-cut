# Kế hoạch Build & Đóng gói Extension LoopieCut cho End User

## 1. Mục tiêu & Lưu ý Quan trọng

Xây dựng pipeline build tự động biến mã nguồn **LoopieCut** thành tệp cuối gọn nhẹ, khó dịch ngược (obfuscated + mã hoá chuỗi) và sẵn sàng phân phối cho end user, đồng thời đảm bảo chạy ổn định trên **Chrome Manifest V3**.

> **Lưu ý về chính sách Chrome Web Store:**
> Chrome Web Store **cấm tuyệt đối code bị làm rối (obfuscated)** và sẽ từ chối bản nộp nếu phát hiện obfuscation (chỉ cho phép minify).
> Vì vậy, pipeline hỗ trợ **2 chế độ build**:
> - `npm run build` (**Direct Release**): Bundle + Minify + **Obfuscate + Mã hoá chuỗi (RC4)** + Nén ZIP → dùng để phát hành trực tiếp cho end user.
> - `npm run build:store` (**Chrome Web Store**): Bundle + Minify (không obfuscate) + Nén ZIP → dùng khi nộp lên Chrome Web Store.

---

## 2. Kiến trúc Pipeline Build

```mermaid
flowchart LR
    Src["Source Code\n(utils/, content.js, popup.js,\ntimeline-ui.js, assets/)"] --> Bundle["1. Bundle & Minify\n(esbuild)"]
    Bundle --> Obf["2. Obfuscate & Encrypt\n(javascript-obfuscator\nRC4 String Array)"]
    Obf --> Assets["3. Minify HTML/CSS/JSON\n& Copy Icons + lame.min.js"]
    Assets --> Dist["dist/\n(Unpacked Extension)"]
    Dist --> Zip["4. Compress Level 9\n(archiver)"]
    Zip --> Out["release/loopie-cut-v1.0.0.zip\n(+ SHA-256 checksum)"]
```

### Giai đoạn 1 — Gom file (Bundle) & Nén JS (`esbuild`)
Extension nạp tuần tự nhiều file qua biến toàn cục (`LoopieI18nLocales`, `LoopieI18n`, `SegmentLooperUtils`, `__segmentLooper`, `__segmentDownloader`).
- **Content bundle (`dist/content.js`)**: Gom 8 file theo đúng thứ tự nạp của `manifest.json`:
  `utils/locales/en.js` → `vi.js` → `zh.js` → `utils/i18n.js` → `utils/helpers.js` → `content.js` → `segment-downloader.js` → `timeline-ui.js`.
- **Popup bundle (`dist/popup.js`)**: Gom 6 file theo đúng thứ tự nạp của `index.html`:
  `utils/locales/en.js` → `vi.js` → `zh.js` → `utils/i18n.js` → `utils/helpers.js` → `popup.js`.
- **Giữ nguyên `vendor/lame.min.js`**: File thư viện mã hoá MP3 đã được nén sẵn (~156 KB). Không obfuscate file này để tránh làm phình dung lượng và tránh làm chậm tốc độ encode MP3 trên trình duyệt.
- **Tối ưu**: Xoá comment, xoá `console.debug`/`console.log`, rút gọn cú pháp JS.

### Giai đoạn 2 — Làm rối code & Mã hoá chuỗi (`javascript-obfuscator`)
Áp dụng cho `dist/content.js` và `dist/popup.js` (ở chế độ Direct Release) với cấu hình **an toàn cho Manifest V3 CSP** và **tối ưu dung lượng**:
- **Mã hoá chuỗi (String Encryption)**:
  - `stringArray: true`
  - `stringArrayEncoding: ['rc4']`
  - `stringArrayRotate: true`, `stringArrayShuffle: true`, `stringArrayThreshold: 0.8`
  - `splitStrings: true`
- **Làm rối định danh & cấu trúc**:
  - `identifierNamesGenerator: 'hexadecimal'`
  - `renameProperties: false` (bảo toàn thuộc tính DOM / YouTube / Chrome API)
  - `compact: true`, `simplify: true`, `numbersToExpressions: true`
- **Tối ưu kích thước & hiệu năng**:
  - `deadCodeInjection: false`
  - `controlFlowFlattening: false`
  - `selfDefending: false`, `debugProtection: false`

### Giai đoạn 3 — Nén CSS, HTML, JSON & Lọc tài nguyên
- **CSS**: Nén `assets/css/styles.css` và `assets/css/timeline.css` bằng `esbuild`.
- **HTML**: Nén `index.html` bằng `html-minifier-terser` và thay các thẻ `<script>` bằng `<script src="popup.js"></script>`.
- **Manifest**: Sinh `dist/manifest.json` nén 1 dòng, cập nhật `content_scripts[0].js` thành `["vendor/lame.min.js", "content.js"]`.
- **Loại bỏ file không cần thiết**: Không đóng gói `docs/`, `README.md`, `scripts/`, `node_modules/`, `package*.json`, `.git/`.

### Giai đoạn 4 — Đóng gói tệp cuối cho End User (`archiver`)
- Nén thư mục `dist/` với mức nén tối đa (`zlib: { level: 9 }`) thành:
  - `release/loopie-cut-v<version>.zip` (Direct Release — obfuscated + encrypted)
  - `release/loopie-cut-v<version>-store.zip` (Web Store Release — minified only)
- In bảng thống kê dung lượng và mã `SHA-256` checksum.

---

## 3. Các file tạo / chỉnh sửa

| File | Hành động | Mục đích |
| :--- | :--- | :--- |
| `package.json` | Tạo mới | Khai báo scripts (`build`, `build:store`, `clean`) và devDependencies (`esbuild`, `javascript-obfuscator`, `html-minifier-terser`, `archiver`) |
| `scripts/build.mjs` | Tạo mới | Script Node.js ESM thực thi toàn bộ 4 giai đoạn build, obfuscate, minify và zip |
| `.gitignore` | Tạo / cập nhật | Bỏ qua `node_modules/`, `dist/`, `release/` khỏi Git |

---

## 4. Kế hoạch Kiểm thử & Xác minh

1. **Kiểm tra tự động sau build**:
   - Xác minh `dist/manifest.json` hợp lệ và mọi đường dẫn file tham chiếu (`icons`, `css`, `js`, `default_popup`) đều tồn tại trong `dist/`.
   - Xác minh cú pháp JS của `dist/content.js` và `dist/popup.js`, kiểm tra không chứa `eval(` hay `new Function(` vi phạm Manifest V3 CSP.
   - Kiểm tra cấu trúc bên trong file `.zip` (không lọt `docs/`, `README.md`, `node_modules/`).
   - So sánh dung lượng trước/sau build & nén ZIP.
2. **Kiểm tra thực tế trên Chrome (Manual smoke test)**:
   - Mở `chrome://extensions` → **Load unpacked** chọn thư mục `dist/`.
   - Mở 1 video YouTube → kiểm tra thanh timeline xuất hiện, kéo Start/End, chạy Loop, đổi ngôn ngữ EN/VI/中文 trên popup, và test xuất MP4 + MP3.
