---
title: "同步冲突与恢复"
description: "检查双方修改，再选择本地、远程或手工合并。"
order: 63
---

## 先保留现有数据

同步发现冲突时，先复制工作区目录或使用已有备份保留现场。不要把 `git reset --hard` 或删除目录作为日常排查步骤。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-conflicts.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-conflicts.webp" alt="真实合并冲突：比较传入版本与本地版本" width="2192" height="650" loading="lazy" decoding="async" /></a>
  <figcaption>真实合并冲突：比较传入版本与本地版本。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 查看冲突

在冲突提示或同步中心打开文件列表，检查本地与远程内容。当前界面提供采用本地、采用远程和手工编辑合并内容，以及批量采用一侧的操作。

“采用本地/远程”意味着舍弃另一侧对应内容，不是自动保留两边。批量操作前尤其要检查集合、请求和环境中的重要变更。

## 完成合并

逐个保存已检查的合并内容，确认没有剩余冲突，再继续同步。不要把界面差异展示等同于自动语义合并，更不能据此保证没有数据丢失。

## 恢复与求助

先检查备份、同步历史和已有提交，再决定恢复范围。Git 只能恢复已进入其历史的内容；未提交变化需要依赖保留的目录副本。

报告问题时附上脱敏的文件类型、冲突步骤和错误，不公开完整敏感工作区。
