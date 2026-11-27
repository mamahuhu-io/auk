---
title: "Install & build"
description: "Find releases or run Auk from source."
order: 2
---

## Release packages

Visit [GitHub Releases](https://github.com/mamahuhu-io/auk/releases), choose a package for your operating system and processor, and read its installation notes. You can also build from source.

## Platforms

Supported platforms include macOS 10.15+ (Intel / Apple Silicon), Windows 10 1803+ or Windows 11 (x64), and Linux x64 (Ubuntu 24.04+ recommended, GLIBC 2.38+). Individual release requirements take precedence.

## Run from source

Use Node.js 22+ and pnpm 10+. Desktop development also requires Rust and the platform tools required by Tauri.

```bash
pnpm install
pnpm dev:desktop
```

Run from the repository root. `pnpm dev` starts the web development entry; it does not provide all desktop filesystem and native network capabilities.

## Build the desktop app

```bash
pnpm --filter auk-desktop run tauri build
```

When reporting an installation issue, include your OS, architecture, version and the exact error. See [troubleshooting](/docs/reference/troubleshooting/).
