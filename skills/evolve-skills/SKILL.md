---
name: evolve-skills
description: Use when reviewing the skill library against observed usage, corrections, lint findings or benchmark history, including "review the skill library", "skill lifecycle pass", "which skills need work", "audit our skills" and "distill a skill from this". For session-specific learning use evolve-review.
---

# evolve-skills — the library lifecycle pass

From the project root, use Node 22.18+ for the bundled runtime. For Codex,
set `EVOLVE_OVERLAY_DIR` and `EVOLVE_USER_SKILLS` to `$HOME/.agents/skills`
for these commands. For Claude Code the default is `$HOME/.claude/skills`.
Respect explicit directory overrides. Keep personal overlays outside the project.

Review a library only on request. Separate suggestions for personal overlays
from proposed changes to package sources.

Paths: `EVOLVE=${CLAUDE_PLUGIN_ROOT:-.huhhb/packages/evolve}/scripts/evolve`; resolve local state with
`node $EVOLVE/honcho_client.ts status` (honors `XDG_DATA_HOME` — never
assume the default). Same two modes as evolve-review: interactive shows diffs
and applies on approval; headless stages everything via `overlay.ts propose`
into `pending/` and applies nothing.

## 1. Inventory — evidence before opinions

In a consumer project, run only the bundled Evolve commands. Use the
three checkout-only lint and trends commands below only in the hub source
repository. Report missing history as unavailable evidence. No package may
be flagged for retirement or removed automatically.

```bash
node scripts/skill-lint.ts                  # G0 debt: oversized bodies, weak descriptions
node scripts/skill-trends.ts ledger          # bench history: did versions move the numbers?
node scripts/skill-trends.ts regressions     # skills that got worse
node $EVOLVE/overlay.ts report --json       # overlay confidence / last_used / last_error
node $EVOLVE/g2.ts report                   # G2 field verdicts: promote/improve/demote per skill
```

plus the journal (`journal.jsonl` in the state dir): `[skill-usage]` outcomes
and `[correction]` entries within a skill's blast radius are the field truth
that bench numbers can't see.

## 2. Per-skill lifecycle verdict

Use `catalog.txt` in the hub or the project’s `.huhhb/manifest.lock`. Where the evidence supports a conclusion, choose one verdict per skill. Report insufficient evidence separately.

| Verdict | Evidence that earns it | Action |
|---|---|---|
| `healthy` | used, no correction pressure, bench stable, lint clean | nothing — most skills, most passes |
| `refine` | recurring corrections after use, bench regression, grandfathered lint debt, stale upstream sync | patch proposal with the signal quoted; hub skills → source proposal, overlays → `overlay.ts patch` |
| `merge` | overlapping descriptions (lint S5 near-misses) or the same task class split across skills | judge on four axes (R2): job-to-be-done, deliverable type, hard constraints, tools/workflow — merge only when the same capability remains after removing instance details; **an unsafe merge degrades to keeping both skills separate** (`healthy`, no merge), and low-confidence judgment falls back to the structural overlap score. One general variant absorbs; others → archive proposal |
| `prune` | the user explicitly selects an unpinned personal overlay for review | propose archiving the overlay only |
| `create` | see creation protocol below | scaffold + eval + register |

Verdicts route through the existing machinery: interactive = show the exact
diff, apply on approval; headless = `propose` only. Keep hub package decisions with the maintainer.

## 3. Creation — hand off to /evolve-distill

This pass only *identifies* a `create` candidate (a gap nothing covers). The
operational flow — read the evidence, distill class-level, bundle the eval,
stage the proposal — is **`/evolve-distill`**, and its gates are enforced in
one place (`overlay.ts propose`): ≥2-session evidence (or an explicit ask), a
bundled eval (no eval, no registration), and the GR4 poisoning scan on the
body. Don't restate the bar here — route to `/evolve-distill` so the contract
lives once. Cross-skill relationships and gap-finding are `/evolve-map`.

## 4. Remember — close the loop

After verdicts, write what the pass learned back where the next pass will
see it: per-skill lessons worth keeping → the skill's own memory (overlay
`references/` today; `.memory.md` when phase 2 of the design lands), and
`[skill-usage]`/`[strategic]` observations via `honcho_client.ts observe` so
the field record stays continuous. A verdict without recorded evidence is a
vibe — the next pass must be able to check whether the refine actually
helped (`skill-trends.ts ledger` before/after is the receipt).

## Close out

End every pass with a one-line machine-readable tally, then the human
summary — the bench asserts on it and the next pass diffs against it:

```text
verdicts: healthy=<n> refine=<n> merge=<n> prune=<n> create=<n>
```

## Hard rules

- **Verdicts cite the house standard**, not taste:
  `.huhhb/packages/evolve/references/skill-authoring.md` names which layer proves
  each property — turning "feels bloated" into S6/S12 and "never fires" into a
  bench row.
- Keep installed packages intact. Route source proposals through the hub’s
  `CONTRIBUTING.md`. Behavioral benchmarks are optional. Never infer a
  retirement decision from telemetry, inactivity or benchmark results.
- Propose third-party skill changes upstream. Preserve the published source in the hub.
- Verdicts need evidence you can quote (journal line, bench row, lint code).
  A library pass that "finds" work without receipts is inventing it —
  `healthy` across the board is a legitimate outcome.
- Respect budgets: this pass is read-heavy and LLM-light; it needs zero
  dialectic calls and zero bench runs. Proposing a bench run is fine;
  running one is the user's spend decision.
