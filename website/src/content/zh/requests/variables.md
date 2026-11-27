---
title: "变量与秘密值"
description: "使用环境占位符，区分初始值、当前值和本地秘密值。"
order: 46
---

## 环境占位符

使用 `<<name>>` 引用变量，例如 `<<API_URL>>/users`。支持名称中的字母、数字、下划线、点和连字符。先在当前环境设置 `API_URL`，再检查最终要发送的地址。

## 作用域与值

全局、所选环境、集合和请求变量有不同作用域。使用清晰且不重名的键，避免依赖猜测的覆盖顺序。脚本或 Runner 产生的临时值不应直接等同于已保存的环境配置。

初始值用于保存和共享配置，当前值用于本地执行。工作区文件保存普通变量的初始值；秘密变量的实际值另行保存在本机，不写入工作区环境文件。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/environment-variables.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/environment-variables.webp" alt="Development 环境的普通变量与初始值、当前值" width="2084" height="634" loading="lazy" decoding="async" /></a>
  <figcaption>Development 环境的普通变量与初始值、当前值。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 秘密标记不等于磁盘加密

工作区环境文件、应用本地状态、导出 JSON 和 Git OAuth 凭据采用不同保存路径。Git OAuth 的系统凭据存储不能推导为全部环境值都在 Keychain 中。

导出环境时会保留 `initialValue`，并把秘密变量的 `currentValue` 清空。共享前仍需检查导出内容，尤其是初始值、请求鉴权和请求头。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/environment-secrets.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/environment-secrets.webp" alt="秘密变量保存在本机，当前值保持遮蔽" width="2084" height="634" loading="lazy" decoding="async" /></a>
  <figcaption>秘密变量保存在本机，当前值保持遮蔽。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 排查未替换的变量

检查占位符拼写、当前工作区、所选环境、变量是否启用以及当前值是否已配置。切换环境后先确认目标服务，再执行会修改数据的请求。

参见[集合与环境](/zh/docs/requests/collections/)、[本地数据与备份](/zh/docs/workspace/storage/)。
