# Review the hub locally

Start with [the user walkthrough](WALKTHROUGH.md). Read [CONTRIBUTING.md](CONTRIBUTING.md)
before editing. The installer uses Bash and system tools. The test harness
also uses Git and Node 22.18+ for fixtures, assertions and package tests.

## Validate a checkout

Run from the repository root. An empty diff means the committed catalog
matches all package files.

```bash
set -eo pipefail
bash scripts/hub/catalog.sh | diff -u catalog.txt -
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

Windows support is deferred until Windows PowerShell 5.1 can be validated
on Windows. Linux and macOS checks run in the Hub Bash workflow.
