# Hub v2 manager reference

The hub distributes versioned packages into a project. One package can be
one skill, a set of skills with hooks, or a suite that names other packages.
The project keeps the installed files and pins in Git. A checkout works
without contacting the hub. No background job updates or retires packages.

The [walkthrough](../WALKTHROUGH.md) covers the eight manager skills.
The catalog includes standalone skills, multi-skill products such as
[Pstack](../packages/pstack/manifest), and suites of independent packages. The Bash implementation targets macOS and Linux with Bash 3.2+,
awk, standard Unix file tools, curl and either shasum or sha256sum.

## Agent entry point

Install the [management plugin](../WALKTHROUGH.md) through the agent.
The agent resolves `../../bin/hub.ps1` on native Windows and
`../../bin/hub.sh` on macOS or Linux relative to its installed skill
directory. It runs the manager in the consumer project using the host OS
of the command tool. Unsupported platforms stop before any writes.
Browsing requires no project initialization. The first approved package
creates the lockfile.

Run from the project root. The installer detects Codex through `.codex/`,
`.agents/`, `AGENTS.md` or `AGENTS.override.md` and Claude Code through
`.claude/` or `CLAUDE.md`. With no signals it targets both.
Use `--agents codex`, `--agents claude` or `--agents codex,claude` to specify
the project's complete target set. Changing it reconciles all installed skills.
New targets receive their own copies. Shared scripts live in `.huhhb/packages/`.

Review the diff and commit the lockfile, payloads and agent configuration
together. Check for ignored files, especially `.codex/hooks.json`. Reload
the agents and review any project or hook trust prompts they present.

## Windows

