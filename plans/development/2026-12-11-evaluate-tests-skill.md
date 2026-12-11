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

- [ ] **Step 1: Create the branch**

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

- [ ] **Step 1: Add the entry after the `humanizer` entry, the last in `skills`**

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

- [ ] **Step 2: Set `"version": "0.9.35"` in `marketplace.json` (top level) and `.claude-plugin/plugin.json`**

- [ ] **Step 3: Verify**

```bash
python3 -c 'import json,re;m=json.load(open("marketplace.json"));p=json.load(open(".claude-plugin/plugin.json"));e=[s for s in m["skills"] if s["name"]=="evaluate-tests"];d=re.search(r"(?m)^description: (.*)$",open("skills/evaluate-tests/SKILL.md").read()).group(1);print(len(e),m["version"],p["version"],e[0]["description"]==d)'
```

Expected: `1 0.9.35 0.9.35 True`

### Task 3: Onboarding and README rows

**Files:**
- Modify: `onboarding/skills-list.md` (section "Review Skills"), `README.md` (table under "### Review")

- [ ] **Step 1: Add after the `prune-tests` row of `onboarding/skills-list.md`**

```markdown
| evaluate-tests | `/evaluate-tests` | Use when a repository's testing needs evaluating as a whole: which gaps matter and what to change |
```

- [ ] **Step 2: Add after the `prune-tests` row of `README.md`**

```markdown
| `evaluate-tests` | `/evaluate-tests` | Evaluate how a repository is tested: which gaps matter and what to change |
```

- [ ] **Step 3: Verify**

Run: `git grep -c 'evaluate-tests' -- onboarding/skills-list.md README.md`
Expected: both files, each with a count of 1 or more.

### Task 4: The repository's own checks

- [ ] **Step 1: Lint**

Run: `node scripts/skill-lint.ts | tail -1`
Expected: `49 skills — 0 FAIL, 2 grandfathered, 18 WARN`

Run: `node scripts/skill-lint.ts | grep -c 'evaluate-tests'`
Expected: `0`

- [ ] **Step 2: The suites CI runs (`.github/workflows/test.yml`)**

```bash
node --test tests/test_evolve.test.ts
node --test tests/test_grounding_hook.test.ts tests/test_pr_claim_check.test.ts tests/test_pr_merge_guard.test.ts
node scripts/evolve/evals.ts
```

Expected: each exits 0, and the two `node --test` runs report `fail 0`.

- [ ] **Step 3: Commit and push**

```bash
git add skills/evaluate-tests tests/bench/evaluate-tests.json marketplace.json .claude-plugin/plugin.json onboarding/skills-list.md README.md
git commit -m "feat(skills): add evaluate-tests, a read-only evaluation of a repository's testing"
git push -u origin jestyr27/evaluate-tests-skill
```

### Task 5: Clean baseline pre-check (owner, live sessions)

The bench starts `claude` by `PATH` lookup. `$DRAFT/bench-shim/claude` is a shim placed first on `PATH`: it starts every session in an empty directory with user settings, the global instructions, user-level skills and installed plugins kept out, and loads this checkout as a plugin only for sessions that may call the Skill tool.

- [ ] **Step 1: Positive control**

```bash
export BENCH_REAL_CLAUDE="$(command -v claude)"
export BENCH_PLUGIN_DIR="$PWD"
"$DRAFT/bench-shim/claude" -p "say ok" --output-format stream-json --verbose --disallowedTools Skill | grep -c 'evaluate-tests'
"$DRAFT/bench-shim/claude" -p "say ok" --output-format stream-json --verbose | grep -c 'evaluate-tests'
```

Expected: `0` for the first command, a number above 0 for the second.

- [ ] **Step 2: Each positive scenario, three times, with no skill**

Run: `python3 "$DRAFT/bench/precheck.py" tests/bench/evaluate-tests.json "$DRAFT/bench-shim/claude"`
Expected: both scenarios print `clean baseline passed 0 of 3 -> KEEP`. A scenario that prints `DROP OR REWORK` is reworked or removed before the bench. The skill needs two positive scenarios.

### Task 6: The bench, once (owner)

- [ ] **Step 1: Dry run**

Run: `node scripts/skill-bench.ts evaluate-tests --dry-run`
Expected: exits 0 and starts no session.

- [ ] **Step 2: Bench**

Run: `PATH="$DRAFT/bench-shim:$PATH" node scripts/skill-bench.ts evaluate-tests --runs 3 --rebaseline`
Expected: the skill arm passes 3 of 3 on both positive scenarios, and the negative scenario shows no activation. A failed ratio gate is recorded as measured and reported to the coordinator.

- [ ] **Step 3: Record the measured results**

Replace "pending" in each scenario's `note` with the measured result and the commit it was measured at.

```bash
git commit -am "test(bench): record the measured evaluate-tests results" && git push
```

### Task 7: Lesson, pull request, one review round (owner)

- [ ] **Step 1:** Add the unit's entry to `docs/LESSONS.md`: what the baseline showed about a skill for a task the model already does.
- [ ] **Step 2:** Write the pull request description to a file and run `python3 ~/.claude/docs/description-check <file>`. Expected: a line starting `description-check: ok`.
- [ ] **Step 3:** Open the pull request into `jestyr27/test-evaluation-skill`, titled `feat(skills): add the evaluate-tests skill and its bench scenarios [HUHHB-205]`.
- [ ] **Step 4:** One review round (CodeRabbit, or `pr-reviewer` when CodeRabbit is unavailable), one correction if it asks for changes, then a merge commit.

## Closing rows

- **HUHHB-206.** When unit 1 has merged: one run each of `/simplify` and `/security-review`, through the Skill tool, on the diff from `1b1e5b98` to the head of `jestyr27/test-evaluation-skill`. A run that changes nothing and finds nothing has no pull request.
- **HUHHB-207.** A `doc-writer` executor checks `README.md`, `onboarding/skills-list.md`, `AGENTS.md` and `CONTEXT.md` against what merged. If nothing is out of line, the row is done with no pull request.
- **HUHHB-208.** The promotion: a pull request from `jestyr27/test-evaluation-skill` into `main`, two review rounds on its final head. If `main`'s version has moved past `0.9.35`, the version is raised to the next free number as the last commit before the merge, and the work items move to that tag's milestone. The Tag release workflow creates the tag.

## Known limits

- The bench asserts check the report's shape, the seven-proposal cap and the `unknown` rung. A session without the skill cannot know that shape, so it fails by construction. The bench shows that the skill produces the fixed report, not that its findings are better; the judge rubric scores the findings of both arms.
- The procedures in the three method references are ones the baseline already follows, so no bench scenario shows what they add.
- The two columns per technique in `references/stages.md`, and its attribution of the framework, were written from memory and not checked against the source article.
- The seven-proposal cap is a chosen number. Every gap still has a row in the report's Gaps table.
