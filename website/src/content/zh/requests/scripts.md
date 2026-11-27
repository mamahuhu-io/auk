---
title: "脚本与测试"
description: "在请求前准备数据，在响应后检查结果。"
order: 7
---

## 两个执行阶段

请求前脚本可准备变量和请求数据；请求后测试脚本用于检查响应。先用一个简单请求确认脚本的行为，再应用到完整集合。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/scripts-tests.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/scripts-tests.webp" alt="请求后脚本与成功的状态码断言" width="1688" height="980" loading="lazy" decoding="async" /></a>
  <figcaption>请求后脚本与成功的状态码断言。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 沙箱版本

默认使用现代脚本沙箱。运行已有脚本时，请确认所用 API 与当前选择的沙箱匹配。

## 在 CLI 中运行

CLI 使用本地集合 JSON 文件运行测试，支持环境文件、延迟、迭代数据与 JUnit 报告。详见 [CLI 指南](/zh/docs/reference/cli/)。

## 调试失败

分别检查网络请求是否成功、响应结构是否符合预期、脚本是否使用匹配的沙箱 API。保留可复现的最小集合并移除凭据。

## 选择并验证沙箱

现代脚本沙箱默认开启。使用 `hopp`、`pw` 或从其他工具导入的脚本时，先确认对应沙箱支持的对象与调用。

先验证“设置一个变量 → 发送一个请求 → 检查一项响应”的小流程。集合批量执行见[Runner](/zh/docs/requests/runner/)，不同沙箱或导入脚本失败时记录具体调用和错误。
