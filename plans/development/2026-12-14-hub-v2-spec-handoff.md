# Hub v2 spec: how to pick this up

Written 2026-12-14 for whoever continues the Hub v2 planning.

This repository is being rebuilt from a Claude Code plugin marketplace into a public **hub**: one place where uhstray-io publishes skills, and the hooks and other agent assets that travel with them, for any AI agent to install into a project. Before anything is built, we are writing a **Hub v2 spec**. This file says where that work stands and how to finish it.

## Where things are

| What | Where |
|---|---|
| The plan (the "map") | Issue [Hub v2 spec: packages any agent can install and keep updated (#79)](https://github.com/uhstray-io/huhhb/issues/79). Start here. It lists what was settled before the map, every decision made so far, and what is still too vague to ticket. |
| Open decisions | The map's sub-issues. Each ticket is one question, with a "Start here" section linking the research it needs. |
| Vocabulary | [`GLOSSARY.md`](../../GLOSSARY.md) on this branch: package, hub, catalog, lockfile, installer skill, Supported agent, Compatible agent. Use these words, and update the file when a term is settled. |
| Research | Six files on the [`research/hub-v2`](https://github.com/uhstray-io/huhhb/tree/research/hub-v2/research) branch. Reference only; that branch is never merged. |
| Working branch | `refactor/hub`, this branch. The spec and, later, the rebuild land here. |

Status on 2026-12-14:

- All 6 research tickets are closed.
- [Build or adopt (#99)](https://github.com/uhstray-io/huhhb/issues/99) is in progress. Q1 and Q2 are decided (we build our own installer skill, and it is the only supported install path). Q3 to Q5 have recommendations waiting for an answer. The [progress comment](https://github.com/uhstray-io/huhhb/issues/99#issuecomment-7722680144) has all five.
- 9 more decision tickets are open; none is started.

## What "done" looks like

The map's destination is the **written spec**, detailed enough to hand off for building. Building the hub is a separate effort that starts afterwards. So finishing the rework has three stages:

1. **Decide.** Work the map's tickets until none are open. This is most of what remains.
2. **Write the spec** from the closed tickets' resolutions. Where the spec lives and what form it takes is still an open item on the map, under "Not yet specified".
3. **After the spec:**
   1. Record the decisions that are hard to reverse as ADRs with the `repo-memory` skill (in `plans/architecture/`).
   2. Put the work on Plane by adding the `plane` label.
   3. Decide which of today's skills, hooks and tools stay in the hub, measured against the spec.
   4. Plan the build.

## The route through the map

A ticket can start only when every ticket blocking it is closed. GitHub shows the "blocked by" links on each issue.

```text
Build or adopt (#99, in progress)
  └─▶ What a package is (#86) ─┬─▶ Shipping hooks and other assets (#87)
                                ├─▶ Installer design (#89) ──────────────┐
                                ├─▶ Catalog and release model (#90) ─┬───┴─▶ Sketch the catalog and lockfile (#91, prototype)
                                │                                    ├─▶ Third-party packages (#92)
                                │                                    └─▶ Pruning from download data (#93)
                                └─▶ Quality bar for first-party packages (#94)

Which agents are Supported (#88): ready now, independent of the rest
```

Suggested order: finish #99, then #86, which directly unblocks four tickets. #88 can go any time. Once #86 is closed, #87, #89, #90 and #94 can run in parallel sessions.

## How a session works

The map follows the **Wayfinder** method. In plain terms:

- **One decision per session.** Pick one open ticket that is unblocked and unassigned. Research tickets are the exception and can run in batches.
- **Claim it first** by assigning yourself (command below). An assigned ticket is taken, so other sessions skip it.
- **Resolve it according to its type**, shown by its `wayfinder:<type>` label:
  - `grilling`: a conversation. The agent asks rounds of numbered questions, each with a recommended answer, and you decide. The agent never answers for you.
  - `prototype`: build something cheap and rough to react to, such as draft files or a stub, and link it from the ticket.
  - `research`: an agent reads primary sources and writes the findings to a file on `research/hub-v2`.
- **Record the answer** in three places:
  1. A resolution comment on the ticket (template below).
  2. Close the ticket.
  3. Add one line to the map's **Decisions so far**: `- [<ticket title>](<link>): <one-line gist>`.
- **Clear the fog.** If the answer makes an item under the map's **Not yet specified** sharp enough to phrase as a question, open it as a new ticket and delete it from that list. If a ticket turns out to sit beyond the spec, close it and note it under **Out of scope**.
- **Update `GLOSSARY.md`** in the same session when a term is settled or changes. Keep it to definitions, with no implementation details.

Ground rules:

- Treat the map's "Settled before this map" list as given. Don't reopen it.
- Facts come from sources, not memory. When a question needs a fact, look it up, or run a research ticket, before deciding.
- Keep the map off Plane (no `plane` label) until the spec is done.
- Commits follow [AGENTS.md](../../AGENTS.md): Conventional Commits, merge commits only, and no mention of AI tools in commit messages or PR descriptions.

Resolution comment template:

```markdown
**Resolved by grilling with <name>, <date>.**

- **<Decision>.** <What was decided.> Why: <the reason, and the alternative it beat>.
- **<Decision>.** ...

Glossary: <terms added or changed, or "no change">.
New tickets: <links, or "none">. Fog cleared: <items, or "none">.
```

## Using an agent

The method comes from Matt Pocock's skills ([mattpocock/skills](https://github.com/mattpocock/skills), MIT): `wayfinder`, `grilling`, `domain-modeling`, `prototype` and `research`. Install them for your agent:

- Claude Code: `claude plugin install mattpocock-skills@claude-plugins-official`
- Any other agent: `npx skills@latest add mattpocock/skills -a <agent>`. The [README](https://github.com/mattpocock/skills#installation-30-second-setup) has the commands for Codex, GitHub Copilot and Gemini CLI.

Then run `/wayfinder`, give it the map's URL, and name the ticket you want. Without a ticket, it takes the next ready one. For example: `/wayfinder https://github.com/uhstray-io/huhhb/issues/79 work on #99`.

This repository has no tracker setup from `/setup-matt-pocock-skills`. When the skill asks how the tracker works, point it at the next section.

Everything above also works without an agent: read the ticket, decide, and record the answer.

## Wayfinding operations (GitHub)

The map is issue #79 in `uhstray-io/huhhb`. Its tickets are **sub-issues** of #79, and blocking uses GitHub's **issue dependencies** ("blocked by"). These commands use `gh api` and were tested in bash and in Windows PowerShell 5.1. Keep the quotes around `'@me'`; without them PowerShell treats `@me` as its own syntax.

```text
# List the map's tickets: number, state, assignee count, title
gh api repos/uhstray-io/huhhb/issues/79/sub_issues --paginate --jq '.[] | [.number, .state, (.assignees|length), .title] | @tsv'

# How many open tickets block ticket <n> (0 means ready)
gh api repos/uhstray-io/huhhb/issues/<n> --jq .issue_dependencies_summary.blocked_by

# Which tickets block <n>
gh api repos/uhstray-io/huhhb/issues/<n>/dependencies/blocked_by --jq '.[] | [.number, .state, .title] | @tsv'

# Claim a ticket
gh issue edit <n> --add-assignee '@me'

# Resolve: post the comment from a UTF-8 file, then close
gh issue comment <n> --body-file resolution.md
gh issue close <n>

# New ticket (its body starts with "## Question"), then attach it to the map
gh issue create --title "<the question, as a title>" --label wayfinder:grilling --body-file ticket.md
gh api repos/uhstray-io/huhhb/issues/<new n> --jq .id
gh api --method POST repos/uhstray-io/huhhb/issues/79/sub_issues -F sub_issue_id=<that id>

# Record "<n> is blocked by <m>"
gh api repos/uhstray-io/huhhb/issues/<m> --jq .id
gh api --method POST repos/uhstray-io/huhhb/issues/<n>/dependencies/blocked_by -F issue_id=<that id>
```

The sub-issue and blocking calls take an issue's **database id** (the long number from `--jq .id`), not its `#` number. The other ticket labels are `wayfinder:research`, `wayfinder:prototype` and `wayfinder:task`.

The ticket that is **ready** next is any open ticket with 0 open blockers and no assignee.

Editing the map's body is easiest in the browser: open #79 and edit the description. Windows PowerShell 5.1 writes UTF-16 files when you redirect with `>`, so if you edit through `gh issue edit 79 --body-file`, save the file as UTF-8.
