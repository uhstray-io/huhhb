import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const AGENTS_FILE = join(REPO, "AGENTS.md");
const CLAUDE_FILE = join(REPO, "CLAUDE.md");

function charLen(s: string): number {
  return Array.from(s).length;
}

describe("AGENTS.md", () => {
  const text = readFileSync(AGENTS_FILE, "utf-8");

  test("declares itself the canonical agent-instructions file and names CLAUDE.md", () => {
    assert.match(text, /single agent-instructions file/);
    assert.match(text, /Claude Code additionally reads `CLAUDE\.md`/);
  });

  test("has a Key Files section", () => {
    assert.match(text, /^## Key Files$/m);
  });

  test("every path documented by a Key Files bullet exists in the repo", () => {
    // Each bullet is "- `path`[, `path2`...] — description". Only the
    // backticked paths *before* the em dash are the documented file/dir
    // itself; backticked words after it are incidental prose references
    // (e.g. "must match `plugin.json` mcpServers") and are not checked.
    const section = text.split(/^## Key Files$/m)[1]?.split(/^## /m)[0] ?? "";
    const bulletLines = section.split(/\r\n|\r|\n/).filter((l) => l.startsWith("- `"));
    assert.ok(bulletLines.length > 5, "expected several Key Files bullets");
    let checked = 0;
    for (const line of bulletLines) {
      const prefix = line.split(" — ")[0];
      for (const m of prefix.matchAll(/`([\w./-]+)`/g)) {
        const p = m[1].replace(/\/$/, "");
        assert.ok(existsSync(join(REPO, p)), `Key Files references a path that does not exist: ${p}`);
        checked++;
      }
    }
    assert.ok(checked > 5, "expected several paths to be checked");
  });

  test("Key Files calls out CLAUDE.md as a pointer, AGENTS.md as canonical", () => {
    assert.match(text, /`CLAUDE\.md` — a one-line pointer to this file \(AGENTS\.md is canonical\)/);
  });

  /* Repo-memory was repurposed as the ADR store (ADR-0004, 2026-08-02): the typed
     record table (project/feedback/reference/user in .claude/memory/) is retired, and
     the section now routes each kind of fact to the store that owns it. Asserting the
     routing rather than the old types. */
  test("Repo Memory section routes each fact kind to its owning store", () => {
    const section = text.split(/^## Repo Memory$/m)[1]?.split(/^## /m)[0] ?? "";
    assert.match(section, /\| What \| Where \|/);
    assert.match(section, /plans\/architecture\//, "ADRs must name plans/architecture/");
    assert.match(section, /Hindsight bank/, "deliberation must route to the Hindsight bank");
    assert.match(section, /code graph/, "structure must route to the code graph");
    assert.match(section, /architecturally significant/,
      "the section must state the bar for recording a decision");
  });

  test("What NOT to save references AGENTS.md, not CLAUDE.md", () => {
    const section = text.split(/^## Repo Memory$/m)[1]?.split(/^## /m)[0] ?? "";
    assert.match(section, /Anything already in AGENTS\.md/);
    assert.doesNotMatch(section, /Anything already in this CLAUDE\.md/);
  });

  test("references the repo-memory skill for save/retrieve", () => {
    assert.match(text, /saved\/retrieved via the `\/repo-memory`\s+skill/);
  });
});

describe("CLAUDE.md", () => {
  const text = readFileSync(CLAUDE_FILE, "utf-8");

  test("is a short one-line pointer to AGENTS.md", () => {
    const body = text.replace(/^# CLAUDE\.md\s*/, "").trim();
    assert.ok(charLen(body) < 400, `CLAUDE.md body is ${charLen(body)} chars, expected a short pointer`);
  });

  test("links to AGENTS.md and that target exists", () => {
    assert.match(text, /\[AGENTS\.md\]\(AGENTS\.md\)/);
    assert.ok(existsSync(AGENTS_FILE));
  });

  test("no longer duplicates content that now lives only in AGENTS.md", () => {
    for (const heading of [
      "## Skill Structure",
      "## Key Files",
      "## Marketplace Manifest",
      "## Onboarding",
      "## Skill Quality Bar",
      "## Commit & PR Conventions",
      "## Repo Memory",
    ]) {
      assert.doesNotMatch(text, new RegExp(`^${heading}$`, "m"),
        `CLAUDE.md still contains '${heading}' — should live only in AGENTS.md now`);
    }
  });

  test("has no YAML frontmatter of its own", () => {
    assert.doesNotMatch(text, /^---\n/);
  });
});

describe("AGENTS.md <-> CLAUDE.md cross references stay consistent", () => {
  test("AGENTS.md and CLAUDE.md each point at the other", () => {
    const agents = readFileSync(AGENTS_FILE, "utf-8");
    const claude = readFileSync(CLAUDE_FILE, "utf-8");
    assert.match(agents, /CLAUDE\.md/);
    assert.match(claude, /AGENTS\.md/);
  });
});
