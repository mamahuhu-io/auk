---
title: "导入与导出"
description: "从其他工具导入集合和环境，或导出数据以备份和共享。"
order: 45
---

## 先创建目标工作区

选择工作区后再导入，避免把数据放进错误项目。先备份原工具导出的文件，第一轮只迁移一个小集合，确认无误后再导入其余内容。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/import-export.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/import-export.webp" alt="集合导入来源与 JSON 导出入口" width="932" height="910" loading="lazy" decoding="async" /></a>
  <figcaption>集合导入来源与 JSON 导出入口。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 按数据类型选择格式

| 数据 | 当前入口 |
| --- | --- |
| HTTP 集合 | Auk JSON、Postman、Insomnia、OpenAPI、HAR |
| 环境 | Auk JSON、Postman、Insomnia |
| GraphQL 集合 | 使用 GraphQL 集合自己的导入/导出入口 |
| 单个 cURL 请求 | HTTP 页的 cURL 导入入口 |

OpenAPI 和 HAR 的集合导入不等于环境导入；HTTP 集合格式也不应直接套用到 GraphQL 集合。当前桌面平台配置的集合导入上限为 **50 MB**，其他入口不要据此推断相同限制。

## 从其他工具导入

1. 在来源工具中导出本地文件，保留原件。
2. 在 Auk 的集合或环境导入入口选择匹配的格式。
3. 检查导入摘要，再核对方法、URL、请求头、鉴权和请求体。
4. 配好所选环境，用测试 API 验证一个请求。
5. 逐个验证脚本；Postman 脚本的导入选项不保证所有脚本都能无修改执行。

选择与导出文件匹配的导入格式。不同工具的字段和脚本 API 可能不同，导入后先测试一个请求。

## 导出与共享

集合与环境分别导出。复制一份导出文件，检查其中的变量、初始值、请求头和鉴权数据，再交给他人。支持 Gist 导入，不提供 Gist 导出，使用文件或自己的 Git 仓库共享。

环境导出与工作区持久化的转换流程不同；不要把秘密标记当作所有导出路径都会自动脱敏的保证。详见[变量与秘密值](/zh/docs/requests/variables/)。
