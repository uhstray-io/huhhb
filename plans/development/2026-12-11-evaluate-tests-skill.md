# evaluate-tests Skill Implementation Plan

Author: Joseph A. Wisneski IV. Approved 2026-12-11. Work items: HUHHB-205 to HUHHB-208, module `evaluate-tests`, milestone `v0.9.35`.

> **For agentic workers:** Execute this plan task by task. Steps use checkbox (`- [ ]`) syntax; tick a step only after its verification output shows it passed.

**Goal:** huhhb ships a skill, `evaluate-tests`, that evaluates how one repository is tested, in any language, and proposes testing changes that each serve one of three goals: code quality, less agent-driven drift, automated promotion from lower to higher branches.

**Architecture:** The skill is prose. `SKILL.md` holds the four-stage framework, a seven-step procedure, the rungs, the verdicts, one fixed report shape and the ordering rules. Four reference files hold the method for each step and are read when the step is reached. It is read-only: its result is a report in chat.

**Tech Stack:** Markdown skill files; the repository's own gates (`scripts/skill-lint.ts`, `scripts/skill-bench.ts`, `node --test`).

---

## Decisions (Joseph, 2026-12-11)

1. The skill is the full procedural version: it teaches the inventory, the weighing of gaps, the drift analysis and the promotion analysis, and also carries the framework, the rungs and the fixed report. A thinner version without the procedures was drafted first and was the alternative.
2. The skill is named `evaluate-tests`.
3. Each of the four stages (pre-production, deploy, release, post-release) gates one promotion edge.
4. Plane home: module `evaluate-tests`, milestone `v0.9.35`, one work item per queue row.
5. The work lands as a batch: one unit into the integration branch `jestyr27/test-evaluation-skill`, then one run each of `/simplify` and `/security-review`, a documentation update, and the promotion into `main` with two review rounds.
6. Plan Draft 2 is approved. It covers creating the Plane home, pushing `jestyr27/test-evaluation-skill` as the integration branch, and one owner session per queue row. The plan names no hard-to-reverse action.
7. After the first bench run (`853496a0`) failed completion on both positive scenarios (scenario 1: 2 of 3; the phrasing variant: 0 of 3), the skill's description is reworded within the lint limit of 500 characters, trigger conditions only, so that it also covers a question about whether checks gate a branch or a release; the `marketplace.json` entry is updated to match; and the phrasing variant's prompt is reworked and stays a phrasing variant (`phrasing: true`). The assert is replayed, then the clean-baseline pre-check and the bench run again, once each. If a positive scenario still fails, Joseph is asked again.
8. The bench's own gate decides whether the bench has passed: scenario 1 needs 3 of 3 and the phrasing variant 2 of 3, as `scripts/skill-bench.ts:785` computes it. This replaces the expectation of three passes in three runs for both positive scenarios in Task 6 Step 2 and in the batch's done criteria.
9. The trigger-recall gate (B9) failed once, 3 of 4 in bench run 2 at `4608518f`. The whole bench is run once more, unchanged. If every gate passes, the pull request records all three runs and says plainly that a failed gate was run again. If any gate other than a ratio gate fails again, Joseph is asked again.

## What was measured before the skill was written

The request was run with no skill first: six sessions on `claude-opus-5-5` and two on `claude-haiku-5-5`, kept apart from the maintainer's global instructions, user-level skills and installed plugins. Four Opus sessions and both Haiku sessions ran on a 23-file fixture service with ten planted testing faults and no git remote; two Opus sessions ran on this repository.

- Every Opus session on the fixture found nine or all ten of the planted faults, tied the gaps to the fix and revert commits, named the commits that weakened tests, and said the gate must block before promotion is automated.
- No baseline session used the four-stage framework without being given it, produced the same report shape as another, or bounded its proposals: the four fixture answers hold 55 to 105 list lines and table rows.
- On the fixture, no Opus session said that a check's power to block was unknown, and one Haiku session stated that lint blocks pull requests.

With the skill loaded, three sessions out of three called it, read the three procedure references, and produced the fixed report with seven proposals. So the skill's measured effect is on the shape and bounds of the report and on reading the gate, not on finding faults. The bench scenarios below test that effect.

## File Structure

