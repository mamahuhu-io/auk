---
title: "Connect Git"
description: "Add version history and remote synchronization when needed."
order: 8
---

## Git is optional

Keep a workspace local until you need version history, backup or sharing across devices.

## Connect a remote

Choose a Git source during creation or configure a remote and branch in workspace settings. Use SSH, HTTPS or the supported authentication method for your provider. Access is controlled by your Git service and credentials.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-config.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-config.webp" alt="Git remote, branch, auto sync and authentication (local test repository)" width="1060" height="1258" loading="lazy" decoding="async" /></a>
  <figcaption>Git remote, branch, auto sync and authentication (local test repository). macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Automatic synchronization

Automatic synchronization defaults to **5 minutes (300 seconds)**. Adjust synchronization options in workspace settings.

Synchronization is not live co-editing. Concurrent edits to the same content can still conflict.

## Resolve conflicts

Preserve important changes on both sides, then inspect differences through the app conflict workflow. If synchronization fails, check the error, connectivity and permissions before deleting any local workspace or remote repository.

## Next steps

See [troubleshooting](/docs/reference/troubleshooting/) and [storage and backups](/docs/workspace/storage/).

## Configuration and synchronization

Configure the remote, branch, authentication and automatic synchronization interval in workspace settings. Each workspace has its own Git configuration.

The timer belongs to the current Git-enabled workspace and is reconfigured on switching. Synchronization can still fail without connectivity or permissions. Saving locally and reaching a remote are separate outcomes.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-sync.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-sync.webp" alt="Sync Center status and sync scope" width="1380" height="1258" loading="lazy" decoding="async" /></a>
  <figcaption>Sync Center status and sync scope. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Team workflow

Verify the remote and branch for each collaborator, test push/pull with a small non-sensitive dataset, then expand. Use your Git provider’s review workflow; Auk is not a hosted Pull Request platform.

- [Git authentication and OAuth](/docs/workspace/git-auth/)
- [Conflicts and recovery](/docs/workspace/git-conflicts/)
- [Branches, diffs and history](/docs/workspace/git-branches/)
