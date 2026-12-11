# Inventory: the promotion path, what runs, and the gate

Method for steps 1 to 3. Every command here reads. None writes.

## Contents

- 1. Map the promotion path
- 2. Find what runs
- 3. What lowers a rung
- 4. Read the gate
- 5. A large repository
- 6. Whether a check has ever failed

## 1. Map the promotion path

An edge is one step from a lower branch or environment to a higher one. Find the edges the repository really has:

- **Branches.** `git branch -r`, the default branch, and which branches receive merges: `git log --merges --format='%s' -30`.
- **What people are told.** README, CONTRIBUTING, release notes, agent instruction files. They say who promotes, when, and by what signal ("looked fine for a day").
- **Environments.** Deploy workflows and scripts: their trigger (a push to a branch, a tag, a manual run) and their target.
- **Users.** How a merged change reaches them: a deploy, a published package, a tag, or a client that reads the default branch directly. When users read the default branch, the merge into it is the release edge.

For each edge record the trigger, who performs it, and what is waiting on it: `git rev-list --count <higher>..<lower>`.

## 2. Find what runs

Read these in order. They exist in every language, under different names.

1. **CI configuration**: workflow files and pipeline definitions. Per job: the events that start it, its branch and path filters, its conditions, the commands it runs.
2. **Task runner and manifest scripts**: whatever the README tells a contributor to run, and the file that defines it (a Makefile, a justfile, a scripts block in a package manifest, a tox or nox file, a build tool's tasks).
3. **Hooks**: git hooks and their managers (`git config --get core.hooksPath`, hook directories, a pre-commit configuration), and agent harness hooks (a settings file or plugin manifest that runs a command before a tool call).
4. **Server-side rules**: part 4 below.
5. **Instructions**: a check that a README, a pull request template or an agent instruction file tells someone to run. Its rung is `local`.
6. **Only then, test artifacts.** A directory or file that looks like a test and that nothing in 1 to 5 runs has the rung `never`.

For each check write down: the command, what it covers, its stage, its rung. A review bot and a required human review are checks too.

## 3. What lowers a rung

A check that looks like a gate is often one rung lower. Look for each of these:

| Found | Rung |
|---|---|
| A job or step marked to continue on error or allowed to fail; a command followed by `\|\| true`; a script that prints failures and exits 0 | `advisory` |
| A workflow that starts on a push to the branch, after the merge | `advisory` for that merge |
| A branch filter that leaves out the edge; a path filter that skips the change | does not guard that edge |
| A job whose condition is never true; a job in a file nothing triggers | `never` |
| A runner given an explicit list of test files, so a new file is not run | `never` for the files left out |
| A skip, ignore, pending, expected-failure or only marker; a build tag nothing sets | `never` for that test |
| A check that runs in CI and is not in the required set | `advisory` |
| A hook that needs a setup step, or runs on one machine | `local` |

## 4. Read the gate

Only the host's rules make a check block. On GitHub, read them with:

- `gh ruleset list`, then `gh ruleset view <id>`
- `gh api repos/{owner}/{repo}/rules/branches/{branch}` for the rules in force on one branch
- `gh api repos/{owner}/{repo}/branches/{branch}/protection` for classic protection. A 404 here means no classic protection, not an unprotected branch: a ruleset may still apply.
- `gh api repos/{owner}/{repo}/environments` for environment protection

Use these as written. Add no flag that sends a field or sets a method: that turns a read into a write.

Read off: the required status checks, by name, and whether each name matches a job that exists; required reviews and their count; code-owner review; who may bypass; allowed merge methods. On another host, read the equivalent: protected branches, approval rules, the setting that requires a passing pipeline.

Then compare the gate with what the repository's documents say. A written rule the gate does not enforce is a finding for step 5.

When a rule cannot be read (no remote, no permission, a denied command), every check that depends on it has the rung `unknown`. Put the command that would settle it under *Not verified*.

## 5. A large repository

Read the wiring whole: it is small. Do not read every test.

- Count tests and files per suite; do not open them.
- Open a test file only to settle a verdict, and pick it from where change is: `git log --since='6 months ago' --format= --name-only | sort | uniq -c | sort -rn | head -20`.
- A suite that is wired, blocking and never implicated in an escaped failure needs no reading.

## 6. Whether a check has ever failed

A check that has never failed is unproven. Where the host keeps run history, look: `gh run list --workflow <name> --status failure --limit 5`. No failed run in a long history, on a suite that covers code which changes, is worth one line in *Gaps*.

Run a suite yourself only when it is cheap, local, needs no service and writes no file (no coverage report, cache or generated fixture); otherwise ask the user first. Never run one that deploys, costs money or calls a paid model. Whatever was not run goes under *Not verified*.
