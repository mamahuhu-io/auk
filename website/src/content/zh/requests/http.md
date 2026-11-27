---
title: "发送 HTTP 请求"
description: "编辑方法、地址、请求头和请求体，检查响应。"
order: 4
---

## 准备请求

选择 HTTP 方法并填写完整 URL。按目标 API 的要求配置查询参数、请求头、鉴权和请求体。

下面是示意请求，请换成你自己的测试地址：

```http
GET https://api.example.com/users?limit=10
Accept: application/json
```

## 查看响应

发送后查看状态码、响应头和响应体。状态码来自目标服务，不代表测试脚本一定通过；网络错误与 API 返回的错误也需要分别处理。

## 保存并复用

将请求保存到集合。把不同环境中的地址和凭据放在合适的环境配置中，避免在多个请求里重复修改。

## 安全地测试

先使用开发或测试环境。执行修改数据的请求前，确认方法、目标地址与所选环境。

## 参数、请求头与请求体

查询参数区适合维护 URL 查询键值；请求头区用于 Accept、Content-Type 等目标 API 要求的字段。只启用需要发送的条目，避免 URL 中手写的参数与参数区重复。

按接口选择 JSON、表单、multipart 或二进制等请求体类型。上传文件使用相应类型的文件选择入口，不能把本地路径字符串当成文件内容。切换类型后检查请求体与 Content-Type 是否匹配。

如果已有 cURL 命令，使用 cURL 导入后再检查转换结果，详见[导入与导出](/zh/docs/requests/import-export/)。

## 下一步

- [请求鉴权](/zh/docs/requests/authentication/)
- [变量与秘密值](/zh/docs/requests/variables/)
- [响应、历史与代码生成](/zh/docs/requests/response-tools/)
- [网络、证书与 Cookie](/zh/docs/requests/network/)
