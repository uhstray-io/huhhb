# huhhb

Uhstray’s hub installs versioned packages into a project for Codex and
Claude Code. A package can contain a skill, supporting files, automation
or a set of other packages. The project owns the installed files.

**[Walk through a complete installation](WALKTHROUGH.md)** with sample conversations, approval previews, updates and removal.

## Try a local checkout

Use a disposable directory first. From this checkout on macOS or Linux, run

```bash
export HUHHB_SOURCE="$PWD"
project=$(mktemp -d)
cd "$project"
bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" init --prompt
bash .huhhb/packages/huhhb/bin/hub.sh list
bash .huhhb/packages/huhhb/bin/hub.sh add grounding --prompt
bash .huhhb/packages/huhhb/bin/hub.sh status
```

Reload your agent to discover the `huhhb` skill. Ask it to install a package,
compare an update or remove a suite. Review the proposed files, automatic
commands and dependencies together. The manager checks hashes and stops if
a managed file has local edits. Updates happen only on request.

Commit the files listed in `.huhhb/manifest.lock` and the lockfile itself.
Keep the local source variable set only while testing this checkout.
Remote installation requires a published v2 commit.

To finish the disposable trial, remove the example and manager together.
Review the removal preview, then return to the hub.

```bash
bash .huhhb/packages/huhhb/bin/hub.sh remove grounding huhhb --prompt
cd "$HUHHB_SOURCE"
unset HUHHB_SOURCE
```

## Find a package

The [package directory](packages/) includes 26 skills from v1, eight management skills in one manager package and
one optional collection. Individual packages can be installed separately.

| Collection | Includes |
| --- | --- |
| [evolve-suite](packages/evolve-suite/manifest) | Six packages for memory capture, inspection and review |

Bash installation uses standard system tools. Some packages have additional
runtime prerequisites, such as uv for PDF conversion or Node for
Evolve. Inspect individual manifests before installing. Windows support is
pending native PowerShell validation.

## Guides

- [Setup, pinning, updates and removal](docs/hub-v2.md)
- [Moving from the retired v1 marketplace](MIGRATION.md)
- [Package format and contributions](CONTRIBUTING.md)
- [Repository instructions](AGENTS.md)
- [Architecture and package layout](ARCHITECTURE.md)
- [Maintainer checks](KICKSTART.md)
