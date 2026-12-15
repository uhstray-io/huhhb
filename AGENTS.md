# AGENTS.md

Instructions for AI agents (Claude Code, Codex, and others) operating in this
repository. This is the single agent-instructions file — it supersedes the
former `AGENT.md`. Claude Code additionally reads `CLAUDE.md`, which must
stay consistent with this file.

## Hub v2

Read [CONTRIBUTING.md](CONTRIBUTING.md) before making changes. Uhstray
members may commit directly. External contributors submit a pull request.
Write conventional commit subjects without AI attribution or tool names.
Use the same convention for PR descriptions.

## Key Files

- `CLAUDE.md` — a one-line pointer to this file (AGENTS.md is canonical).
- `packages/` — complete, separately versioned package directories.
- `packages/huhhb/manifest` — manager package example.
- `packages/huhhb/bin/hub.sh` — Bash 3.2+ package operations.
- `scripts/hub/catalog.sh` — validate manifests and hash payloads.
- `catalog.txt` — generated distribution index. Regenerate after package edits.
- `tests/hub/` — lifecycle, complete install and discovery checks.
- `docs/hub-v2.md` — operations, pins and approval rules.
- `MIGRATION.md` — manual transition from the retired marketplace.

Keep all files for a package under its directory. Declare dependencies
by package name. Follow the manifest format in CONTRIBUTING.md. Keep
first-party skill descriptions to one line beginning with “Use when”.
Preserve upstream files and notices. Record every Evolve change in
`docs/evolve-plan.md`. TypeScript helpers use erasable syntax and Node
22.18+ with standard libraries. The optional Honcho SDK stays external.
Never vendor AGPL code.

Regenerate and test using [KICKSTART.md](KICKSTART.md). Exercise automation
in a disposable repository. Run discovery only on trusted code. Check the
actual files an agent can load. PowerShell work requires a Windows machine.

## Maintaining the v2 catalog

When a maintainer asks for an upstream review, read each package's source
record. Compare the pinned revision with the requested upstream revision,
including supporting files, licenses, commands and hook triggers. Summarize
the differences and ask which imports to prepare before changing the files.
Follow the recorded retrieval steps, update attribution and pins, bump each
affected package and regenerate the catalog. Only a human maintainer decides
whether to retire a package. Keep historical snapshots accessible.

## Plane work tracking

This repository's work is tracked in Plane, project `HUHHB`. Plane's GitHub integration links
the two, and it acts only on what these rules mark:

- **An issue reaches Plane only with the `plane` label.** Adding the label imports the issue as a
  `HUHHB` work item, and the Plane app comments on the issue with its key. After that, edits and
  comments sync both ways. An unlabelled issue is never imported, and existing issues are not
  backfilled, so label every issue you want tracked. A Plane work item reaches GitHub only with
  the `github` label.
- **Every pull request names its work item.** Put exactly one Plane key in brackets in the pull
  request title, for example `fix(scope): short description [HUHHB-12]`. Plane links the pull
  request to that item and moves the item with it: draft to Backlog, opened to Todo, review
  requested or ready to merge to In Progress, merged to Done, closed without merging to
  Cancelled. Mention any other item without brackets (`HUHHB-34`): that links the pull request
  without moving the item. Plane reads the title and description when a pull request is opened,
  edited, reviewed or closed, so a key added later is picked up on the next edit.
- **A brief for any agent that may open a pull request names the work item's key.**
- **Label every issue and work item with at least one area label.** These are this repository's areas. A shared `area:` name means the same thing in every Uhstray.io repository, so filter by it across projects. Create a new area label only after agreeing it with the repository owner, with the same name on GitHub and in Plane:
  - `skills`: skills and commands shipped by the hub
  - `area:hooks`: agent hooks shipped by the hub
  - `area:evolve`: the evolve learning loop: capture, review, overlays
  - `area:release`: packaging, installers, versioning and the release process
  - `area:docs`: internal docs and runbooks

## Repo Memory

Ratified decisions live in `plans/architecture/` (committed to git),
saved/retrieved via the `/repo-memory` skill: a master `DECISIONS.md`
indexed by domain, a per-year `INDEX.md` decision log, and one detail file
per month. **Before answering a question about why this repo is built the way
it is, check `DECISIONS.md` first.**
The decision is in the ADR; the deliberation behind it is in the Hindsight bank.
Records are append-only — never edit an accepted one; supersede it and link the
two (ADR-0003, ADR-0004).

Everything else routes away: code structure to the code graph, which
regenerates it for free, and deliberation, outcomes and preferences to this
repo's Hindsight bank, which is the only copy of them.

