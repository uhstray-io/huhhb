# huhhb

**[Browse every skill by package](SKILLS.md)** to see what each one does and which package to install.

Install **huhhb** once in Codex or Claude Code. Start every hub operation
with an explicit command. Ordinary requests like “install pstack” leave
the hub idle, even after a search. Your agent runs the manager
and shows you a plan. You choose what goes into the project.

## Install the hub

On Windows, macOS or Linux, run the two commands for your agent in a terminal.
If you use both agents, run both sets. If you have v1 installed, follow
the [migration guide](MIGRATION.md) first.

### Codex

```bash
codex plugin marketplace add uhstray-io/huhhb
codex plugin add huhhb@uhstray
```

Start a new Codex session in your project. Type `$` and select
`huhhb:huhhb` to see the hub commands.

### Claude Code

```bash
claude plugin marketplace add uhstray-io/huhhb
claude plugin install huhhb@uhstray
```

Start a new Claude Code session in your project and run
`/huhhb:huhhb` to see the hub commands.

Both installations add eight management skills to your agent. Your project
stays unchanged until you approve a package installation.

## Try it in a project

The examples use short slash commands. Claude Code may show
`/huhhb:huhhb-search`. In Codex, explicitly select the matching skill
with the `$` picker for each operation.

> /huhhb-search Find me a package for long sessions.

Pick a package from the numbered results table. If your host uses
namespaced skills, select `huhhb:huhhb-search` in the skill picker.

> /huhhb-add install grounding

Review the exact package, dependencies, hooks and files before confirming.

> Yes, approve that plan.

You talk to the agent. The bundled script reads the catalog and project
lockfile, resolves dependencies and returns the exact installation plan.
After approval, it installs the selected packages for the configured agents
and records revisions and hashes in `.huhhb/manifest.lock`. Commit those
changes with your project. Updates happen only when requested.

On Windows the agent launches the bundled manager with Windows PowerShell
5.1. No extra runtime, administrator access or permanent policy change is
needed for package management. macOS and Linux use Bash.

Individual packages can have extra requirements. The current automatic
hooks run Bash, and Evolve uses Node. Check the plan before approving.
For a Windows example without hooks, try `/huhhb-search rage` followed by
`/huhhb-info rage-prompt`.

**[Follow the complete agent walkthrough](WALKTHROUGH.md)**

## Find a skill and install its package

With manager 2.5.0, search by skill name to find the package that includes
it. For example, run these commands one at a time in your agent.

| Command | Result |
| --- | --- |
| `/huhhb-search ketchup-video` | Find [Pstack](packages/pstack/manifest). |
| `/huhhb-info pstack` | Review all 40 skills, supporting files and runtime requirements. |
| `/huhhb-add pstack` | Preview the whole installation and wait for approval. |

After approval, invoke `bro`, `how` or `why` individually. Use
`/huhhb-update pstack` or `/huhhb-remove pstack` to manage them together.
[Emil Design](packages/emil-design/manifest) works the same way for seven
design and animation skills. Preview it with `/huhhb-info emil-design`.

Already installed individual Pstack or Emil skills? Follow the
[migration steps](MIGRATION.md#moving-from-individual-pstack-or-emil-skills)
before installing the consolidated package.

## Guides

- [Browse package sources](packages/)
- [Moving from the retired v1 marketplace](MIGRATION.md)
- [Architecture and package layout](ARCHITECTURE.md)
- [Package format and contributions](CONTRIBUTING.md)
- [Agent instructions](AGENTS.md)
- [Maintainer checks](KICKSTART.md)
- [Manager operations and recovery](docs/hub-v2.md)
