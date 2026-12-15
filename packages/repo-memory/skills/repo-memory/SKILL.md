---
name: repo-memory
description: Use when a decision about this repository's architecture needs recording or looking up — "record this decision", "write an ADR", "why was X chosen", "what was decided about Y", "is there a decision about Z", "supersede that decision" — or when a change alters the system's structure, trades away a quality attribute, or is hard to reverse. Owns architecture decision records in plans/architecture/. Append-only. Code structure is codebase-memory-mcp; deliberation is the Hindsight bank.
---

# repo-memory

The edit and pull request hooks use Node 22.18+ to check legacy memory edits and process branch journals. The ADR files themselves are plain Markdown.

Owns this repository's **architecture decision records** — their format, numbering,
indexes and lifecycle — at `plans/architecture/`. Committed to git, reviewable in the PR
that changes them, readable by anyone who clones with no service running.

**Write ADRs only through this skill.** No script and no other skill may write a record.

**Scope: ratified decisions only.** Everything else has a better home:

| Fact | Goes to | Why |
| ---- | ------- | --- |
| What calls this · what breaks if I change it · where is this defined | **codebase-memory-mcp** | Regenerated from source for free; stale the moment you commit |
| Why we tried X first · what we feared · how it turned out | **Hindsight bank** | Deliberation and experience; nothing regenerates it |
| **What we decided, and what it cost** | **here** | Ratified, versioned with the code it governs |

A decision and its deliberation are different facts. The record says what was chosen and
what it cost; the reasoning that produced it goes to the bank. One copy each — two copies
of the same fact is what this memory architecture exists to prevent (ADR-0001).

Machine-level store health is `memory-setup`. Per-repo store init is `repo-kickstart`.

## Does this even need a record?

An ADR is for **architecturally significant** decisions. It qualifies if it:

- changes the system's structure, or
- trades away or buys a key quality attribute, or
- is **difficult to reverse**.

A reversible implementation choice is not an ADR. Neither is a preference, a convention,
or a bug fix. When it does not qualify but is still worth keeping, say where it goes
instead — usually the bank — rather than writing a record nobody will read.

When it does not qualify, do not draft the record, not even as an optional extra under
"if you still want one". Draft it only if the user asks again after hearing why it does
not qualify.

## The layout

```
plans/architecture/
├── DECISIONS.md      master index — domains → decisions → location
├── TEMPLATE.md       the record template, confidence levels, superseding rules
└── YYYY/
    ├── INDEX.md      the year's decision log, one row per ADR
    └── YYYY-MM.md    the records in full, one file per month
```

Resolve the following paths from the project root. For the template and field definitions, read
`plans/architecture/TEMPLATE.md`.
Rules and domains:
`plans/architecture/DECISIONS.md`.

## In a repo that has not adopted this layout

**Do not assume a path — not `plans/architecture/`, not `docs/adr/`, not any of them.**
Discover where this repo already keeps decisions, and follow what you find:

```bash
git ls-files | grep -iE '(^|/)(adr|adrs|decisions?|architecture)(/|$)|(^|/)[0-9]{3,4}-[a-z0-9-]+\.md$'
```

Also check `README`, `CONTRIBUTING` and `AGENTS.md`/`CLAUDE.md` for a stated location, and
look for a `docs/` tree that is already the documentation home.

- **Found an existing convention** → use it, match its numbering and file shape, and say
  which convention you matched. Do not migrate the repo to this layout as a side effect
  of recording one decision.
- **Found nothing** → ask where decisions belong. Do not invent a directory. Offer this
  layout as the recommendation and let the human choose; `repo-kickstart` is what adopts
  it deliberately.

Creating a second decision location in a repo that already has one is the failure this
skill exists to prevent.

## Recording a decision

1. **Check it qualifies.** If not, route it and stop.
2. **Take the next number.** `ADR-NNNN` is globally sequential across all years and
   never reused. Read the highest in `DECISIONS.md` and add one — **not** the highest in
   the current month's file, since a decision may have landed in a different month.
3. **Write the record** appended at the bottom of the current `YYYY/YYYY-MM.md`, using
   the template verbatim. Create the month file or the year `INDEX.md` if this is the
   first record for either.
4. **Update all three in the same commit** — the record, the year index row, the master
   index line under its domain. Any one missing and the index lies.
5. **Show it and wait.** A record is a claim about what the team agreed; it is not yours
   to assert unilaterally.

## Three rules that outrank convenience

Operative summary, kept here because an agent must not have to open another file mid-write. **`plans/architecture/DECISIONS.md` is canonical** — if these ever disagree, that file wins and this one is the bug.

**1. Append-only — never edit an accepted record.** If the decision changed, write a new
record that supersedes it. Editing erases *when and why* the direction shifted, which is
the only thing a decision log is for. The single permitted edit to an accepted record is
setting `Status: Superseded by ADR-NNNN` and filling `Superseded by`. Nothing else moves.

**2. Never delete a record**, including a rejected one. A visible rejected option is what
stops the team re-litigating it next year.

**3. Never omit a negative consequence.** The costs are why anyone reads this in two
years. A record listing only benefits is marketing.

## Looking a decision up

Cheapest first: **by domain** in `DECISIONS.md`, **by date** in the year `INDEX.md`, **by
number** — `ADR-NNNN` is unique forever.

The decision is in the ADR; the deliberation behind it is in the Hindsight bank.
Recall in domain language, never identifiers, and always with an explicit `bank_id`.

## Hooks

The package registers agent hooks for session startup, memory edits and pull
request creation. Check agent trust prompts after installation.

Optional Git hooks live in `.huhhb/packages/repo-memory/templates/`. Explain
them and ask before enabling. Check `git config --get core.hooksPath` and
existing Git hooks first. Preserve existing hooks and settings. For a new
setup, copy the three templates to `.githooks/`, make them executable and
run `git config --local core.hooksPath .githooks`. Restore the previous
setting before removing these templates or the package.

- Pre-commit checks staged legacy records with Node when available.
- Post-commit appends a branch journal under `.claude/memory/wip/` and runs
  an advisory architecture decision check.
- On PR creation the agent hook prompts consolidation if a journal exists.
  Retain the outcome in the project's Hindsight bank with `sync_retain`.
  Keep the journal unless the sync completes. Record any decisions as ADRs.

## Legacy `.claude/memory/`

Records predating ADR-0004 remain in `.claude/memory/`. **Do not delete or bulk-migrate
them.** They are triaged one at a time — decisions become ADRs here, experience goes to
the bank, structure is dropped because the graph regenerates it. `fix-memory` does that
triage; this skill does not.

## Red flags — STOP

- Editing an accepted record for any reason but setting its superseded pointer
- Deleting a record, including a rejected one
- A record with one option considered — that is a memo, not a decision
- A record with no negative consequences listed
- Taking the next number from the month file instead of `DECISIONS.md`
- Updating the record but not both indexes, or an index but not the record
- Writing the record without showing it and waiting
- Recording a reversible implementation choice as an ADR
- Putting deliberation, outcomes, or code structure here — bank, bank, graph
- Writing anything under `plans/` that is not a document
