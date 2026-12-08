# Prior art: tools that install skills and agent assets into projects

Ticket: GitHub issue #81. Researched 2026-12-07. Star counts, release dates and last-commit dates come from the GitHub REST API (`gh api repos/<owner>/<repo>`, `/releases`, `/commits`) on 2026-12-07. Weekly downloads come from `https://api.npmjs.org/downloads/point/last-week/<pkg>` (week 2026-11-30 to 2026-12-06) or `https://pypistats.org/api/packages/<pkg>/recent`. Download counts include CI and bots, so they show relative adoption, not user counts.

## Question

Which tools already install skills or other agent assets (hooks, subagents, commands, rules, MCP configs) into a project, or publish a catalog or registry of them, across agents? For each one: how a user selects and installs, where files land, how versions and updates work (lockfile or not), which agents it targets, whether it handles hooks or other non-skill assets, its license, and how actively it is maintained. Could the hub use one of them as its installer, or adopt an existing catalog or lockfile format, and what would that cost?

## Short answer

- **The field is crowded and moving fast.** Vercel's `skills` CLI (`npx skills add`) is the de facto skills installer: 42.7k stars, about 5.3M npm downloads a week, 79 agent targets, release v1.10.1 on 2026-12-04. It writes a committed `skills-lock.json` (v2) that pins each skill to a git commit and a content hash with a published algorithm. It installs **skills only**. Requests to install hooks are open issues ([#1231](https://github.com/vercel-labs/skills/issues/1231), [#2609](https://github.com/vercel-labs/skills/issues/2609)).
- **Two cross-agent tools install hooks and other non-skill assets: Microsoft APM and Sentry dotagents.** APM (Apache-2.0, v0.39.4, 4.5k stars, about 137k PyPI downloads a week) writes instructions, skills, prompts, agents, commands, hooks and MCP config for 10+ harnesses. Its `apm.lock.yaml` pins each package to a commit and records a SHA-256 hash for every file it deploys. dotagents (MIT, v3.5.0, 270 stars, about 67k npm downloads a week) covers skills, MCP, hooks, subagents and plugins for 10 agents.
- **Remote hooks are the contested part.** rulesync (about 441k npm downloads a week) deliberately refuses to install hooks, MCP servers or permissions from remote sources, because they "run commands on each developer's machine". APM installs them only after an `apm approve` grant is recorded. dotagents declares hooks inline in its own config (`agents.toml`) rather than pulling them from a source.
- **The tools disagree on what gets committed.** Vercel `skills`: project installs are "committed with your project", and the lock is committed. APM: commit `apm.yml` and `apm.lock.yaml`; committing the deployed files is optional. dotagents: installed files and `agents.lock` are gitignored, and only `agents.toml` is committed. The hub's plan to commit packages into the repo matches Vercel `skills` and `gh skill`, not dotagents.
- **An installer skill already exists elsewhere.** Codex ships `$skill-installer`, a skill plus Python scripts that installs skills from a curated GitHub folder, at user scope only and with no lockfile; its repo is now deprecated in favour of Codex plugins. Vercel's `find-skills` is a skill that drives `npx skills`, and it is the top entry on skills.sh. Both depend on the agent being allowed to run scripts and reach the network.
- **GitHub's `gh skill`** (public preview since gh v2.90.0, 2026-04-16) installs skills for 49 agent IDs with tag or SHA pinning. It records the source in the skill's own `SKILL.md` frontmatter, not in a lockfile. It installs skills only.
- **Skill locations are partly converging; hook locations are not.** `.agents/skills/` is the most common project path: 24 of the 77 agent IDs in Vercel's table use it, including Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode, Amp and Cline. Claude Code uses `.claude/skills/`, and most of the other agents each have a directory of their own. Each agent keeps hooks in its own file (`.claude/settings.json`, `.cursor/hooks.json`, `.codex/hooks.json`, `.github/hooks/<name>.json`, `.gemini/settings.json`, …), and several agents have no hooks at all.
- **Standards are forming.** Agent Skills (`SKILL.md`) is the common skill format. **Agent Plugins** 1.0 (skills plus MCP; maintainers from Amazon, Cursor, Google DeepMind, Microsoft, OpenAI and Vercel) has a 1.1.0 working draft that adds portable hooks (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`). GitHub Copilot CLI documents Agent Plugins 1.0.
- **Catalog formats to compare.** Claude Code's `.claude-plugin/marketplace.json`, which Vercel `skills`, APM and dotagents can all read. The MCP Registry's "metaregistry", which stores metadata only and has a per-version `isLatest` flag. skills.sh, which ranks skills by install telemetry.
- **Adoption options**, laid out under "Could the hub adopt one?": wrap Vercel `skills` (best adoption and agent coverage, no hooks); adopt APM (full asset coverage and a documented lockfile, but a separate binary and a pre-1.0 Microsoft project); adopt formats only; or build the hub's own installer and lay out the hub so these tools can install from it too.

## Findings

### Comparison table

"Lock" means a machine-written record of resolved versions. "Non-skill assets" means assets the tool installs from a remote source, not ones it only generates from local files.

| Tool | Kind | Select and install | Where files land (project) | Versions and lock | Agents | Non-skill assets | License | Activity and adoption |
|---|---|---|---|---|---|---|---|---|
| **Vercel `skills`** ([repo](https://github.com/vercel-labs/skills)) | npm CLI plus library | `npx skills add owner/repo [--skill x] [-a agent]`; `find`, `update`, `remove`, `install` (restore) | Canonical `.agents/skills/<name>`, symlinked (or `--copy`) into each agent's directory | `skills-lock.json` v2: source, ref, `commit`, `computedHash`; `--frozen-lockfile` | 79 per README; 77 agent IDs in `docs/agents.md`, 24 of them on `.agents/skills` | None. Hooks are an open issue. | MIT | v1.10.1 (2026-12-04); 8 releases since 2026-11-01; 42,749 stars; about 5.30M npm downloads a week |
| **Microsoft APM** ([repo](https://github.com/microsoft/apm)) | Native binary or pip CLI | `apm install owner/repo[#ref] [--skill x]`; `apm.yml` manifest; marketplaces | Each harness's own paths (see matrix); downloads go to `apm_modules/` (gitignored) | `apm.lock.yaml`: `resolved_commit`, `content_hash`, `deployed_file_hashes`; `--frozen`; transitive dependencies | 10+ harness targets (Copilot, Claude, Cursor, Codex, Gemini, OpenCode, Windsurf, Kiro, Grok variants) | Instructions, prompts, agents, commands, hooks, MCP, plugins | Apache-2.0 | v0.39.4 (2026-12-02); 11 releases since 2026-11-01; 4,536 stars; about 137k PyPI downloads a week |
| **Sentry dotagents** ([repo](https://github.com/getsentry/dotagents)) | npm CLI | `npx @sentry/dotagents --project add owner/repo skill…`; `agents.toml` | `.agents/skills/`, symlinked into `.claude/skills` and others; generated agent configs | `agents.lock` (gitignored); `resolved_commit` "informational only" | 10 (claude, cursor, codex, copilot, grok, vscode, opencode, pi, antigravity, augment) | MCP, hooks (inline), subagents, plugins | MIT | 3.5.0 (2026-11-22); 270 stars; about 67k npm downloads a week |
| **GitHub `gh skill`** ([manual](https://cli.github.com/manual/gh_skill_install)) | Built into the gh CLI | `gh skill install owner/repo skill[@ver]`; `search`, `preview`, `update`, `publish` | Per-agent directory; `.agents/skills` is shared by many agents | No lockfile; source metadata is injected into the `SKILL.md` frontmatter; `--pin` takes a tag or SHA | 49 `--agent` values | None stated | MIT (gh CLI) | Preview since v2.90.0 (2026-04-16); gh v2.106.1 (2026-12-04); 47,596 stars (cli/cli) |
| **rulesync** ([repo](https://github.com/dyoshikawa/rulesync)) | npm, Homebrew or binary CLI; generator | `rulesync add owner/repo --skills x`; `sources` in `rulesync.jsonc`; `install` then `generate` | Fetched into `.rulesync/**/.curated/` (gitignored), then generated per tool | `rulesync.lock` (commit SHA); npm lock; `--frozen`, `--update`, `--outdated` | About 75 targets in its README tables, counting plugin variants | Generates hooks, MCP and permissions **from local files only**; refuses them from remote sources | MIT | v43.20.1 (2026-12-05); 29 releases since 2026-11-01; 1,697 stars; about 441k npm downloads a week |
| **Ruler** ([repo](https://github.com/intellectronica/ruler)) | npm CLI; local sync | `ruler apply` from a local `.ruler/` folder | Each agent's rules file, MCP config and skills directory | None | 33 rows in its README table | MCP propagation; skills and subagents marked experimental; no hooks | MIT | v0.3.46 (2026-10-22); last commit 2026-11-22; 3,014 stars; about 224k npm downloads a week |
| **Claude Code Templates** ([repo](https://github.com/davila7/claude-code-templates)) | npm CLI plus catalog site (aitmpl.com) | `npx claude-code-templates@latest --skill x --hook y --mcp z …` | `.claude/` paths; merges existing config | None described in the README | Claude Code only | Agents, commands, hooks, MCP, settings, mods, plugins | MIT | npm 1.33.1 (modified 2026-11-10); last commit 2026-12-08; 34,897 stars; about 6.2k npm downloads a week |
| **OpenSkills** ([repo](https://github.com/numman-ali/openskills)) | npm CLI | `npx openskills install owner/repo`; `sync` writes `AGENTS.md` | `.claude/skills/` or `.agent/skills/` (`--universal`) | No lockfile in the README; `update` re-fetches from the recorded source | Any agent that reads `AGENTS.md` | None | Apache-2.0 (LICENSE file) | v1.5.0 (2026-01-17); last commit 2026-01-18; 10,838 stars; about 5k npm downloads a week |
| **SkillKit** ([repo](https://github.com/rohitg00/skillkit)) | npm CLI | `npx skillkit add owner/repo`; `translate` between formats | Each agent's adapter directories | No lockfile in the README | Claims 46 | None in the README | Apache-2.0 | v1.24.0 (2026-04-21); last commit 2026-06-02; 1,594 stars; about 380 npm downloads a week |
| **Codex `$skill-installer`** ([SKILL.md](https://github.com/openai/skills/blob/main/skills/.system/skill-installer/SKILL.md)) | **A skill** with Python scripts | Ask the agent: `$skill-installer <name>` or a GitHub URL | `$CODEX_HOME/skills/<name>` (user scope) | None; `--ref` defaults to `main`; aborts if the skill already exists | Codex | None | Apache-2.0 (skill); repo deprecated | Last push 2026-10-28; 29,372 stars (openai/skills) |
| **Smithery CLI** ([repo](https://github.com/arcadeai-labs/smithery-cli)) | npm CLI plus registry | `smithery mcp add`; skills through `npx skills add` | n/a (MCP connections) | n/a | n/a | MCP | AGPL-3.0 | v1.2.0 (2026-05-31); 847 stars |
| **Tessl** ([docs](https://docs.tessl.io/tutorials/using-tessl-as-a-package-manager)) | CLI plus hosted registry | `tessl install <name>`; `tessl.json` | "Current project"; path not stated | `tessl.json`; `outdated`/`update` with semver | "Every coding agent it detects" (no list given) | Plugins with rules, commands and hooks | npm says "SEE LICENSE.md" | npm 0.128.0 (2026-12-07); about 3.8k npm downloads a week |
| **Claude Code plugins** ([docs](https://code.claude.com/docs/en/plugin-marketplaces)) | Vendor marketplace (contrast) | `claude plugin marketplace add`, `claude plugin install name@mkt` | Plugin cache outside the repo; project settings reference it | `version` field or commit; auto-update is opt-in | Claude Code | Skills, agents, hooks, MCP and more | n/a | n/a |
| **MCP Registry** ([repo](https://github.com/modelcontextprotocol/registry)) | Metaregistry (analogue) | Clients and subregistries query the API | n/a (metadata only) | `server.json` `version`, plus `isLatest` per version | Any MCP client | MCP servers only | MIT moving to Apache-2.0 | v1.8.23 (2026-12-06); 7,543 stars |

### Per-tool notes

#### Vercel `skills` (`npx skills`) and skills.sh

- **Install:** you run `npx skills add vercel-labs/agent-skills` from the project, then choose skills and agents; `--skill` and `-a` choose them non-interactively ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). It requires Node.js 22.20 or later ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). Sources can be GitHub shorthand, `owner/repo@v1.2.3` (tag or commit), SSH or HTTPS git URLs, GitLab, Azure DevOps and direct downloads. Private repositories use the user's existing git, `gh` or SSH credentials ([docs/commands.md](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)).
- **Commands:** `find`, `install` (restore from the lock), `sync` (skills shipped in npm packages), `list`, `use`, `check`, `update`, `remove`, `init` ([README](https://github.com/vercel-labs/skills/blob/main/README.md)).
- **Where files land:** project scope (the default) is "Committed with your project, shared with team". There are two modes: Symlink (recommended), with "symlinks from each agent to a canonical copy", and Copy ([docs/commands.md](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)). The lock hash covers "the files the CLI installs into `.agents/skills/<name>`" ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). `skills sync` (for npm-sourced skills) maintains a `.gitignore` block for vendored skills by default (`--gitignore auto`) ([docs/commands.md](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)).
- **Agents:** "Supports OpenCode, Claude Code, Codex, Cursor, and 75 more" ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). The agent table maps Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode, Amp, Cline, Warp, Zed, Kilo and others to project path `.agents/skills/`, and Claude Code to `.claude/skills/` ([docs/agents.md](https://github.com/vercel-labs/skills/blob/main/docs/agents.md)).
- **Lockfile:** `skills-lock.json` version 2 records a `computedHash` per project skill. The README publishes the full hash algorithm with test vectors so "tools that check skills themselves can compute the same value". For git sources it records the `commit`, which `install` and `--frozen-lockfile` fetch instead of the ref tip; `update` moves `commit` forward ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). Entry fields in source: `source`, `sourceUrl`, `ref`, `commit`, `sourceType`, `skillPath`, `skillName`, `version` (npm sources only), `computedHash`, `installMode`, and the comment "This file is meant to be checked into version control" ([src/lock/local.ts](https://github.com/vercel-labs/skills/blob/main/src/lock/local.ts)). There is no semver field for git sources, so "latest" means the latest commit on the recorded ref.
- **Hooks and non-skill assets:** not installed. The compatibility table lists hook support for only Claude Code, Cline and Kiro CLI, as an agent feature ([docs/agents.md](https://github.com/vercel-labs/skills/blob/main/docs/agents.md)). These issues are open: "Register agent runtime hooks (PostToolUse, SessionStart) when a skill is installed" ([#1231](https://github.com/vercel-labs/skills/issues/1231), opened 2026-05-23); "Skills that are also Claude Code plugins lose plugin.json and hooks on install" ([#2609](https://github.com/vercel-labs/skills/issues/2609), opened 2026-10-28); and install lifecycle hooks ([#755](https://github.com/vercel-labs/skills/issues/755), [#1155](https://github.com/vercel-labs/skills/issues/1155)).
- **Catalog compatibility:** if `.claude-plugin/marketplace.json` or `.claude-plugin/plugin.json` exists in a source, the skills declared there are discovered "for compatibility with the Claude Code plugin marketplace ecosystem" ([docs/creating-skills.md](https://github.com/vercel-labs/skills/blob/main/docs/creating-skills.md)).
- **Library:** the package exports `detectAgents`, `resolveSource`, `installSkills` and more, "so other tools … can install and manage skills without spawning the CLI" ([docs/api.md](https://github.com/vercel-labs/skills/blob/main/docs/api.md)).
- **Telemetry and audits:** the CLI "collects anonymous usage data"; `DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` turns off telemetry and security-audit requests ([README](https://github.com/vercel-labs/skills/blob/main/README.md)). `add` and `update` check skills.sh security audits for public GitHub sources (`--bypass-audit` skips this) ([docs/commands.md](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)).
- **skills.sh directory:** "The skills leaderboard ranks skills based on anonymous telemetry data collected from the `skills` CLI", and "routine security audits … assess skills … for malicious content" ([skills.sh/docs](https://skills.sh/docs)). The top entry on 2026-12-07 was `find-skills` from vercel-labs/skills with 4.7M installs ([skills.sh](https://skills.sh/)).
- **Installer-skill precedent:** `find-skills` "helps you discover and install skills" by telling the agent to run `npx skills find`, `npx skills add` and `npx skills update` ([skills/find-skills/SKILL.md](https://github.com/vercel-labs/skills/blob/main/skills/find-skills/SKILL.md)).
- **Absorbing others:** antfu's `skills-npm` is "Deprecated: … merged into the `skills` CLI as `skills sync`" ([antfu/skills-npm](https://github.com/antfu/skills-npm)). Smithery points users at "the upstream installer: `npx skills add <skill>`" ([smithery-cli README](https://github.com/arcadeai-labs/smithery-cli)).
- **Activity:** v1.10.1 on 2026-12-04, last commit 2026-12-07, MIT, 42,749 stars, 5,298,215 npm downloads in the week to 2026-12-06 (GitHub API; [npm API](https://api.npmjs.org/downloads/point/last-week/skills)).

#### Microsoft APM (Agent Package Manager)

- **Model:** "One manifest, one lockfile and one org policy for the skills, plugins and MCP servers your agents load." `apm install` "writes each one in every harness's own format and records the exact commit, plus a SHA-256 hash of every file it wrote, in `apm.lock.yaml`", with "transitive dependency resolution included". "No account and no registry: packages come from git" ([README](https://github.com/microsoft/apm/blob/main/README.md)).
- **Install and select:** `apm install vercel-labs/agent-skills --skill deploy-to-vercel` is offered as a drop-in for `npx skills add`. Claude Code marketplaces are supported (`apm marketplace add anthropics/claude-code`, then `apm install commit-commands@claude-code-plugins`), and so are MCP servers from the GitHub MCP Registry ([README](https://github.com/microsoft/apm/blob/main/README.md)). Migration guides map `npx skills add`, Claude `/plugin install` and `gh skill install … --pin` to APM commands ([coming-from.md](https://github.com/microsoft/apm/blob/main/docs/src/content/docs/getting-started/coming-from.md)).
- **Runtime:** native binaries for macOS, Linux and Windows x86_64, installed via `brew install apm`, `curl … | sh`, `irm https://aka.ms/apm-windows | iex`, pip (`apm-cli`, Python 3.11+), WinGet or Scoop ([README](https://github.com/microsoft/apm/blob/main/README.md)). The user has to install APM before using it; it is not a single `npx` call.
- **Where files land, by target** ([targets matrix](https://microsoft.github.io/apm/reference/targets-matrix/)): Claude: `.claude/skills/<name>/SKILL.md`, `.claude/agents/`, `.claude/commands/`, `.claude/rules/`, hooks merged into `.claude/settings.json`. Copilot: `.agents/skills/`, `.github/agents/`, `.github/prompts/`, `.github/instructions/`, `.github/hooks/<name>.json`. Cursor: `.agents/skills/`, `.cursor/rules/*.mdc`, `.cursor/hooks.json`, `.cursor/mcp.json`. Codex: `.agents/skills/`, `.codex/agents/*.toml`, `.codex/hooks.json`. Gemini: hooks merged into `.gemini/settings.json`. Windsurf: `.windsurf/hooks.json`. Kiro: `.kiro/hooks/`. OpenCode: hooks "silently skipped". grok-build: no hooks.
- **What to commit:** "Commit `apm.yml` and `apm.lock.yaml`. APM adds its download folder, `apm_modules/`, to `.gitignore`. Committing the deployed harness files is optional, since any clone rebuilds them from the lockfile." Native plugins are the exception ([install-packages.md](https://github.com/microsoft/apm/blob/main/docs/src/content/docs/consumer/install-packages.md)).
- **Lockfile:** `apm.lock.yaml` (YAML, `lockfile_version` "4"). Each dependency has `repo_url`, `resolved_commit` (a 40-character SHA), `resolved_ref`, `version`, `depth`, `deployed_files`, `deployed_file_hashes` and `content_hash`. `apm install --frozen` restores exactly what the lock records, and `apm update` re-resolves ([lockfile spec](https://microsoft.github.io/apm/reference/lockfile-spec/)). `apm audit` detects drift; `apm lock export --format cyclonedx|spdx` exports an inventory ([README](https://github.com/microsoft/apm/blob/main/README.md)).
- **Hook and MCP safety:** "`apm approve` records, in `apm.yml`, which packages may deploy executables". An MCP server that "arrives through someone else's package with its own command is held back until you declare or approve it". Every install scans for hidden Unicode ([README](https://github.com/microsoft/apm/blob/main/README.md)).
- **Catalog authoring:** a `marketplace:` block in `apm.yml`, plus `apm pack`, writes `marketplace.json` for Claude Code, GitHub Copilot CLI and Codex. Entries take a semver range that resolves "to the highest matching tag" ([publish-to-a-marketplace.mdx](https://github.com/microsoft/apm/blob/main/docs/src/content/docs/producer/publish-to-a-marketplace.mdx)). There is also an HTTP registry API (v1), but "client consumption of package registries is currently behind an experimental flag" ([registry-http-api.md](https://github.com/microsoft/apm/blob/main/docs/src/content/docs/reference/registry-http-api.md)).
- **Activity:** v0.39.4 on 2026-12-02, last commit 2026-12-07, Apache-2.0, 4,536 stars, 93 releases in total, repo created 2025-09-18 (GitHub API). PyPI `apm-cli`: 137,199 downloads last week, 373,525 last month ([pypistats](https://pypistats.org/api/packages/apm-cli/recent)).

#### Sentry dotagents

- **Model:** "Declare skills, MCP servers, hooks, subagents, and plugins in `agents.toml` — dotagents wires them into every agent tool on your team." Skills live in `.agents/skills/` and are symlinked into `.claude/skills/` and other agent directories ([README](https://github.com/getsentry/dotagents/blob/main/README.md)).
- **Install:** global scope (`~/.agents/`) is the default. Project scope uses `npx @sentry/dotagents --project add getsentry/skills find-bugs`, then collaborators run `--project install`. Sources can be GitHub, GitLab, any git server, "well-known HTTPS skill sources" or local paths, pinned as `source@ref` ([README](https://github.com/getsentry/dotagents/blob/main/README.md)). "There is no separate update command"; `install` refreshes ([guide.mdx](https://github.com/getsentry/dotagents/blob/main/docs/src/content/docs/guide.mdx)).
- **Agents and asset paths:** claude (MCP `.mcp.json`, hooks `.claude/settings.json`, subagents `.claude/agents/*.md`), cursor (`.cursor/hooks.json`), codex (MCP `.codex/config.toml`, subagents `.codex/agents/*.toml`, no hooks), copilot, grok, vscode, opencode, pi, antigravity and augment ([README](https://github.com/getsentry/dotagents/blob/main/README.md)).
- **Hooks:** declared inline as `[[hooks]] event = "PreToolUse" matcher = "Bash" command = "…"`. The example has no `source` field ([guide.mdx](https://github.com/getsentry/dotagents/blob/main/docs/src/content/docs/guide.mdx)). Plugins can carry native hooks, which are "never leak[ed] into unrelated targets" ([README](https://github.com/getsentry/dotagents/blob/main/README.md)).
- **Plugins:** the canonical format is an Agent Plugins v1 bundle installed into `.agents/plugins/<name>/`. dotagents generates `.claude-plugin/marketplace.json`, `.github/plugin/marketplace.json`, `.cursor-plugin/marketplace.json` and `.agents/plugins/marketplace.json`. Claude Code, Copilot, Codex and Cursor "need one more step: add the generated marketplace and install the plugin in the client" ([README](https://github.com/getsentry/dotagents/blob/main/README.md)).
- **Lock and git:** the lock schema records `source`, `resolved_url`, `resolved_path`, `resolved_ref` and `resolved_commit`, with the comment "Informational only — records the commit installed. Not used for resolution." There is no content-hash field ([lockfile/schema.ts](https://github.com/getsentry/dotagents/blob/main/packages/dotagents/src/lockfile/schema.ts)). The root `.gitignore` gets `agents.lock` and `.agents/.gitignore` ("do not commit these files"), and `.agents/.gitignore` lists every managed skill, subagent and plugin ([gitignore/writer.ts](https://github.com/getsentry/dotagents/blob/main/packages/dotagents/src/gitignore/writer.ts)).
- **Trust:** "By default, any source is allowed." A `[trust]` section restricts sources to listed GitHub orgs or hosts ([dotagents guide](https://dotagents.sentry.dev/guide/)).
- **Activity:** 3.5.0 on 2026-11-22, last commit 2026-12-06, MIT, 270 stars (GitHub API). `@sentry/dotagents`: 66,977 npm downloads a week ([npm API](https://api.npmjs.org/downloads/point/last-week/@sentry/dotagents)).

#### GitHub CLI `gh skill`

- **Launch:** "`gh skill` (Public Preview)" arrived in gh v2.90.0 on 2026-04-16 with `search`, `preview`, `install`, `--pin`, `update --all` and `publish --dry-run`. `publish` "validates skills against the Agent Skills specification and checks remote settings like tag protection and immutable releases" ([release v2.90.0](https://github.com/cli/cli/releases/tag/v2.90.0)). The manual still says "in preview and subject to change without notice" ([gh skill](https://cli.github.com/manual/gh_skill)).
- **Install:** `gh skill install OWNER/REPO skill` installs at `--scope project` (the default) or `user`, or into `--dir`. There are 49 `--agent` values, and the default agent non-interactively is `github-copilot`. "Several agents (including GitHub Copilot, Cursor, Codex, Gemini CLI, Antigravity, Amp, Cline, OpenCode, and Warp) share the `.agents/skills` directory" ([gh skill install](https://cli.github.com/manual/gh_skill_install)).
- **Versions:** with no version given, it resolves the "Latest tagged release … [then] Default branch HEAD". `@VERSION` or `--pin` takes a tag or SHA. "Installed skills have source tracking metadata injected into their frontmatter … [which] enables `gh skill update` to detect changes." No lockfile is described. Discovery uses `skills/*/SKILL.md` ([gh skill install](https://cli.github.com/manual/gh_skill_install)).
- **License and activity:** cli/cli is MIT with 47,596 stars; latest release v2.106.1 on 2026-12-04 (GitHub API).

#### rulesync

- **Model:** "generates configuration files for various AI development tools from unified AI rule files", covering rules, ignore, MCP, commands, subagents, skills, hooks and permissions, with about 75 targets in its README tables, counting plugin variants ([README](https://github.com/dyoshikawa/rulesync/blob/main/README.md)).
- **Remote sources:** `rulesync add anthropics/skills --skills skill-creator`, or a `sources` list in `rulesync.jsonc`, fetches rules, skills, commands and subagents over GitHub, git or (experimentally) npm transports. Fetched files go to `.rulesync/**/.curated/`, which is "automatically added to `.gitignore`". The lock is `rulesync.lock` (commit SHA per source), with `--frozen`, `--update` and `--outdated` flags ([declarative-sources.md](https://github.com/dyoshikawa/rulesync/blob/main/docs/guide/declarative-sources.md)).
- **No remote hooks, by design:** "MCP servers, hooks, and permissions cannot be installed from `sources`. Installing them from a remote source would let that source run commands on each developer's machine or widen what agents may do without asking." Tool-specific frontmatter (`hooks`, `mcpServers`, `allowed-tools` and others) is stripped from fetched files ([declarative-sources.md](https://github.com/dyoshikawa/rulesync/blob/main/docs/guide/declarative-sources.md)).
- **Interop modes:** `install --mode apm` reads `apm.yml` and writes `rulesync-apm.lock.yaml`. `--mode gh` installs "matching `gh skill install`", injects provenance frontmatter and writes a committed `rulesync-gh.lock.yaml` ([declarative-sources.md](https://github.com/dyoshikawa/rulesync/blob/main/docs/guide/declarative-sources.md)).
- **Activity:** v43.20.1 on 2026-12-05, 29 releases since 2026-11-01, last commit 2026-12-08, MIT, 1,697 stars (GitHub API). 441,320 npm downloads a week ([npm API](https://api.npmjs.org/downloads/point/last-week/rulesync)).

#### Ruler

- **Model:** distributes rules from a local `.ruler/` folder ("Centralise Your AI Coding Assistant Instructions") to the 33 agents and formats in its table, with "MCP Server Propagation". Skills support is "experimental, default: enabled" and subagents support is "experimental, default: disabled". The README describes no remote install, lockfile or hooks ([README](https://github.com/intellectronica/ruler/blob/main/README.md)).
- **Activity:** v0.3.46 on 2026-10-22, last commit 2026-11-22, MIT, 3,014 stars (GitHub API). 224,161 npm downloads a week ([npm API](https://api.npmjs.org/downloads/point/last-week/@intellectronica/ruler)).

#### Claude Code Templates (aitmpl.com)

- **Model:** "An open catalog of components for Claude Code, installable with one command": more than 1,980 components, including 918 skills, 422 agents, 288 commands, 119 MCPs, 80 settings and 63 hooks. `npx claude-code-templates@latest --skill … --agent … --hook … --mcp …`; "The CLI writes each file to the right place and merges existing configuration instead of overwriting it." Claude Code only. The README describes no lockfile or update command; 1.31.0 removed the `--update-agent` and `--remove-agent` flags ([README](https://github.com/davila7/claude-code-templates/blob/main/README.md)).
- **Activity:** npm 1.33.1 (modified 2026-11-10), last commit 2026-12-08, MIT, 34,897 stars (GitHub API, `npm view`). 6,209 npm downloads a week ([npm API](https://api.npmjs.org/downloads/point/last-week/claude-code-templates)).

#### OpenSkills, SkillKit and the long tail

- **OpenSkills:** `npx openskills install anthropics/skills`, then `sync`, which writes an `<available_skills>` block into `AGENTS.md` "so any agent that can read `AGENTS.md` can use Claude Code skills". It installs to `./.claude/skills` or `./.agent/skills` (`--universal`), and `openskills update` refreshes from the recorded source ([README](https://github.com/numman-ali/openskills/blob/main/README.md)). Licensed Apache-2.0 per its LICENSE file; the GitHub API reports NOASSERTION. Last release v1.5.0 on 2026-01-17 and last commit 2026-01-18, so about 11 months without activity. 10,838 stars, 4,997 npm downloads a week.
- **SkillKit:** "the package manager for AI agent skills … Ship to 46 agents at once", with `translate` between agent formats ([README](https://github.com/rohitg00/skillkit)). Apache-2.0; last release v1.24.0 on 2026-04-21; last commit 2026-06-02; 1,594 stars; 378 npm downloads a week.
- **vibe-rules:** saves and loads rules into editors, and `vibe-rules install cursor` finds npm packages with `llms` exports ([README](https://github.com/FutureExcited/vibe-rules)). MIT; last commit 2025-08-21; 23,184 npm downloads a week.
- **Small lockfile tools,** each under 20 stars (GitHub API): skiletto, skills-lock, sklock, skillfold, skillsrc and agentskills-cli.

#### Codex `$skill-installer` (the installer-skill precedent)

- **What it is:** a system skill that "Install[s] Codex skills into $CODEX_HOME/skills from a curated list or a GitHub repo path". It runs `scripts/list-skills.py` and `scripts/install-skill-from-github.py --repo … --path …`. It uses direct download with a git sparse-checkout fallback and "Aborts if the destination skill directory already exists". Options are `--ref` (default `main`), `--dest` and `--method` ([SKILL.md](https://github.com/openai/skills/blob/main/skills/.system/skill-installer/SKILL.md)).
- **Constraints:** "All of these scripts use network, so when running in the sandbox, request escalation when running them." There is no lockfile, update or remove command. It installs at user scope by default (`~/.codex/skills`) ([SKILL.md](https://github.com/openai/skills/blob/main/skills/.system/skill-installer/SKILL.md)).
- **Status:** the openai/skills README says "This repository is deprecated. For current Codex skill and plugin examples, use the OpenAI Plugins repository" ([openai/skills](https://github.com/openai/skills)). The skill's LICENSE.txt is Apache-2.0, and the repo has no top-level license (GitHub API). 29,372 stars; last push 2026-10-28.

#### Vendor plugin systems (contrast)

- **Claude Code plugin marketplaces:** a catalog is `.claude-plugin/marketplace.json` with `name`, `owner` and `plugins[]`. Each entry has a `name` and a `source`: a relative path, `github`, `git-subdir`, `url`, `archive`, `npm` or `command` ([plugin-marketplaces](https://code.claude.com/docs/en/plugin-marketplaces)). Installed plugins are copied "into its cache". Users get updates when "its computed version changes" (`plugin.json` `version`, else the marketplace entry, else commits). Background auto-update "is off for your marketplace by default". A team shares a marketplace by committing `.claude/settings.json` after `claude plugin marketplace add … --scope project` ([host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace.md)).
- **Claude Code skill folder as a plugin:** "add a `.claude-plugin/plugin.json` to a personal or project skill folder and Claude Code can load it as a plugin named `<name>@skills-dir` with its own agents, hooks, and MCP servers". In a project, this requires accepting the workspace trust dialog ([skills](https://code.claude.com/docs/en/skills)). So a committed `.claude/skills/<x>/` folder can carry Claude hooks without a marketplace.
- **Codex plugins:** plugins can contain "skills, MCP servers, browser extensions, and hooks". You install them via `/plugins` from a configured marketplace, including "a repo marketplace for a project or team" ([learn.chatgpt.com/docs/plugins](https://learn.chatgpt.com/docs/plugins), redirected from developers.openai.com/codex/plugins).
- **Gemini CLI extensions:** "package prompts, MCP servers, custom commands, themes, hooks, sub-agents, and agent skills"; `gemini extensions install https://github.com/…`; there is a gallery at geminicli.com/extensions/browse ([Gemini CLI extensions](https://geminicli.com/docs/extensions/)).
- **GitHub Copilot CLI plugins:** agents, skills, hooks (`hooks.json`), MCP (`.mcp.json` legacy, or `mcp.json` "in Agent Plugins 1.0") and LSP. Installed `PLUGIN-NAME@MARKETPLACE-NAME` from a registered marketplace. Copilot-specific parts sit in a `com.github.copilot` directory that "Other clients ignore" ([about CLI plugins](https://docs.github.com/en/copilot/concepts/agents/copilot-cli/about-cli-plugins)).
- **Pattern:** every vendor system carries hooks, but each works for one vendor and keeps installed plugins in a per-user cache, not as files committed to the repo.

#### Formats and registries (analogues for catalog and package design)

- **Agent Skills:** the `SKILL.md` specification that every tool above installs ([agentskills/agentskills](https://github.com/agentskills/agentskills); Apache-2.0, 27,979 stars).
- **Agent Plugins:** "an open, vendor-neutral standard for packaging reusable components … into portable plugins". "The published 1.0 specification defines a portable package format for Agent Skills and MCP servers; the 1.1.0 working draft adds portable hooks" ([README](https://github.com/agentplugins/agent-plugins-spec)). The 1.1.0 draft defines `hooks.json` at the plugin root with events `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse` and `Stop` ([spec/1.1.0.md](https://github.com/agentplugins/agent-plugins-spec/blob/main/spec/1.1.0.md); last changed 2026-12-04). MAINTAINERS.md lists maintainers affiliated with Amazon, Cursor, Google DeepMind, Microsoft, OpenAI and Vercel, and none with Anthropic ([MAINTAINERS.md](https://github.com/agentplugins/agent-plugins-spec/blob/main/MAINTAINERS.md)). The specification text is CC-BY-4.0 and the schemas and code are Apache-2.0 ([LICENSE.md](https://github.com/agentplugins/agent-plugins-spec/blob/main/LICENSE.md)). 1,505 stars; repo created 2026-04-03.
- **MCP Registry:** "MCP registries are _metaregistries_. They host metadata about packages, but not the package code or binaries". It expects clients to "pull from _subregistries_" such as Smithery and PulseMCP ([ecosystem-vision.md](https://github.com/modelcontextprotocol/registry/blob/main/docs/design/ecosystem-vision.md)). The README's latest status note (2025-10-24) is an "API freeze (v0.1)" ([README](https://github.com/modelcontextprotocol/registry)). The live API returns each server version with `_meta…official.isLatest`, `status` and `publishedAt` ([API sample](https://registry.modelcontextprotocol.io/v0.1/servers?limit=1)). Latest release v1.8.23 on 2026-12-06; 7,543 stars; licensing "transition from the MIT License to the Apache License, Version 2.0" ([LICENSE](https://github.com/modelcontextprotocol/registry/blob/main/LICENSE)).
- **Agent churn is real.** RooCodeInc/Roo-Code is archived (last push 2026-05-15, GitHub API), so a tool's agent table needs ongoing upkeep. rulesync's README tracks several such deprecations ([README](https://github.com/dyoshikawa/rulesync/blob/main/README.md)).

## Could the hub adopt one?

The hub's stated needs, as given in the ticket: one cross-platform bootstrap command; an installer skill that adds, updates and removes packages; packages that may include hooks and other assets as well as skills; packages committed into the user's repository; a project lockfile; a hub catalog listing latest versions; one pull for a selection; and coverage of every agent. Each option below is set against those needs. These are options, not a recommendation.

### Option A: wrap Vercel `skills` as the engine

The installer skill would be a thin skill, like `find-skills`, that runs `npx skills add|update|remove|install`, with `skills-lock.json` as the lockfile.

- **Gains:** the widest agent coverage (79 targets) and the largest user base (about 5.3M downloads a week). Committed project installs fit the hub's commit model. A committed lock with commit pinning, a content hash, frozen restore, private-repo authentication and a library API already exist. Multi-skill selection from one source happens in one command. MIT, so it can be forked.
- **Gives up:** **hooks and every non-skill asset.** Hooks are not installed, and Claude plugin manifests and hooks are lost on install (open [#2609](https://github.com/vercel-labs/skills/issues/2609)). The hub would also give up its own version semantics: the lock tracks commits and refs, not catalog versions, so "compare with the catalog's latest version" would need a layer on top. Other costs: Node.js ≥ 22.20 on every machine; telemetry and audit calls to skills.sh unless the user disables them; and product direction set by Vercel Labs.

### Option B: adopt Microsoft APM as the engine

- **Gains:** the most complete asset coverage, including hooks for Copilot, Claude, Cursor, Codex, Gemini, Windsurf and Kiro. A documented, versioned lockfile with commit, per-package and per-file hashes. Transitive dependencies. An approval gate for hooks and MCP. Marketplace output for Claude, Copilot and Codex from one `apm.yml`. Dependabot and Renovate support. Apache-2.0.
- **Gives up:** a single-command bootstrap without a prerequisite, because users must install the `apm` binary (brew, curl, irm, pip, winget or scoop) first. Hub packages would have to be shaped as APM packages. APM treats deployed files as derived ("committing … is optional"), which is compatible with the commit model but not its default. Version 0.39.x is pre-1.0 and changes fast (11 releases in five weeks). Hooks are skipped for OpenCode and grok-build. Roadmap control sits with a Microsoft-hosted project.

### Option C: adopt Sentry dotagents as the engine

- **Gains:** skills, MCP, subagents, plugins and (inline) hooks for 10 agents; Agent Plugins bundle support; trust allow-lists; MIT.
- **Gives up:** its project model is the **opposite of the hub's commit model**. Installed files and `agents.lock` are gitignored, and the lock's commit is "informational only" with no content hash. Hooks are written in the user's `agents.toml`, not delivered by a package. Its adoption is smaller (270 stars, about 67k downloads a week), and it needs Node.js.

### Option D: rely on `gh skill`

- **Gains:** nothing extra to install for users who already have `gh`; 49 agent targets; tag or SHA pinning; publisher checks for tag protection and immutable releases.
- **Gives up:** skills only, still in preview, and no lockfile (state lives in each `SKILL.md`'s frontmatter, which changes the installed file). Sources are GitHub only. It needs `gh` on every machine.

### Option E: adopt formats, build the installer

The hub keeps its own installer skill but reuses published formats.

- **Catalog:** use Claude's `marketplace.json`, which Vercel `skills`, APM, dotagents and Claude Code can all read, or a metaregistry model like the MCP Registry's (metadata only, `isLatest` per version).
- **Package:** Agent Skills for skills; Agent Plugins 1.0 for skills plus MCP; the 1.1.0 draft for portable hooks, accepting that it is still a working draft.
- **Lockfile:** either `skills-lock.json` v2, whose hash algorithm and test vectors are published so the hub could produce compatible hashes, or `apm.lock.yaml`, which has a published spec.
- **Gains:** full control, including hooks and per-agent hook translation; no runtime dependency on a third party; interoperability where the formats are shared.
- **Gives up:** the hub must build and maintain per-agent path and hook mappings itself. Those tables are large and change monthly: Vercel lists 79 agents, APM about 10 hook formats, and agents are being archived. It also loses the network effects of the established tools.

### Option F: be a source the others can install from, whatever the hub's own installer does

Laying the hub out as `skills/<name>/SKILL.md`, with a `.claude-plugin/marketplace.json`, means `npx skills add`, `gh skill install`, `apm install` and `dotagents add` can install from it. Each of these discovers skills by convention or marketplace manifest ([vercel creating-skills](https://github.com/vercel-labs/skills/blob/main/docs/creating-skills.md); [gh skill install](https://cli.github.com/manual/gh_skill_install); [APM coming-from](https://github.com/microsoft/apm/blob/main/docs/src/content/docs/getting-started/coming-from.md); [dotagents README](https://github.com/getsentry/dotagents/blob/main/README.md)).

- **Gains:** skills-only coverage at no extra cost for users of those tools. This can be combined with any of Options A to E.
- **Gives up:** hub-specific behaviour (hooks, lockfile semantics, catalog versions) only applies to users of the hub's own installer.

### Cross-cutting trade-offs

- **Hooks:** of the cross-agent tools, only APM and dotagents install hooks, and only APM installs them *from a package*. rulesync's refusal and APM's approval gate show that remote hooks are treated as a security decision. The hub will need a stance on approving hooks whichever engine it picks.
- **Where the installer runs:** Codex's installer skill needs sandbox escalation for network access ([SKILL.md](https://github.com/openai/skills/blob/main/skills/.system/skill-installer/SKILL.md)). An installer skill that shells out to `npx`, `apm`, `gh` or Python inherits each agent's permission model and the user's installed runtimes.
- **Skill directories:** `.agents/skills/` plus `.claude/skills/` covers 25 of the 77 agent IDs in Vercel's table. Most of the rest need a directory of their own ([docs/agents.md](https://github.com/vercel-labs/skills/blob/main/docs/agents.md)). Hooks have no equivalent shared location.

## Unverified

- **SkillKit:** its claims ("46 agents", "400K+ skills across 31 sources", format translation) were not tested. Its README was searched only for "lock" and "hook".
- **APM:** the Thoughtworks Technology Radar "Trial" placement and "OpenAPM v0.1 … with conformance tests" come from APM's README, not from the radar or the spec.
- **dotagents:** the minimum Node.js version for end users. The README's "Node.js 20+" is under Contributing.
- **Tessl:** where installs land, which agents it supports, the license terms (npm says only "SEE LICENSE.md", with no public repository URL) and whether an account is required. The docs page did not state them.
- **Codex plugins:** where installed plugins live on disk and how versions and updates work; the docs page does not say. Codex reading `.agents/plugins/marketplace.json` is stated only by dotagents' README, not confirmed in OpenAI docs.
- **Gemini CLI extensions:** install location and update model (not on the page fetched). The same page says Gemini CLI "was replaced by Antigravity CLI for unpaid tier and Google One users on June 18th, 2026"; this was not checked further.
- **GitHub Copilot CLI plugins:** the exact install command and repository marketplace path. The docs page did not give them; `.github/plugin/marketplace.json` comes only from dotagents' README.
- **rulesync README ecosystem notes:** its README says Continue "is end of life" and its repository "read-only". The GitHub API shows continuedev/continue **not archived**, with a push on 2026-12-08, so that claim is contradicted. Its claim that Firebender shut down was not checked.
- **skills.sh:** whether listing is by submission or automatic. The docs describe only telemetry-based ranking.
- **rulesync outputs:** whether rulesync expects generated per-tool outputs to be committed was not confirmed. Only `.curated/` being gitignored was.
- **Claude Code Templates:** update and remove behaviour after 1.31.0 (the README defers to the CHANGELOG, which was not read).
- **Smithery:** why `smithery-ai/cli` now resolves to `arcadeai-labs/smithery-cli` (the GitHub API shows the redirect; no ownership change was confirmed). Smithery's skills registry contents were not examined.
- **Long-tail lockfile tools** (skiletto, skills-lock, sklock, skillfold, skillsrc, agentskills-cli): features come from search-result snippets only. Only star counts were checked.
- **Download counts:** npm and PyPI counts include CI, mirrors and bots and are not unique users. The skills.sh install counts come from the vendor's own telemetry.

## Sources

Repositories and code (read via `gh api`):
- https://github.com/vercel-labs/skills — README.md, docs/commands.md, docs/agents.md, docs/creating-skills.md, docs/api.md, docs/troubleshooting.md, src/lock/local.ts, skills/find-skills/SKILL.md
- https://github.com/vercel-labs/skills/issues/1231, https://github.com/vercel-labs/skills/issues/2609, https://github.com/vercel-labs/skills/issues/755, https://github.com/vercel-labs/skills/issues/1155
- https://github.com/microsoft/apm — README.md, docs/src/content/docs/consumer/install-packages.md, getting-started/coming-from.md, producer/publish-to-a-marketplace.mdx, reference/registry-http-api.md
- https://github.com/getsentry/dotagents — README.md, docs/src/content/docs/guide.mdx, packages/dotagents/src/lockfile/schema.ts, packages/dotagents/src/gitignore/writer.ts
- https://github.com/cli/cli/releases/tag/v2.90.0
- https://github.com/dyoshikawa/rulesync — README.md, docs/guide/declarative-sources.md
- https://github.com/intellectronica/ruler
- https://github.com/davila7/claude-code-templates
- https://github.com/numman-ali/openskills
- https://github.com/rohitg00/skillkit
- https://github.com/antfu/skills-npm
- https://github.com/FutureExcited/vibe-rules
- https://github.com/openai/skills — README.md, skills/.system/skill-installer/SKILL.md
- https://github.com/openai/plugins
- https://github.com/arcadeai-labs/smithery-cli
- https://github.com/modelcontextprotocol/registry — README.md, LICENSE, docs/design/ecosystem-vision.md
- https://github.com/agentplugins/agent-plugins-spec — README.md, spec/1.1.0.md, MAINTAINERS.md, LICENSE.md
- https://github.com/agentskills/agentskills
- https://github.com/RooCodeInc/Roo-Code, https://github.com/continuedev/continue (archive status only)
- https://github.com/kumekay/skiletto, https://github.com/luisalima/skills-lock, https://github.com/artieax/sklock, https://github.com/byronxlg/skillfold, https://github.com/jordi9/skillsrc, https://github.com/mysticmind/agentskills-cli (metadata only)

Documentation sites:
- https://microsoft.github.io/apm/reference/targets-matrix/
- https://microsoft.github.io/apm/reference/lockfile-spec/
- https://dotagents.sentry.dev/guide/
- https://cli.github.com/manual/gh_skill
- https://cli.github.com/manual/gh_skill_install
- https://skills.sh/ and https://skills.sh/docs
- https://code.claude.com/docs/en/plugin-marketplaces
- https://code.claude.com/docs/en/plugins/host-marketplace.md
- https://code.claude.com/docs/en/skills
- https://learn.chatgpt.com/docs/plugins (redirect target of https://developers.openai.com/codex/plugins)
- https://geminicli.com/docs/extensions/
- https://docs.github.com/en/copilot/concepts/agents/copilot-cli/about-cli-plugins
- https://docs.tessl.io/tutorials/using-tessl-as-a-package-manager
- https://agent-plugins.org/
- https://registry.modelcontextprotocol.io/v0.1/servers?limit=1

Adoption data:
- https://api.npmjs.org/downloads/point/last-week/ for skills, @sentry/dotagents, rulesync, @intellectronica/ruler, claude-code-templates, openskills, skillkit, skills-npm, vibe-rules, @smithery/cli, smithery, @tessl/cli
- https://pypistats.org/api/packages/apm-cli/recent
- GitHub REST API (`repos`, `releases`, `commits` endpoints) for stars, licenses, release and commit dates, queried 2026-12-07
