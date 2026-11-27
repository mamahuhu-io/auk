---
title: "管理与切换工作区"
description: "管理项目目录、工作区信息与各自的 Git 设置。"
order: 60
---

## 创建或接入目录

通过工作区选择器创建空白工作区、接入已有目录，或使用 Git 来源。为每个工作区选择明确且有写入权限的路径。应用会检查重复路径，不要把同一目录同时作为多个工作区使用。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/workspace-switch.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/workspace-switch.webp" alt="工作区切换菜单" width="576" height="704" loading="lazy" decoding="async" /></a>
  <figcaption>工作区切换菜单。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 编辑与切换

在管理/编辑入口修改名称、描述与可用 Git 设置。切换时，集合和环境服务会装载所选工作区的内容；不要把它概括成历史、全部偏好和所有运行会话都按同样方式隔离。

通过工作区选择器切换项目。常用组合键见[快捷键与偏好](/zh/docs/reference/shortcuts/)。

## 移除与删除

当前移除工作区流程更新应用工作区列表，不会删除工作区目录；最后一个工作区不能移除。这与在集合中删除集合/请求不同，后者可能删除对应文件。

移除入口不是备份工具。执行恢复、手工移动或删除操作前，先复制目录，并记录工作区原路径。

## 配置边界

工作区信息和 Git 选项通过工作区设置管理；代理、主题与语言等选项请在应用设置中调整。
