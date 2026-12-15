# Hub v2 architecture

## Source layout

Each directory under [packages](packages/) owns a versioned manifest and
all its files. A package may depend on other packages. The manager resolves
dependencies once, rejects cycles and checks for duplicate destinations.

| Path inside a package | Destination in a project |
| --- | --- |
| `skills/NAME/` including supporting files | `.agents/skills/NAME/` and/or `.claude/skills/NAME/` |
| `hooks/FILE.sh` | `.huhhb/packages/PACKAGE/hooks/FILE.sh` with agent event registration |
| `agents/NAME.md` or `agents/NAME.toml` | `.claude/agents/` or `.codex/agents/` respectively |
| Other declared files | `.huhhb/packages/PACKAGE/` preserving relative paths |

[Grounding](packages/grounding/) is a small working example.
[Evolve](packages/evolve/) includes a runtime and [Evolve Suite](packages/evolve-suite/)
groups packages by name. The [manager](packages/huhhb/) installs like any
other package after bootstrap.

## Distribution

1. The [compiler](scripts/hub/catalog.sh) validates files against each
   manifest and generates [catalog.txt](catalog.txt) with SHA-256 digests.
2. The [Bash manager](packages/huhhb/bin/hub.sh) reads one snapshot and the
   project's lockfile. It builds a plan for all configured supported agents.
3. The user reviews the files, commands, triggers and dependencies. An update
   also shows the file diff. Approval applies to the exact plan.
4. The manager verifies payloads and existing files, writes the project
   changes and updates `.huhhb/manifest.lock`. The project owns these files.
   Commit them together. See [recovery and settings limits](docs/hub-v2.md).
5. Removal keeps explicit requests and any packages still needed by them.
   Local edits stop the operation. No background process updates packages.

The compiler rejects paths outside each package. The manager can still
read early v2 snapshots with shared source paths when restoring a Git pin.
V1 installations have a [manual migration](MIGRATION.md).
