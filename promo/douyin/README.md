# Auk × 抖音宣传片

一个可重复生成的 9:16 宣传片：`scene.html` 负责画面与动效，`render.mjs` 用
headless Chromium 逐帧截图，再通过 ffmpeg 编码成 1080 × 1920 / 30fps / 49s
的 MP4，并可自动生成自然的中文口播。

画面内容：本地优先定位、隐私设计（不强制账号 / 秘密值只存本机 / Git 可选）、
多工作区 Git（每个目录独立仓库与分支）、同步与冲突处理。

完整分镜与口播见 [`storyboard.md`](./storyboard.md)。

## 依赖

- Node.js 22+
- Playwright：复用仓库内 `packages/auk-ui/node_modules/playwright`（已安装）
- `ffmpeg` / `ffprobe`
- Swift（Xcode Command Line Tools），用于调用 macOS 的 premium 中文语音
- 可选：`say`（仅作为备用，音质明显弱于 premium neural 语音）

```sh
# 确认 ffmpeg
ffmpeg -version

# 列出可用的中文语音（优先选择 premium / enhanced）
swift promo/douyin/tts.swift --list
```

## 生成视频

```sh
# 完整成片（带自动中文口播）
node promo/douyin/render.mjs

# 输出到指定位置
node promo/douyin/render.mjs --out promo/douyin/out/auk-douyin.mp4

# 不要口播（自己后期配音 / 在剪映里配）
node promo/douyin/render.mjs --voice none

# 加一条 BGM（会压在口播下面，音量 18%）
node promo/douyin/render.mjs --music /path/to/bgm.mp3

# 只渲染几张静帧，快速检查排版
node promo/douyin/render.mjs --stills 2,7,15,24,32,41
```

语音可选：`linfei`（默认，premium neural）、`tingting`、`flo`、`eddy`、`reed`、`sandy`，或 `none`。

朗读参数：

- `--rate 0.47`：语速（`0.5` 为系统默认，`0.44` 更慢）
- `--pause 0.28`：句间停顿秒数（口播文案里的 `||` 标记处生效）

输出：

```text
promo/douyin/out/
├─ auk-douyin-promo.mp4   # 成片
├─ video-silent.mp4       # 无声画面
├─ voiceover.m4a          # 对齐后的口播
├─ auk-douyin-promo.srt   # 字幕
└─ stills/                # --stills 的静帧
```

## 改内容

- **改文案 / 时间轴**：编辑 `scene.html` 里 `SCENES` 数组和 `render1`…`render6`。
  每个场景的 `start` / `end` 决定时长；`window.DURATION` 自动取最后一个场景的结束时间。
- **改口播**：编辑 `render.mjs` 里的 `SCENES[].line`，用 `||` 标记自然停顿。脚本会自动测量每句时长，
  若超出该场景的可用时间，最多用 1.18× 的 `atempo` 微调；正常会自动留出余量。
- **改配色**：`scene.html` 顶部的 CSS 变量（`--bg` / `--ink` / `--accent` / `--warm`）。
- **换截图**：替换 `src` 指向的图片即可；建议保持 16:10 左右的桌面窗口比例。
- **真人配音**：先用 `--voice none` 出无声画面，再把真人录音按场景起点对齐；
  或直接在剪映里按 `storyboard.md` 的文案配音。

## 抖音发布参数

- 1080 × 1920，30fps，49s，H.264，AAC 160kbps，`+faststart`，适合直接上传。
- 底部约 300px 预留给平台 UI；关键文字都在画面中部。
- 建议上传后在抖音里选热门 BGM，保留原声，音乐音量调到 20–30%。
- 成片已烧录字幕，发布时建议关闭平台自动字幕，避免重复。

## 说明

- 画面使用仓库内已有的产品截图与本地演示工作区，没有伪造响应或状态。
- 口播与字幕的隐私表述遵循 `website/src/content/zh/workspace/storage.md` 与
  `docs/plans/workspace-sync-v2-guide.md` 的边界，不宣称“绝对安全”或“完全离线”。
- `out/` 已加入 `.gitignore`，生成的视频不会进入版本库。
