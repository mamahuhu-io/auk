---
title: "Networking, certificates & cookies"
description: "Distinguish desktop Native relay, proxies and browser restrictions."
order: 50
---

## Desktop networking

Desktop sends HTTP requests through the **Native network engine** by default, with proxy forwarding available as an alternative. The Native engine does not require a separate Agent installation.

The browser development entry has browser-specific constraints. Record the runtime, protocol and exact error when comparing behavior.

## Native settings

Native settings support global defaults and domain overrides for host/certificate checks, redirects, CA certificates, client certificates and proxies. Check whether a domain override supersedes the global configuration.

Configure the relevant CA for a private certificate authority, and client certificates when the service requires mutual TLS. Diagnose certificate chains, hostnames and validity before considering any change to verification.

## Two proxy concepts

The Native proxy configures native transport. The Proxy interceptor is a separate forwarding mechanism. Do not interchange their addresses or authentication settings.

## Cookies

Desktop enables cookie functionality and includes cookie management. Check domain, path, expiry and security attributes. The app cookie jar is not the same as the system browser’s login cookies.

## Diagnose in order

Separate connection/DNS, TLS, proxy and API errors. Preserve sanitized requests and errors without publishing private keys or proxy credentials.
