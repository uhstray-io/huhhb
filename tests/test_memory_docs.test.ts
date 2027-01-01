import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const AGENTS_FILE = join(REPO, "AGENTS.md");
const CLAUDE_FILE = join(REPO, "CLAUDE.md");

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

  test("Key Files calls out CLAUDE.md as an import, AGENTS.md as canonical", () => {
    assert.match(text, /`CLAUDE\.md` — the one line `@AGENTS\.md`, which imports this file \(AGENTS\.md is canonical\)/);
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

  // Claude Code loads an `@path` import, but never follows a prose link, so a
  // file that only says "See AGENTS.md" leaves the rules unread.
  test("is exactly the import line, and its target exists", () => {
    assert.equal(text.replace(/\r\n/g, "\n"), "@AGENTS.md\n");
    assert.ok(existsSync(AGENTS_FILE));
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
