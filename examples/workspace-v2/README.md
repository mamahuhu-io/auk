# Personal workspace v2 example

Two REST requests, one environment, one local secret reference, and a namespaced extension. No real credentials are included.

From the repository root:

```sh
pnpm workspace:tool validate examples/workspace-v2
pnpm workspace:tool format-check examples/workspace-v2
```

Copy this directory into a separate workspace before experimenting. Configure `api_token` separately in each local workspace instance. IDs remain stable across renames and reordering; allocate new IDs when duplicating objects.

See [the protocol and synchronization guide](../../docs/plans/workspace-sync-v2-guide.md) for the full format, automation workflow and recovery steps.
