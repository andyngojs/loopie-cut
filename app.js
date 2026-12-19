(() => {
  const TRANSLATIONS = {
    en: {
      navFeatures: "Features",
      navHow: "How it works",
      navExport: "MP4 & MP3",
      navInstall: "Install",
      navFaq: "FAQ",
      navCta: "Install Free",
      heroBadge: "Chrome, Edge & Brave · Manifest V3 · 100% Local",
      heroTitleStart: "Cut, loop & export any",
      heroTitleAccent: "YouTube & Bilibili moment.",
      heroSubtitle:
        "An on-page timeline editor right below YouTube & Bilibili players. Preview storyboard frames, zoom into long videos with a minimap, loop seamlessly without ads breaking your timing, and export MP4 or 192 kbps MP3 locally.",
      heroPrimaryCta: "Install Extension",
      heroSecondaryCta: "View on GitHub",
      trustLocal: "No servers · 100% browser-side",
      trustAd: "Ad-aware loop timer",
      trustI18n: "EN · Tiếng Việt · 中文",
      demoHint: "Interactive — drag handles!",
      demoStatusLooping: "Looping",
      demoStatusIdle: "Idle",
      demoStatusExporting: "Downloading",
      demoSetStart: "Set Start",
      demoSetEnd: "Set End",
      demoReset: "Reset",
      demoDownload: "Download segment ▾",
      demoMp4Title: "Video (MP4)",
      demoMp4Desc: "Current YouTube quality",
      demoMp3Title: "Audio (MP3)",
      demoMp3Desc: "192 kbps audio only",
      demoLoopBtn: "Loop this segment",
      demoStopLoop: "Stop loop",
      demoExportProgress: "Downloading {format} segment {progress}%…",
      demoExportDone: "Exported {format} ({range}) — demo preview complete!",
      featuresEyebrow: "Built for YouTube & Bilibili",
      featuresTitle: "Everything you need to clip, repeat & save",
      featuresDesc:
        "Designed for musicians, language learners, editors, and anyone who replays the best parts of a video.",
      feat1Title: "Timeline, Storyboard & Zoom",
      feat1Desc:
        "Works on YouTube & Bilibili with Light/Dark themes, storyboard filmstrip & hover frame previews, Zoom In/Out, Fit Selection, and a minimap scrollbar for long videos.",
      feat2Title: "Ad-Aware & Boundary-Locked Looping",
      feat2Desc:
        "Pauses loop timing during ads, automatically snaps back to start if you seek outside the active loop, and stays synced in real time between the timeline and popup.",
      feat3Title: "Instant MP4 & MP3 Export",
      feat3Desc:
        "Download your selected clip as high-bitrate MP4 matching active YouTube or Bilibili quality (up to 4K), or encode a clean 192 kbps MP3 right inside your browser.",
      feat4Title: "Playback Speed Aware",
      feat4Desc:
        "Practicing at 0.75x or reviewing a lecture at 1.5x? LoopieCut scales loop timing automatically and resets stale persisted speeds back to 1x on page reload.",
      feat5Title: "Multi-Language & Multi-Platform",
      feat5Desc:
        "Supports English, Tiếng Việt, and 中文 with live tab sync and an active platform indicator (YouTube / Bilibili) right in the popup.",
      feat6Title: "100% Private & Local",
      feat6Desc:
        "No backend servers, no accounts, no tracking, and no watermarks. Requests only Chrome's minimal storage permission to remember your preferences.",
      howEyebrow: "Workflow",
      howTitle: "Three seconds from idea to clip",
      step1Title: "Open any YouTube or Bilibili video",
      step1Desc:
        "The LoopieCut timeline automatically appears below the video player. Prefer a minimal page? Toggle it off anytime from the extension popup.",
      step2Title: "Frame your exact moment",
      step2Desc:
        "Use storyboard previews and timeline zoom to drag Start/End handles down to the exact second, tap Set Start / Set End, or type timestamps in the popup.",
      step3Title: "Loop or export in one click",
      step3Desc:
        "Hit Loop this segment for effortless repetition, or pick Download segment ▾ to save an MP4 video clip or 192 kbps MP3 audio file.",
      exportEyebrow: "Client-Side Engine",
      exportTitle: "Clean MP4 & MP3 exports, zero servers",
      exportDesc:
        "During capture, LoopieCut locks the player controls and shortcuts so accidental clicks never ruin your export.",
      expMp4Title: "Video Clip Export",
      expMp4Lead:
        "Captures the exact segment directly from the player at your active YouTube or Bilibili resolution.",
      expMp4Item1: "Matches active quality (720p, 1080p, 1440p, 4K)",
      expMp4Item2: "Adaptive bitrate scaling up to 35 Mbps",
      expMp4Item3: "Live 0%–100% progress & ad-pause resilience",
      expMp4Item4: "Automatic WebM fallback if MP4 muxing is unavailable",
      expMp3Title: "Audio Track Export",
      expMp3Lead:
        "Extracts only the audio stream and encodes a portable MP3 locally using bundled lamejs.",
      expMp3Item1: "Crisp 192 kbps MP3 encoding in-browser",
      expMp3Item2: "Perfect for music hooks, podcasts & language drills",
      expMp3Item3: "Zero external converter websites or pop-up ads",
      expMp3Item4: "Instant local file download on completion",
      installEyebrow: "Quick Setup",
      installTitle: "Install LoopieCut in under a minute",
      installDesc:
        "Load LoopieCut directly in Google Chrome, Brave, Edge, or Arc as an unpacked Manifest V3 extension.",
      inst1Title: "Download the latest release ZIP",
      inst1DescPrefix: "Visit the GitHub Releases page, download the",
      inst1DescSuffix: "extension file, and unzip it.",
      inst2Title: "Open Browser Extensions",
      inst2Desc: "Paste the extensions URL into your browser address bar:",
      inst3Title: "Enable Developer mode",
      inst3Desc:
        "Turn on the Developer mode toggle in the top-right corner of the Extensions page.",
      inst4Title: 'Click "Load unpacked"',
      inst4Desc:
        "Select the extracted folder, open any YouTube or Bilibili video, and start looping & cutting.",
      copyBtn: "Copy",
      copiedBtn: "Copied!",
      downloadZipBtn: "Open Releases & Download ZIP",
      starGithubBtn: "Star on GitHub",
      faqEyebrow: "Questions",
      faqTitle: "Frequently asked questions",
      faq1Q: "Does LoopieCut send my videos or watch history to any server?",
      faq1A:
        "Never. LoopieCut runs 100% locally inside your browser. Video looping, MP4 capture, and MP3 encoding via lamejs all happen on your device with zero external requests.",
      faq2Q: "What happens if a YouTube ad plays while I am looping a segment?",
      faq2A:
        "LoopieCut detects YouTube's ad state in real time, pauses the loop timer so ad duration is never counted, and automatically resumes looping your selected segment once the main video returns.",
      faq3Q: "Why must the video be unmuted before downloading a clip?",
      faq3A:
        "Chrome captures the live audio track from the HTML5 video element. Keeping the video unmuted ensures your exported MP4 or MP3 includes full stereo audio.",
      faq4Q: "Does looping work at 0.5x, 1.5x, or 2x playback speed?",
      faq4A:
        "Yes. LoopieCut continuously reads the player's active playbackRate on YouTube & Bilibili and scales the loop interval accordingly, so your loop always stays frame-accurate.",
      footerTagline: "Cut, loop & export YouTube & Bilibili clips",
      footerIssues: "Issues",
    },

    vi: {
      navFeatures: "Tính năng",
      navHow: "Cách dùng",
      navExport: "MP4 & MP3",
      navInstall: "Cài đặt",
      navFaq: "Hỏi đáp",
      navCta: "Cài miễn phí",
      heroBadge: "Chrome, Edge & Brave · Manifest V3 · Xử lý 100% tại máy",
      heroTitleStart: "Cắt, lặp & xuất mọi",
      heroTitleAccent: "khoảnh khắc YouTube & Bilibili.",
      heroSubtitle:
        "Thanh timeline trực tiếp ngay dưới trình phát YouTube & Bilibili. Xem trước khung hình storyboard, zoom chi tiết cho video dài kèm minimap, lặp mượt không bị quảng cáo làm lệch nhịp, và tải MP4 hoặc MP3 192 kbps ngay trên trình duyệt.",
      heroPrimaryCta: "Cài đặt tiện ích",
      heroSecondaryCta: "Xem trên GitHub",
      trustLocal: "Không máy chủ · Xử lý tại trình duyệt",
      trustAd: "Tự dừng khi gặp quảng cáo",
      trustI18n: "EN · Tiếng Việt · 中文",
      demoHint: "Tương tác trực tiếp — kéo thử nhé!",
      demoStatusLooping: "Đang lặp",
      demoStatusIdle: "Chờ",
      demoStatusExporting: "Đang tải",
      demoSetStart: "Đặt đầu",
      demoSetEnd: "Đặt cuối",
      demoReset: "Đặt lại",
      demoDownload: "Tải đoạn này ▾",
      demoMp4Title: "Video (MP4)",
      demoMp4Desc: "Chất lượng YouTube hiện tại",
      demoMp3Title: "Âm thanh (MP3)",
      demoMp3Desc: "Chỉ âm thanh 192 kbps",
      demoLoopBtn: "Lặp đoạn này",
      demoStopLoop: "Dừng lặp",
      demoExportProgress: "Đang tải đoạn {format} {progress}%…",
      demoExportDone: "Đã xuất {format} ({range}) — hoàn tất mô phỏng!",
      featuresEyebrow: "Thiết kế cho YouTube & Bilibili",
      featuresTitle: "Mọi thứ bạn cần để cắt, lặp & lưu đoạn hay",
      featuresDesc:
        "Dành cho người tập nhạc, học ngoại ngữ, editor, và bất kỳ ai muốn xem lại đoạn hay nhất của video.",
      feat1Title: "Timeline, Storyboard & Zoom chi tiết",
      feat1Desc:
        "Hoạt động trên YouTube & Bilibili (tự đồng bộ Sáng/Tối), hiển thị dải ảnh storyboard + xem trước khung hình khi hover, hỗ trợ Zoom In/Out, Fit và minimap cho video dài.",
      feat2Title: "Lặp thông minh, chặn tua ngoài đoạn lặp",
      feat2Desc:
        "Tự dừng bộ đếm khi gặp quảng cáo, tự quay về đầu đoạn lặp nếu tua ra ngoài, và đồng bộ nút Lặp / Dừng theo thời gian thực giữa timeline và popup.",
      feat3Title: "Tải nhanh MP4 & MP3",
      feat3Desc:
        "Xuất đoạn video MP4 đúng chất lượng YouTube hoặc Bilibili hiện tại (lên tới 4K), hoặc nén trực tiếp file âm thanh MP3 192 kbps ngay trong trình duyệt.",
      feat4Title: "Tự khớp tốc độ phát",
      feat4Desc:
        "Tập đàn ở tốc độ 0.75x hay nghe bài giảng ở 1.5x? LoopieCut tự tính lại nhịp lặp theo tốc độ phát thực tế và tự đưa tốc độ về 1x khi tải lại trang.",
      feat5Title: "Đa ngôn ngữ & Đa nền tảng",
      feat5Desc:
        "Hỗ trợ English, Tiếng Việt và 中文, cập nhật tức thì mọi tab đang mở kèm dòng nhận biết nền tảng (YouTube / Bilibili) ngay trong popup.",
      feat6Title: "Riêng tư & 100% cục bộ",
      feat6Desc:
        "Không gửi dữ liệu lên server, không cần tài khoản, không watermark. Chỉ yêu cầu quyền storage tối thiểu của Chrome để lưu cài đặt.",
      howEyebrow: "Quy trình",
      howTitle: "Chỉ 3 giây từ lúc chọn đến lúc lưu clip",
      step1Title: "Mở bất kỳ video YouTube hoặc Bilibili nào",
      step1Desc:
        "Thanh LoopieCut tự động xuất hiện ngay dưới trình phát. Muốn giao diện tối giản? Bạn có thể bật/tắt bất cứ lúc nào trong popup.",
      step2Title: "Chọn chính xác đoạn cần lấy",
      step2Desc:
        "Xem ảnh storyboard và zoom timeline để kéo hai đầu mốc chính xác từng giây, bấm Đặt đầu / Đặt cuối, hoặc nhập thời gian trong popup.",
      step3Title: "Lặp hoặc tải chỉ với một chạm",
      step3Desc:
        "Bấm Lặp đoạn này để phát lặp liên tục, hoặc chọn Tải đoạn này ▾ để lưu file video MP4 hay âm thanh MP3 192 kbps.",
      exportEyebrow: "Xử lý tại trình duyệt",
      exportTitle: "Xuất MP4 & MP3 sắc nét, không qua server",
      exportDesc:
        "Trong lúc tải đoạn, LoopieCut tự khóa nút điều khiển và phím tắt của trình phát để tránh bấm nhầm làm hỏng file.",
      expMp4Title: "Xuất đoạn Video",
      expMp4Lead:
        "Ghi lại chính xác đoạn video ngay từ trình phát YouTube hoặc Bilibili ở đúng độ phân giải bạn đang xem.",
      expMp4Item1: "Khớp chất lượng hiện tại (720p, 1080p, 1440p, 4K)",
      expMp4Item2: "Tự điều chỉnh bitrate thông minh lên đến 35 Mbps",
      expMp4Item3: "Hiển thị tiến trình 0%–100% & tự dừng khi gặp QC",
      expMp4Item4: "Tự chuyển sang WebM nếu trình duyệt chưa hỗ trợ MP4",
      expMp3Title: "Xuất âm thanh MP3",
      expMp3Lead:
        "Tách riêng luồng âm thanh và mã hóa file MP3 ngay trên máy bằng thư viện lamejs tích hợp sẵn.",
      expMp3Item1: "Âm thanh MP3 192 kbps rõ nét ngay tại trình duyệt",
      expMp3Item2: "Lý tưởng để lưu đoạn nhạc, podcast & luyện nghe",
      expMp3Item3: "Không cần web chuyển đổi bên thứ 3 hay quảng cáo rác",
      expMp3Item4: "Tải file trực tiếp về máy ngay khi hoàn tất",
      installEyebrow: "Cài đặt nhanh",
      installTitle: "Cài LoopieCut chưa đầy một phút",
      installDesc:
        "Nạp trực tiếp LoopieCut trên Google Chrome, Brave, Edge hoặc Arc dưới dạng tiện ích Manifest V3.",
      inst1Title: "Tải file ZIP từ trang Releases",
      inst1DescPrefix: "Truy cập trang GitHub Releases, tải về đúng file extension",
      inst1DescSuffix: "và giải nén.",
      inst2Title: "Mở trang Tiện ích trình duyệt",
      inst2Desc: "Dán đường dẫn tiện ích vào thanh địa chỉ trình duyệt của bạn:",
      inst3Title: "Bật Chế độ dành cho nhà phát triển",
      inst3Desc:
        "Gạt nút Developer mode ở góc trên bên phải trang Extensions.",
      inst4Title: 'Bấm "Tải tiện ích đã giải nén" (Load unpacked)',
      inst4Desc:
        "Chọn thư mục vừa giải nén, mở bất kỳ video YouTube hoặc Bilibili nào và bắt đầu cắt & lặp ngay.",
      copyBtn: "Sao chép",
      copiedBtn: "Đã chép!",
      downloadZipBtn: "Vào trang Releases tải ZIP",
      starGithubBtn: "Tặng Star trên GitHub",
      faqEyebrow: "Giải đáp",
      faqTitle: "Câu hỏi thường gặp",
      faq1Q: "LoopieCut có gửi video hay lịch sử xem lên máy chủ nào không?",
      faq1A:
        "Hoàn toàn không. LoopieCut chạy 100% cục bộ trong trình duyệt. Việc lặp video, ghi MP4 và mã hóa MP3 bằng lamejs đều xử lý trên máy bạn.",
      faq2Q: "Điều gì xảy ra nếu quảng cáo YouTube xuất hiện khi đang lặp?",
      faq2A:
        "LoopieCut nhận diện trạng thái quảng cáo theo thời gian thực, tạm dừng bộ đếm lặp để không tính nhầm thời lượng QC, và tự động lặp tiếp khi video chính quay lại.",
      faq3Q: "Tại sao cần bật tiếng video trước khi tải đoạn clip?",
      faq3A:
        "Chrome ghi lại luồng âm thanh trực tiếp từ thẻ video HTML5. Bật tiếng giúp file MP4 hoặc MP3 tải xuống có đầy đủ âm thanh.",
      faq4Q: "Vòng lặp có hoạt động khi xem ở tốc độ 0.5x, 1.5x hoặc 2x không?",
      faq4A:
        "Có. LoopieCut liên tục đọc playbackRate hiện tại của YouTube & Bilibili và tự co giãn thời gian lặp cho khớp chính xác.",
      footerTagline: "Cắt, lặp & tải đoạn video YouTube & Bilibili",
      footerIssues: "Báo lỗi",
    },

    zh: {
      navFeatures: "核心功能",
      navHow: "使用流程",
      navExport: "MP4 & MP3",
      navInstall: "快速安装",
      navFaq: "常见问题",
      navCta: "免费安装",
      heroBadge: "支持 Chrome、Edge、Brave · Manifest V3 · 100% 本地运行",
      heroTitleStart: "截取、循环并导出任意",
      heroTitleAccent: "YouTube 与 哔哩哔哩（Bilibili）精彩片段。",
      heroSubtitle:
        "直接嵌入 YouTube 与 哔哩哔哩（Bilibili）播放器下方的页面内时间轴。支持缩略图预览、长视频缩放与迷你地图、广告感知循环计时，并在浏览器本地一键导出 MP4 或 192 kbps MP3。",
      heroPrimaryCta: "安装扩展程序",
      heroSecondaryCta: "查看 GitHub",
      trustLocal: "无服务器 · 100% 浏览器本地处理",
      trustAd: "广告感知循环计时",
      trustI18n: "EN · Tiếng Việt · 中文",
      demoHint: "可交互演示 — 拖动滑块试试！",
      demoStatusLooping: "循环中",
      demoStatusIdle: "空闲",
      demoStatusExporting: "下载中",
      demoSetStart: "设为起点",
      demoSetEnd: "设为终点",
      demoReset: "重置",
      demoDownload: "下载片段 ▾",
      demoMp4Title: "视频 (MP4)",
      demoMp4Desc: "当前 YouTube 画质",
      demoMp3Title: "音频 (MP3)",
      demoMp3Desc: "仅音频 192 kbps",
      demoLoopBtn: "循环此片段",
      demoStopLoop: "停止循环",
      demoExportProgress: "正在下载 {format} 片段 {progress}%…",
      demoExportDone: "已导出 {format} ({range}) — 演示完成！",
      featuresEyebrow: "专为 YouTube 与 哔哩哔哩（Bilibili）打造",
      featuresTitle: "剪辑、复读与保存所需的一切",
      featuresDesc:
        "适合音乐练习者、外语学习者、视频剪辑师，以及所有喜欢反复回看高光片段的用户。",
      feat1Title: "时间轴、缩略图预览与缩放",
      feat1Desc:
        "支持 YouTube 与 哔哩哔哩（Bilibili）浅/深色主题，内置故事板胶片条与悬停预览、时间轴缩放、一键适配选区以及长视频迷你地图滚动条。",
      feat2Title: "广告感知与边界锁定循环",
      feat2Desc:
        "广告期间自动暂停循环计时，拖动超出循环区间时自动回到起点，并与扩展弹窗实时同步循环状态。",
      feat3Title: "一键导出 MP4 & MP3",
      feat3Desc:
        "按当前 YouTube 或 哔哩哔哩（Bilibili）画质（最高 4K）导出高码率 MP4 片段，或在浏览器本地编码 192 kbps 清晰 MP3 音频。",
      feat4Title: "自适应播放倍速",
      feat4Desc:
        "用 0.75x 慢速练习或 1.5x 倍速复习？LoopieCut 按当前倍速自动校准循环周期，并在页面重载时自动恢复 1x 正常倍速。",
      feat5Title: "多语言与多平台同步",
      feat5Desc:
        "内置 English、Tiếng Việt 与中文，切换语言即时同步所有标签页，并在弹窗内直观显示当前平台（YouTube / 哔哩哔哩）。",
      feat6Title: "100% 隐私与本地运行",
      feat6Desc:
        "无后端服务器、无需账号、无追踪、无水印。仅申请 Chrome 最小的 storage 权限用于保存偏好设置。",
      howEyebrow: "使用流程",
      howTitle: "三秒完成从选段到导出",
      step1Title: "打开任意 YouTube 或 哔哩哔哩（Bilibili）视频",
      step1Desc:
        "LoopieCut 时间轴会自动出现在播放器下方。喜欢极简页面？可随时在扩展弹窗中关闭显示。",
      step2Title: "精准框选目标片段",
      step2Desc:
        "借助缩略图预览与时间轴缩放逐秒微调起止手柄，边看边点「设为起点 / 设为终点」，或在弹窗中输入精确时间。",
      step3Title: "一键循环或导出",
      step3Desc:
        "点击「循环此片段」轻松复读，或点击「下载片段 ▾」保存 MP4 视频或 192 kbps MP3 音频。",
      exportEyebrow: "本地处理引擎",
      exportTitle: "纯净 MP4 & MP3 导出，零服务器",
      exportDesc:
        "录制导出期间，LoopieCut 会自动锁定播放器按钮与快捷键，避免误触中断导出。",
      expMp4Title: "视频片段导出",
      expMp4Lead: "直接从 YouTube 或 哔哩哔哩（Bilibili）播放器按当前清晰度捕获所选片段。",
      expMp4Item1: "匹配当前画质（720p、1080p、1440p、4K）",
      expMp4Item2: "智能动态码率，最高可达 35 Mbps",
      expMp4Item3: "实时 0%–100% 进度显示，支持广告自动暂停续录",
      expMp4Item4: "若不支持 MP4 封装，自动回退为 WebM",
      expMp3Title: "音频轨道导出",
      expMp3Lead: "仅提取音频流，通过内置 lamejs 在本地编码为便携 MP3。",
      expMp3Item1: "浏览器本地 192 kbps 高品质 MP3 编码",
      expMp3Item2: "非常适合音乐副歌、播客与语言跟读练习",
      expMp3Item3: "无需第三方在线转换网站，告别弹窗广告",
      expMp3Item4: "完成后立即本地下载保存",
      installEyebrow: "快速安装",
      installTitle: "不到一分钟装好 LoopieCut",
      installDesc:
        "以 Manifest V3 扩展形式直接加载到 Google Chrome、Brave、Edge 或 Arc 浏览器。",
      inst1Title: "前往 Releases 页面下载 ZIP",
      inst1DescPrefix: "打开 GitHub Releases 页面，下载扩展压缩包",
      inst1DescSuffix: "并解压。",
      inst2Title: "打开浏览器扩展程序页面",
      inst2Desc: "将扩展程序地址粘贴到浏览器地址栏：",
      inst3Title: "开启「开发者模式」",
      inst3Desc: "打开扩展程序页面右上角的开发者模式开关。",
      inst4Title: "点击「加载已解压的扩展程序」",
      inst4Desc: "选择解压后的文件夹，打开任意 YouTube 或 哔哩哔哩（Bilibili）视频即可开始循环与剪辑。",
      copyBtn: "复制",
      copiedBtn: "已复制！",
      downloadZipBtn: "前往 Releases 下载 ZIP",
      starGithubBtn: "在 GitHub 上点 Star",
      faqEyebrow: "常见疑问",
      faqTitle: "常见问题解答",
      faq1Q: "LoopieCut 会把我的视频或观看记录上传到服务器吗？",
      faq1A:
        "绝不会。LoopieCut 100% 在浏览器本地运行，循环控制、MP4 录制及 lamejs MP3 编码均在您的设备完成，零外部请求。",
      faq2Q: "循环播放过程中插播 YouTube 广告怎么办？",
      faq2A:
        "LoopieCut 会实时检测广告状态，自动暂停循环计时器，不计入广告时长，广告结束后无缝恢复片段循环。",
      faq3Q: "为什么下载片段前必须先取消视频静音？",
      faq3A:
        "Chrome 会直接从 HTML5 视频元素采集实时音轨。取消静音可确保导出的 MP4 或 MP3 包含完整音频。",
      faq4Q: "在 0.5x、1.5x 或 2x 倍速播放下也能正常循环吗？",
      faq4A:
        "可以。LoopieCut 会实时读取 YouTube 与 哔哩哔哩（Bilibili）当前的 playbackRate 并按比例校准循环间隔，始终保持精准。",
      footerTagline: "截取、循环播放并导出 YouTube 与 哔哩哔哩（Bilibili）视频片段",
      footerIssues: "问题反馈",
    },
  };

  const DURATION = 200; // 3:20 demo video
  const MIN_SPAN = 6;

  let currentLang = detectInitialLang();
  let startSec = 32;
  let endSec = 78;
  let playheadSec = 42;
  let isLooping = true;
  let isPlaying = true;
  let exportTimer = null;

  function detectInitialLang() {
    const saved = localStorage.getItem("loopieLandingLang");
    if (saved && TRANSLATIONS[saved]) return saved;
    const raw = (navigator.language || "en").toLowerCase();
    if (raw.startsWith("vi")) return "vi";
    if (raw.startsWith("zh")) return "zh";
    return "en";
  }

  function t(key, params = {}) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
    const template = dict[key] ?? TRANSLATIONS.en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_m, k) =>
      k in params ? String(params[k]) : "",
    );
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function applyLanguage(lang) {
    currentLang = TRANSLATIONS[lang] ? lang : "en";
    localStorage.setItem("loopieLandingLang", currentLang);
    document.documentElement.lang = currentLang;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });

    document.querySelectorAll(".lang-switch__btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.lang === currentLang);
    });

    renderDemo();
  }

  // Theme management
  function initTheme() {
    const saved = localStorage.getItem("loopieLandingTheme");
    const prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);

    document.getElementById("themeToggle")?.addEventListener("click", () => {
      const next =
        document.documentElement.getAttribute("data-theme") === "dark"
          ? "light"
          : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("loopieLandingTheme", next);
    });
  }

  // Interactive Demo Elements
  const demoBars = document.getElementById("demoBars");
  const demoTrack = document.getElementById("demoTrack");
  const demoSelection = document.getElementById("demoSelection");
  const demoHandleStart = document.getElementById("demoHandleStart");
  const demoHandleEnd = document.getElementById("demoHandleEnd");
  const demoPlayhead = document.getElementById("demoPlayhead");
  const demoVideoFill = document.getElementById("demoVideoFill");
  const demoTimecode = document.getElementById("demoTimecode");
  const demoRangeText = document.getElementById("demoRangeText");
  const demoStatusPill = document.getElementById("demoStatusPill");
  const demoStateBadge = document.getElementById("demoStateBadge");
  const demoLoopBtn = document.getElementById("demoLoopBtn");
  const demoPlayBtn = document.getElementById("demoPlayBtn");
  const demoDropdown = document.getElementById("demoDropdown");
  const demoDownloadBtn = document.getElementById("demoDownloadBtn");
  const demoNotice = document.getElementById("demoNotice");

  const BAR_COUNT = 44;
  const barHeights = Array.from({ length: BAR_COUNT }, (_, i) => {
    const wave = Math.sin(i * 0.45) * 28 + Math.cos(i * 0.9) * 18 + 46;
    return Math.max(16, Math.min(96, Math.round(wave)));
  });

  if (demoBars) {
    barHeights.forEach((h) => {
      const bar = document.createElement("span");
      bar.style.height = `${h}%`;
      demoBars.appendChild(bar);
    });
  }

  function renderDemo() {
    const startPct = (startSec / DURATION) * 100;
    const endPct = (endSec / DURATION) * 100;
    const playPct = (playheadSec / DURATION) * 100;

    if (demoSelection) {
      demoSelection.style.left = `${startPct}%`;
      demoSelection.style.width = `${Math.max(1, endPct - startPct)}%`;
    }
    if (demoPlayhead) {
      demoPlayhead.style.left = `${playPct}%`;
    }
    if (demoVideoFill) {
      demoVideoFill.style.width = `${playPct}%`;
    }
    if (demoTimecode) {
      demoTimecode.textContent = `${formatTime(playheadSec)} / ${formatTime(DURATION)}`;
    }
    if (demoRangeText) {
      demoRangeText.textContent = `${formatTime(startSec)} → ${formatTime(endSec)} (${formatTime(endSec - startSec)})`;
    }
    if (demoStatusPill) {
      if (exportTimer) {
        demoStatusPill.textContent = t("demoStatusExporting");
        demoStatusPill.className = "demo-bar__status demo-bar__status--active";
      } else if (isLooping) {
        demoStatusPill.textContent = t("demoStatusLooping");
        demoStatusPill.className = "demo-bar__status demo-bar__status--active";
      } else {
        demoStatusPill.textContent = t("demoStatusIdle");
        demoStatusPill.className = "demo-bar__status demo-bar__status--idle";
      }
    }
    if (demoStateBadge) {
      demoStateBadge.textContent = exportTimer
        ? t("demoStatusExporting").toUpperCase()
        : isLooping
          ? t("demoStatusLooping").toUpperCase()
          : t("demoStatusIdle").toUpperCase();
    }
    if (demoLoopBtn) {
      demoLoopBtn.textContent = isLooping ? t("demoStopLoop") : t("demoLoopBtn");
    }
    if (demoPlayBtn) {
      demoPlayBtn.classList.toggle("is-paused", !isPlaying);
    }

    if (demoBars) {
      const bars = demoBars.children;
      for (let i = 0; i < bars.length; i++) {
        const pct = (i / bars.length) * 100;
        const inRange = pct >= startPct && pct <= endPct;
        const isActive = Math.abs(pct - playPct) < 100 / bars.length;
        bars[i].classList.toggle("is-in-range", inRange);
        bars[i].classList.toggle("is-active", isActive);
      }
    }
  }

  function initDemoInteractions() {
    if (!demoTrack) return;

    let dragMode = null;
    let dragOriginX = 0;
    let origStart = 0;
    let origEnd = 0;

    function clientXToSec(clientX) {
      const rect = demoTrack.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return ratio * DURATION;
    }

    demoHandleStart.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      dragMode = "start";
      demoTrack.setPointerCapture(e.pointerId);
    });

    demoHandleEnd.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      dragMode = "end";
      demoTrack.setPointerCapture(e.pointerId);
    });

    demoSelection.addEventListener("pointerdown", (e) => {
      if (e.target === demoHandleStart || e.target === demoHandleEnd) return;
      e.stopPropagation();
      dragMode = "move";
      dragOriginX = e.clientX;
      origStart = startSec;
      origEnd = endSec;
      demoTrack.setPointerCapture(e.pointerId);
    });

    demoTrack.addEventListener("pointerdown", (e) => {
      if (dragMode) return;
      playheadSec = clientXToSec(e.clientX);
      renderDemo();
    });

    demoTrack.addEventListener("pointermove", (e) => {
      if (!dragMode) return;
      const rect = demoTrack.getBoundingClientRect();
      if (dragMode === "start") {
        startSec = Math.max(0, Math.min(endSec - MIN_SPAN, clientXToSec(e.clientX)));
        if (isLooping && playheadSec < startSec) playheadSec = startSec;
      } else if (dragMode === "end") {
        endSec = Math.min(DURATION, Math.max(startSec + MIN_SPAN, clientXToSec(e.clientX)));
        if (isLooping && playheadSec > endSec) playheadSec = startSec;
      } else if (dragMode === "move") {
        const deltaSec = ((e.clientX - dragOriginX) / rect.width) * DURATION;
        const span = origEnd - origStart;
        const nextStart = Math.max(0, Math.min(DURATION - span, origStart + deltaSec));
        startSec = nextStart;
        endSec = nextStart + span;
        if (isLooping && (playheadSec < startSec || playheadSec > endSec)) {
          playheadSec = startSec;
        }
      }
      renderDemo();
    });

    const endDrag = () => {
      dragMode = null;
    };
    demoTrack.addEventListener("pointerup", endDrag);
    demoTrack.addEventListener("pointercancel", endDrag);

    document.getElementById("demoSetStart")?.addEventListener("click", () => {
      startSec = Math.min(playheadSec, endSec - MIN_SPAN);
      renderDemo();
    });

    document.getElementById("demoSetEnd")?.addEventListener("click", () => {
      endSec = Math.max(playheadSec, startSec + MIN_SPAN);
      renderDemo();
    });

    document.getElementById("demoReset")?.addEventListener("click", () => {
      startSec = 32;
      endSec = 78;
      playheadSec = 32;
      renderDemo();
    });

    demoLoopBtn?.addEventListener("click", () => {
      isLooping = !isLooping;
      if (isLooping && (playheadSec < startSec || playheadSec >= endSec)) {
        playheadSec = startSec;
      }
      renderDemo();
    });

    demoPlayBtn?.addEventListener("click", () => {
      isPlaying = !isPlaying;
      renderDemo();
    });

    demoDownloadBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      demoDropdown?.classList.toggle("is-open");
    });

    document.addEventListener("click", () => {
      demoDropdown?.classList.remove("is-open");
    });

    demoDropdown?.querySelectorAll(".demo-dropdown__item").forEach((item) => {
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        demoDropdown.classList.remove("is-open");
        const format = item.dataset.format.toUpperCase();
        simulateExport(format);
      });
    });

    // Animation loop for live demo playhead
    let lastTs = performance.now();
    function tick(now) {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      if (isPlaying && !dragMode) {
        playheadSec += dt * 4.5; // slightly sped up for lively preview
        if (isLooping) {
          if (playheadSec >= endSec || playheadSec < startSec) {
            playheadSec = startSec;
          }
        } else if (playheadSec >= DURATION) {
          playheadSec = 0;
        }
        renderDemo();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function simulateExport(format) {
    if (exportTimer) clearInterval(exportTimer);
    let progress = 0;
    demoNotice.hidden = false;
    demoNotice.textContent = t("demoExportProgress", { format, progress });
    renderDemo();

    exportTimer = setInterval(() => {
      progress = Math.min(100, progress + 12);
      if (progress >= 100) {
        clearInterval(exportTimer);
        exportTimer = null;
        demoNotice.textContent = t("demoExportDone", {
          format,
          range: `${formatTime(startSec)} → ${formatTime(endSec)}`,
        });
        renderDemo();
        setTimeout(() => {
          if (!exportTimer) demoNotice.hidden = true;
        }, 3500);
      } else {
        demoNotice.textContent = t("demoExportProgress", { format, progress });
      }
    }, 180);
  }

  // Copy buttons
  function initCopyButtons() {
    document.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const text = btn.dataset.copy;
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = t("copiedBtn");
          setTimeout(() => {
            btn.textContent = t("copyBtn");
          }, 1600);
        } catch {
          // Fallback ignored
        }
      });
    });
  }

  // Language switcher
  document.querySelectorAll(".lang-switch__btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.dataset.lang));
  });

  initTheme();
  initCopyButtons();
  initDemoInteractions();
  applyLanguage(currentLang);
})();