`.claude/memory/` holds pre-2026-08 records and is **retired for new writes**, except
the branch wip journal `.claude/memory/wip/`, which `.githooks/post-commit` appends to on
each commit except merge commits, commits on a detached HEAD, commits that change no file,
and commits that touch only `.claude/memory/`. At PR creation that journal is consolidated into one paragraph, stored with
`sync_retain` in the Hindsight bank, and deleted only after the sync completes; it is kept
if the sync fails. Legacy records are not deleted and not bulk-migrated; they are triaged
individually by `fix-memory`.

### When to save

Record an architecture decision when it is **architecturally significant** — it changes
the system's structure, trades a key quality attribute, or is difficult to reverse.

| What | Where |
| ---- | ----- |
| A decision, what it cost, what was rejected | ADR in `plans/architecture/` |
| Why we tried something first, what we feared, how it turned out | this repo's Hindsight bank |
| What calls what, blast radius, dead code, routes | the code graph — never written by hand |
| Cross-project preferences and working style | the `personal` bank |

A reversible implementation choice is not an ADR. Neither is a convention or a bug fix.

### What NOT to save

- Anything already in AGENTS.md, README.md, or a spec — link it, do not copy it.
- Anything the code graph regenerates. It is free there and stale here.
- Deliberation. The record states what was decided and what it cost; the reasoning
  behind it belongs in the bank.
- Credential values, tokens, or real addresses — name the variable, never the value.

Legacy `.claude/memory/` records are **repo-scoped** and retired for new writes, except the branch wip journal described above.
MemPalace and Honcho are retired from default routing. Evolve can use Honcho when explicitly configured.

<!-- two-store-memory:start -->
### Device-level memory stores

Two stores that never hold the same fact. Structure is regenerated from source
for free; experience is the only copy.

- **Structure** → the code graph. This repo is indexed, and
  [`.cbmignore`](.cbmignore) excludes the vendored agent-framework trees that
  otherwise made up ~91% of the graph and duplicated every query result.
  Editing `.cbmignore` requires a **forced rebuild** — ignore rules gate the
  next index and never retract nodes already stored.
- **Experience** → bank id `huhhb-da43e85b` (`<dir>-<hash of canonical
  identity>`; a bare directory name would collide with any other repo called
  `huhhb`). The bank runs in `verbatim` mode: what you
  send is stored unchanged, so keeping code structure out of it is the
  writer's job, not the store's. The extraction mode and write guard **cannot
  be read back** — re-apply them rather than checking them.
- Use the **blocking** write variant. An `accepted` response is a receipt, not
  a confirmation.
- **Ratified decisions belong to `plans/architecture/`, not to the bank.**
  One record per decision, appended to that month's file, indexed by year and by
  domain — see `packages/repo-memory/skills/repo-memory/` and `plans/architecture/TEMPLATE.md`.
  The split is by kind, not by copy: the committed ADR is the public record of
  *what was decided*; the bank holds the deliberation behind it — alternatives
  considered, why the rejected ones lost, what was feared, what was tried
  first, and how it turned out. Do not retain the ADR's ratified text into the
  bank; reference the decision in domain terms and record the reasoning. This
  is the one place the "experience store is the only copy" rule is narrowed:
  it is the only copy of the *reasoning*, while the decision itself is
  versioned with the code it governs.
- Do **not** use `manage_adr` — it writes into the disposable index and the
  next code change hard-deletes it.
- Where the operator has a global routing policy (`CLAUDE.md`, "TWO-STORE
  MEMORY ROUTING"), it **wins**. This section is the repo-level default so the
  repo works on a machine that has none — which is most machines installing
  the hub.
- Setup, repair, the verified defect catalogue and measured costs:
  [`packages/memory-setup/skills/memory-setup/reference.md`](packages/memory-setup/skills/memory-setup/reference.md).

#### Reading across the stores — translate, don't substitute

The graph names things with identifiers; memories name things with domain
concepts, because the write rules strip identifiers out. So: query the graph →
**say what that IS, in domain terms** → recall with those terms. Querying the
bank with identifiers retrieves almost nothing — measured here, an identifier
query scored the target memory at **0.00043** against **1.10** for the same
memory in domain language. Either order is legal; concepts survive the
refactors that rename functions, which is what makes them the better join key.

<!-- two-store-memory:end -->

### What NOT to save

- Code patterns readable from the codebase
- Git history (`git log` / `git blame` are authoritative)
- Ephemeral task state or in-progress work
- Anything already in AGENTS.md
