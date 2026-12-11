---
name: evaluate-tests
description: Use when a repository's testing needs evaluating as a whole, to find which gaps matter and what to change — "evaluate the tests in this repo", "audit the testing", "what testing is missing here", "is CI protecting main", "is CI a real gate or only advisory", "can promotion or a release run by itself", "agents keep weakening the tests". Not for cutting tests that guard nothing (use prune-tests), writing a test (use test-driven-development) or a failing or flaky test (use systematic-debugging).
---

# evaluate-tests

Evaluate how one repository is tested and propose what to change. **Read-only:** the result is a report in chat. Nothing is written, fixed, filed, deployed or paid for until the user picks proposals.

Every proposal names the goal it serves:

- **quality**: a defect stops before it reaches users.
- **drift**: a change, above all an agent's, cannot move the code away from what was decided or weaken the check that would notice.
- **promotion**: a lower branch moves to a higher one when its checks pass, with no person in the loop.

## The framework: four stages, one promotion edge each

| Stage | Gates this promotion | Techniques |
|---|---|---|
| Pre-production | a change into the integration branch | unit, functional, component, fuzz, property-based, formal verification, static analysis, mutation, coverage, benchmark, contract, lint, acceptance, regression, smoke, usability, UI/UX, penetration, threat modeling, performance |
| Deploy | the built artifact into an environment, before users reach it | integration, tap compare, load, shadowing, config, soak |
| Release | the deployed build to users | canarying, monitoring, traffic shaping, feature flagging, exception tracking |
| Post-release | nothing: its findings become new pre-production checks | teeing, profiling, logs/events, chaos, monitoring, A/B, tracing, dynamic exploration, real user monitoring, auditing, on-call experience |

Read `references/stages.md` when a check does not clearly fit a row, when deciding whether a technique applies here, or when the repository never deploys (a library, a CLI, a plugin).

## Procedure

Work the steps in order. Read each step's reference when you reach the step, not before.

- [ ] **1. Map the promotion path.** Every edge, lowest to highest: change → integration branch → each higher branch or environment → users.
- [ ] **2. Inventory what runs, not what exists.** Find checks by where they are wired, not by test-file naming: it differs per language and misses checks that are not tests. Give each a stage and the highest rung it reaches.
- [ ] **3. Read the gate itself.** The server-side rules decide what blocks. When they cannot be read, the rung is `unknown`. Never infer `blocks` from a workflow file.
  Steps 1 to 3: `references/inventory.md`.
- [ ] **4. Find gaps from evidence** and give each a verdict. A technique missing from a stage is not a gap by itself. `references/gaps.md`.
- [ ] **5. Analyse drift:** which checks were weakened, which written rules nothing enforces, who can change the gate. `references/drift-and-promotion.md`, part 1.
- [ ] **6. Analyse each promotion edge:** what must block before it can run by itself. Same file, part 2.
- [ ] **7. Write the report** in the shape below, then stop.

A request about one goal only still runs steps 1 to 3: every answer rests on what blocks.

### Rungs: how far a check reaches

| Rung | Meaning |
|---|---|
| `blocks` | A failure stops the promotion, and the author of a change cannot switch that off inside the same change |
| `advisory` | Runs by itself but cannot stop it: not required, `continue-on-error`, `\|\| true`, runs after the merge |
| `local` | Runs only when someone remembers or set it up: a git or agent hook, a task-runner target, a README line |
| `never` | In the tree; nothing runs it |
| `unknown` | The rule that would make it block could not be read |

### Verdicts: whether a gap matters

- `significant`: the repository has the surface, **and** evidence shows it would have mattered: an escaped failure in history, a written rule no check enforces that history shows broken, a weakened check, or outside consumers and no check.
- `minor`: the surface exists, no evidence yet.
- `not applicable`: the surface does not exist. All of these share one line.

## Report shape

Keep these headings and columns, so evaluations compare.

```markdown
## Test evaluation: <repo> @ <short sha>
**Bottom line:** <two sentences>

### Promotion path
| Edge | Trigger today | Blocks | Advisory or lower | Automatable now |

### Checks
| Check | Stage | Wired in | Rung |

### Gaps
| # | Gap | Stage | Verdict | Evidence | Goal |
Not applicable: <techniques, each with the surface that is missing>

### Proposals
<at most 7, numbered in the order to do them>

### Not verified
<what could not be read or run, and the command that would settle it>

### Decisions for the owner
<what only a person can settle>
```

A proposal is one entry: the check, the edge it gates, the rung it must reach, a first step that uses tools the repository already has, the fault to seed, the goal.

## Ordering rules

- **Gate before tests.** A check that should gate an edge and is `advisory` or lower is raised to `blocks` before any new test is proposed.
- **Protect the gate from the author.** Tests, their expected outputs and the CI configuration need an approver other than the change's author.
- **Do not automate an edge with an open gate.** `Automatable now` is `no` while a `significant` gap sits on that edge or a lower one. Name the gaps to close first.
- **A check that never failed is unproven.** The seeded fault shows the check fails when it should.
- **Seven proposals at most.** The rest stay as rows in *Gaps*.

## After the report

The user picks. Per picked proposal: a work item through `plane-work-tracking` where the repository has a Plane project, then `writing-plans`. Tests are written under `test-driven-development`. A decision about what the gate is goes to `repo-memory`.

## Gotchas

- A workflow's branch filter decides which edge it guards. One limited to pull requests into the integration branch guards no higher edge.
- A hook on the author's machine is skipped by a merge in the web UI. Its rung is `local`.
- Changing a ruleset, a required check or an approval rule is a permission change: it goes under *Decisions for the owner*, never in a proposal's first step.
- One repository per run, on request. Keep no report file unless asked.
