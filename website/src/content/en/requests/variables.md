---
title: "Variables & secrets"
description: "Use environment placeholders and distinguish saved, current and secret values."
order: 46
---

## Environment placeholders

Use `<<name>>`, for example `<<API_URL>>/users`. Names support letters, digits, underscores, dots and hyphens. Set API_URL in the intended environment and inspect the destination before sending.

## Scope and values

Global, selected-environment, collection and request variables have different scopes. Prefer clear, distinct names rather than relying on an assumed precedence. Temporary script or Runner values are not automatically saved environment configuration.

Initial values are for saved and shared configuration; current values are for local execution. Workspace files store ordinary variables’ initial values. Actual secret values are stored separately on your device and are not written to workspace environment files.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/environment-variables.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/environment-variables.webp" alt="Ordinary variables, initial values and current values in Development" width="2084" height="634" loading="lazy" decoding="async" /></a>
  <figcaption>Ordinary variables, initial values and current values in Development. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Secret flags are not disk encryption

Workspace files, app state, exported JSON and Git OAuth credentials use different storage paths. System credential storage for Git OAuth does not mean every environment value lives in a keychain.

Environment exports retain `initialValue` and clears secret variables’ `currentValue`. Inspect exported initial values, authentication and headers before sharing.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/environment-secrets.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/environment-secrets.webp" alt="Secret variable with its local current value masked" width="2084" height="634" loading="lazy" decoding="async" /></a>
  <figcaption>Secret variable with its local current value masked. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Diagnose unresolved variables

Check spelling, workspace, selected environment, enabled variables and configured current values. After switching environments, confirm the destination before sending a request that changes data.

See [collections](/docs/requests/collections/) and [storage](/docs/workspace/storage/).
