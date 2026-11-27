---
title: "Features & scope"
description: "Understand Auk’s capabilities and where they fit."
order: 71
---

## Supported clients

Auk provides a desktop client and CLI. It does not provide a standalone web app, PWA, browser Agent or product-account login. The website provides product information and documentation. AI experimental implementation has been removed; any future integration will be designed separately.

## API debugging and automation

Auk supports HTTP, GraphQL, WebSocket, SSE, Socket.IO and MQTT. Organize requests with collections and environments, check responses with scripts and collection Runner, or run tests in CI with the CLI.

## Local workspaces and collaboration

Collections and environments live in your workspace directory. Connect your own Git repository when you need version history or sharing across devices, with branches, diffs and conflict handling.

Git synchronization needs a reachable remote and may produce conflicts. It supports file and version collaboration rather than live co-editing.

## Service availability

Removed or unavailable capabilities — Mocking, AI request generation and hosted documentation publishing — are listed below.

| Capability | Scope |
| --- | --- |
| AI request naming, body and script generation | Not provided; the old experiment has been removed |
| Hosted Mock Server | Not provided; connect to a test service you run yourself |
| Online API documentation publishing | Hosted publishing is not provided |
| Cloud accounts and member invitations | Use local workspaces and collaborate through your own Git service |
| Cloud request shortlinks, embeds and Gist export | Not provided; share collections through files or Git |
| Workspace encryption | Workspace folders are not encrypted as a whole; see the guides below for handling sensitive data |

## Choose a workflow

- [Import and export](/docs/requests/import-export/): exchange collections and environments.
- [Connect Git](/docs/workspace/git/): synchronize and manage versions.
- [Scripts and tests](/docs/requests/scripts/): prepare data and check responses.
- [Variables and secrets](/docs/requests/variables/): understand secrets and exported values.
- [Storage and backups](/docs/workspace/storage/): understand locations and backup scope.
