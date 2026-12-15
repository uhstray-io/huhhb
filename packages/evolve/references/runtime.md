# Evolve runtime

Install `evolve` for capture or `evolve-suite` for all six workflows.
Use Node 22.18 or later. From the project root, check the current mode.

```bash
runtime=.huhhb/packages/evolve/scripts/evolve
node "$runtime/honcho_client.ts" status
node "$runtime/overlay.ts" report
node "$runtime/usage.ts" report
```

Capture stays off until configured. Ask before enabling local storage or
configuring a remote Honcho workspace. Follow the evolve skill for setup.
The session-start hook injects cached context. The stop hook digests the
session locally and starts a separate flush when configured.

## Data and cleanup

Read the active paths from status. Defaults are
`~/.config/huhhb/evolve.json` and `~/.local/share/huhhb/evolve/`.
Respect XDG overrides and the configured overlay directory. A package
removal leaves personal data and the remote workspace intact.

For a purge, confirm the scope with the owner, stop capture and allow
outstanding writes to finish. Remove only the confirmed profile's config,
state and selected overlays. Review any shared Honcho workspace separately
with its owner before deleting remote records. Verify with status.

## Reviewing observations

- GR1 distinguishes explicit statements from inferred preferences.
- GR2 quarantines high-volume sessions. Review held entries before use.
- GR3 warns about temporary or evaluation state directories.
- GR4 checks proposed skill content before staging changes.
- GR5 requires review before replacing a trusted conclusion.

Treat usage and corrections as local observations. Only maintainers decide
what to publish or retire. Approval of a personal overlay leaves shared
packages unchanged.
