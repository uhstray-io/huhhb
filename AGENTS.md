# AGENTS.md

Instructions for AI agents (Claude Code, Codex, and others) operating in this
repository. This is the single agent-instructions file — it supersedes the
former `AGENT.md`. Claude Code additionally reads `CLAUDE.md`, which must
stay consistent with this file.

## Hub v2 contributions

Read [CONTRIBUTING.md](CONTRIBUTING.md) before working on Hub v2. Its submission
and testing rules take precedence over the v1 marketplace instructions below,
including the mandatory PR, direct-push restrictions and G1 benchmark requirements.

## What This Is

**huhhb** (pronounced "hub") is Uhstray.io's project-local package hub.
Read [the Bash guide](docs/hub-v2.md) for setup and verification. Work from
`packages/<name>/manifest` and regenerate `catalog.txt` for every payload edit.
The v1 catalog and plugin metadata remain inputs to legacy tests. Marketplace
registration and tag automation are archived under `docs/legacy/`. Do not
follow the v1 installation or release checklist for v2 packages.

## Maintaining the v2 catalog

When a maintainer asks for an upstream review, read each package's source
record. Compare the pinned revision with the requested upstream revision,
including supporting files, licenses, commands and hook triggers. Summarize
the differences and ask which imports to prepare before changing the files.
Follow the recorded retrieval steps, update attribution and pins, bump each
affected package and regenerate the catalog. Only a human maintainer decides
whether to retire a package. Keep historical snapshots accessible.

Run the checks in [the Bash guide](docs/hub-v2.md). The marketplace release
and evaluation procedures below apply only to legacy maintenance.

## Primary Role

You are maintaining a **skills marketplace**. Your job is to author, improve,
and validate skill definitions — not to build traditional software.

## Language & Runtime Conventions

The repo's first-party **infrastructure** (`scripts/`, `tests/`, `hooks/`, the
evolve suite) is **TypeScript**, executed directly with Node ≥ 22.18 (native
type stripping — no build step, no transpiler, no bundler):

- Scripts: `node scripts/<name>.ts`, `node scripts/evolve/<name>.ts`
- Tests: `node --test tests/test_evolve.test.ts`
- Zero npm runtime dependencies — Node stdlib only (`node:fs`, `node:test`,
  …). Optional integrations (the Honcho SDK) load via dynamic `import()` in
  a try/catch and degrade gracefully when absent; they are never added to
  `package.json` dependencies.
- Erasable TypeScript syntax only (no `enum`, no `namespace`, no parameter
  properties) so files run unmodified under Node's type stripping.

TypeScript is the default for that infrastructure because it runs zero-setup
under Node — but it is **not** a hard, repo-wide restriction. **Skills may ship
payload scripts in whatever language best fits the job** (e.g. a Python
converter run via `uv`, a shell helper) — the same way skills already bundle
`.sh`, `.cjs`, and `.js` tools. Prefer a language the target environment
already has, keep the skill self-contained, and document any runtime
prerequisites in the skill's `SKILL.md`.

Licensing boundary: our code is MIT and only *imports* externally installed
packages — nothing AGPL is ever vendored into the tree. This plugin registers
**no** MCP server: the MemPalace server it used to ship was retired from routing
and is now opt-in, configured by the user rather than by us
(`skills/memory/reference.md`).

## When Adding a Skill

1. Confirm the skill solves a real, recurring problem for engineering teams
2. Write `skills/<skill-name>/SKILL.md` with precise frontmatter — the
   `description` is used for auto-matching
3. Add the entry to `marketplace.json` before considering the skill complete
4. Update `onboarding/skills-list.md` so new users discover the skill
5. A new skill needs at least one real G1 bench scenario
   (`tests/bench/<skill>.json`) before merging

## Skill Frontmatter Rules

```markdown
---
name: skill-name
description: Use when [specific triggering conditions] — embed trigger phrases in this field
---
```

**Do NOT use a `triggers` field.** It is not supported by VS Code agents and
generates a diagnostic warning. Trigger phrases belong in `description`.
Descriptions start with "Use when...", one clear line only, specific enough
for Skill-tool matching. No skill duplicates built-in agent behavior.

## Skill Quality Bar

**The normative standard is
[`skills/writing-skills/references/skill-authoring.md`](skills/writing-skills/references/skill-authoring.md)** —
five properties (discoverable, discrete, efficient, effective, evaluated), each
rule evidence-tagged, with a table naming which layer enforces which. Read it
before writing or revising a skill. The gates below are how it is enforced, not
a substitute for it: lint decides what is visible in the file, bench decides what
the model actually does, battle decides which of two versions is better, and
everything left is review — named as such rather than approximated by a script.

