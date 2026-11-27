---
title: "Branches, diffs & history"
description: "Review status, manage branches and inspect changes."
order: 64
---

## Inspect status first

Review the current branch, changed files and remote state before committing or synchronizing. Git history and API request history are separate records.

## Manage branches

Current branch controls include listing, creation, switching, merging and deletion. Handle uncommitted changes before switching or merging, and verify the destination branch. Git checks, remote state and permissions can prevent an operation.

Deleting a branch is not backup. Do not experiment with deletion or history rewriting on the only copy of important work.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-branches.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-branches.webp" alt="Local branches and the current branch" width="1188" height="910" loading="lazy" decoding="async" /></a>
  <figcaption>Local branches and the current branch. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Review changes

Use diffs and commit history to inspect files. A commit may include several requests and environment files; check both business changes and sensitive values.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-history.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-history.webp" alt="Git commits in the demo repository" width="1188" height="960" loading="lazy" decoding="async" /></a>
  <figcaption>Git commits in the demo repository. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Collaboration boundaries

Use your Git provider for branches and code review. Auk’s Git support is not an in-app hosted Pull Request platform or live co-editing service. See [conflict handling](/docs/workspace/git-conflicts/) for overlapping changes.