Manager 2.3.0 ships a standalone Windows PowerShell 5.1 script. The agent
uses the following command from the project root with the absolute plugin
path and each argument passed separately.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "C:\path with spaces\huhhb\bin\hub.ps1" search rage
```

The [execution policy applies to that process](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies?view=powershell-5.1).
Group Policy still applies. If Windows blocks the script, check the
plugin source and organizational policy. Files downloaded through a
browser can carry an Internet zone mark. Use the agent's marketplace
installation and keep the system policy intact.

The manager needs neither Bash nor Node. Local historical reads with
`HUHHB_SOURCE` and `--ref` require Git. Hook commands still use Bash and
the preview lists them. The manager never launches those commands.

The catalog and lockfile track exact bytes. The hub checkout enforces LF
for package text. In a consumer project using Git line-ending conversion,
keep managed text files at LF across checkouts. Review any drift with Git
before approving changes. The manager rejects linked destinations, including
Windows junctions, and leaves existing settings untouched on conflicts.

## Operations

These actions are the interface between the skill and its bundled script.
Require an explicit management skill command for each new operation.
A search never authorizes an installation. Only direct approval of the
pending plan can continue an operation without a new command.

| Action | Result |
| --- | --- |
| `list` | Show current packages, versions, direct dependencies and descriptions. |
| `search memory` | Match all literal terms against package IDs, summaries and included skill names. Show each matching package once. |
| `info evolve-suite` | Inspect the selected snapshot and all nested dependencies. |
| `outdated` | Compare installed packages with the selected snapshot. Optionally provide package names. Pins stay unchanged. |
| `doctor` | Check the project root, installation marker, lockfile dependencies and managed file hashes offline. |
| `status` | Check local files against installed SHA-256 hashes offline. |
| `add grounding evolve-suite` | Resolve all required packages in one plan, retaining installed pins. |
| `update grounding` | Compare the named package with the current snapshot. Review changed files before applying. |
| `update huhhb` | Only for older project-local managers. Marketplace installs use the host plugin updater. |
| `remove evolve-suite` | Keep explicit requests and everything they still require. |
| `add grounding --ref FULL_COMMIT` | Install from a historical hub commit that contains a v2 catalog. |

For example, `search pick-ui-library` returns `emil-design`. Use
`info emil-design` to inspect every skill before `add emil-design`.
A single `update emil-design` or `remove emil-design` applies to all seven.
See [migration](../MIGRATION.md#moving-from-individual-pstack-or-emil-skills)
for earlier installations with separate pins.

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
For local testing, set `HUHHB_SOURCE` to an absolute checkout path. Local working-tree pins use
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
| base | Settings path, original body offset or inserted byte ranges, original SHA-256 |

The manager rebuilds the dependency graph from installed declarations.
It refuses cycles, missing packages, duplicate file owners and attempts to
remove a required dependency. A changed or missing managed file blocks the
operation. Review it with Git and resolve the change before retrying.

## Hook handling

The manifest declares each hook's event. The preview shows the command
for each target agent. The host controls project and hook trust.

- Codex keeps `bash .huhhb/packages/NAME/hooks/FILE.sh` in
  `.codex/hooks.json`. Run it from the project root.
- For Claude, manager 2.5.2 writes a Bash launcher in `.claude/settings.json`.
  It resolves the Git worktree containing the absolute
  [session directory](https://code.claude.com/docs/en/hooks#reference-scripts-by-path)
  in `CLAUDE_PROJECT_DIR`, even when the session starts in a subdirectory.
  The launcher runs the script from that root. Changing the session's
  working directory does not redirect the hook.

Install at the Git worktree root. The Claude launcher skips the hook if
the anchor or worktree is unavailable, a managed path is a symbolic link,
or the script does not match its unique write record in
`.huhhb/manifest.lock`. It uses Bash, Git, grep and either `sha256sum` or
`shasum -a 256`. On Windows use Git Bash for hooks. The PowerShell manager
itself does not execute hooks.

Upgrade every manager that writes the project to 2.5.2 or later before
migrating. Run `status`, preview `add` for an already direct package such as
`add plane-work-tracking`, and review the new Claude commands. Approve the
fresh plan to regenerate settings while keeping existing package pins.
Run `status` and `doctor` again and commit the settings and lock together.
Use `update` only when you also intend to change a package pin.

Manager 2.5.1 appends its command groups after existing groups for each
event. It adds missing events at the end of the project's `hooks` object.
Updates use the verified original settings, so repeated operations keep
the original order and register each managed command once. Removing the
last managed hook restores the exact original bytes.

Settings must be UTF-8 JSON starting with `{`. Existing events must contain
arrays of groups with nonempty command-hook arrays. The manager refuses
duplicate keys, escaped keys, Unicode escapes, unsupported hook types,
nesting beyond 64 levels and pre-existing commands that refer to
`.huhhb/packages/`. Resolve these conflicts before installing. If settings
change after installation, review the diff and restore the tracked version
before updating or removing packages. Reapply project edits after removal.

For a new top-level `hooks` field, the lock keeps the original numeric body
offset. For an existing hook map, it records comma-separated `offset:length`
pairs in ascending order. Offsets are zero-based bytes in the installed file.
For settings created entirely by Hub, the manager recognizes the exact
legacy and current generated forms when upgrading or removing hooks.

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

Run `node scripts/hub/upstream.ts check` to compare opted-in sources.
For multi-skill imports the manifest selects the child directories to
compare. After review, `node scripts/hub/upstream.ts stage -- pstack`
prepares the selected product locally. Inspect the manifest, files and
catalog together. Read the contribution guide again before merging into
`main`.

Run `bash tests/hub/bash.sh` for the offline lifecycle suite. Its fixtures use
Git and Node for snapshot setup and JSON assertions. Neither is a runtime
requirement for remote installs. Run `bash tests/hub/discovery.sh` with both
CLIs installed to check skill discovery, Codex hook registration and a
Claude Code session-start hook without a model request.
Run `bash tests/hub/packages.sh` to install and remove the complete catalog.
On a trusted checkout, add `--discovery` to exercise each Bash hook with an
empty event and check that both CLIs discover every skill. Validate Windows
PowerShell 5.1 on Windows with the [native checks](../KICKSTART.md#validate-a-windows-checkout).
