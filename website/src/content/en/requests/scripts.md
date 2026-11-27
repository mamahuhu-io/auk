---
title: "Scripts & tests"
description: "Prepare data before requests and check results afterwards."
order: 7
---

## Two stages

Pre-request scripts prepare variables and request data. Post-request tests check responses. Verify a small request first before applying a script across a collection.

<figure class="guide-screenshot">
  <a href="/assets/screenshots/guides/scripts-tests.webp" target="_blank" rel="noopener"><img src="/assets/screenshots/guides/scripts-tests.webp" alt="Post-request script and a passing status assertion" width="1688" height="980" loading="lazy" decoding="async" /></a>
  <figcaption>Post-request script and a passing status assertion. macOS English UI · Demo data · Open full size.</figcaption>
</figure>

## Sandbox versions

The modern scripting sandbox is enabled by default. For existing scripts, check that their APIs match the selected sandbox.

## Run in CI

The CLI runs tests from local collection JSON files and supports environments, delays, iteration data and JUnit reports. See the [CLI guide](/docs/reference/cli/).

## Diagnose failures

Check transport success, response structure and sandbox API compatibility separately. Keep a minimal reproducible collection without credentials.

## Select and verify the sandbox

The modern scripting sandbox is enabled by default. Before using `hopp`, `pw` or imported scripts, confirm the objects and calls supported by the selected sandbox.

Verify a small sequence: set a variable, send one request, check one response value. See [Runner](/docs/requests/runner/) for batch execution and record the exact sandbox/API call when reporting failures.