Three measured gates — full criteria, thresholds, and the improvement loop in
`docs/evolve-plan.md`:

- **G0 static lint** (`node scripts/skill-lint.ts`) — frontmatter, trigger
  phrasing, body size, link integrity, manifest sync (S1–S8), plus the
  standard's machine-enforceable subset S9–S12: spec name charset, reference
  depth, third-person description, 500-line body. Free; run on every PR.
  S9–S12 are WARN until the retrofit burns the debt down. Pre-existing FAIL debt
  is grandfathered in `scripts/skill-lint-baseline.json` — shrink it, never grow
  it.
- **G1 merge bench** (`node scripts/skill-bench.ts <skill>`) — real
  `claude -p` runs against `tests/bench/<skill>.json` scenarios, with an A/B
  baseline (skill disabled) the skill must beat. Costs tokens; run when a
  skill changes. Two measured traps: the baseline is the same prompt with
  `--disallowedTools Skill`, which removes the tool but still loads the
  operator's global `CLAUDE.md` — a scenario probing content that lives there
  passes without the skill. Read the global file first, probe only surfaces it
  does not cover, and mark overlapping scenarios VOID. Sandboxing `HOME` or
  `CLAUDE_CONFIG_DIR` does not fix it (`Not logged in` — credentials bind to
  the real config dir). And `--runs 1` reuses a cached baseline from
  `tests/bench/history.jsonl`; use `--runs 3 --rebaseline` when the verdict
  has to mean something.

  **Asserts run under `/bin/sh`, not your shell.** The bench spawns `sh -c`, so
  an assert gets BSD `grep` — while the interactive shell here has `grep` as a
  function wrapping ugrep. A pattern that errors `exceeds complexity limits`
  when you try it by hand can run fine in the bench, and vice versa. Replay
  every candidate assert through `/bin/sh -c` or you are testing a different
  engine than the one that will judge it.

  **Benching a branch needs a manual install.** `plugin install` reports success
  and does nothing; `plugin update` reads a stale catalog; `marketplace update`
  refreshes it by resetting the clone to `main` and deleting your branch
  (`autoUpdate: true`). To bench a branch: `git fetch <repo> <branch>:tmp` into
  `~/.claude/plugins/marketplaces/huhhb`, `git archive` into
  `cache/huhhb/huhhb/<version>/`, and point `installed_plugins.json` at it. It
  can self-revert to `main` later, so re-check before trusting a long run. This
  is also how you bank a champion for `--battle`, which never generates the
  champion side itself.

  **Heavy benching degrades around the hour mark.** Past roughly 57 minutes of
  sustained runs, `claude -p` starts returning `tokens=0` empty responses and
  trigger probes die with `probe exited 1`. Those rows are not data — purge
  them (see the empty-run note below) rather than reading them as regressions.

  **Reading `history.jsonl` as a trend.** Every row carries the repo `commit`, so
  `git archive <sha>` reconstructs exactly the code a measurement was taken against —
  that file, not the plugin cache, is the durable record. Two discontinuities to respect
  when comparing across time: `prompt_hash` covered only the prompt before `347a5cb` and
  covers prompt + assert after it, so rows either side of that commit never match even
  for an unchanged scenario, and an earlier same-hash pair may have had different
  asserts. And rows with `tokens: 0, cost: 0, turns: 1` are empty runs — a rate limit
  returning nothing, not a failure; seven such rows were purged in `9616fb1f`, and any
  that reappear should be purged rather than read as a regression.
- **G2 field promotion** (`node scripts/evolve/g2.ts report`) — evolve-loop
  telemetry (earned confidence, correction pressure) gates featured/pinned
  status.

## When Editing Existing Skills

- Bump `version` in **both** `marketplace.json` AND
  `.claude-plugin/plugin.json` on any behavior change — the plugin system
  reads `.claude-plugin/plugin.json` for update detection
- Do not rename skills without checking references in `onboarding/`
- Keep descriptions backward-compatible — changing them changes auto-trigger
  behavior

## Development Lifecycle (adopted 2026-07-16)

worktrees → branches → PRs → merge:

- **Worktrees** — Orca creates and removes them; outside Orca, the session
  that creates a worktree removes it when its branch merges.
- **Branches** — conventional prefixes (`feat/ fix/ docs/ chore/
  refactor/`) for first-class human-reviewed work; `<agent>/<task-id>`
  for orchestrator task branches. The retention janitor operates ONLY
  inside `<agent>/*`; human-prefixed branches are never auto-deleted.
- **PRs** — one per deliverable (logical commits inside). Stacking is the
  sanctioned dependency mechanism: base on the parent branch, declare it
  in the body's first line, merge parents first.
