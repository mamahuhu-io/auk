---
title: "Import & export"
description: "Import collections and environments from other tools, or export them for backup and sharing."
order: 45
---

## Choose the destination first

Select the intended workspace before importing. Keep original exports and test one small collection before moving the rest.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/import-export.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/import-export.webp" alt="Collection import sources and JSON export" width="932" height="910" loading="lazy" decoding="async" /></a>
  <figcaption>Collection import sources and JSON export. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Match the data type

| Data | Available entry |
| --- | --- |
| HTTP collections | Auk JSON, Postman, Insomnia, OpenAPI, HAR |
| Environments | Auk JSON, Postman, Insomnia |
| GraphQL collections | The separate GraphQL collection import/export entry |
| One cURL request | The HTTP cURL import entry |

OpenAPI and HAR collection import is not environment import. Do not apply HTTP collection formats to GraphQL collections. The desktop platform configures a **50 MB** collection import limit; this does not establish limits for other entry points.

## Import from another tool

1. Export local files from the source tool and keep the originals.
2. Choose the matching importer in Auk.
3. Review the import summary, methods, URLs, headers, authentication and bodies.
4. Select an environment and check a request against a test API.
5. Verify scripts individually. The Postman script import option does not guarantee unchanged execution of every script.

Choose the importer that matches the exported file. Fields and script APIs vary between tools, so test a request after importing.

## Export and share

Export collections and environments separately. Inspect a copy for variables, initial values, headers and credentials before sharing. Gist import remains available; Gist export is not provided; use files or your own Git repository.

Environment export and workspace persistence use different transformations. A secret flag is not a guarantee that every export path removes every sensitive value. See [variables and secrets](/docs/requests/variables/).
