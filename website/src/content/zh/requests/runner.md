---
title: "批量运行集合"
description: "顺序执行集合，检查脚本结果和响应保留选项。"
order: 49
---

## 从集合开始

在 HTTP 集合菜单中选择运行集合，检查运行配置后开始。先在测试环境执行少量请求，确认没有误写生产数据。

## 运行选项

当前运行配置包括请求间隔（毫秒）、遇错停止、保留响应以及保留变量值。保留响应便于回看，也会增加内存占用；保留变量值会影响运行后继续调试的上下文，执行前应明确选择。

请求按集合/文件夹顺序执行，脚本和请求结果分别检查。遇错停止会在相关错误发生后终止后续执行；手动停止不代表已发送的远端操作可以撤销。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/runner-config.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/runner-config.webp" alt="集合运行前的配置选项" width="1060" height="838" loading="lazy" decoding="async" /></a>
  <figcaption>集合运行前的配置选项。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 应用 Runner 与 CLI

应用中的 Runner 用于交互式调试。自动化任务使用[CLI](/zh/docs/reference/cli/)，CLI 支持迭代 CSV 与 JUnit 报告。不要把 CLI 的所有参数推断为应用 Runner 中也有相同开关。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/runner-results.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/runner-results.webp" alt="运行结果摘要：3 项通过、0 项失败" width="1688" height="466" loading="lazy" decoding="async" /></a>
  <figcaption>运行结果摘要：3 项通过、0 项失败。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 复现失败

保留一个最小集合，记录所选环境、沙箱、运行选项与失败位置，移除秘密值后再报告。