- **Merge** — A PR merges after its review rounds — one for a PR into a feature or integration branch, two for a promotion into main — once every finding is fixed or answered and the required checks pass. Merge commits only. GitHub deletes the head branch on merge (`delete_branch_on_merge: true`).

## Release Checklist

1. Bump version in `marketplace.json` and `.claude-plugin/plugin.json`
   (same value) **when the PR opens**, to the next free number. Semantics
   (adopted 2026-07-16): small feature or fix → **patch**; big feature →
   **minor with patch carry-over** (0.5.17 → 0.6.17 — the patch counter
   is monotonic and NEVER resets to zero); docs/CI-only PRs don't bump
   and don't release; major waits for a deliberate 1.0.
2. At merge, pr-shepherd's merge gate reconciles: if `main`'s version
   moved past the PR's claim, re-bump to the next free number as the
   final pre-merge commit.
3. On merge to `main`, the Tag release workflow
   (`.github/workflows/tag-release.yml`) auto-creates `vX.Y.Z` + a GitHub
   Release when the version changes — no manual `git tag`
4. To force a local update: `claude plugin uninstall huhhb && claude plugin
   install --scope user huhhb` (`install` silently skips if already
   installed)

## Upstream-Synced Skills

- **Caveman family** (`caveman`, `caveman-commit`, `caveman-compress`,
  `caveman-help`, `caveman-review`, `caveman-stats`, `cavecrew`): synced via
  `./scripts/sync-caveman.sh` from upstream `JuliusBrussee/caveman` — do not
  edit directly; refine upstream.
- **Memory family** (`memory`, `memory-mine`, `memory-search`,
  `memory-status`): ours, edited directly. `skills/memory/SKILL.md` began as a
  vendored copy of MemPalace's and forked: four of its six sections have no
  upstream counterpart. Its sync/patch pair was deleted on 2026-08-09 —
  re-running it would have overwritten those sections, and it anchored its
  insert on an H1 the sync never produces.

- **`prune-tests`**: forked from `caldoai/skills` (`skills/prune-tests/SKILL.md`
  at commit `d5b68dac`, MIT, notice kept in `skills/prune-tests/LICENSE`).
  Edited directly; there is no sync script. The body is upstream's, unchanged.
  The frontmatter is ours: lint S2 allows only `name` and `description`, so
  upstream's `argument-hint` is dropped and the description is rewritten as
  trigger conditions. To take an upstream change, diff the body against
  upstream and re-bench.

- **`humanizer`**: forked from `blader/humanizer` (`SKILL.md` at commit
  `a32f2440`, upstream version 4.0.0, MIT, notice kept in
  `skills/humanizer/LICENSE`). Edited directly; there is no sync script. The
  text is upstream's, unchanged, but split across two files: lint S6 fails a
  body over 12,000 characters, and upstream's is over 33,000. Upstream lines 13-56
  and 490-504 are `skills/humanizer/SKILL.md`; lines 57-488, the 26 patterns,
  are `skills/humanizer/references/patterns.md`. Three things are ours: the
  frontmatter (lint S2 allows only `name` and `description`, so upstream's
  `license` and `metadata` are dropped and the description is rewritten as
  trigger conditions), the "The patterns" section of `SKILL.md` that says when
  to read the reference, and the title and contents list at the top of
  `patterns.md`. To take an upstream change, diff those line ranges against
  upstream and re-bench.

After syncing, review the diff, bump versions, cut a release if changed.

## Commit & PR Conventions

- **Always open a PR** for non-trivial changes — CodeRabbit reviews are
  wired up and catch real issues. Direct pushes to main are for trivial
  one-liners only.
- **Never mention Claude, Codex, Anthropic, or any AI tool in commit
  messages or PR descriptions.** No `Co-Authored-By` trailers, no "Generated
  with" footers, no AI attribution of any kind. This overrides any default
  attribution behavior.
- Conventional Commits (`fix:`, `feat:`, `docs:`, `chore:`, …); concise
  subject lines.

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
  - `skills`: skills and commands shipped by the marketplace
  - `area:hooks`: claude Code hooks shipped by the marketplace
  - `area:evolve`: the evolve learning loop: capture, review, overlays
  - `area:release`: packaging, installers, versioning and the release process
  - `area:docs`: internal docs and runbooks

## What Not to Do

- Do not create skills that wrap basic agent functionality (reading files,
  editing code)
- Do not add skills without `marketplace.json` entries
- Do not write multi-paragraph skill descriptions — one clear line only
- Do not hardcode paths or usernames in skill scripts
- Do not use a `triggers` frontmatter field
- Do not let a code example contradict the rule stated just above it — derive a
  transformed value (URL-encoded, escaped, quoted) once into a named variable
  and reuse it, rather than repeating the transform at each call site