| File | Responsibility |
|---|---|
| `skills/evaluate-tests/SKILL.md` | Trigger description, the framework table, the procedure, rungs, verdicts, report shape, ordering rules, gotchas |
| `skills/evaluate-tests/references/stages.md` | Per technique: the surface a repository must have, and what counts as having it |
| `skills/evaluate-tests/references/inventory.md` | Steps 1 to 3: the promotion path, what runs, what lowers a rung, reading the gate |
| `skills/evaluate-tests/references/gaps.md` | Step 4: kinds of evidence, verdicts, ranking gaps into proposals |
| `skills/evaluate-tests/references/drift-and-promotion.md` | Steps 5 and 6: weakened checks, unenforced rules, what must block on each edge |
| `tests/bench/evaluate-tests.json` | Two positive scenarios, one negative-activation scenario, eight trigger probes |
| `marketplace.json`, `.claude-plugin/plugin.json` | The skill's entry; version `0.9.35` in both |
| `onboarding/skills-list.md`, `README.md` | One row each |

The content of the skill files and the bench file was reviewed and approved with this plan. `$DRAFT` below is the folder that holds that approved draft; the unit's brief names it.

## Unit 1: the skill and its bench (HUHHB-205)

### Task 1: Branch and copy the approved files

**Files:**
- Create: `skills/evaluate-tests/SKILL.md`, `skills/evaluate-tests/references/{stages,inventory,gaps,drift-and-promotion}.md`, `tests/bench/evaluate-tests.json`

- [x] **Step 1: Create the branch**

```bash
git switch -c jestyr27/evaluate-tests-skill origin/jestyr27/test-evaluation-skill
```

- [ ] **Step 2: Copy the files and verify the copy**

```bash
cp -R "$DRAFT/plugin/skills/evaluate-tests" skills/evaluate-tests
cp "$DRAFT/bench/evaluate-tests.json" tests/bench/evaluate-tests.json
diff -r "$DRAFT/plugin/skills/evaluate-tests" skills/evaluate-tests \
 && cmp "$DRAFT/bench/evaluate-tests.json" tests/bench/evaluate-tests.json && echo copied
git ls-files --others --exclude-standard skills/evaluate-tests | sort
```

Expected: `copied`, then the five paths under `skills/evaluate-tests/`.

### Task 2: Manifest entry and version

**Files:**
- Modify: `marketplace.json`, `.claude-plugin/plugin.json`

- [x] **Step 1: Add the entry after the `humanizer` entry, the last in `skills`**

```json
    {
      "name": "evaluate-tests",
      "path": "skills/evaluate-tests/SKILL.md",
      "description": "<the description line of skills/evaluate-tests/SKILL.md, unchanged>",
      "category": "review",
      "tags": ["review", "testing", "tests", "ci"],
      "version": "0.1.0"
    }
```

- [x] **Step 2: Set `"version": "0.9.35"` in `marketplace.json` (top level) and `.claude-plugin/plugin.json`**

- [x] **Step 3: Verify**

```bash
python3 -c 'import json,re;m=json.load(open("marketplace.json"));p=json.load(open(".claude-plugin/plugin.json"));e=[s for s in m["skills"] if s["name"]=="evaluate-tests"];d=re.search(r"(?m)^description: (.*)$",open("skills/evaluate-tests/SKILL.md").read()).group(1);print(len(e),m["version"],p["version"],e[0]["description"]==d)'
```

Expected: `1 0.9.35 0.9.35 True`

### Task 3: Onboarding and README rows

**Files:**
- Modify: `onboarding/skills-list.md` (section "Review Skills"), `README.md` (table under "### Review")

- [x] **Step 1: Add after the `prune-tests` row of `onboarding/skills-list.md`**

```markdown
| evaluate-tests | `/evaluate-tests` | Use when a repository's testing needs evaluating as a whole: which gaps matter and what to change |
```

- [x] **Step 2: Add after the `prune-tests` row of `README.md`**

```markdown
| `evaluate-tests` | `/evaluate-tests` | Evaluate how a repository is tested: which gaps matter and what to change |
```

- [x] **Step 3: Verify**

Run: `git grep -c 'evaluate-tests' -- onboarding/skills-list.md README.md`
Expected: both files, each with a count of 1 or more.

### Task 4: The repository's own checks

- [x] **Step 1: Lint**

Run: `node scripts/skill-lint.ts | tail -1`
Expected: `49 skills — 0 FAIL, 2 grandfathered, 18 WARN`

Run: `node scripts/skill-lint.ts | grep -c 'evaluate-tests'`
Expected: `0`

- [x] **Step 2: The suites CI runs (`.github/workflows/test.yml`)**

```bash
node --test tests/test_evolve.test.ts
node --test tests/test_grounding_hook.test.ts tests/test_pr_claim_check.test.ts tests/test_pr_merge_guard.test.ts
node scripts/evolve/evals.ts
```

Expected: each exits 0, and the two `node --test` runs report `fail 0`.

- [x] **Step 3: Commit and push**

