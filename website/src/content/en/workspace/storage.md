---
title: "Storage & backups"
description: "Understand local files, external connections and recovery."
order: 9
---

## Distinguish two storage layers

You choose the workspace directory. HTTP and GraphQL collections are stored in `collections/` for HTTP and `graphql-collections/` for GraphQL. Collection metadata uses `_collection.json`, with requests under the corresponding `requests/` directory. Environments are stored in `environments/`. The app workspace list separately records paths and Git configuration.

Request history, app preferences, current state and some secrets are stored separately on your device and are not copied with the workspace directory. Back up the workspace path you chose; app data locations can vary by platform.

## Secrets and credentials

Ordinary environment values can be saved with the workspace; actual secret values are stored separately on your device. A secret flag is not workspace encryption; system storage for Git OAuth does not cover all app data. Review exported initial values, authentication and headers. See [variables and secrets](/docs/requests/variables/) and [Git authentication](/docs/workspace/git-auth/).

The managed workspace .gitignore includes `*.secret.json`, `secrets/`, `.local/` and `*.local.json`. Ignore rules affect tracking; they do not encrypt files or remove sensitive content already committed.

## Back up and recover

Copy workspace directories regularly, including uncommitted changes. Git protects committed history only. A workspace copy does not automatically back up app history or system credentials.

Keep a copy of the existing directory before recovery, verify the destination and scope, and avoid overwriting the only copy of your data. Removing a workspace list entry is distinct from deleting disk data; see [workspace management](/docs/workspace/manage/).

## Offline and external connections

Local collection organization and request editing do not require a hosted cloud account. API requests need a reachable target; a local test API can work without internet access. Remote Git sync, online authorization and update checks need their respective services. Not every feature works offline.

Requests connect to your chosen API, and synchronization connects to your repository. Local-first does not mean network operations transmit no data.
