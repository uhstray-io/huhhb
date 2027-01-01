# Review the hub locally

Start with [the user walkthrough](WALKTHROUGH.md). Read [CONTRIBUTING.md](CONTRIBUTING.md)
before editing. The manager runs in Windows PowerShell 5.1 on Windows
and Bash on Linux and macOS. The test harness
also uses Git and Node 22.18+ for fixtures, assertions and package tests.

## Verify a multi-skill package

Use the [local checkout walkthrough](WALKTHROUGH.md#optional-local-checkout)
in a disposable project. Run `/huhhb-search ketchup-video` and verify that
`pstack` appears once. Preview and approve `/huhhb-add pstack`, then run
`/huhhb-status`. Expect one direct package pin. Check that `bro`, `how`
and `why` are discoverable. Repeat with `pick-ui-library` and `emil-design`.
Remove `pstack` and confirm that the design skills remain.

Before merging into `main`, read the [contribution guide](CONTRIBUTING.md)
on the base and review any proposed edits. Check the final diff for one
manifest per product, complete file declarations, notices and test coverage.
The Package runtime tests workflow shows the guide in its PR summary.

## Validate a Windows checkout

Run `node tests/hub/windows.ts` from the repository root on Windows.
The test starts `powershell.exe` with the same flags as the skills, uses
temporary directories with spaces and brackets, and exercises the entire
catalog offline. Git and Node 22.18+ are test dependencies.

On a trusted checkout with both agent CLIs installed, run
`node tests/hub/windows.ts --discovery`. It installs the local plugin in
temporary Codex and Claude Code homes and checks the skills and cached
scripts. The Hub Windows workflow runs the offline suite on Windows.

## Validate a Linux or macOS checkout

Run from the repository root. An empty diff means the committed catalog
matches all package files.

```bash
set -eo pipefail
bash tests/hub/manifest-lint.sh
bash scripts/hub/catalog.sh | diff -u catalog.txt -
node scripts/hub/skill-directory.ts | diff -u SKILLS.md -
bash tests/hub/bash.sh
bash tests/hub/packages.sh
bash tests/hub/walkthrough.sh
bash tests/hub/bootstrap.sh
node --test tests/test*.ts
```

For trusted code with both CLIs installed, run these in a fresh terminal.
They run package code with temporary project and configuration directories.

```bash
bash tests/hub/walkthrough.sh --discovery
bash tests/hub/packages.sh --discovery
bash tests/hub/discovery.sh
```

The first installs the local marketplace plugin into temporary agent homes,
checks discovery and uses the cached scripts against a disposable project.
The second checks the full catalog and runs the Bash hooks with empty
events. The last checks a sample session hook. Review changed
automation with a representative event as well.

Linux and macOS checks run in the Hub Bash workflow.
