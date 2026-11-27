---
title: "GraphQL 查询与变量"
description: "准备查询、JSON 变量和鉴权，检查 data 与 errors。"
order: 43
---

## 创建查询

进入 GraphQL 页面，填写服务端点，在查询编辑区输入查询。例如下面只是查询结构示意，需换成实际服务支持的字段：

```graphql
query User($id: ID!) {
  user(id: $id) {
    id
    name
  }
}
```

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/graphql-query.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/graphql-query.webp" alt="本地 GraphQL 查询、Schema 与实际成功响应" width="2304" height="1242" loading="lazy" decoding="async" /></a>
  <figcaption>本地 GraphQL 查询、Schema 与实际成功响应。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 设置变量与鉴权

变量区域填写 JSON，例如 `{"id":"usr_01"}`。GraphQL 变量中的 `$id` 与 Auk 环境占位符 `<<API_URL>>` 用途不同：前者是查询输入，后者用于请求配置值替换。

按 API 要求配置请求头和鉴权，再执行查询。可以使用服务允许的 Schema/文档浏览能力；服务禁用 introspection 时不能据此判断查询接口本身不可用。

## 理解结果

同时检查 HTTP 状态、`data` 和 `errors`。HTTP 200 可能仍包含 GraphQL 执行错误，部分数据与错误也可能同时出现。

## 保存与组织

使用 GraphQL 集合保存查询；迁移时走其自己的导入/导出入口。不要直接使用 HTTP 集合教程里的文件结构覆盖 GraphQL 数据。

实时协议的连接入口见[实时连接](/zh/docs/requests/realtime/)。
