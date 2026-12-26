# Manage packages with explicit hub commands

The **Uhstray marketplace** offers one plugin, `huhhb@uhstray`. It gives your
agent eight management skills and the engine they use. The **hub catalog**
lists the packages you can choose for each project. Installing the manager
leaves your project's files and hook settings alone.

## 1. Install the manager in your agent

Follow the [installation commands for your agent](README.md#install-the-hub).
If you prefer to install through chat, send this request in Codex or Claude Code.

> Add the plugin marketplace from GitHub repository `uhstray-io/huhhb`.
> Install `huhhb@uhstray` for my user account. Only install the manager.

Review any host permission prompts. Reload plugins or start a fresh session
if needed. Install it in each agent where you want to manage packages.

- **Claude Code** also accepts these two commands in chat, one at a time.
  `/plugin marketplace add uhstray-io/huhhb` followed by
  `/plugin install huhhb@uhstray`. See the [plugin guide](https://code.claude.com/docs/en/plugins/install).
- **Codex** can run its native marketplace and plugin installation commands
  for you. Ask it to confirm that the plugin is enabled. See the
  [marketplace guide](https://developers.openai.com/plugins/build/plugins).

### Optional local checkout

To test local changes, use an absolute path to a trusted checkout. For example,
ask your agent the following, substituting your checkout path.

> Add the local marketplace at `/path/to/huhhb` and install
> `huhhb@uhstray`. For this trial, use that same local checkout as the hub
> catalog for every request. Work in my current project.

Repeat the local catalog preference if you start a fresh session. The
agent supplies the source to the engine. The published default catalog
comes from GitHub.

## 2. Discover the skills

Every hub operation starts with **your explicit command**. A search ends
when the table is displayed. “Install it” or “install number 1” in ordinary
chat leaves the hub idle, even immediately after a search.

| Your message | Hub behavior |
| --- | --- |
| `install pstack` | No hub lookup, preview or installation |
| `/huhhb-add install pstack` | Look up `pstack`. If listed, show a plan and wait for approval. |

Use `/huhhb-info pstack` to see all 40 skills in the package, including
`bro`, `how` and `why`. One approval installs them together. They keep
their individual invocation names and share a version and a pin.
For the seven design and animation skills, use `/huhhb-info emil-design`.
If you already have individual skills from either product installed,
follow the [migration steps](MIGRATION.md#moving-from-individual-pstack-or-emil-skills) first.

This guide uses short slash commands. In [Claude Code](https://code.claude.com/docs/en/skills),
use the namespaced command if needed, for example `/huhhb:huhhb-add grounding`.
In [Codex](https://learn.chatgpt.com/docs/build-skills), select the corresponding
skill explicitly with the `$` picker and supply the same arguments.

| Command | What it does |
| --- | --- |
| `/huhhb` | Show help and stop |
| `/huhhb-search memory` | Search the catalog, or omit the topic to browse |
| `/huhhb-info evolve-suite` | Inspect dependencies and automatic commands |
| `/huhhb-add install grounding` | Preview an installation |
| `/huhhb-update` | Compare pins without changing them |
| `/huhhb-update grounding` | Preview the diff for one package |
| `/huhhb-status` | List installed versions and verify files |
| `/huhhb-doctor` | Check for local problems |
| `/huhhb-remove evolve-suite` | Preview removal |

On Windows the agent runs the bundled script in Windows PowerShell 5.1.
On macOS and Linux it runs the Bash script. Agent tool permissions still apply.

### Try Windows without Bash

If you installed a version before 2.3.0, update the manager through your
agent's plugin controls and reload it. In an empty project, try
`/huhhb-search rage`, then `/huhhb-info rage-prompt`. Neither creates files.
Use `/huhhb-add rage-prompt` and review the plan. After approval, check
`/huhhb-status`, `/huhhb-doctor` and `/huhhb-update`. To finish the trial,
approve the plan from `/huhhb-remove rage-prompt`.

The remaining examples include packages with Bash hooks. Those commands
need a working Bash in the agent's environment even on Windows. The
[manager reference](docs/hub-v2.md#windows) covers policy and checkout issues.

## 3. Browse before installing

> **You** — /huhhb-search ketchup-video

Manager 2.5.0 searches the names of included skills as well as package IDs
and summaries. The table lists `pstack` once. Run `/huhhb-info pstack`
to review the entire product before deciding whether to install it.

> **You** — /huhhb-search Find me a package for long sessions.

For the keywords `long sessions`, the agent returns a table like this.

| # | Package | Version | Purpose | Requires |
|---|---|---|---|---|
| 1 | grounding | 0.1.5 | Checkpoint long sessions with an optional change-volume reminder | none |

## 4. Approve the first package

> **You** — /huhhb-add install grounding

You can also use `/huhhb-add 1` after seeing the table. The agent
looks up the manifest, checks dependencies and previews the actual project
changes. If the selection is ambiguous, it asks which package you meant.

> **Example reply** — Grounding adds a long-session checkpoint skill and
> a reference file. It has no package dependencies. I'll register the
> following hook in both agents. Approve this entire plan?

| Item | Preview for a project using both agents |
| --- | --- |
| Package | `grounding` from Uhstray.io, MIT |
| Skill and reference | `SKILL.md` and `reference.md` under each agent's Grounding directory |
| Automatic event | `UserPromptSubmit` checks line counts when opted in |
| Codex command | `bash .huhhb/packages/grounding/hooks/grounding-check.sh` |
| Claude command | Review the full `bash -c` command under `claude:` in the preview. It finds the Git worktree from `CLAUDE_PROJECT_DIR` and checks the script against `.huhhb/manifest.lock` before running it. |
| Settings | `.codex/hooks.json` and `.claude/settings.json` |

Before approving, compare both commands with the actual preview and check
the [hook runtime requirements](docs/hub-v2.md#hook-handling).

> **You** — Approve that plan.

A direct confirmation can finish only that pending preview. It cannot
start another hub operation. The agent applies only the reviewed plan. If it changes, the agent needs
fresh approval. It then verifies the installed files. Reload the agents
and review any project trust prompts. Commit the managed files and lockfile
together. In an empty project the manager targets both supported agents.

```text
.agents/skills/grounding/
  SKILL.md
  reference.md
.claude/skills/grounding/
  SKILL.md
  reference.md
.claude/settings.json
.codex/hooks.json
.huhhb/
  manifest.lock
  packages/grounding/hooks/grounding-check.sh
```

## 5. Install a suite

> **You** — /huhhb-add evolve-suite

Expect one suite and six dependencies in a fresh project. They are
`evolve`, `evolve-distill`, `evolve-map`, `evolve-review`, `evolve-skills`
and `evolve-status`. The core package is installed once. Review the
SessionStart and Stop commands before approving. Evolve uses Node 22.18+
and capture stays off until configured. Honcho is optional.

## 6. Check or update a pin

> **You** — /huhhb-update

> **You** — /huhhb-update grounding

The agent compares declarations and file hashes. An unavailable package
stays installed. For a historical version, give the agent a full 40-character
hub commit containing a v2 catalog. Suite members keep independent pins.
Update the management plugin itself through the agent's plugin controls.

## 7. Clean up the trial

> **You** — /huhhb-remove evolve-suite

After you approve, the manager removes the suite and dependencies that
no remaining package needs. Direct installations stay.

> **You** — /huhhb-remove grounding

After approving that removal, check the result.

> **You** — /huhhb-status

In this example the project now has no installed packages. The agent's
huhhb plugin remains available for the next project.

## If something stops

Use `/huhhb-doctor` to inspect the project. Confirm the project root and
review local edits in Git. Keep any changes you need before resolving a
conflict. Existing hook definitions may need manual reconciliation. If
an installation was interrupted, check for an active operation before
following the [recovery guide](docs/hub-v2.md).
