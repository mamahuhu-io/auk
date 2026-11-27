---
title: "连接 Git"
description: "按需开启版本管理与远程同步。"
order: 8
---

## Git 是可选的

工作区可以独立保存在本地。需要版本记录、备份或跨设备共享时，再配置远程仓库。

## 配置远程

在工作区配置中选择 Git 来源或设置远程地址与分支。按所用服务选择 SSH、HTTPS 或受支持的认证方式。仓库权限与凭据属于 Git 服务的访问控制。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-config.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-config.webp" alt="Git 地址、分支、自动同步和认证配置（本地测试仓库）" width="1060" height="1258" loading="lazy" decoding="async" /></a>
  <figcaption>Git 地址、分支、自动同步和认证配置（本地测试仓库）。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 自动同步

自动同步的默认间隔为 **5 分钟（300 秒）**。可以在工作区设置中调整同步选项。

自动同步不是多人实时共同编辑。多人修改相同内容时仍可能产生冲突。

## 冲突处理

先保存并保留双方的重要修改，再使用应用冲突处理流程检查差异。同步失败时不要直接删除工作区或重建远程仓库，先检查错误、网络和权限。

## 下一步

查看[同步故障排查](/zh/docs/reference/troubleshooting/)和[本地数据与备份](/zh/docs/workspace/storage/)。

## 配置与同步行为

在工作区设置中配置远程地址、分支、认证方式和自动同步间隔。每个工作区分别管理自己的 Git 设置。

自动同步计时器关联当前已启用 Git 的工作区，切换工作区后按新工作区重新配置。没有网络或权限时同步仍会失败；这不影响“本地保存”和“远端已收到”是两件不同的事。

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-sync.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-sync.webp" alt="同步中心的状态与同步范围" width="1380" height="1258" loading="lazy" decoding="async" /></a>
  <figcaption>同步中心的状态与同步范围。macOS 英文界面 · 演示数据 · 点击查看大图。</figcaption>
</figure>

## 团队工作流

先确认每个人访问同一个远程和正确分支，用少量不含秘密的数据验证推拉，再扩展集合。需要代码审阅时使用 Git 服务的流程，Auk 不提供托管 Pull Request 平台。

- [Git 认证与 OAuth](/zh/docs/workspace/git-auth/)
- [同步冲突与恢复](/zh/docs/workspace/git-conflicts/)
- [分支、差异与版本记录](/zh/docs/workspace/git-branches/)
