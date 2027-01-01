# Evolve maintenance

The [runtime guide](../packages/evolve/references/runtime.md) ships with
the package. The [suite manifest](../packages/evolve-suite/manifest) lists
all six packages. Update the affected manifests and regenerate the catalog
after changing a script, hook, skill or reference.

Run `node --test tests/test_evolve.test.ts` with Node 22.18+ for offline
checks. Cases requiring the optional Honcho SDK skip when it is absent.
Use a disposable profile for integration testing.

## Change log

- **2027-01-01** — Clarified the six Evolve package descriptions for the generated skill directory. The runtime and hooks are unchanged.

- **2026-12-15** — Moved the runtime, hooks and guides into the Evolve package. Inventory now reads package folders or project skills. Replaced the old promotion report with an on-demand usage summary. Removed the marketplace benchmark runner and its release gates.

Earlier entries describe the implementation at the time of each change.
Consult Git history for retired paths and commands.

- **2026-12-15** — Updated v2 Evolve guidance for host-specific overlays, optional evaluation and human-controlled package review. Aligned memory routing with the active stores.
- **2026-12-15** — Bundled the hub authoring reference with Evolve so review and distillation work independently of Superpowers.

- **2026-12-15** — Removed retired package examples from the upstream guidance in `evolve-skills`.

- **2026-12-15** — Added a project-local Evolve runtime and six package manifests for the Bash hub. The five companion skills depend on the base package. The existing plugin root still works for v1 installations.

- **2026-08-08** — E5 shipped: `--battle` pairwise judging (ADR-0005). Absolute
  1–5 scores answer "did this run get worse", never "is this version better
  than the one it replaces"; battle answers the second. Every bench run now
  banks its response under `tests/bench/outputs/` keyed by (prompt hash, skill
  content hash), and history rows carry `skill_hash` — the join from a champion
  *version* to its banked *content*. `--battle` re-judges banked pairs only: it
  spends judge calls, runs no scenarios, and **never generates the champion
  side**, because the installed plugin is the challenger and a champion
  synthesised from it would be a self-vs-self battle wearing the costume of a
  verdict. Each pair is judged twice with positions swapped and must agree
  after un-swapping; both cited quotes are verified as real substrings of the
  side they cite, and anything unquotable or unparseable records TIE with the
  reason kept. Gate is non-regression (wins ≥ losses, all-ties passes);
  superiority (≥5 decided, ≥70% wins) is reported and never gated. An empty
  battle exits **NO VERDICT**, not PASS — a gate with no evidence must not
  certify. Per-pair detail lands in `tests/bench/battles.jsonl`, only the tally
  in `history.jsonl`, so `skill-trends.ts` stays the single reader.

