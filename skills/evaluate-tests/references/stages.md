# Stages and techniques

The four stages and their techniques follow Cindy Sridharan's "Testing in Production, the safe way". This file says, for each technique, the surface a repository must have for it to apply, and what counts as having it. A technique whose surface is missing is `not applicable`, never a gap.

## Contents

- Pre-production
- Deploy
- Release
- Post-release
- A repository that never deploys
- Techniques that act on drift

## Pre-production: gates a change into the integration branch

| Technique | Applies when the repository has | Present when |
|---|---|---|
| Unit tests | logic with branches or arithmetic | a suite runs single units with no network or database |
| Functional tests | a feature observable from outside one unit | a test drives a feature through its public entry point |
| Component tests | a service or module with its own boundary | one component is tested whole, its neighbours replaced |
| Fuzz tests | a parser, decoder or any input from outside | generated malformed input runs against it |
| Property-based tests | a rule that holds for all inputs (ordering, round trips, money) | generated inputs check the rule, not single examples |
| Formal verification | a protocol or algorithm where one wrong state is costly | a model or proof is checked by a tool |
| Static analysis | any code | a type checker or analyser runs beyond style rules |
| Mutation tests | a suite whose assertions are trusted | seeded faults are run and the survivors counted |
| Coverage tests | any suite | coverage is measured, and a drop can fail a change |
| Benchmark tests | a hot path with a stated speed or cost | a measured figure is compared with a kept one |
| Contract tests | a consumer outside this repository: an API, a schema, a file format, a CLI | the published contract is checked against the code |
| Lint tests | any code or structured text | a linter runs with the repository's own rules |
| Acceptance tests | a requirement a person signed off | a test states it in that person's terms |
| Regression tests | one or more past defects | each fixed defect has a test that fails without the fix |
| Smoke tests | something that starts or builds | it is started and one real request or command succeeds |
| Usability tests | an interface people use | people are observed using it |
| UI/UX tests | a graphical interface | rendering or interaction is checked by a tool |
| Penetration tests | an attack surface reachable from outside | someone attacks it on purpose, on a schedule |
| Threat modeling | data or access worth protecting | a written model names assets, entry points and mitigations |
| Performance tests | a latency, throughput or size requirement | the requirement is measured before merge |

## Deploy: gates the built artifact into an environment, before users reach it

| Technique | Applies when the repository has | Present when |
|---|---|---|
| Integration tests | a dependency it does not own: a database, a queue, another service | tests run against the real dependency |
| Tap compare | a replacement for a running version | the same requests go to old and new and the answers are compared |
| Load tests | traffic that can exceed one instance | expected peak load is applied before users |
| Shadowing | production traffic and a safe way to copy it | the new version receives copied traffic and its answers are discarded |
| Config tests | configuration that differs per environment | every environment's configuration is loaded and validated before it is used |
| Soak tests | a long-running process | it runs under load long enough to show leaks |

## Release: gates the deployed build to users

| Technique | Applies when the repository has | Present when |
|---|---|---|
| Canarying | more than one instance, or a way to route a share of users | a share gets the new version first, and it is compared with the old |
| Monitoring | a running service | health signals exist, and a bad one stops or reverts the release |
| Traffic shaping | a router or mesh under its control | traffic share per version can be set |
| Feature flagging | behaviour that can ship switched off | a flag separates deploy from release |
| Exception tracking | a running process | unhandled errors are collected and grouped per version |

## Post-release: gates nothing, feeds findings back

| Technique | Applies when the repository has | Present when |
|---|---|---|
| Teeing | production traffic | live requests are copied to a test target |
| Profiling | a cost or speed concern in production | profiles are taken from production |
| Logs/events | a running process | structured events record what it did |
| Chaos testing | redundancy that is claimed to work | failures are injected on purpose |
| Monitoring | a running service | dashboards and alerts cover user-visible outcomes |
| A/B tests | a product question and enough traffic | variants are compared on a measured outcome |
| Tracing | more than one service in a request | a request can be followed across them |
| Dynamic exploration | production state worth inspecting | engineers can query the live system safely |
| Real user monitoring | a client people use | timings and errors come from real sessions |
| Auditing | actions that must be accounted for | who did what is recorded and reviewed |
| On-call experience | someone who is paged | alerts are actionable and have a runbook |

A post-release finding becomes a `significant` gap in an earlier stage when it shows a failure that a cheaper check would have stopped.

## A repository that never deploys

A library, a CLI, a plugin or a documentation set still has the four stages. Map each to what the repository has:

| Stage | Reads as |
|---|---|
| Pre-production | checks on the source, before merge |
| Deploy | the artifact is built, packaged or installed, and the installed thing is exercised |
| Release | it is published or tagged for users |
| Post-release | reports from use: issues, telemetry, field feedback |

Techniques that need a running service (canarying, traffic shaping, shadowing, chaos testing) are `not applicable` here.

## Techniques that act on drift

When the author of a change is an agent, these hold the line, because the agent cannot satisfy them by restating its own change: contract tests, config tests, lint and static analysis that encode a written rule, regression tests, mutation tests, coverage used as a ratchet, acceptance tests owned by a person. Each one only counts at rung `blocks`, and only when its expected values need an approver other than the author.
