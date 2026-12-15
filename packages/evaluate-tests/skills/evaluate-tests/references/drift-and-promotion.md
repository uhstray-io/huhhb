# Drift and promotion

Method for steps 5 and 6.

## Contents

- Part 1: drift
  - Three kinds of drift
  - Find weakened checks
  - Written rules and what enforces them
  - Descriptions that no longer match
  - What holds against an agent
- Part 2: promotion
  - What must block on each edge
  - When an edge is automatable
  - Mechanisms
  - Order

## Part 1: drift

### Three kinds of drift

1. **Code moves away from what was decided**: an architecture rule, a published contract, a specification.
2. **Descriptions move away from the code**: documents, manifests and instruction files that name things which no longer exist or work differently.
3. **The checks get weaker.** An author who is judged by a passing check, and an agent is, can reach green by editing the check. This kind hides the other two.

### Find weakened checks

Scan history for each pattern. Report the pattern with its commits. Do not judge the author.

| Pattern | Where to look |
|---|---|
| A test switched off | `git log -p -S'skip'` over the test paths, and the same for the other markers the language uses (ignore, pending, expected failure, only, disabled) |
| An assertion loosened or deleted | commits that change a test and its source together: an exact value became a bound or a pattern, or an assertion disappeared |
| Expected output regenerated with the code | commits that touch a snapshot, golden or fixture path and the source in one change |
| A gate made non-blocking | `git log -p` over the CI configuration: a continue-on-error or allow-failure marker added, a job removed, a branch filter narrowed |
| A rule silenced | lint or type-check ignore comments and baseline files that only grow |

A test skipped as flaky deserves one more look: if the code under test has no clock, randomness, network or concurrency, the test fails every time, and the skip hides a disagreement a person must settle. That goes under *Decisions for the owner*.

### Written rules and what enforces them

| Rule (file and line) | Enforced by | Rung |
|---|---|---|

Fill one row per rule in the agent instruction files, the contributor guide and the decision records. Instruction text is itself rung `local`: it holds only while the reader follows it. A rule with no check, already broken in history, is a `significant` gap with goal drift.

### Descriptions that no longer match

Ask of each: does any check fail when it goes stale?

- Names in documents (commands, paths, skills, scripts, flags) exist in the tree.
- A manifest and the files it lists agree, in both directions.
- Versions stated in more than one place agree.
- A published specification matches the code that implements it.

History shows whether it matters: commits whose subject is bringing a document back in line with the code.

### What holds against an agent

Propose from this list. Each one is a check the author cannot satisfy by restating the change.

1. **A second approver for the gate.** Tests, expected outputs, specifications and the CI configuration need review by someone other than the author: code owners, or a path rule in the ruleset.
2. **Guards on the change itself**, run in CI: fail a change that adds a skip, adds a non-blocking marker, edits expected outputs together with source, edits or deletes an applied migration, or lowers a ratchet, unless a person has marked it as intended.
3. **One check per written rule**: an import-boundary lint, a contract test against the specification, a manifest-sync check.
4. **An oracle independent of the code**: an acceptance table a person owns, properties that must hold for all inputs, a mutation score on the code a change touches.
5. **Ratchets**: counts that may only move one way (skips, the lint baseline, coverage).
6. **Local equals CI**: the one command the instructions tell an agent to run is exactly what CI runs.

More instruction text is not on the list. It has the rung `local`.

## Part 2: promotion

### What must block on each edge

| Edge | Must be at rung `blocks` before the edge runs by itself |
|---|---|
| A change into the integration branch | Every pre-production check, required on that branch, with the gate protected from the author |
| Into a higher branch or an environment | The same checks, run on this edge too (check the branch filters). The deploy-stage checks against the built artifact: integration with real dependencies, the target environment's configuration loaded, a smoke check after the deploy |
| To users | A health signal that stops or reverts the release. For a package: built once, installed in a clean environment, exercised, then published by CI |
| Post-release | Nothing. Each finding becomes a pre-production check |

### When an edge is automatable

`Automatable now` is `yes` only when all five hold:

1. Every check that should block on the edge is at `blocks`. `unknown` is not `blocks`.
2. No `significant` gap is open on this edge or a lower one.
3. The human step can be stated as conditions a machine reads. "Looked fine for a day" becomes a soak time, an error rate and a passing smoke check. A judgement that cannot be restated keeps its person: propose an approval step on the host in place of a chat message.
4. There is a way back that needs no person: an automatic rollback or revert.
5. What was tested is what ships: the same commit, and the same built artifact, not a rebuild per branch.

Otherwise it is `no`, followed by the numbers of the gaps that close first.

### Mechanisms

Use what the host already has: a promotion pull request opened by CI when the lower branch is green, auto-merge or a merge queue behind required checks, a scheduled promotion, a tag created on merge. Turning any of these on changes a ruleset or a repository setting, so it is listed under *Decisions for the owner*.

### Order

Make the lowest edge block first. Automate the lowest edge first. Never automate a higher edge while a lower one is advisory: it would move unverified changes faster.
