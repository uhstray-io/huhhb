---
name: evolve-skills
description: Use when reviewing the skill library against observed usage, corrections, package metadata or overlapping descriptions, including "review the skill library", "skill lifecycle pass", "which skills need work", "audit our skills" and "distill a skill from this". For session-specific learning use evolve-review.
---

# evolve-skills — the library lifecycle pass

From the project root, use Node 22.18+ for the bundled runtime. For Codex,
set `EVOLVE_OVERLAY_DIR` and `EVOLVE_USER_SKILLS` to `$HOME/.agents/skills`
for these commands. For Claude Code the default is `$HOME/.claude/skills`.
Respect explicit directory overrides. Keep personal overlays outside the project.

Review a library only on request. Separate suggestions for personal overlays
from proposed changes to package sources.

Paths: `EVOLVE=.huhhb/packages/evolve/scripts/evolve`; resolve local state with
`node $EVOLVE/honcho_client.ts status` (honors `XDG_DATA_HOME` — never
assume the default). Same two modes as evolve-review: interactive shows diffs
and applies on approval; headless stages everything via `overlay.ts propose`
into `pending/` and applies nothing.

## 1. Inventory — evidence before opinions

In a consumer project, use the installed runtime. In a hub checkout, set
`EVOLVE=packages/evolve/scripts/evolve` and check the catalog with
`bash scripts/hub/catalog.sh | diff -u catalog.txt -`.

```bash
node "$EVOLVE/skill_graph.ts" inventory --json
node "$EVOLVE/overlay.ts" report --json
node "$EVOLVE/usage.ts" report --json
```

Cite observed corrections or overlaps. Missing observations give no evidence
about use by other people. Never flag a package for retirement based on usage.

## 2. Per-skill lifecycle verdict

Use `catalog.txt` in the hub or the project’s `.huhhb/manifest.lock`. Where the evidence supports a conclusion, choose one verdict per skill. Report insufficient evidence separately.

| Verdict | Evidence that earns it | Action |
|---|---|---|
| `healthy` | used without recurring corrections | nothing — most skills, most passes |
| `refine` | recurring corrections after use, incorrect metadata or a confirmed upstream change | patch proposal with the signal quoted; hub skills → source proposal, overlays → `overlay.ts patch` |
| `merge` | overlapping descriptions or the same task class split across skills | judge on four axes (R2): job-to-be-done, deliverable type, hard constraints, tools/workflow — merge only when the same capability remains after removing instance details; **an unsafe merge degrades to keeping both skills separate** (`healthy`, no merge), and low-confidence judgment falls back to the structural overlap score. One general variant absorbs; others → archive proposal |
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

Summarize the evidence for each suggestion. Save approved personal lessons in
the relevant overlay. Ask before sending observations to a configured service.

## Close out

Summarize the review with this tally.

```text
verdicts: healthy=<n> refine=<n> merge=<n> prune=<n> create=<n>
```

Keep installed packages intact. Route hub changes through `CONTRIBUTING.md`.
Preserve third-party files and propose changes upstream. Ask the maintainer
before changing a package, including a dependency or hook.