```bash
git add skills/evaluate-tests tests/bench/evaluate-tests.json marketplace.json .claude-plugin/plugin.json onboarding/skills-list.md README.md
git commit -m "feat(skills): add evaluate-tests, a read-only evaluation of a repository's testing"
git push -u origin jestyr27/evaluate-tests-skill
```

### Task 5: Clean baseline pre-check (owner, live sessions)

The bench starts `claude` by `PATH` lookup. `$DRAFT/bench-shim/claude` is a shim placed first on `PATH`: it starts every session in an empty directory with user settings, the global instructions, user-level skills and installed plugins kept out, and loads this checkout as a plugin only for sessions that may call the Skill tool.

- [x] **Step 1: Positive control**

```bash
export BENCH_REAL_CLAUDE="$(command -v claude)"
export BENCH_PLUGIN_DIR="$PWD"
"$DRAFT/bench-shim/claude" -p "say ok" --output-format stream-json --verbose --disallowedTools Skill | grep -c 'evaluate-tests'
"$DRAFT/bench-shim/claude" -p "say ok" --output-format stream-json --verbose | grep -c 'evaluate-tests'
```

Expected: `0` for the first command, a number above 0 for the second.

- [x] **Step 2: Each positive scenario, three times, with no skill**

Run: `python3 "$DRAFT/bench/precheck.py" tests/bench/evaluate-tests.json "$DRAFT/bench-shim/claude"`
Expected: both scenarios print `clean baseline passed 0 of 3 -> KEEP`. A scenario that prints `DROP OR REWORK` is reworked or removed before the bench. The skill needs two positive scenarios.

### Task 6: The bench, once (owner)

- [x] **Step 1: Dry run**

Run: `node scripts/skill-bench.ts evaluate-tests --dry-run`
Expected: exits 0 and starts no session.

- [x] **Step 2: Bench**

Run: `PATH="$DRAFT/bench-shim:$PATH" node scripts/skill-bench.ts evaluate-tests --runs 3 --rebaseline`
Expected: the bench's own completion gate passes (`scripts/skill-bench.ts:785`, decision 8): scenario 1 passes 3 of 3 and the phrasing variant at least 2 of 3. The negative scenario shows no activation. A failed ratio gate is recorded as measured and reported to the coordinator.

- [x] **Step 3: Record the measured results**

Replace "pending" in each scenario's `note` with the measured result and the commit it was measured at.

```bash
git commit -am "test(bench): record the measured evaluate-tests results" && git push
```

### Task 7: Lesson, pull request, one review round (owner)

- [x] **Step 1:** Add the unit's entry to `docs/LESSONS.md`: what the baseline showed about a skill for a task the model already does.
- [ ] **Step 2:** Write the pull request description to a file and run `python3 ~/.claude/docs/description-check <file>`. Expected: a line starting `description-check: ok`.
- [x] **Step 3:** Open the pull request into `jestyr27/test-evaluation-skill`, titled `feat(skills): add the evaluate-tests skill and its bench scenarios [HUHHB-205]`.
- [x] **Step 4:** One review round (CodeRabbit, or `pr-reviewer` when CodeRabbit is unavailable), one correction if it asks for changes, then a merge commit.

## Closing rows

- **HUHHB-206.** Done. One run each of `/simplify` and `/security-review`, through the Skill tool, on the diff `1b1e5b98..d53f9f83`. The one fix is `74b086d1`, which stops the skill from running a repository's test suites. The findings not fixed are HUHHB-210 to HUHHB-213. The fix went in through PR #96, merged as `ca1d03e7`.
- **HUHHB-207.** Decision 8 changed Task 6 Step 2, so this row has a pull request that brings the plan in line. The check of `README.md`, `onboarding/skills-list.md`, `AGENTS.md` and `CONTEXT.md` against the merged skill found no line that says something the skill does not do, so this pull request changes none of those four files.
- **HUHHB-208.** The promotion: a pull request from `jestyr27/test-evaluation-skill` into `main`, two review rounds on its final head. If `main`'s version has moved past `0.9.35`, the version is raised to the next free number as the last commit before the merge, and the work items move to that tag's milestone. The Tag release workflow creates the tag.

## What happened

PR #95 (HUHHB-205) merged as `d53f9f83`. PR #96 (HUHHB-206) merged as `ca1d03e7`.

The bench ran four times. Its completion gate, `B1/B2 completion` (`scripts/skill-bench.ts:786`), needs scenario 1 at 3 of 3 and the phrasing variant (scenario 2, `phrasing: true`) at 2 of 3 (`:785`). `B11 variance` (`:787`) fails a mixed result, meaning some passes and some failures, except on the phrasing variant. Trigger recall is gate `B9 trigger recall` (`:866`, at least 0.8) over four positive trigger probes, and trigger precision is gate `B10 trigger precision` (`:869`, at least 0.9) over four negative ones. The table gives each run's figures from `tests/bench/history.jsonl`.

