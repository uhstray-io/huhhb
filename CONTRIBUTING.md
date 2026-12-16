# Contributing to Hub v2

Read this guide before contributing. Uhstray members may commit directly to
`main` without PR review. Contributors outside Uhstray submit a pull request.
The same package requirements apply to both.

## Package structure

Group files that install, update and come out together into one package.
A single `SKILL.md` can be a package. A suite can depend on separate packages.
Declare dependencies by name. Put all payloads under `packages/NAME/`.
The directory must stand alone. Each file except the manifest must appear
exactly once. The manager's `.claude-plugin/plugin.json` is host metadata
and stays out of consumer files. Match its version to the manager manifest.
The shared marketplace lists only the manager. Keep maintainer tests under
`tests/`.

## Manifest and version

Give each package a name, a short purpose, its own version and a list of
direct dependencies. Bump that package’s version when its contents change.

List every file by category, including skills, hooks, commands, scripts and
configuration. Describe what each component does, which agents use it and
whether it runs automatically or on request. For automation, include the
trigger and exact command. The installer uses these details to show users
what they are approving, including anything pulled in through dependencies.

Start from [the manager manifest](packages/huhhb/manifest). Put one
pipe-delimited record per line in `packages/NAME/manifest`. Fields cannot
contain pipes or line breaks. All components target the project's agents.

| Record | Fields in order after the record name |
| --- | --- |
| `package` | Name, version (X.Y.Z), comma-separated dependencies or `-`, summary |
| `source` | Name, first-party or third-party, repository URL, directory, upstream commit or `self`, author, license, retrieval instructions |
| `skill`, `script`, `command`, `config`, `asset` | Name, relative file path, description including invocation where applicable |
| `hook` | Name, `hooks/FILE.sh`, description, event with optional matcher |
| `agent` | Name, `agents/NAME.md` for Claude or `agents/NAME.toml` for Codex, description |

Skills use `skills/NAME/SKILL.md`. For first-party skills, put the skill name
and a single-line description beginning with “Use when” in YAML frontmatter.
Document any additional runtime tools in the skill and its package summary.

Hooks run through Bash on SessionStart,
UserPromptSubmit, PreToolUse, PostToolUse or Stop. Use `:Bash` or `:Write,Edit`
on tool events to restrict the matching tools. List supporting files
individually. Paths are relative to the package. See
[grounding](packages/grounding/manifest) for a skill with a hook and
[evolve-suite](packages/evolve-suite/manifest) for a collection.

For first-party sources use `packages/NAME` and `self`. Regenerate and
include the catalog with `bash scripts/hub/catalog.sh > catalog.txt`.
Review the generated diff for unexpected files or changed commands.

## Source and attribution

Identify whether Uhstray or an external author maintains the source. Record
the source repository and directory. For imported content, include the exact
upstream commit and brief instructions for retrieving and integrating the files.
Check the license for that directory and include the required attribution,
license at `licenses/LICENSE` and any notices. Preserve third-party files unchanged.

## Testing

Match testing to the change. A text-only skill may need no separate test.
If you change where a skill is installed or how an agent discovers it, check
that the affected agents can load it in a sample project.

Test hooks and other automation you add or change. Trigger the event in a
sample project and verify the declared command runs when expected. For
example, a session-start hook should initialize when a new session opens.
For installer changes, exercise the affected install, update or removal path
and check that unrelated project files and settings survive.

Run `bash tests/hub/bash.sh` for Bash installer changes. For Windows changes,
run `node tests/hub/windows.ts` on Windows with Windows PowerShell 5.1.
See [KICKSTART.md](KICKSTART.md) for plugin discovery checks.
No effectiveness benchmarks are required.
