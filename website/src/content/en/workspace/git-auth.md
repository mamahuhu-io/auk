---
title: "Git authentication & OAuth"
description: "Configure SSH, HTTPS tokens or a configured OAuth provider."
order: 62
---

## Match the remote

SSH remotes use SSH configuration and keys. HTTPS remotes use matching tokens or OAuth accounts. Repository access is controlled by the provider; API request Bearer tokens are not automatically Git credentials.

## SSH

Verify the machine’s Git access first. Keys, the SSH agent, host configuration and repository permissions all affect access. Do not overwrite existing private keys while diagnosing.

## HTTPS tokens

Use a token with the permissions required for the repository. Keep it out of remote URLs, screenshots and collection commits. Check expiry and access if authentication fails.

## OAuth authorization

Connect an available GitHub, GitLab, Gitee or Bitbucket OAuth account. If a provider is shown as unconfigured, use SSH or an HTTPS token to access the repository.

Select the connected OAuth account in workspace settings. Desktop OAuth access and refresh tokens use system credential storage; the browser branch uses local storage. This is specific to those OAuth credentials, not a blanket claim about HTTPS fields, environments or all local data.

## Expiry and diagnostics

Check account status and reauthorization prompts before provider/network diagnostics. Do not delete a workspace to repair authentication. Keep sanitized errors.
