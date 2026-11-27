---
title: "实时连接与消息"
description: "分别使用 WebSocket、SSE、Socket.IO 与 MQTT。"
order: 44
---

## 选择正确协议

| 协议 | 典型操作 |
| --- | --- |
| WebSocket | 建立连接、发送消息、查看接收日志 |
| SSE | 订阅服务端事件流并查看事件 |
| Socket.IO | 按 Socket.IO 服务协议连接并收发事件 |
| MQTT | 连接 Broker，使用 Topic 订阅与发布 |

Socket.IO 地址不是普通 WebSocket 地址。SSE 是服务端事件流，不应按双向消息通道使用；MQTT 需要 Broker 和 Topic 配置。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/websocket.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/websocket.webp" alt="连接本地 WebSocket 服务并收发回显消息" width="2304" height="892" loading="lazy" decoding="async" /></a>
  <figcaption>连接本地 WebSocket 服务并收发回显消息。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 建立连接

进入对应实时协议页，填写目标地址、端口及界面提供的连接参数。按服务要求设置鉴权和 TLS，开始连接后观察状态与日志。

## 发送与订阅

先在受控服务上确认一条消息或事件。检查消息编码、事件名或 Topic 是否匹配；不要只凭“已连接”判断业务订阅成功。

## 断开与排查

使用断开操作结束会话。遇到立即断开、收不到消息等问题，分别检查握手、认证、路径/Topic 和服务端日志。网络能力依赖具体协议实现，不能把 HTTP Native relay 的所有选项套用到每种实时连接。
