# huhhb

Install **huhhb** once in Codex or Claude Code. Start every hub operation
with an explicit command. Ordinary requests like “install pstack” leave
the hub idle, even after a search. Your agent runs the manager
and shows you a plan. You choose what goes into the project.

## Get the hub

Once v2 is published on the default branch, ask your agent:

> Add the marketplace from `uhstray-io/huhhb` and install the
> `huhhb@uhstray` plugin for me.

For a local review before publication, use the [local instructions](WALKTHROUGH.md#try-this-branch-before-publication).
If you use both agents, install the manager in each one where you want to
invoke it. Each installation provides the same eight management skills.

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

The agent chooses the runtime for its environment. macOS and Linux use
the bundled Bash manager. Native Windows support awaits PowerShell validation.
Some packages have their own requirements, such as Node for Evolve.

**[Follow the complete agent walkthrough](WALKTHROUGH.md)**

## Guides

- [Browse package sources](packages/)
- [Moving from the retired v1 marketplace](MIGRATION.md)
- [Architecture and package layout](ARCHITECTURE.md)
- [Package format and contributions](CONTRIBUTING.md)
- [Agent instructions](AGENTS.md)
- [Maintainer checks](KICKSTART.md)
- [Manager operations and recovery](docs/hub-v2.md)
