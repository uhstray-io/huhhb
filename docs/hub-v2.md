# Hub v2 • Bash preview

The hub distributes versioned packages into a project. One package can be
one skill, a set of skills with hooks, or a suite that names other packages.
The project keeps the installed files and pins in Git. A checkout works
without contacting the hub. No background job updates or retires packages.

The [walkthrough](../WALKTHROUGH.md) covers the eight manager skills.
The catalog includes the manager, 26 migrated skills and one optional
suite. The Bash implementation targets macOS and Linux with Bash 3.2+,
awk, standard Unix file tools, curl and either shasum or sha256sum.

## Try it from this branch

From the root of this checkout, point a disposable project at the working tree.

```bash
export HUHHB_SOURCE="$PWD"
project=$(mktemp -d)
cd "$project"
bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" init --prompt
bash .huhhb/packages/huhhb/bin/hub.sh status
```

Run from the project root. The installer detects Codex through `.codex/`,
`.agents/`, `AGENTS.md` or `AGENTS.override.md` and Claude Code through
`.claude/` or `CLAUDE.md`. With no signals it targets both.
Use `--agents codex`, `--agents claude` or `--agents codex,claude` to specify
the project's complete target set. Changing it reconciles all installed skills.
New targets receive their own copies. Shared scripts live in `.huhhb/packages/`.

Review the diff and commit the lockfile, payloads and agent configuration
together. Check for ignored files, especially `.codex/hooks.json`. Reload
the agents and review any project or hook trust prompts they present.

After publication, the equivalent one-command bootstrap from a trusted
release uses its full Git commit as `REV`. Review the installer at that
commit first. Run this from the receiving project with `HUHHB_SOURCE` unset.

```bash
installer=$(curl -fsSL --proto '=https' "https://raw.githubusercontent.com/uhstray-io/huhhb/${REV:?set REV}/packages/huhhb/bin/hub.sh") && bash -c "$installer" huhhb init --ref "$REV" --prompt
```

## Operations

Use the huhhb skill or run `bash .huhhb/packages/huhhb/bin/hub.sh` with an
action below.

| Action | Result |
| --- | --- |
| `list` | Show current packages, versions, direct dependencies and descriptions. |
| `search memory` | Search names and summaries by literal text. |
| `info evolve-suite` | Inspect the selected snapshot and all nested dependencies. |
| `outdated` | Compare installed packages with the selected snapshot. Optionally provide package names. Pins stay unchanged. |
| `doctor` | Check the project root, installation marker, lockfile dependencies and managed file hashes offline. |
| `status` | Check local files against installed SHA-256 hashes offline. |
| `add grounding evolve-suite` | Resolve all required packages in one plan, retaining installed pins. |
| `update grounding` | Compare the named package with the current snapshot. Review changed files before applying. |
| `update huhhb` | Explicitly update the manager itself. |
| `remove evolve-suite` | Keep explicit requests and everything they still require. |
| `add grounding --ref FULL_COMMIT` | Install from a historical hub commit that contains a v2 catalog. |

Use `update --ref FULL_COMMIT grounding` to move an existing pin. A full hub
commit identifies one snapshot, even if the package has since been removed.
Restoration requires the commit and files to remain accessible. Dependencies
already installed retain their pins. New ones come from the chosen snapshot.

A write action first prints a preview. Review the categories, automatic events,
commands, nested packages and destinations. Repeat with `--approve DIGEST` only
after user approval, or use `--prompt` in a terminal. Updates fetch staged
files to display differences. Before writing, the script checks the approved
plan and installed hashes again. Interrupted writes use a rollback journal
for ordinary errors and handled interrupts. A power failure or forced kill
may require restoring from Git and checking `.huhhb-installing`.

## Source and project records

With `HUHHB_SOURCE` unset, the client resolves main once through GitHub and
reads the catalog and files at that commit. An explicit commit skips the API.
The remote path becomes available when v2 lands on main. For branch testing,
set `HUHHB_SOURCE` to an absolute checkout path. Local working-tree pins use
the catalog digest. With `--ref`, local reads use Git objects instead.

Each package has a [manifest](../packages/huhhb/manifest). The generated
[catalog](../catalog.txt) includes the SHA-256 of each payload. The client
checks downloaded bytes against it. Trust in the catalog and bootstrap still
depends on the selected source. No external package scripts run during install.

The project record `.huhhb/manifest.lock` stores the selected manifest rows
and the following generated rows, sorted for stable diffs.

| Record | Fields after the record name |
| --- | --- |
| agents | Comma-separated target names |
| pin | Package, direct or auto, hub revision |
| write | Project path, SHA-256 of installed bytes |
| base | Settings path, original body offset, original SHA-256 |

The manager rebuilds the dependency graph from installed declarations.
It refuses cycles, missing packages, duplicate file owners and attempts to
remove a required dependency. A changed or missing managed file blocks the
operation. Review it with Git and resolve the change before retrying.

## Hook handling

A hook runs `bash .huhhb/packages/NAME/hooks/FILE.sh` from the project root.
Its event is declared in the manifest. The manager writes the event map to
`.codex/hooks.json` and `.claude/settings.json`. The host agent controls
whether the project and hook are trusted. Check hooks in a disposable project.

Existing JSON settings must start with an opening brace. If no hooks are
present, the manager inserts one field and records enough information to
restore the original bytes. Pre-existing hook definitions, Unicode escapes
in the JSON or edits after installation require manual reconciliation.
Scripts, commands, configuration and assets outside skill folders are copied
as supporting files. Agent profiles go to `.claude/agents/*.md` or
`.codex/agents/*.toml`. A package can require tools at invocation time even
when installation requires no additional language runtime.

## Maintainers

Read [CONTRIBUTING.md](../CONTRIBUTING.md). When asked for an upstream review,
compare each external source directory with its recorded revision, summarize
file, attribution and automation changes, then ask which updates to prepare.
Keep the original assets intact. Only a maintainer selects packages for removal.
Never flag or prune packages based on usage.

Run `bash tests/hub/bash.sh` for the offline lifecycle suite. Its fixtures use
Git and Node for snapshot setup and JSON assertions. Neither is a runtime
requirement for remote installs. Run `bash tests/hub/discovery.sh` with both
CLIs installed to check skill discovery, Codex hook registration and a
Claude Code session-start hook without a model request.
Run `bash tests/hub/packages.sh` to install and remove the complete catalog.
On a trusted checkout, add `--discovery` to exercise each Bash hook with an
empty event and check that both CLIs discover every skill. PowerShell is
deferred and must be validated on Windows before release.
