---
title: "分支、差异与版本记录"
description: "查看状态、管理分支并审阅差异。"
order: 64
---

## 从同步中心查看状态

检查当前分支、待提交文件和远程差异，再决定提交或同步。Git 历史与 API 请求历史是两种不同记录。

## 分支管理

当前分支管理界面支持分支列表、创建、切换、合并与删除等操作。切换或合并前先处理未提交变化，并确认目标分支。Git 检查、远程状态和权限可能阻止操作。

删除分支不等于备份；不要在唯一一份重要修改上尝试删除或重写历史。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-branches.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-branches.webp" alt="本地分支列表和当前分支" width="1188" height="910" loading="lazy" decoding="async" /></a>
  <figcaption>本地分支列表和当前分支。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 查看差异与提交

通过差异及提交记录查看文件变化。工作区中的多个请求和环境文件可能属于同一次提交，需要同时检查敏感值和业务修改。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-history.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-history.webp" alt="演示仓库的 Git 提交记录" width="1188" height="960" loading="lazy" decoding="async" /></a>
  <figcaption>演示仓库的 Git 提交记录。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 版本与协作

团队可用自己的 Git 服务进行分支和代码审阅，但 Auk 的 Git 功能不等于应用内托管 Pull Request 平台或多人实时共同编辑。遇到重叠修改时使用[冲突处理](/zh/docs/workspace/git-conflicts/)。