- **2026-07-14** — R3 shipped: champion/challenger benching. The champion is
  the latest fully-passing history row from a different version of the same
  skill+scenario; a challenger must hold its pass rate and stay within 1.1x
  of its tokens or the bench gates FAIL ("no victory, no replacement").
  First-ever lineages print INCUBATING and set the bar instead of being
  gated by one. History rows record champion_version for attribution.
  (Recovered post-#26: originally stranded on feat/evolve-r8-device.)

- **2026-07-12** — Replay hardening (review finding on the re-land PR): the
  cursor now checkpoints after every delivered session — advancing to the
  highest contiguous line whose session is delivered-or-quarantined — so a
  mid-batch delivery failure never resends earlier sessions on retry.
  All-quarantined batches still advance the cursor (view decision, not a
  retry queue). Failure-path test proves exactly-once delivery across a
  fail-and-retry cycle.

- **2026-07-09** — First live writes to the team instance (R8): smoke found a
  real contract violation — Honcho constrains peer/session ids to
  ^[a-zA-Z0-9_-]+$, so the id scheme moved from `:` to `__`
  (`agent__claude-code`; legacy `:` input auto-normalized via to_peer_id).
  Journal replay hydrated `uhstray`: 220 observations across 163 sessions
  delivered, 21 GR2-quarantined held, re-run idempotent (0). Storage verified
  by round-trip read; **deriver is not consuming** (queue stuck at 222
  pending / 0 completed — server-side, the org-hosted Honcho instance's deriver worker or its Gemini
  config). First real /evolve-distill pass: 16 healthy skill-usage classes
  (correctly no create), one friction class (superpowers:executing-plans, 2
  sessions → future review patch), and one genuine gap distilled —
  coderabbit-review-triage overlay proposal staged in pending/ with bundled
  eval (2-session evidence). status now prints deriver queue counts.

- **2026-07-09** — Interactive onboarding: `honcho_client.ts init` run bare on
  a terminal now prompts for endpoint + workspace + API key (key entry hidden
  via masked readline; positional piped read on non-TTY for automation/tests),
  writes the 0600 config, and runs a /health check. Keeps the secret off the
  agent transcript — the evolve skill directs users to run `init` rather than
  paste a key into chat. 3 onboarding tests (88 total). Version 0.5.8.

- **2026-07-09** — R8 device-level begun against the self-hosted instance:
  SDK installed (--no-save; node_modules gitignored), the two SDK-gated
  flusher tests ran for the first time (pass), and `flush.ts
  --replay-journal` shipped — the cutover bootstrap that delivers the
  pre-existing local journal to a new Honcho once (GR2-screened,
  cursor-idempotent, evidence invariant intact). Live smoke is blocked on
  infra, not code: Cloudflare challenges API clients on the org-hosted Honcho instance
  (403 before Honcho is reached — /health proves the service healthy via
  Caddy-direct) and the phase-4 team JWT is not yet minted. R10 added:
  Hindsight as a complementary analytical layer (who-layer/what-layer split,
  journal fan-out, adoption trigger + costs) — future work, no switch.

- **2026-07-07** — Roadmap batch shipped (R1, R2, R4, R5, R6, R7): derive-stage
  filters + delta-only derivation in the review/distill prose; four-axis merge
  policy with degrade-to-add; evidence-cited verification (triage verdicts cite
  journal lines; the bench judge must quote the response, score parsed from the
  final line); injection skepticism preamble in both modes; overlay lifecycle
  as a declared transition table (validated/active earned via record, set-status
  demotes or re-promotes deprecated only); optional hypothesis
  {variable, expected_delta} on proposals, shape-validated. Test CI workflow
  added (lint + units + scenarios on every PR). 84 tests. Version 0.5.7.
  Open: R3 (champion/challenger — needs bench spend), R8 (needs a Honcho
  instance decision), R9 (headless cadence needs authed claude -p).

- **2026-07-07** — Follow-up cleanup: onboarding evolve setup examples now
  use the Node-native `honcho_client.ts` command, grounding references the
  unified `AGENTS.md` file, and stale Python comments were removed. Version
  0.5.6.

- **2026-07-07** — Field test of installed 0.5.4 (all layers green: 79 units,
  80/80 scenario assertions, state round-trip across the migration verified —
  0 re-captures from 422 transcripts). Wild-caught: the skill graph minted
  phantom plugin sources from content-hash version dirs and counted per-tool
  packaging mirrors (.cursor/, .claude-plugin/, .claude/) as installations —
  inventory read 225 skills/114 pairs of mostly noise. Fixed (hash dirs
  collapse to owner; mirrors excluded, judged relative to the plugins root);
  real inventory now 180 skills/44 pairs, remaining same-name dups are
  genuine cross-plugin collisions. Version 0.5.5.

- **2026-07-07** — TypeScript migration completed and verified: 12 modules
  ported (78/78 unit tests, 80/80 offline scenario assertions, lint parity
  byte-for-byte); Python removed. Honcho-mode call surface aligned to the
  documented TS SDK (promise-returning peer/session, addMessages,
  searchQuery, reasoningLevel; live validation stays with `smoke`, C-17).
  Wild-caught during port verification: backfill spawned the flusher one
  directory too high (s25 caught it). Review hardening: spool filenames
  sanitize session_id (traversal-proof, regression-tested); the headless
  allowlist tightened to script-name-anchored rules (path-spelling
  agnostic, so $EVOLVE invocations still match). Version 0.5.4.

- **2026-07-06** — Consolidated seven docs into this plan; external repo
  references removed. Suite migrated Python → TypeScript (Node ≥22.18,
  zero-build, stdlib-only; DuckDB query layer replaced with plain
  aggregation). Roadmap R1–R8 added from the external systems review.
  Review-pass fixes: GR4 extended to `eval.assert`/`eval.prompt` (Critical),
  distinct-session evidence bar, plugin-tier identity in the skill graph,
  backfill flush honesty.
- **2026-07-06** — G2 gate shipped (`g2.ts report`); first field run: 6
  improve, 0 promote. Backfill dogfood: 209 observations / 149 sessions, 6
  quarantined; compaction-summary capture bug found and fixed (S07 probe 3).
- **2026-07-05** — Anti-poisoning guardrails GR1–GR5; scenario catalog to
  S27; `/evolve-distill`, `/evolve-map`, retrospective backfill shipped.
- **2026-07-04 and earlier** — Suite built: capture→derive→inject→adapt→
  promote loop, three modes, quality gates G0/G1, 6-skill command surface.
