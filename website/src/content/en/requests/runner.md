---
title: "Run a collection"
description: "Run collections sequentially and review test and response settings."
order: 49
---

## Start from a collection

Choose the run action in an HTTP collection menu and review its configuration. Test a small set of requests against a non-production environment first.

## Run options

Current options include delay in milliseconds, stop on error, persist responses and keep variable values. Persisted responses aid review but increase memory use. Retaining variable values changes the context used after the run.

Requests run sequentially through collection/folder order. Check scripts and request outcomes separately. Stopping a run does not undo operations already sent to a remote service.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/runner-config.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/runner-config.webp" alt="Collection Runner configuration" width="1060" height="838" loading="lazy" decoding="async" /></a>
  <figcaption>Collection Runner configuration. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## App Runner versus CLI

The app Runner supports interactive debugging. For automation, use the [CLI](/docs/reference/cli/) with iteration CSV and JUnit options. Do not assume every CLI option also exists in the app Runner.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/runner-results.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/runner-results.webp" alt="Run summary: 3 passed, 0 failed" width="1688" height="466" loading="lazy" decoding="async" /></a>
  <figcaption>Run summary: 3 passed, 0 failed. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Reproduce a failure

Keep a minimal collection and record the environment, sandbox, options and failing request. Remove secrets before reporting.
