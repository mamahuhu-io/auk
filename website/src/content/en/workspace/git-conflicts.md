---
title: "Sync conflicts & recovery"
description: "Inspect both sides before selecting local, remote or manual content."
order: 63
---

## Preserve the current state

Copy the workspace or keep a backup before resolving conflicts. Do not use `git reset --hard` or directory deletion as routine diagnosis.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/git-conflicts.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/git-conflicts.webp" alt="A real merge conflict: incoming and local versions" width="2192" height="650" loading="lazy" decoding="async" /></a>
  <figcaption>A real merge conflict: incoming and local versions. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Inspect conflicts

Open the file list from the conflict prompt or sync center. Compare local and remote content. Current controls support using local content, remote content, manual editing and applying one side across files.

Choosing one side discards the corresponding content from the other side; it is not an automatic combination. Review important collection, request and environment changes before bulk actions.

## Complete the merge

Save reviewed resolutions, check for remaining conflicts and continue synchronization. A visual diff is not automatic semantic merging or a guarantee against data loss.

## Recovery

Check backups, sync history and existing commits before choosing a recovery scope. Git can recover committed history; uncommitted changes need the retained directory copy.

Report sanitized file types, steps and errors without publishing a sensitive workspace.
