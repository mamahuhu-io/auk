---
title: "安装与源码构建"
description: "选择发行版本，或从本地源码启动。"
order: 2
---

## 获取发行版本

前往 [GitHub Releases](https://github.com/mamahuhu-io/auk/releases)，选择与你的操作系统和处理器匹配的安装包，并阅读对应版本的安装说明。也可以从源码构建。

## 系统与架构

支持的平台包括：macOS 10.15+（Intel / Apple Silicon），Windows 10 1803+ 或 Windows 11（x64），Linux（x64，推荐 Ubuntu 24.04+，GLIBC 2.38+）。具体版本的系统要求请查看发行说明。

## 从源码启动

需要 Node.js 22+、pnpm 10+。桌面构建还需要 Rust 和 Tauri 对应平台的工具链。

```bash
pnpm install
pnpm dev:desktop
```

在主仓库根目录执行。只启动 Web 开发入口可使用 `pnpm dev`；它不等同于桌面文件系统和原生网络能力。

## 构建桌面应用

```bash
pnpm --filter auk-desktop run tauri build
```

安装遇到问题时，请先记录系统、架构、版本和错误内容，再查看[故障排查](/zh/docs/reference/troubleshooting/)。
