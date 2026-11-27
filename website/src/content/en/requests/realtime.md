---
title: "Realtime connections & messages"
description: "Use WebSocket, SSE, Socket.IO and MQTT as separate protocols."
order: 44
---

## Choose the protocol

| Protocol | Typical operation |
| --- | --- |
| WebSocket | Connect, send messages and review received logs |
| SSE | Subscribe to a server event stream |
| Socket.IO | Connect and exchange Socket.IO events |
| MQTT | Connect to a broker, subscribe and publish on topics |

Socket.IO endpoints are not interchangeable with plain WebSocket endpoints. SSE is a server event stream, not a bidirectional message channel. MQTT requires broker and topic configuration.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/websocket.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/websocket.webp" alt="Connected local WebSocket service with sent and echoed messages" width="2304" height="892" loading="lazy" decoding="async" /></a>
  <figcaption>Connected local WebSocket service with sent and echoed messages. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Connect

Open the matching protocol page and enter the endpoint, port and available connection parameters. Configure authentication and TLS as required, then inspect connection status and logs.

## Exchange messages

Verify one message or event against a controlled service. Check encoding, event names and topics. A connected transport does not establish successful business subscriptions.

## Disconnect and diagnose

Disconnect to end the session. Investigate handshake, authentication, path/topic and server logs separately. Protocol implementations differ; HTTP Native relay options do not automatically apply to every realtime connection.
