---
title: "Collections & environments"
description: "Keep requests reusable and configuration separate."
order: 5
---

## Organize collections

Group requests by service, workflow or project. Use clear names so the same collection stays understandable during debugging, export and CLI runs.

## Separate environments

Maintain separate development and staging configurations. Check the selected environment before sending a request.

## Import and export

Use the app import and export tools to move collections and environments. Supported fields vary by format; review authentication, variables, bodies and scripts after importing.

## Credentials and Git

Do not commit tokens or passwords to public repositories. File-based Git synchronization does not automatically turn every workspace field into secure secret storage.

## Organize data by type

HTTP and GraphQL have separate collection entries. Collections contain folders and requests, with properties for reusable inherited configuration. Review dependent requests after changing collection authentication.

Workspace collection/environment separation does not mean all app history or preferences travel with the workspace. See [variables and secrets](/docs/requests/variables/) and [import/export](/docs/requests/import-export/).
