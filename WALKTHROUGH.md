# Install packages by talking to your agent

The **Uhstray marketplace** offers one plugin, `huhhb@uhstray`. It gives your
agent eight management skills and the engine they use. The **hub catalog**
lists the packages you can choose for each project. Installing the manager
leaves your project's files and hook settings alone.

## 1. Install the manager in your agent

After v2 is published, start with this request in Codex or Claude Code.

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

### Try this branch before publication

Use an absolute path to a trusted checkout of this branch. For example,
ask your agent the following, substituting your checkout path.

> Add the local marketplace at `/path/to/huhhb` and install
> `huhhb@uhstray`. For this trial, use that same local checkout as the hub
> catalog for every request. Work in my current project.

Repeat the local catalog preference if you start a fresh session. The
agent supplies the source to the engine. The published default catalog
comes from GitHub.

## 2. Discover the skills

Open the project you want to manage. Select a skill in the agent's picker
or ask for it by name. Both agents may display a `huhhb:` namespace.

| Skill | Try saying |
| --- | --- |
| `huhhb` | Show me what is available in the hub. |
| `huhhb-search` | Find memory packages. |
| `huhhb-info` | What would the Evolve suite install? |
| `huhhb-add` | Install Grounding in this project. |
| `huhhb-update` | Check for updates without changing my pins. |
| `huhhb-status` | Which versions did I install directly? |
| `huhhb-doctor` | Check for missing or locally edited files. |
| `huhhb-remove` | Remove the suite and tell me what stays. |

The agent identifies its command environment and runs the bundled Bash
script on macOS or Linux. On native Windows it stops and explains that
the PowerShell implementation is pending. Agent tool permissions still apply.

## 3. Browse before installing

> **You** — /huhhb-search Find me a 'unslop' design package

The agent extracts `unslop` and `design` and searches the catalog. Both words
must appear in the package name or description. This catalog currently has
no matching package. The agent should say so and offer a broader search.

If the short command is unavailable, select `huhhb:huhhb-search` in your
agent's skill picker or simply say “Use huhhb to search for…”.

> **You** — /huhhb-search Find me a package for long sessions.

For the keywords `long sessions`, the agent returns a table like this.

| # | Package | Version | Purpose | Requires |
|---|---|---|---|---|
| 1 | grounding | 0.1.5 | Checkpoint long sessions with an optional change-volume reminder | none |

## 4. Approve the first package

> **You** — Install Grounding.

You can also say “install number 1” after seeing the table. The agent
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
| Exact command the agent registers | `bash .huhhb/packages/grounding/hooks/grounding-check.sh` |
| Settings | `.codex/hooks.json` and `.claude/settings.json` |

> **You** — Approve that plan.

The agent applies only the reviewed plan. If it changes, the agent needs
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

> **You** — Install Evolve Suite. Show me every dependency and automatic command.

Expect one suite and six dependencies in a fresh project. They are
`evolve`, `evolve-distill`, `evolve-map`, `evolve-review`, `evolve-skills`
and `evolve-status`. The core package is installed once. Review the
SessionStart and Stop commands before approving. Evolve uses Node 22.18+
and capture stays off until configured. Honcho is optional.

## 6. Check or update a pin

> **You** — Check all installed packages against the catalog. Leave every pin alone.

> **You** — Now show the diff for Grounding. Update only that package if I approve.

The agent compares declarations and file hashes. An unavailable package
stays installed. For a historical version, give the agent a full 40-character
hub commit containing a v2 catalog. Suite members keep independent pins.
Update the management plugin itself through the agent's plugin controls.

## 7. Clean up the trial

> **You** — Remove Evolve Suite. Keep Grounding and anything else I installed directly.

After you approve, the manager removes the suite and dependencies that
no remaining package needs. Direct installations stay.

> **You** — Remove Grounding too, then show my installed packages.

In this example the project now has no installed packages. The agent's
huhhb plugin remains available for the next project.

## If something stops

Ask `huhhb-doctor` to inspect the project. Confirm the project root and
review local edits in Git. Keep any changes you need before resolving a
conflict. Existing hook definitions may need manual reconciliation. If
an installation was interrupted, check for an active operation before
following the [recovery guide](docs/hub-v2.md).