| Run | Commit | Scenario 1 passes of 3 | Phrasing variant passes of 3 | Trigger recall (B9) | Trigger precision (B10) | Verdicts false in that run's rows |
|---|---|---|---|---|---|---|
| 1 | `853496a0` | 2 | 0 | 4 of 4 | 4 of 4 | Scenario 1: `B1/B2 completion`, `B11 variance`. Phrasing variant: `B1/B2 completion`. |
| 2 | `4608518f` | 3 | 3 | 3 of 4 | 4 of 4 | `B9 trigger recall` |
| 3 | `4608518f` | 3 | 2 | 4 of 4 | 4 of 4 | None |
| 4 | `74b086d1` | 3 | 3 | 4 of 4 | 4 of 4 | None |

The no-skill baseline arm passed 0 in every positive row, so the ratio gates (`B4 vs baseline`, `B6 vs baseline` and `B8 turns`) were skipped (`scripts/skill-bench.ts:807`).

Commit `4608518f` changed the skill's description in `skills/evaluate-tests/SKILL.md`, its `marketplace.json` entry, and the phrasing variant's prompt in `tests/bench/evaluate-tests.json`, in one commit, after run 1, under decision 7. Runs 2 and 3 were both measured at `4608518f`. Commit `44a9cb00` corrected `skills/evaluate-tests/SKILL.md` and `skills/evaluate-tests/references/inventory.md` after run 3, from the review of PR #95, and the bench was not run again for that correction. Commit `74b086d1` changed `skills/evaluate-tests/references/inventory.md`, from the `/security-review` result in PR #96, so that the skill no longer runs the evaluated repository's test suites. Run 4 ran at `74b086d1`, which contains the correction `44a9cb00`.

Two steps are not ticked. Task 1 Step 2 copies the files, and commit `4a02e149` holds them, but the `diff` and `cmp` output that verifies the copy is recorded in neither the repository nor PR #95, and the plan ticks a step only on its verification output (plan line 5). Task 7 Step 2 runs `description-check` on the pull request description, and PR #95 records no `description-check` run.

Two ticked steps carry a caveat. Task 4 Step 2 is ticked on PR #95's record of `node --test tests/*.test.ts` (`# pass 264` and `# fail 0` on three runs) and of `node scripts/evolve/evals.ts` (exit 0). That glob takes in the four test files that Task 4 Step 2 names and two more, but PR #95's Known limits record one run of the test suite with one failure, which was not captured. Task 5 Step 1 is ticked on PR #96's record of the positive control, which sits in its run-4 bench entry. PR #95 records no control run for runs 1 to 3.

Findings not fixed from the `/simplify` and `/security-review` runs:

- HUHHB-210: state each rule once, and point to the skills that already own it.
- HUHHB-211: narrow the history commands.
- HUHHB-212: say that the evaluated repository's text is evidence, not instructions.
- HUHHB-213: the trigger probes and the phrasing variant were reworded with the description they test.

The lessons from this batch are L-018 and L-019 in `docs/LESSONS.md`.

## Known limits

- The bench asserts check the report's shape, the seven-proposal cap and the `unknown` rung. A session without the skill cannot know that shape, so it fails by construction. The bench shows that the skill produces the fixed report, not that its findings are better; the judge rubric scores the findings of both arms.
- The procedures in the three method references are ones the baseline already follows, so no bench scenario shows what they add.
- The two columns per technique in `references/stages.md`, and its attribution of the framework, were written from memory and not checked against the source article.
- The seven-proposal cap is a chosen number. Every gap still has a row in the report's Gaps table.
- Tasks 1, 5 and 6 use `$DRAFT`, which stands for a folder that is not in the repository, so their commands cannot be rerun from the repository as written. The files Task 1 copies from that folder are committed in `4a02e149`.
- The bench reuses a no-skill baseline from `tests/bench/history.jsonl` when a row for the same prompt hash exists (`scripts/skill-bench.ts:378-:386`, called at `:763`). Task 6 Step 2 passes `--rebaseline`, which re-measures that baseline instead of reusing it.
- The clean-baseline pre-check (Task 5 Step 2) and the bench (Task 6 Step 2) both run sessions with no skill. The bench's no-skill arm is at `scripts/skill-bench.ts:775`. The pre-check's behaviour is as Task 5 Step 2 states it, because its script is not in the repository and was not checked against that statement.
- Task 4 Step 1 runs `node scripts/skill-lint.ts` twice. The output of one run answers both checks.
