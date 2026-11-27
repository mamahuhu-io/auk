---
title: "CLI 与持续集成"
description: "从本地集合文件执行测试并生成报告。"
order: 10
---

## 运行环境

Auk CLI 需要 Node.js 22+。CLI 包名为 `@auk/cli`，也可以按下方步骤从源码构建。

## 命令形式

```bash
auk test ./collections/my-suite.json \
  --env ./env/staging.json \
  --iteration-count 3 \
  --iteration-data ./data/users.csv \
  --reporter-junit ./reports/junit.xml
```

集合参数必须是本地 JSON 文件路径。`--delay` 设置请求间隔，`--legacy-sandbox` 选择旧沙箱。

## 直接读取 v2 工作区

按下方步骤从源码构建后，无需桌面注册或产品账号即可读取工作区：

```bash
node packages/auk-cli/bin/auk.js workspace validate ./examples/workspace-v2 --json
node packages/auk-cli/bin/auk.js workspace format ./examples/workspace-v2 --check --json
node packages/auk-cli/bin/auk.js test --workspace /path/to/checkout \
  --collection collection-users --env environment-local \
  --secret variable-api-token=API_TOKEN --json
```

先通过进程环境注入 `API_TOKEN`；绑定内容是环境变量名，不是密钥值。自动化应使用稳定 ID。校验支持 REST 和 GraphQL 定义，执行目前只支持 REST。工作区模式不支持 CSV 迭代数据。退出码为 0 成功、1 数据或执行失败、2 参数错误或不支持的模式。报告应写到工作区以外。以上命令不改写定义、不执行 Git 操作。

## CI 配置

把集合、环境模板和迭代 CSV 放到适合 CI 读取的位置；敏感值通过 CI 的秘密管理注入。保留测试退出码与 JUnit 报告，避免仅凭日志判断结果。

## 从源码构建

```bash
pnpm --filter @auk/data run build
pnpm --filter @auk/js-sandbox run build
pnpm --filter @auk/cli run build
```