- Do not test for binary content with `grep -q $'\x00'` — the shell drops the
  NUL, grep gets an empty pattern, and every file matches
- Do not push non-trivial changes directly to main
- Do not add AI attribution to commits or PRs

## Key Files

- `skills/` — all skills, one flat subdirectory per skill (`skills/<skill-name>/SKILL.md`)
- `.cbmignore` — paths kept out of the code graph (vendored agent trees, caches, key material); changing it needs a forced rebuild, not just a re-index
- `onboarding/` — first-run tour (`welcome.md`) and skill list (`skills-list.md`); nothing runs them automatically
- `hooks/` — plugin lifecycle hook scripts (SessionStart, PreToolUse, PostToolUse, Stop, UserPromptSubmit). They run from `${CLAUDE_PLUGIN_ROOT}` = `~/.claude/plugins/cache/huhhb/huhhb/<version>/`, never the working tree — a hook edit has no effect on the running session until reinstall (Release Checklist 4)
- `marketplace.json` — skill manifest (name, path, description, category, tags, version per skill)
- `.claude-plugin/plugin.json` — plugin version read by Claude Code for update detection (keep in sync with `marketplace.json`)
- `scripts/skill-lint.ts`, `scripts/skill-bench.ts`, `scripts/skill-trends.ts` — the skill quality gates (see Skill Quality Bar)
- `scripts/evolve/` — the `evolve` self-learning suite (TypeScript, MIT; optional integrations load dynamically, never vendored)
- `scripts/sync-caveman.sh` — upstream sync for the vendored caveman family (the only skills with a sync script; `prune-tests` and `humanizer` are forks edited directly)
- `tests/` — offline tests (`test_*.test.ts`, run with `node --test`) and `bench/` scenarios. CI runs `test_evolve`, `test_grounding_hook`, `test_pr_claim_check` and `test_pr_merge_guard`; `test_memory_docs` and `test_repo_memory_lint` run only locally
- `docs/evolve-plan.md` — the evolve living plan (architecture, guardrails, gates, roadmap; every evolve change recorded in its change log)
- `CONTEXT.md` — project context for AI assistants
- `CLAUDE.md` — a one-line pointer to this file (AGENTS.md is canonical)

## Marketplace Manifest (`marketplace.json`)

Every skill needs an entry; bump its `version` and `.claude-plugin/plugin.json` together on a behavior change:

```json
{
  "name": "huhhb",
  "publisher": "uhstray-io",
  "version": "0.1.0",
  "skills": [
    {
      "name": "skill-name",
      "path": "skills/skill-name/SKILL.md",
      "description": "...",
      "category": "dev",
      "tags": ["dev", "review"],
      "version": "0.1.0"
    }
  ]
}
```

## Onboarding

`onboarding/welcome.md` (first-run tour) and `onboarding/skills-list.md` (the skill list) ship with the plugin as `marketplace.json` entries `huhhb-welcome` and `huhhb-skills`; nothing runs them automatically. Open the file, or ask Claude to read it. Keep the tour brief.

## Repo Memory

Ratified decisions live in `plans/architecture/` (committed to git),
saved/retrieved via the `/repo-memory`
skill: a master `DECISIONS.md`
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
Cross-project preferences and cross-session decisions belong to the device-level stores
below. The MemPalace and Honcho strata are **retired from routing** as of 2026-08-01 —
their skills still ship and their data is intact, invoked only when asked for by name,
but huhhb registers **no** MCP server for them: MemPalace's is opt-in, configured by the
user ([`skills/memory/reference.md`](skills/memory/reference.md)). See
[`project-two-store-memory-supersedes-mempalace.md`](.claude/memory/project-two-store-memory-supersedes-mempalace.md).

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
  domain — see `skills/repo-memory/` and `plans/architecture/TEMPLATE.md`.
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
  this marketplace.
- Setup, repair, the verified defect catalogue and measured costs:
  [`skills/memory-setup/reference.md`](skills/memory-setup/reference.md).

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

## Repo Conventions

- Skill directories: `skills/<skill-name>/` (flat — no category subdirs);
  skill file always `SKILL.md` (uppercase); supporting scripts in the same
  directory
- Plugin hook scripts: `hooks/` at the repo root (not inside
  `.claude-plugin/`)
- Categories in `marketplace.json` only: `dev`, `ops`, `review`,
  `onboarding`, `persona`, `memory`
- The evolve suite's plan, doctrine, and roadmap live in
  `docs/evolve-plan.md` — record every evolve change in its change log
