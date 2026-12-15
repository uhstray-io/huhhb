# Install your first huhhb package

Try the hub in an empty project, inspect a package, install a suite and take
everything back out. You can use the terminal for every step. After setup you
can also ask Codex or Claude Code. The conversations below illustrate what
to ask and what to check before approving. Exact wording varies by agent.

## 1. Install the manager once

Start in a local hub checkout using Bash on macOS or Linux. Run the blocks
in order in the same terminal. This trial uses the checkout as its source.
The [Bash guide](docs/hub-v2.md) also covers a published, pinned bootstrap.

```bash
export HUHHB_SOURCE="$PWD"
project=$(mktemp -d)
cd "$project"
bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" init --prompt
hub() { bash .huhhb/packages/huhhb/bin/hub.sh "$@"; }
hub status
```

Review the plan before typing `y`. Press Enter or answer `n` to cancel.
The `hub` function is a convenience for this shell. In an existing project,
use its root in place of the temporary directory. The installer detects
configured agents and targets both when the project is empty.

Reload your agent. One manager package provides eight skills. Mention
a skill by name in ordinary language or use your agent's skill picker.

| Skill | Try asking |
| --- | --- |
| `huhhb` | How do I manage packages here? |
| `huhhb-search` | Find memory packages in huhhb. |
| `huhhb-info` | What would the Evolve suite install? |
| `huhhb-add` | Add Grounding to this project. |
| `huhhb-update` | Check for differences without updating anything. |
| `huhhb-remove` | Remove the Evolve suite and show what stays. |
| `huhhb-status` | Which packages and revisions are installed? |
| `huhhb-doctor` | Why is my installed skill missing? |

Already using the early v2 manager? With the source set to this checkout,
run `bash .huhhb/packages/huhhb/bin/hub.sh update huhhb --prompt`, review
the plan and reload. For the original plugin see [migration](MIGRATION.md).

## 2. Browse and inspect

> **You** — Find memory packages. Then show me what Grounding does.

```bash
hub list
hub search memory
hub info grounding
```

Search matches literal text in names and summaries, ignoring case.
Look for `memory-setup` and `repo-memory`. Details include the source,
license, files, hooks and nested dependencies. These commands read the
catalog without adding packages.

## 3. Preview and install Grounding

> **You** — Add Grounding to this project. Show me the plan first.

```bash
hub add grounding --prompt
```

> **Example response** — Grounding adds one on-demand skill and a reference
> file to both agents. It registers one automatic hook for each agent.
> No other package is required. Do you approve the whole plan?

Check these details in the preview before approving.

| Category | What to expect |
| --- | --- |
| Origin | Uhstray.io, first-party, MIT |
| Skill | `grounding` for long-session checkpoints |
| Trigger | `UserPromptSubmit` runs on prompt submission. Line counting is opt-in. |
| Command | `bash .huhhb/packages/grounding/hooks/grounding-check.sh` |
| Configuration | `.codex/hooks.json` and `.claude/settings.json` |

In a conversation, the agent runs the action without approval flags,
explains the preview and waits. After you approve, it repeats the command
with the exact `--approve` digest. A changed plan needs another review.
The terminal's `--prompt` does this interactively.

```bash
hub status
hub doctor
```

The project now contains the following files, abbreviated for the manager.

```text
.agents/skills/                Codex
  huhhb*/SKILL.md              Eight management skills
  grounding/SKILL.md
  grounding/reference.md
.claude/skills/                Same skill files for Claude Code
.claude/settings.json          Hook registration
.codex/hooks.json              Hook registration
.huhhb/
  manifest.lock                Pins, ownership and hashes
  packages/huhhb/bin/hub.sh
  packages/grounding/hooks/grounding-check.sh
```

In a real repository, review and commit the managed files along with the
lockfile. Check ignored agent settings. Reload both agents and review any
trust prompts. The project keeps its own copies.

## 4. Install a suite

> **You** — Show me all the dependencies before adding Evolve.

```bash
hub info evolve-suite
hub add evolve-suite --prompt
hub status
```

Expect one direct suite and six dependencies in this trial. They are
`evolve`, `evolve-distill`, `evolve-map`, `evolve-review`, `evolve-skills`
and `evolve-status`. The core package appears once. Review the SessionStart
and Stop commands. The runtime uses Node 22.18+ and capture stays off until
configured. Honcho is optional. See the [runtime guide](packages/evolve/references/runtime.md).

## 5. Compare versions without updating

> **You** — Check installed packages for changes. Leave my pins alone.

```bash
hub outdated
hub update grounding
```

An unchanged checkout should show unchanged packages and an up-to-date
message. `outdated` compares package records and file hashes, including
same-version changes. A different hub commit alone does not count.
An unavailable package stays installed. `update` without approval shows
a preview and file differences when available.

To apply a reviewed update interactively use `hub update grounding --prompt`.
For an older snapshot add `--ref FULL_COMMIT` with a 40-character hub commit
that has a v2 catalog. Only named pins move. Suite members retain their
own versions until explicitly selected.

## 6. Remove the suite and verify what remains

```bash
hub remove evolve-suite --prompt
hub status
```

The trial removes seven packages. Grounding and the manager remain. If you
had installed a dependency directly or another package needed it, the
manager would keep it.

## 7. End the disposable trial

```bash
hub remove grounding huhhb --prompt
bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" status
cd "$HUHHB_SOURCE"
unset -f hub
unset HUHHB_SOURCE
```

Expect no installed packages. Empty directories and a lockfile may remain.
The manager is gone, so the last status check uses the original checkout.

## If something stops

- **Missing or edited file** — Run `hub doctor` and review the listed paths
  against Git. Preserve personal edits before resolving differences.
- **Existing hook settings** — Back up the configuration and reconcile it
  manually. The installer stops when it cannot safely combine hooks.
- **Missing skill** — Check the current project root and installed agent
  targets, then reload the agent. A matching hash only verifies file contents.
- **Interrupted install** — Check for an active operation and review the
  [recovery notes](docs/hub-v2.md) before changing any files.
