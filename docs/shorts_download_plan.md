# Kế Hoạch: Tải Video YouTube Shorts (MP4 / MP3) Từ Action Bar

> **Trạng thái:** Đã triển khai, chưa phát hành. Các mục còn phải kiểm thử nằm ở [phần 6](#6-kiểm-thử).

## 1. Phạm vi & Quyết định

**Mục tiêu:** thêm nút **Tải xuống** ngay dưới nút **Chia sẻ** trong action bar bên phải video Shorts. Bấm nút sẽ mở tooltip có 2 lựa chọn **MP4** và **MP3**, tải trọn video Short.

**Quyết định: ghi trực tiếp trong trang** bằng `video.captureStream()` + `MediaRecorder`, dùng lại [segment-downloader.js](../segment-downloader.js). Không cần backend, không thêm permission.

### Đánh đổi cần chấp nhận
- Tải theo **thời gian thực**: Short 30 giây mất khoảng 30 giây.
- Video được **mã hoá lại** theo chất lượng player đang phát, không phải file gốc.
- Video phải **bật tiếng** thì mới tải được.

---

## 2. Cấu trúc trang Shorts

Khảo sát trên trang thật ngày 2026-12-31, bản desktop, chưa đăng nhập:

| Thành phần | Thực tế | Cách xử lý |
| --- | --- | --- |
| **Player** | `#shorts-player`, dùng lại cùng thẻ `<video>` khi vuốt | Selector riêng cho trang Shorts |
| **Player ẩn** | Trang vẫn có `#movie_player` ẩn và rỗng | Không dùng danh sách selector của trang watch, tránh lấy nhầm |
| **Action bar** | `ytd-shorts reel-action-bar-view-model`; các nút là phần tử con trực tiếp: thích, bình luận, lưu, chia sẻ, phối lại | Chèn nút ngay sau mục Chia sẻ |
| **Lặp video** | `video.loop = true`, YouTube tự bật lại sau khi bị tắt | Tắt lại ở mỗi `timeupdate` trong lúc tải |
| **Vuốt sang Short khác** | Có phát sự kiện `yt-navigate-finish` | Dùng lại `platform.onNavigate()` |

---

## 3. Kiến trúc

```mermaid
flowchart TD
    A["Bấm nút Tải xuống"] --> B["Mở tooltip MP4 / MP3"]
    B --> C["startFullDownload(format)"]
    C --> D{"Hợp lệ? (không quảng cáo, có tiếng)"}
    D -- "Không" --> E["Hiện lỗi trong tooltip"]
    D -- "Có" --> F["Tua về 0, tốc độ 1x, tắt loop, bắt đầu ghi"]
    F --> G{"Sự kiện"}
    G -- "Bấm nút lần nữa / vuốt" --> H["Huỷ, không lưu file"]
    G -- "Tạm dừng / quảng cáo" --> I["Tạm dừng ghi, tự ghi tiếp khi phát lại"]
    I --> G
    G -- "ended" --> J{"Định dạng"}
    J -- "MP4" --> K["Ghép Blob, tải .mp4 (hoặc .webm)"]
    J -- "MP3" --> L["Giải mã âm thanh, mã hoá bằng lamejs, tải .mp3"]
    K --> M["Khôi phục loop & tốc độ, phát tiếp"]
    L --> M
```

| File | Vai trò |
| --- | --- |
| [platforms/youtube.js](../platforms/youtube.js) | `isShortsPage()`, `getShortsId()`, chọn đúng player, `mountShortsAction()` |
| [segment-downloader.js](../segment-downloader.js) | `startFullDownload(format)`: ghi từ 0 đến hết video |
| [shorts-ui.js](../shorts-ui.js) | Nút, tooltip, tiến trình, huỷ, hiển thị lỗi |
| [assets/css/shorts.css](../assets/css/shorts.css) | Giao diện Light/Dark |
| [utils/helpers.js](../utils/helpers.js) | `hasLoopedBack()`, `encodeAudioBlobToMp3()` |
| [utils/locales/](../utils/locales/) | Chuỗi `shorts*` cho `en`, `vi`, `zh` |

---

## 4. Chi tiết xử lý

### 4.1. Tìm nút Chia sẻ ở mọi ngôn ngữ
Nhãn nút do YouTube dịch nên không so sánh với chuỗi cố định. Thứ tự ưu tiên:
1. So `aria-label` với nút Share có sẵn trong player (`#shorts-player .ytp-share-button`).
2. Nếu không khớp: lấy `button-view-model` thứ hai trong action bar.
3. Nếu bố cục lạ: đặt ở cuối action bar.

YouTube có thể dựng lại action bar bất cứ lúc nào, nên `MutationObserver` (giãn cách 200ms) sẽ gắn lại nút khi cần. Observer chỉ chạy trên trang Shorts.

### 4.2. Dừng đúng cuối video
- Tắt `loop` để sự kiện `ended` kết thúc việc ghi đúng lúc.
- Dự phòng: `hasLoopedBack()` phát hiện thời gian nhảy từ cuối về đầu, phòng khi `ended` không xảy ra.

### 4.3. MP3
MP3 dùng thư viện **lamejs** đóng gói sẵn tại `vendor/lame.min.js`, chung hàm với tính năng tải đoạn:
1. `MediaRecorder` chỉ ghi track âm thanh (ưu tiên WebM/Opus).
2. `AudioContext.decodeAudioData()` giải mã thành PCM.
3. `lamejs.Mp3Encoder` mã hoá thành MP3 192 kbps.

Lưu ý: âm thanh bị nén lại 2 lần (Opus, rồi MP3), nên 192 kbps là bitrate của file xuất ra, không phải chất lượng gốc. Bước mã hoá chạy trên main thread.

### 4.4. Huỷ và tên file
- Vuốt sang Short khác sẽ huỷ qua `onNavigate`, thêm sự kiện `emptied` của `<video>` để bắt cả lúc player đổi nguồn trước khi URL đổi.
- Tên file lấy từ tiêu đề lúc bắt đầu tải; nếu trống thì dùng `youtube-short-<id>`.

---

## 5. Lỗi có sẵn đã sửa kèm

Các lỗi này nằm trong `segment-downloader.js` và ảnh hưởng cả tính năng tải đoạn:
- [x] So sánh `recorder.state` với `"downloading"` thay vì `"recording"`, nên không bao giờ tạm dừng ghi và quảng cáo có thể lọt vào file.
- [x] Gọi hàm không tồn tại `unlockYouTubePlayer()` khi huỷ lúc đang chuẩn bị.
- [x] Trạng thái `"downloaded"` không khớp với `"finalizing"` mà UI chờ, nên thông báo hoàn tất không hiện.

---

## 6. Kiểm thử

### Đã kiểm tra trên Chrome 159 (headless)
- [x] MP4: Short 29,4s cho file 29,4s, 608×1080, có tiếng.
- [x] MP3: file 29,4s, có tiếng.
- [x] Nút nằm ngay dưới Chia sẻ, giao diện tiếng Anh nền sáng và tiếng Việt nền tối.
- [x] Vuốt và bấm huỷ giữa chừng: không lưu file, `loop` được khôi phục.
- [x] Video tắt tiếng: hiện lỗi trong tooltip.
- [x] Rời trang Shorts về trang chủ: nút được gỡ.
- [x] Tải đoạn ở trang watch: vẫn hoạt động, 3s tạm dừng không lọt vào file.
- [x] Unit test ([tests/shorts.test.js](../tests/shorts.test.js)) và `npm run build`.

### Còn phải kiểm tra
- [ ] Quảng cáo xuất hiện giữa lúc tải.
- [ ] Chuyển sang tab khác khi đang tải (Chrome có thể bỏ khung hình của tab nền).
- [ ] Short dài gần 3 phút: dung lượng file và thời gian mã hoá MP3.
- [ ] Tài khoản đã đăng nhập, giao diện tiếng Trung, cửa sổ hẹp, khung bình luận đang mở.
