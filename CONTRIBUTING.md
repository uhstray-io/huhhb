# Contributing to Hub v2

Read this guide before contributing and again before merging into `main`.
Uhstray members can commit directly to the repository. External contributors
submit pull requests. Follow the same package rules and branch protections.

## Before merging into main

The person or agent performing the merge must read the current guide on
`main` and any changes to it in the proposed revision. Check the final diff
against the package, attribution and test requirements below. Resolve any
mismatch before merging. Recheck after a new push.

## Package structure

**One product is one package.** Keep skills that work together under one
package ID, version, source pin and manifest. Install, update and remove
them together. List each `skills/NAME/SKILL.md` and supporting file under
the product ID. Calls between its skills need no package dependencies.

For example, [Pstack](packages/pstack/manifest) includes `bro`, `how` and
`why`. A user installs `pstack` once and can invoke each skill by its own
name. [Emil Design](packages/emil-design/manifest) groups the design and
animation skills. Do not publish individual packages or a dependency suite
for the components of one product.

An independent skill can ship alone. Use a suite only for independently
useful products with separate release and installation lifecycles.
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

For first-party sources use `packages/NAME` and `self`. Write the skill
description as a short sentence about what someone can do with it.
Regenerate both files from the repository root and include the changes.

```bash
bash scripts/hub/catalog.sh > catalog.txt
node scripts/hub/skill-directory.ts > SKILLS.md
```

Review the generated diff for unexpected files or changed commands.
Edit descriptions in the owning manifest. Leave third-party text intact.

## Source and attribution

Identify whether Uhstray or an external author maintains the source. Record
the source repository and directory. For imported content, include the exact
upstream commit and brief instructions for retrieving and integrating the files.
Check the license for that directory and include the required attribution,
license at `licenses/LICENSE` and any notices. Preserve third-party files unchanged.

For a multi-skill import, set the source directory to the common upstream
parent (usually `skills`). Each declared skill directory selects one child
of that parent. Keep one shared root license and all required notices.
Review membership changes explicitly. Upstream sync updates only the
declared children together and stops if one disappears. Check that the
catalog contains a single product entry and test the whole package.

## Registration and categories

Use `agent` for delegated agents. The installer routes `agents/review.toml`
to `.codex/agents/review.toml` and `agents/review.md` to
`.claude/agents/review.md`. Supply each supported host's own format.
An `asset` inside a skill only travels with that skill.

Keep imported definitions under `skills/NAME/agents/` unchanged. For each
TOML or Markdown definition there, include a registered copy under
`agents/`. Adjust only Markdown links starting with `../reference/` to
resolve from the installed profile. For Codex use
`../../.agents/skills/NAME/reference/` and for Claude use
`../skills/NAME/reference/`. Upstream staging generates these copies.
Replace underscores with hyphens in the registration filename only.
For example, `skills/demo/agents/demo_review.toml` maps to
`agents/demo-review.toml`. Skill metadata such as `openai.yaml` stays local.

Declare Windows launchers (`.cmd`, `.bat`, `.ps1`) and shell helpers in
script directories as `script`. Describe the invocation and side effects
in the approval preview. Use `hook` with an event for automatic
`hooks/*.sh` entries. Use `asset` for passive files such as images and
licenses. The catalog build checks these categories on every pull request.

## Testing

Test packaging and installation only. Never invoke a skill, run its
workflow or evaluate its output as part of Hub testing. Run
`bash tests/hub/manifest-lint.sh` to check the registration fixtures.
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
