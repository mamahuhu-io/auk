---
title: "GraphQL 与实时协议"
description: "按协议选择合适的调试入口。"
order: 6
---

## 按服务选择入口

| 需要调试的服务 | 对应指南 |
| --- | --- |
| HTTP / REST API | [发送 HTTP 请求](/zh/docs/requests/http/) |
| GraphQL 查询、JSON 变量与 Schema | [GraphQL 查询与变量](/zh/docs/requests/graphql/) |
| WebSocket、SSE、Socket.IO、MQTT | [实时连接与消息](/zh/docs/requests/realtime/) |

不同协议的 URL、握手、消息格式与鉴权要求不能互换。先确认目标服务使用什么协议，再选择入口。

## 运行环境

桌面默认的 Native relay 服务于相应原生请求路径；浏览器开发入口及各实时协议的实现约束不同。证书、代理与 Cookie 的说明见[网络设置](/zh/docs/requests/network/)。
