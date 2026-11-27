---
title: "Request authentication"
description: "Configure API credentials separately from Git authentication."
order: 47
---

## Configure the request

Use the HTTP or GraphQL authentication section for the target API. Common choices include Basic, Bearer and API Key; consult the options available for the current request.

## Common choices

- **Basic**: supply the username and password through request authentication.
- **Bearer**: supply the access token issued by your API provider.
- **API Key**: set the key name, value and placement expected by the service.
- **Inheritance**: a request can use collection or parent configuration. Check its source before reusing credentials.

Avoid manually adding a second Authorization header for the same request. Variables reduce repetition but do not change access permissions.

## API OAuth is separate from Git OAuth

Request OAuth 2.0 depends on the API authorization endpoints, client configuration and callback mechanism. A working setup for one provider does not prove universal provider compatibility.

Workspace Git OAuth authorizes repository access; see [Git authentication](/docs/workspace/git-auth/). A Git login does not automatically authenticate an API request.

## Diagnose 401 and 403

Check the environment, expiration, scope, authentication type and actual headers. A 403 is not automatically a networking or CORS error. Remove credentials before sharing reproductions.
