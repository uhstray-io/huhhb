# Gaps: evidence and verdicts

Method for step 4. A gap is raised by evidence. The absence of a technique never raises one.

## Evidence, strongest first, and where to find it

1. **An escaped failure.** Something broke after it passed every check.
   - History: `git log --format='%h %ad %s' --date=short -i --grep='fix' --grep='revert' --grep='hotfix' -200`
   - Ledgers: a mistakes or incident file, postmortems, the "Fixed" entries of a changelog, issues labelled as bugs.
   - For each: what broke, in which path, and the cheapest check at the earliest stage that would have stopped it.
   - Group by cause. Two fixes to environment configuration are one gap with two pieces of evidence.
2. **A written rule that nothing enforces.** List every rule in the contributor and agent instruction files. Beside each, the check that enforces it and that check's rung, or "none". A rule with "none" that history shows broken is `significant`.
3. **A weakened check.** A skipped test, a loosened assertion, expected output regenerated in the same change as the code, a gate made non-blocking. How to find them: `references/drift-and-promotion.md`, part 1.
4. **A surface with outside consumers and no check.** A published API or its specification, a schema, a command-line interface, a file format, a package others install, configuration that differs per environment, database migrations.

## The test for evidence

Name the commit or the record. Say how the proposed check fails on it. If that cannot be said, it is not evidence for this gap.

## Verdicts

| Verdict | When |
|---|---|
| `significant` | The surface exists, and one or more of the four kinds of evidence applies |
| `minor` | The surface exists, and nothing has gone wrong there yet |
| `not applicable` | The surface does not exist (`references/stages.md` names the surface per technique) |

Place each gap at the earliest stage where a check could have caught its evidence. A configuration file that broke production is a pre-production gap (load and validate every environment's file before merge), even though the framework lists config tests under deploy.

## What is not a gap

- A coverage percentage by itself. Coverage says what ran, not what was checked.
- A technique from the framework whose surface is missing.
- More tests behind a gate that cannot block. Raise the rung first: that is the gap.
- Tests for code with no history of change or failure. `minor` at most.

## Tests that guard nothing

While sampling, a test may turn out to assert nothing: it checks the value of its own stub, or its expected value comes from the code under test. Record it in *Gaps* as a weakened check with its file and line. Cutting such tests is the `prune-tests` skill's work, after the report.

## From gaps to proposals

Rank in this order, and stop at seven:

1. Raising a rung: an existing check that cannot block.
2. Protecting the gate from the author of a change.
3. A new check with evidence behind it, cheapest first among those that prevent the most recorded failures.
4. A check a promotion edge still lacks.
5. Automating an edge, only when nothing above is open on it.

For the fault to seed, prefer the real one: replay the commit that escaped, and the new check must fail on it.
