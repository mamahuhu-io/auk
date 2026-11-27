---
title: "Send an HTTP request"
description: "Edit a request and inspect the response."
order: 4
---

## Prepare a request

Choose an HTTP method and enter a full URL. Set query parameters, headers, authentication and a request body according to the API you are testing.

This is an illustrative endpoint; replace it with your own test service:

```http
GET https://api.example.com/users?limit=10
Accept: application/json
```

## Inspect the response

Review the status code, headers and body. A successful HTTP status does not guarantee your test assertions passed. Distinguish transport errors from error responses returned by the API.

## Save and reuse

Save the request to a collection. Use environments for endpoints and credentials that differ between setups.

## Test deliberately

Start with a development or test environment. Before a request that changes data, check its method, destination and selected environment.

## Parameters, headers and bodies

Use query parameters for URL key/value pairs and headers for the fields required by the API. Enable only intended rows and avoid duplicating parameters already written in the URL.

Choose the appropriate JSON, form, multipart or binary body type. Use its file picker for uploads; a local path string is not the file contents. Check Content-Type and body after changing types.

For an existing cURL command, import and inspect the conversion; see [import and migration](/docs/requests/import-export/).

## Next steps

- [Authentication](/docs/requests/authentication/)
- [Variables and secrets](/docs/requests/variables/)
- [Response tools](/docs/requests/response-tools/)
- [Networking, certificates and cookies](/docs/requests/network/)
