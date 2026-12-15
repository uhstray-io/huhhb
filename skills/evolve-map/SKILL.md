---
name: evolve-map
description: Use when mapping skills across project, user and plugin locations, finding overlaps, gaps, duplicate skills or opportunities to promote a personal skill. Triggers include "map the skills", "how do my skills relate", "which skills overlap", "what skill gaps exist", "recommend skill improvements" and "promote this skill to the repo".
---

# evolve-map — the skill ecosystem, understood and related

From the project root, use Node 22.18+ for the bundled runtime. For Codex,
set `EVOLVE_OVERLAY_DIR` and `EVOLVE_USER_SKILLS` to `$HOME/.agents/skills`
for these commands. For Claude Code the default is `$HOME/.claude/skills`.
Respect explicit directory overrides. Keep personal overlays outside the project.

`/evolve-skills` judges skills one at a time (is *this* one healthy?).
`/evolve-map` sees them **together**: what exists across every tier, how they
relate, where they overlap or collide, and where the real gaps are — so skills
get used more effectively, more interoperably, and so a genuinely new skill is
built only when nothing already covers the approach.

Paths: `EVOLVE=${CLAUDE_PLUGIN_ROOT:-.huhhb/packages/evolve}/scripts/evolve`. The persisted map lives at
`<state dir>/skill-map.md` (resolve the state dir with `honcho_client.ts
status`). Two layers, as everywhere in evolve: `skill_graph.ts` does the
deterministic part (discover, parse, dedup, structural overlap); **you draw
the semantic relationships** — the tool only says where to look.

## Tiers (the delineation)

| Tier | Where | Ownership | Change path |
|---|---|---|---|
| **repo** | `.agents/skills/` or `.claude/skills/` in a project, `skills/` in the hub | project files | follow repository contribution rules |
| **user** | `$EVOLVE_USER_SKILLS/*` (incl. `*-local` overlays) | this machine only | overlay patch / direct edit |
| **plugin** | `~/.claude/plugins/**/skills/*` | upstream-owned | **read-only** — fixes go upstream |

## Procedure

**1. Inventory.** Build the catalog across all tiers:

```bash
node $EVOLVE/skill_graph.ts inventory          # human view, grouped by tier
node $EVOLVE/skill_graph.ts inventory --json   # for analysis
node $EVOLVE/skill_graph.ts overlaps            # structural near-duplicate pairs
```

`overlaps` flags same-name and high-similarity pairs; `cross_tier` pairs (a
user or plugin skill shadowing a repo one) are the sharpest signal. This is the
starting point, not the verdict — read the flagged skills before judging.

**2. Draw the relationship graph.** For the skills that matter to the user's
work (don't graph all 150+ plugin skills — focus on repo + user + the plugin
skills actually in play), classify each meaningful edge:

- **overlaps** — two skills do substantially the same thing → merge or
  deprecate one (never two skills for one intent; it splits trigger surface).
- **complements** — used together for one goal → note the pairing so they're
  invoked as a set.
- **composes-with** — one is a step the other orchestrates → make the handoff
  explicit in their descriptions.
- **supersedes** — one is the better version of another → deprecate the old.
- **gap** — a class of task no skill covers well → a genuine `create`
  candidate (see step 4).

Persist this to `<state dir>/skill-map.md`: a tier-sectioned node list plus the
edges, each edge one line with its type and the recommended action. Supersede
the file, don't append — it's the current model, kept current.

**3. Recommend improvements (augment before create).** For each skill worth
improving, name the concrete change and route it by tier:
- **repo** skill → propose a source patch following the hub contribution rules.
- **user** skill / overlay → `overlay.ts patch` (via `/evolve-review`).
- **plugin** skill → an **upstream** issue/PR; never a local divergence.
Recommendations without a specific, evidence-backed change are noise — skip them.

**4. Duplicate-proof creation.** Before ever proposing a new skill, check
`overlaps` and the inventory: **if a skill already covers the intent, augment
it (step 3), don't create.** Only a true `gap` — a class of approach nothing
covers — earns a new skill, and that goes through **`/evolve-distill`** (≥2
sessions or explicit ask, bundled eval, human approval). `/evolve-map` finds
the gap; `/evolve-distill` fills it under the gates.

**5. Promote user → repo.** When a user skill has proven broadly useful and
belongs to the team, stage a promotion (a user or the agent may initiate it).
Evolve proposals include a body, rationale and example evaluation. This
requirement belongs to the proposal tool. Hub installation checks are separate.

```bash
echo '{"kind":"repo-promotion","name":"<skill>","summary":"promote <skill> to repo",
       "signal":"proven useful across N sessions","rationale":"why the team needs it",
       "description":"Use when …","content":"<full SKILL.md body>",
       "eval":{"id":"smoke","prompt":"…","assert":"…"}}' \
  | node $EVOLVE/overlay.ts propose
```

`propose` runs the GR4 poisoning scan on the promoted `content` before it can
stage (a promoted body is the widest-blast-radius skill write — everyone
installs it). On approval, follow the hub’s `CONTRIBUTING.md` to prepare a package manifest
and regenerate the catalog. Never promote an upstream plugin or automatically
write to the source repository.

## Hard rules

- **Tiers are load-bearing.** Repo = shared; user = local; plugin =
  read-only. Every recommendation states the tier and its change path; a repo
  or plugin skill is never edited on-device.
- **Augment before create; never duplicate.** A new skill is justified only by
  a gap the inventory confirms nothing fills. Overlap → merge/augment.
- **Propose, never write.** Source changes and promotions are staged and
  human-approved; the map itself is the only thing this skill writes directly.
- **The tool points; you judge.** `skill_graph.ts` seeds with structure; the
  relationships and recommendations are your reading of the actual skills.
