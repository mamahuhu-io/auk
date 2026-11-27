---
title: "故障排查"
description: "先缩小问题范围，再处理网络、权限和同步。"
order: 11
---

## 请求失败

确认 URL、方法和环境配置。区分 DNS、TLS、连接失败与 API 返回的错误。使用桌面版和浏览器开发入口时，记录具体环境差异。

## 工作区打不开

检查目录是否存在、是否有读写权限、文件是否被其他程序占用。操作前保留数据副本。

## Git 同步失败

检查远程地址、分支、认证方式与访问权限。确认是否存在冲突，再查看同步历史和错误信息。不要用删除目录代替诊断。

## Linux 图形问题

如果 Linux 上出现窗口空白或渲染异常，可分别尝试以下启动选项：

```bash
WEBKIT_DISABLE_COMPOSITING_MODE=1 auk
```

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 auk
```

## 报告问题

到 [Issues](https://github.com/mamahuhu-io/auk/issues) 提供版本、系统、架构、复现步骤与脱敏错误。不要公开令牌、私钥或完整敏感工作区。
