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

[Pstack](packages/pstack/manifest) and [Emil Design](packages/emil-design/manifest)
each own multiple skill directories. For example, `packages/pstack/skills/bro/`
installs as `skills/bro/` under each target agent directory. Search matches
`bro` and returns the owning package. Installation, updates and removal use
`pstack`. The lockfile stores one package pin and tracks each installed file.

[Grounding](packages/grounding/) is a small working example.
[Evolve](packages/evolve/) includes a runtime and [Evolve Suite](packages/evolve-suite/)
groups packages by name. The [marketplace](.claude-plugin/marketplace.json)
exposes only the [manager](packages/huhhb/). Codex and Claude Code install
it into their own plugin caches. Each management skill resolves the engine
relative to its own location and runs it in the selected project. The first
approved package creates project state. The earlier project-local manager
remains supported for migration.

## Agent and script responsibilities

The user must explicitly invoke a hub command for every new operation.
The host disables implicit invocation for all eight management skills.
A plain install request after a search leaves the hub idle. Confirmation
can only approve an existing plan. The agent interprets command arguments, passes search terms or exact package IDs
to the manager, presents the returned table or plan and asks for approval.
A row number refers to the last table shown in that conversation. The
agent resolves it to an ID before asking the script for a fresh plan.

The bundled script is authoritative for package operations. It reads the
catalog for available packages and the project lockfile for installed
state. It resolves dependencies and targets, checks hashes, stages updates,
binds approval to the plan, writes files and rolls back failed operations.
The agent reports command failures and never substitutes manual edits.

## Upstream imports

The [maintainer tool](scripts/hub/upstream.ts) compares a product with its
pinned upstream revision. For a multi-skill package, the source directory
names the common parent. The manifest selects the child skill directories.
Unlisted siblings stay outside the import. A missing member blocks staging.
A reviewed update changes the product version and upstream pin together.
Consumer projects retain their own Hub commit pins until an approved update.

## Distribution

1. The [compiler](scripts/hub/catalog.sh) validates files against each
   manifest and generates [catalog.txt](catalog.txt) with SHA-256 digests.
2. The [Windows PowerShell manager](packages/huhhb/bin/hub.ps1) on Windows
   and the [Bash manager](packages/huhhb/bin/hub.sh) on macOS and Linux
   read the same snapshot and lockfile format. Each builds a plan for all
   configured supported agents.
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
