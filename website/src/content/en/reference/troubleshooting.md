---
title: "Troubleshooting"
description: "Narrow down networking, permissions and synchronization issues."
order: 11
---

## Request failures

Check the URL, method and environment. Distinguish DNS, TLS and connection errors from API error responses. Record whether you used the desktop app or browser development entry.

## Workspace access

Check that the folder exists, permissions allow access and another program is not locking files. Keep a copy before recovery actions.

## Git failures

Check the remote, branch, authentication and repository permissions. Inspect conflicts, sync history and the exact error. Do not substitute deleting files for diagnosis.

## Linux rendering

If a Linux window is blank or renders incorrectly, try these startup options separately:

```bash
WEBKIT_DISABLE_COMPOSITING_MODE=1 auk
```

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 auk
```

## Report a problem

Use [Issues](https://github.com/mamahuhu-io/auk/issues). Include the version, OS, architecture, steps and sanitized errors. Never publish tokens, private keys or sensitive workspace contents.
