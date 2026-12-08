# Agent landscape: where each agent loads skills, and what else it can load

Research for issue #80. All sources were read on 2026-12-07. Each claim links to the page it came from (reference links are listed under [Sources](#sources)).

## Question

Which AI coding agents read the open skill format (`SKILL.md`, Agent Skills)? Where does each look for project-level skills? Which other project-level asset types does each support (hooks, subagents, slash commands, rules or instruction files, MCP server config), and in what file format and location? The agents in scope are Claude Code, OpenAI Codex, Cursor, Gemini CLI, GitHub Copilot (the VS Code agent and the cloud/coding agent), Windsurf, OpenCode, Amp, Goose, Cline and Kiro, plus the agents that agentskills.io lists as adopters.

## Short answer

- **All 11 agents in scope read `SKILL.md`.** Only `name` and `description` work the same everywhere ([AS-spec]). The optional fields differ by agent. Examples are Claude Code's `context: fork`/`hooks`/`paths`, Codex's sidecar `agents/openai.yaml`, Amp's `mcpServers`, Devin's `triggers`/`permissions`, and OpenCode's `metadata.opencode/autoinvoke`.
- **No single project skills folder is read by every agent.**
  - `.agents/skills/` is read by the most agents: Codex (its *only* location), Gemini CLI, Copilot, Cursor, OpenCode, Amp, Goose, Devin/Windsurf, Kiro CLI ≥3.7.1, and most long-tail clients. Claude Code's skills docs list only `.claude/` locations ([CC-skills]).
  - `.claude/skills/` comes second: Claude Code, Copilot, Cursor, OpenCode, Amp, Goose, Cline and Devin read it. Codex, Gemini CLI and Kiro don't document reading it.
  - So to reach every agent in scope today, a package has to exist in at least `.agents/skills/` **and** `.claude/skills/`. Kiro IDE also needs `.kiro/skills/`, because its `.agents/skills/` support is documented for the CLI only.
- **Every agent has hooks, but there is no portable hook file.** There are two kinds:
  - Declarative JSON: Claude Code, Codex, Cursor, Gemini CLI, Copilot, Devin, Goose and Kiro.
  - Code plugins (TypeScript/JavaScript): OpenCode, Amp and Cline.

  Claude Code's `hooks` block in `.claude/settings.json` has become a de facto shared format. Cursor ([CU-3p]), Copilot CLI and VS Code ([GH-hooks], [VS-hooks]) and Devin ([DV-hooks]) read it directly.
- **A vendor-neutral packaging standard now exists: Agent Plugins** ([AP-site]). It defines a `plugin.json` manifest plus `skills/`, `mcp.json` and (in the 1.1.0 working draft) `hooks.json`, with five portable hook events. Its steering-committee organisations are Amazon, Cursor, Google DeepMind, Microsoft, OpenAI and Vercel ([AP-maint]). Kiro "powers" already use it ([KI-powers]).
- **`AGENTS.md` is the closest thing to a universal instruction file.** Codex, Cursor, Copilot, OpenCode, Amp, Goose, Devin, Kiro and Cline read it natively. Claude Code reads it only when no `CLAUDE.md` exists (v2.1.277+, by default) ([CC-mem]). Gemini CLI reads it only if `context.fileName` is configured ([GM-md]).
- **There is no common project-level MCP file.** Each agent uses its own: `.mcp.json`, `.cursor/mcp.json`, `.codex/config.toml`, `.gemini/settings.json`, `.devin/mcp_config.json`, `opencode.json`, `.amp/settings.json` or `.kiro/settings/mcp.json`. The Copilot cloud agent takes MCP config only from repository settings in the GitHub UI ([GH-mcp]). For Goose and Cline, only user-level MCP config is documented.
- **Custom slash commands are being folded into skills.**
  - Claude Code merged its commands into skills ([CC-skills]).
  - Codex deprecated custom prompts ([CX-prompts]).
  - Cursor ships a `/migrate-to-skills` command ([CU-skills]).
  - VS Code's Copilot harness doesn't run `.prompt.md` files ([VS-prompts]).
  - Devin Local doesn't support Windsurf workflows ([DV-cascade]).
- **Precedence on name clashes is not uniform.** The spec's guide says project overrides user ([AS-impl]). Claude Code (personal over project) ([CC-skills]), Cline (global over project) ([CL-skills]) and Amp (first match wins, user paths searched first) ([AM-skills]) do the opposite.
- **Project assets are often trust-gated.** Codex (trusted projects, plus per-hook hash trust), Gemini CLI (trusted folders), Claude Code (workspace trust), Junie (trusted projects for `.agents/skills`), Devin (Restricted Mode) and Amp (approval for workspace MCP) all hold back committed assets until the user approves them. Committed hooks may stay inert until then.
- **The landscape is churning monthly.**
  - Windsurf became Devin Desktop on 2026-06-02 ([DV-faq]).
  - `cursor.com/docs` now permanently redirects to `docs.grok.com/build/...` ("Grok Build").
  - OpenCode is on v2, and v1 plugins don't run there ([OC-migrate]).
  - Kiro replaced its hook format in IDE 1.0/CLI V3 ([KI-v1hooks]).
  - VS Code's Local harness is deprecated and will be removed by February 2027 ([VS-harness]).

## Findings

### Table A: skills

| Agent | Skill support (since) | Project skill paths | User skill paths | `.agents/skills`? | `.claude/skills`? |
|---|---|---|---|---|---|
| **Claude Code** | Yes. Skills since 2025-10-16 ([AN-blog]); follows the open standard ([CC-skills]) | `.claude/skills/<name>/SKILL.md`; nested `<subdir>/.claude/skills/`; `--add-dir` dirs; legacy `.claude/commands/*.md` ([CC-skills]) | `~/.claude/skills/`; enterprise managed dir ([CC-skills]) | Not documented | Native |
| **OpenAI Codex** (CLI, IDE) | Yes. Changelog 2025-12-19 ([CX-log]) | `.agents/skills` in CWD, each parent up to the repo root, and `$REPO_ROOT/.agents/skills` ([CX-skills]) | `$HOME/.agents/skills`; admin `/etc/codex/skills`; bundled system skills ([CX-skills]) | Native (only path) | Not documented |
| **Cursor** (docs now "Grok Build", Agents Window) | Yes. On agentskills.io at launch, Dec 2025 ([AS-hist0]) | `.agents/skills/`, `.cursor/skills/`, nested copies anywhere in the repo (scoped to that subtree); compat `.claude/skills/`, `.codex/skills/` ([CU-skills]) | `~/.agents/skills/`, `~/.cursor/skills/`; compat `~/.claude/skills/`, `~/.codex/skills/` ([CU-skills]) | Yes | Yes (compat) |
| **Gemini CLI** | Yes. Introduced v0.24.0 (2026-01-14); on by default v0.26.0 (2026-01-27) ([GM-log]) | `.gemini/skills/` or `.agents/skills/`; the alias wins within a tier ([GM-skills]) | `~/.gemini/skills/` or `~/.agents/skills/` ([GM-skills]) | Yes | Not documented |
| **GitHub Copilot** (cloud agent, CLI, app, code review, IDE agent modes) | Yes. 2025-12-18 for coding agent, CLI and VS Code Insiders ([GH-log]) | `.github/skills`, `.claude/skills`, `.agents/skills` ([GH-skills]) | `~/.copilot/skills`, `~/.agents/skills`; cloud sessions use `.copilot/skills` in a dotfiles repo ([GH-skills]) | Yes | Yes |
| **VS Code** (per harness) | Yes | Copilot harness `.github/skills/`; Claude harness `.claude/skills/`; Codex harness `.agents/skills/`; Local (deprecated) also `.claude/skills/`, `.agents/skills/` ([VS-skillsref]) | `~/.copilot/skills/`, `~/.claude/skills/`, `~/.agents/skills/` by harness ([VS-skillsref]) | Yes (Codex and Local harnesses) | Yes (Claude and Local harnesses) |
| **Windsurf → Devin Desktop** (Devin Local agent, Devin CLI) | Yes. Not on agentskills.io; start date not found | `.devin/skills/`, `.agents/skills/`, legacy `.windsurf/skills/` ([DV-cust]); CLI also `.kiro/skills/` and imports `.claude/skills/`, `.github/skills/`, `.codex/skills/` ([DV-skills], [DV-import]) | `~/.config/devin/skills/` (`%APPDATA%\devin\skills` on Windows), `~/.agents/skills/`, `~/.codeium/<channel>/skills/`, `~/.kiro/skills/` ([DV-skills]) | Yes | Yes (import) |
| **OpenCode** (v2) | Yes. On agentskills.io at launch ([AS-hist0]) | `.opencode/skills` in every dir from CWD to filesystem root; compat `.claude/skills`, `.agents/skills`; extra paths or **HTTP catalogs** via the `skills` array in `opencode.json` ([OC-skills]) | `~/.config/opencode/skills`; compat `~/.claude/skills`, `~/.agents/skills` ([OC-skills]) | Yes | Yes |
| **Amp** | Yes. On agentskills.io at launch ([AS-hist0]) | `.agents/skills/` (and parents), `.claude/skills/` ([AM-skills]) | `~/.config/agents/skills/`, `~/.agents/skills/`, `~/.config/amp/skills/`, `~/.claude/skills/`, `~/.claude/plugins/cache/`, plus server-side personal and workspace skill repos ([AM-skills]) | Native | Yes |
| **Goose** | Yes. On agentskills.io at launch ([AS-hist0]) | `.agents/skills/` (recommended); backcompat `.goose/skills/`, `.claude/skills/` ([GO-skills]) | `~/.agents/skills/`, `~/.claude/skills/`, plugin skills in `~/.agents/plugins/<name>/` ([GO-skills]) | Native | Yes |
| **Cline** | Yes. Not on agentskills.io; start date not found | `.cline/skills/` (recommended), `.clinerules/skills/`, `.claude/skills/` ([CL-skills]); config page also lists `.agents/skills/` ([CL-config]) | `~/.cline/skills/` ([CL-skills]); config page also `~/.agents/skills/` ([CL-config]) | Conflicting docs (see Unverified) | Yes |
| **Kiro** (IDE, CLI, Web, Mobile) | Yes. Added to agentskills.io 2026-03-19 ([AS-hist1]) | `.kiro/skills/`; CLI ≥3.7.1 also `.agents/skills/`, and `.kiro` wins on a clash ([KI-skills]) | `~/.kiro/skills/` (IDE, CLI); CLI ≥3.7.1 also `~/.agents/skills/` ([KI-skills]) | CLI ≥3.7.1 only | Not documented |

### Table B: other project-level assets

| Agent | Instructions / rules | Subagents | Slash commands | MCP (project) | Hooks (project config) |
|---|---|---|---|---|---|
| **Claude Code** | `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules/*.md`; `AGENTS.md` only when no `CLAUDE.md` (default) ([CC-mem]) | `.claude/agents/*.md` (Markdown + YAML) ([CC-sub]) | Merged into skills; `.claude/commands/*.md` still works ([CC-skills]) | `.mcp.json` (`mcpServers`) ([CC-mcp]) | `hooks` in `.claude/settings.json` / `.claude/settings.local.json`; also skill/subagent frontmatter and plugin `hooks/hooks.json` ([CC-hooks]) |
| **Codex** | `AGENTS.md` / `AGENTS.override.md`, root → CWD, 32 KiB default cap ([CX-agentsmd]) | `.codex/agents/*.toml` ([CX-sub]) | Custom prompts deprecated; user-only `~/.codex/prompts/` ([CX-prompts]) | `[mcp_servers.<name>]` in `.codex/config.toml` (trusted projects) ([CX-mcp], [CX-config]) | `.codex/hooks.json` or `[hooks]` in `.codex/config.toml` (trusted projects) ([CX-hooks]) |
| **Cursor / Grok Build** | `.cursor/rules/*.mdc` (plain `.md` ignored), `AGENTS.md` ([CU-rules]) | `.cursor/agents/`; compat `.claude/agents/`, `.grok/agents/` ([CU-sub]) | Commands exist; `~/.cursor/commands/` documented ([CU-cust]); migrating to skills ([CU-skills]) | `.cursor/mcp.json` ([CU-mcp]) | `.cursor/hooks.json` (`"version": 1`); also Claude Code settings hooks ([CU-hooks], [CU-3p]) |
| **Gemini CLI** | `GEMINI.md` (hierarchical); `context.fileName` can add `AGENTS.md` ([GM-md]) | `.gemini/agents/*.md` ([GM-sub]) | `.gemini/commands/*.toml` (subdirs become namespaces) ([GM-cmd]) | `mcpServers` in `.gemini/settings.json` ([GM-mcp]) | `hooks` in `.gemini/settings.json` ([GM-hooks]) |
| **GitHub Copilot** | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` (`applyTo`), `AGENTS.md`; `CLAUDE.md` / `GEMINI.md` at root ([GH-instr]) | `.github/agents/*.agent.md`; VS Code also `.claude/agents/*.md` ([VS-agentsref], [GH-agents]) | `.github/prompts/*.prompt.md` only in VS Code's deprecated Local harness ([VS-prompts]) | Cloud agent: repository Settings UI, not a file ([GH-mcp]). VS Code Copilot harness: workspace-root `.mcp.json` (experimental) ([VS-mcpref]) | `.github/hooks/*.json`; CLI also `.github/copilot/settings.json` and `.claude/settings.json` ([GH-hooks]) |
| **Devin Desktop / Devin CLI** (ex-Windsurf) | `AGENTS.md`, `AGENTS.local.md`, `AGENT.md`; `.devin/rules/*.md` (`trigger:` frontmatter); legacy `.windsurf/rules/`, `.windsurfrules` ([DV-cust]) | `.devin/agents/<name>.md`; imports `.claude/` subagents ([DV-ext]) | Skills as `/name`; Cascade workflows (`.devin/workflows/`, `.windsurf/workflows/`) are legacy Cascade only ([DV-cascade]) | `.devin/mcp_config.json` (+ `.local.json`) ([DV-cust]) | `.devin/hooks.v1.json` or `hooks` in `.devin/config.json`; also `.claude/settings*.json` ([DV-hooks]) |
| **OpenCode** (v2) | `AGENTS.md` (global plus each dir); per-dir `CLAUDE.md` fallback ([OC-rules]) | `.opencode/agents/<name>.md` ([OC-agents]) | `.opencode/commands/<name>.md` ([OC-cmd]) | `mcp` key in `opencode.json(c)` / `.opencode/opencode.jsonc` ([OC-mcp], [OC-plugins]) | No hook file. JS/TS plugins in `.opencode/plugins/` ([OC-plugins], [OC-server]) |
| **Amp** | `AGENTS.md` in CWD, parents and subtrees; per-dir `AGENT.md` / `CLAUDE.md` fallback ([AM-agentsmd]) | Defined in TS plugins (`amp.createAgent`) ([AM-sub]) | Plugin `amp.registerCommand` ([AM-plugins]) | `amp.mcpServers` in `.amp/settings.json` (needs approval); or per-skill `mcp.json` ([AM-mcp], [AM-skills]) | No hook file. TS/JS plugins in `.amp/plugins/` ([AM-plugins]) |
| **Goose** | `AGENTS.md` then `.goosehints` (default `CONTEXT_FILE_NAMES`) ([GO-hints]) | `.agents/agents/*.md`; also `.goose/agents/`, `.claude/agents/` ([GO-agents]) | Slash commands map to recipes ([GO-cmd]) | User `~/.config/goose/config.yaml` only (as documented) ([GO-ext]) | Plugin `hooks/hooks.json` in `.agents/plugins/<name>/` ([GO-hooks]) |
| **Cline** | `.clinerules/` or `.cline/rules/`, `AGENTS.md`; auto-detects `.cursorrules`, `.windsurfrules` ([CL-rules]) | `.cline/agents/` ([CL-config]) | `.cline/workflows/` (and `.clinerules/workflows/`); skills as slash commands ([CL-config], [CL-cmd]) | User only: `~/.cline/data/settings/cline_mcp_settings.json` (CLI) ([CL-mcp]) | `.cline/hooks/` dir ([CL-config]); SDK plugin hooks in `.cline/plugins/` ([CL-sdk], [CL-plugins]) |
| **Kiro** | `.kiro/steering/*.md`; `AGENTS.md` on all surfaces ([KI-steer]) | `.kiro/agents/` (example is `.md`); `~/.kiro/agents/` ([KI-agents]) | Skills as slash commands ([KI-skills]) | `.kiro/settings/mcp.json` ([KI-mcp]) | `.kiro/hooks/*.json` (`"version": "v1"`) ([KI-hooks]) |

### Per-agent notes

#### Claude Code
- **Skill locations and precedence.** Skills load from enterprise, personal, project, nested-subdirectory, `--add-dir` and plugin locations. On a name clash, enterprise beats personal and **personal beats project** ([CC-skills]). The skills page mentions no `.agents/skills`. The memory page says Claude Code does not read "anything under a `.agents/` directory" for instructions ([CC-mem]).
- **Frontmatter.** Every field is optional, and unknown fields are ignored. Beyond the spec, Claude Code honours:
  - `when_to_use`, `argument-hint`, `arguments`
  - `disable-model-invocation`, `user-invocable`
  - `allowed-tools`, `disallowed-tools`
  - `model`, `effort`
  - `context: fork`, `agent`, `background`
  - `hooks`, `paths`, `shell`, `metadata`

  It accepts `license` and `compatibility` but doesn't act on them. Outside Claude Code (claude.ai uploads, the Skills API), any field beyond the spec set is a hard error ([CC-skills]).
- **Commands.** Custom commands are merged into skills. `.claude/commands/frontend/component.md` becomes `/frontend:component`, and a skill beats a command of the same name ([CC-skills]).
- **Hooks.**
  - Config files: `~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json`, managed policy, plugin `hooks/hooks.json`, and skill or subagent frontmatter ([CC-hooks]).
  - Handler types: `command`, `http`, `mcp_tool`, `prompt`, `agent` ([CC-hooks]).
  - Events: `SessionStart`, `Setup`, `UserPromptSubmit`, `UserPromptExpansion`, `PreSkillShellCommand`, `PreToolUse`, `PermissionRequest`, `PermissionDenied`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Notification`, `MessageDisplay`, `SubagentStart`, `SubagentStop`, `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`, `InstructionsLoaded`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Elicitation`, `ElicitationResult`, `SessionEnd` ([CC-hooks]).
  - Trust: hooks from settings files are checked against workspace trust ([CC-hooks]).
- **AGENTS.md.** Read directly since v2.1.277, by default only when there is no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` in the working directory or above it. The **Project instructions** setting can switch this to `claude-md-and-agents-md` ([CC-mem]).

#### OpenAI Codex (CLI, IDE extension; docs now at learn.chatgpt.com)
- **Skills.** `.agents/skills` is the only filesystem path documented for repo and user scopes ([CX-skills]).
  - Required frontmatter: `name`, `description`. No other fields are documented.
  - Optional sidecar `agents/openai.yaml` holds UI metadata, `policy.allow_implicit_invocation` and tool dependencies (for example an MCP server).
  - Same-name skills are not merged; both can appear.
  - Invoke with `$name` or `/skills`. The bundled skills include `$skill-installer` ([CX-skills]).
- **Instructions.** `AGENTS.md` / `AGENTS.override.md`, global then root → CWD, with configurable fallback filenames ([CX-agentsmd]).
- **Config.** Project `.codex/config.toml` loads only in trusted projects. Untrusted projects skip project config, hooks and rules ([CX-config]).
- **Hooks.** On by default ([CX-hooks]).
  - Locations: `/etc/codex/hooks.json`, `%ProgramData%\OpenAI\Codex\hooks.json`, `~/.codex/hooks.json`, trusted project `.codex/hooks.json`, inline `[hooks]` in `config.toml`, plugin `hooks/hooks.json`, managed `requirements.toml`.
  - Structure: event → matcher group → handlers. `command` and `mcp_tool` handlers run; `prompt` and `agent` are parsed but skipped. `commandWindows` gives a Windows override.
  - Events: `SessionStart`, `SubagentStart`, `PreModelRequest`, `PostModelRequest`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PreCompact`, `PostCompact`, `Stop`, `SubagentStop`, `Interrupt`, `SessionEnd`.
  - Trust: non-managed hooks must be trusted per content hash via `/hooks`.
- **Rules are not instructions.** Codex "rules" are `.rules` files under `rules/` that control which commands may run outside the sandbox ([CX-rules]).

#### Cursor (documentation now served as "Grok Build")
- **The docs have moved.** `https://cursor.com/docs/context/skills` returns `308` to `https://docs.grok.com/build/agents-window/skills` (checked with curl this session). The docs call the editor surface "Agents Window" and the old CLI "legacy Cursor CLI (`cursor-agent`)", and add a separate Grok Build Terminal UI ([CU-cust]).
  - The Terminal UI reads `./.grok/skills/`, `~/.grok/skills/` and `~/.agents/skills/`. `~/.agents/skills/` is "the only directory both surfaces read" ([CU-skills]).
- **Skills.**
  - Frontmatter: `name` (must match the folder), `description`, `paths`, `disable-model-invocation`, `icon`, `color`, `metadata` ([CU-skills]).
  - Nested `.cursor/skills/` folders are scoped to their subtree ([CU-skills]).
  - Only `~/.cursor/skills/` syncs to Cloud Agents ([CU-skills]).
- **Hooks.**
  - Config: `.cursor/hooks.json` (`"version": 1`), types `command` and `prompt`, optional `matcher` and `failClosed` ([CU-hooks]).
  - Events (camelCase): `beforeShellExecution`, `afterShellExecution`, `beforeMCPExecution`, `afterMCPExecution`, `beforeReadFile`, `afterFileEdit`, `preToolUse`, `postToolUse`, `postToolUseFailure`, `subagentStart`, `subagentStop`, `beforeSubmitPrompt`, `preCompact`, `afterAgentResponse`, `afterAgentThought`, `stop`, `sessionStart`, `sessionEnd`, `beforeTabFileRead`, `afterTabFileEdit`, `workspaceOpen` ([CU-hooks]).
  - Trust: project hooks run without a separate trust step in the Agents Window. The Terminal UI uses `.grok/hooks/*.json` with PascalCase events and requires `/hooks-trust` ([CU-hooks]).
  - Claude Code hooks from `.claude/settings.local.json`, `.claude/settings.json` and `~/.claude/settings.json` are loaded when "Include Third-Party Plugins, Skills, and Other Configs" is on, which is the default ([CU-3p]).
- **Rules.** Project rules must be `.mdc`. The Terminal UI reads `.grok/rules/*.md`, plus `.cursor/rules/*.md` and `.claude/rules/` ([CU-rules]).

#### Gemini CLI
- **Skills.** Precedence runs built-in < extension < user < workspace, and `.agents/skills/` beats `.gemini/skills/` within a tier ([GM-skills]). Documented frontmatter is `name` and `description` ([GM-create]). `gemini skills install <git-url> --scope workspace` installs into the project ([GM-skills]).
- **Hooks.**
  - Config: `settings.json`, merged from project `.gemini/settings.json`, user `~/.gemini/settings.json` and system `/etc/gemini-cli/settings.json` ([GM-hooks]).
  - Events: `SessionStart`, `SessionEnd`, `BeforeAgent`, `AfterAgent`, `BeforeModel`, `AfterModel`, `BeforeToolSelection`, `BeforeTool`, `AfterTool`, `PreCompress`, `Notification` ([GM-hooks]). The v0.68.0 notes (2026-11-10) add a "SubagentStop hook event mapping" ([GM-log]).
- **Trust.** In untrusted folders the CLI doesn't load `.gemini/settings.json` ([GM-trust]).

#### GitHub Copilot (VS Code agent and cloud/coding agent)
- **Skill surfaces.** GitHub Copilot app, Copilot CLI, cloud agent, code review, and agent mode in VS Code, Visual Studio and JetBrains ([GH-skills]).
- **VS Code harnesses.** VS Code now runs separate "harnesses" for Copilot, Claude and Codex, each with its own skill paths. The Local harness is deprecated ([VS-harness], [VS-skillsref]).
  - VS Code skill frontmatter: `name`, `description`, `argument-hint`, `user-invocable`, `disable-model-invocation`, and `context: fork` behind a feature setting ([VS-skillsref]).
  - Extensions can contribute skills via the `chatSkills` point in `package.json` ([VS-skillsref]).
- **Hooks.**
  - Config: JSON with `"version": 1`. Entry keys are `bash`, `powershell` and `command`; types are `command`, `http` and `prompt`; timeouts use `timeoutSec` ([GH-hooks]).
  - Events (camelCase, with PascalCase aliases): `sessionStart`, `sessionEnd`, `userPromptSubmitted`, `userPromptTransformed`, `preToolUse`, `postToolUse`, `postToolUseFailure`, `permissionRequest`, `preCompact`, `subagentStart`, `subagentStop`, `agentStop`, `errorOccurred`, `notification` ([GH-hooks]).
  - The cloud agent loads only `.github/hooks/*.json` by default, honours only `bash`/`command` entries, and fires a subset of events ([GH-hooks]).
- **Custom agents.**
  - Frontmatter: `name`, `description` (required), `target` (`vscode` or `github-copilot`), `tools`, `model`, `disable-model-invocation`, `user-invocable`, `mcp-servers`, `metadata` ([GH-agents]).
  - Surfaces: the app, CLI, cloud agent and supported IDEs ([GH-agents2]).
- **MCP.**
  - VS Code: new Copilot configs use workspace-root `.mcp.json` (behind an experimental setting) or `~/.copilot/mcp-config.json`. `.vscode/mcp.json` belongs to the deprecated Local harness ([VS-mcpref]).
  - Cloud agent: MCP lives in repository settings on GitHub.com ([GH-mcp]).

#### Windsurf → Devin Desktop (Cognition)
- **The rebrand.** "On June 2, 2026, Windsurf is becoming Devin Desktop." The old Cascade agent is now "legacy". The new Devin Local agent shares Devin CLI's harness and customization format ([DV-faq], [DV-cust]).
- **Skill frontmatter.** `name`, `description`, `argument-hint`, `model`, `subagent`, `agent`, `allowed-tools`, `permissions`, `triggers` ([DV-create]).
- **Hooks.**
  - Format: event → matcher → hooks, with types `command` and `prompt` ([DV-hooks]).
  - Events: `PreToolUse`, `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`, `Stop`, `PostCompaction`, `SessionStart`, `SessionEnd` ([DV-hooks]).
  - Hooks don't run in Restricted Mode ([DV-cust]).
  - Legacy Cascade used `.windsurf/hooks.json` with snake_case events such as `post_setup_worktree` ([DV-cascade]).
- **Imports from other agents.** Devin CLI reads config from Cursor, Windsurf, Claude Code, GitHub Copilot, Codex, Kiro, OpenCode and Zed. Copilot instructions and Windsurf workflows are explicitly *not* imported ([DV-import]).

#### OpenCode (v2)
- **Skills.**
  - Skill IDs come from the file path; frontmatter `name` is only a display label ([OC-skills]).
  - Single-file skills (`skills/<id>.md`) are accepted ([OC-skills]).
  - Frontmatter: `description`, `metadata.opencode/autoinvoke`, `disable-model-invocation` ([OC-skills]).
  - Later-registered sources win: built-in < `.claude/skills` < `.agents/skills` < `~/.config/opencode/skills` < project `.opencode/skills` < explicit config ([OC-skills]).
- **HTTP skill catalogs.** A base URL serving `index.json` with `{name, version, files[]}` entries. OpenCode downloads the files and refreshes its cache when `version` changes ([OC-skills]).
- **Hooks are plugin code, not a config file.** Server plugins register `ctx.session.hook(...)` (`prompt`, `context`, `compaction`, `fork`, `retry`, `http.request`, `http.response`), `ctx.tool.hook("execute.before" | "execute.after")`, `ctx.shell.hook("create.before")` and `ctx.permission.hook("evaluate")` ([OC-server]). V1 plugin implementations do not run in V2 ([OC-migrate]).

#### Amp
- **Skills.** Amp uses the first skill found with a given `name`, searching user-level paths before project ones ([AM-skills]). `amp skill add <source>` installs a skill ([AM-skills]). A skill can bundle MCP servers via a sibling `mcp.json` or `mcpServers` frontmatter ([AM-skills]).
- **Hooks.** Hooks are TS/JS plugin handlers in `.amp/plugins/` (project) or `~/.config/amp/plugins/`. Events: `session.start`, `agent.start`, `agent.end`, `tool.call`, `tool.result`, `changes.prompt` ([AM-plugins]).

#### Goose (now under the `aaif-goose` GitHub org)
- **Hooks.**
  - Goose says it "follows the Open Plugins hooks specification". Hooks come only from plugins, in `<plugin>/hooks/hooks.json`, found in `~/.agents/plugins/<name>/` or `<project>/.agents/plugins/<name>/` ([GO-hooks]).
  - Type: `command`, run via `sh -c`, 30 s default timeout ([GO-hooks]).
  - Events: `SessionStart`, `SessionEnd`, `Stop`, `UserPromptSubmit`, `PreToolUse`, `PreToolUseResult`, `PostToolUse`, `PostToolUseFailure`, `BeforeReadFile`, `AfterFileEdit`, `BeforeShellExecution`, `AfterShellExecution` ([GO-hooks]).
- **Plugin layout.** `plugin.json` + `skills/` + `hooks/hooks.json` ([GO-plugins]).

#### Cline
- **Global config root.** `~/.cline/` holds rules, workflows, hooks, skills, agents and plugins. The project mirror is `.cline/`, and the older `.clinerules/` layout is still read ([CL-config]).
- **Hooks.** The Hooks page points to SDK plugins ([CL-hooks]). Plugin hooks are `beforeRun`, `afterRun`, `beforeModel`, `afterModel`, `beforeTool`, `afterTool`, `onEvent` ([CL-sdk]). Project plugins go in `.cline/plugins/` ([CL-plugins]).
- **Precedence.** Global skills beat project skills of the same name ([CL-skills]).

#### Kiro
- **Hooks.**
  - Format: one JSON file per hook set in `.kiro/hooks/<id>.json`, `{"version":"v1","hooks":[{name, trigger, matcher, action}]}`. This replaced the IDE `.kiro.hook` format in IDE 1.0 / CLI V3 ([KI-hooks], [KI-v1hooks]).
  - Triggers: `UserPromptSubmit`, `Stop`, `SubagentStop`, `SessionStart`, `AgentSpawn` (alias), `SessionEnd`, `PreCompact`, `PostCompact`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostFileCreate`, `PostFileSave`, `PostFileDelete`, `PreTaskExec`, `PostTaskExec`, plus manual triggers. Support varies by surface ([KI-types], [KI-v1hooks]).
- **Skill frontmatter.** `name`, `description`, `license`, `compatibility`, `metadata` ([KI-skills]).
- **Powers.** Powers follow the Agent Plugins specification: `plugin.json`, with Kiro-only files under a `dev.kiro/` namespace. Legacy `POWER.md` still works ([KI-powers]).

#### Long tail: agentskills.io client showcase
The showcase data file lists **46 clients**. Its last change was 2026-08-09 ([AS-clients], [AS-hist2]):

Junie, ZeroClaw, Gemini CLI, Autohand Code CLI, OpenCode, OpenHands, Mux, Cursor, Amp, Letta, Firebender, Goose, GitHub Copilot, VS Code, Claude Code, Claude, ChatGPT & Codex, Piebald, Factory, pi, Databricks Genie Code, Agentman, TRAE, Spring AI, Roo Code, Mistral AI Vibe, Command Code, Ona, VT Code, Qodo, Laravel Boost, Emdash, Snowflake Cortex Code, Kiro, Workshop, Google AI Edge Gallery, nanobot, fast-agent, bub, Tabnine, Vita, Superconductor, Deep Code, Pulumi Neo, Hermes Agent, OpenClaw.

Windsurf/Devin and Cline are **not** in the showcase. At launch (2025-12-18/19) the adopter strip showed OpenCode, Cursor, Amp, Letta, Goose, GitHub, VS Code, Claude Code, Claude and OpenAI Codex ([AS-hist0]). Gemini CLI was added 2026-01-08 and Kiro 2026-03-19 ([AS-hist1]).

I spot-checked six coding agents from that list:

| Client | Project skills | User skills | Notable extensions |
|---|---|---|---|
| Junie (JetBrains) | `.junie/skills/`; `.agents/skills/` in trusted projects | `~/.junie/skills/`, `~/.agents/skills/` | `skill-dependencies` field; detects `.claude/skills` and offers to import it ([JU]) |
| OpenHands | `.agents/skills/` (legacy `.openhands/skills/`, `.openhands/microagents/`) | `~/.agents/skills/` | `triggers`, `paths` fields; reads `AGENTS.md` ([OH]) |
| Roo Code | `.roo/skills/`, `.agents/skills/`, mode-specific `skills-{mode}/` | `~/.roo/skills/`, `~/.agents/skills/` | none ([RC]) |
| Factory (Droid) | `.factory/skills/` (also per-folder), `.agents/skills/`, `.agent/skills/` | `~/.factory/skills/`, `~/.agents/skills/` | `enabled`, `user-invocable`, `disable-model-invocation`, `version`; `allowed-tools` is metadata only ([FA]) |
| Letta Code | `.agents/skills/` | `~/.letta/skills/` | agent-memory-scoped skills ([LE]) |
| pi | `.agents/skills/` (CWD up to repo root) | `~/.agents/skills/` | `allowed-tools` parsed but ignored ([PI]) |

## Shared conventions

- **`.agents/skills/` is the recommended cross-client path.** The spec's implementer guide recommends scanning `<project>/.agents/skills/` and `~/.agents/skills/` alongside each client's own directory. The spec itself "does not mandate where skill directories live". The guide also notes that some clients scan `.claude/skills/` "for pragmatic compatibility" ([AS-impl]).
- **`.claude/*` is a de facto compatibility layer.**
  - Skills: `.claude/skills/` (see Table A).
  - Subagents: `.claude/agents/` is read by Cursor, VS Code, Goose and Devin ([CU-sub], [VS-agentsref], [GO-agents], [DV-ext]).
  - Hooks: `.claude/settings.json` hooks are read by Cursor, Copilot and Devin ([CU-3p], [GH-hooks], [DV-hooks]).
  - Rules: `.claude/rules/` is read by the Grok Build Terminal UI and VS Code Local ([CU-rules], [VS-instrref]).
- **`AGENTS.md`.** Read natively by Codex, Cursor, Copilot, OpenCode, Amp, Goose, Devin, Kiro, Cline and OpenHands (see Table B). Claude Code and Gemini CLI read it conditionally ([CC-mem], [GM-md]). Discovery differs: root → CWD (Codex), CWD → home (OpenCode, Amp), nearest wins (Copilot), and so on.
- **Hook shape is converging, but event names are not.**
  - The Claude-style shape, `{ "hooks": { "<Event>": [ { "matcher": "...", "hooks": [ { "type": "command", "command": "..." } ] } ] } }`, is used by Claude Code, Codex and Devin. Devin drops the wrapper key in `hooks.v1.json`.
  - The PascalCase names `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse` and `Stop` are shared by Claude Code, Codex, Devin, Goose and Kiro, and are aliases in Copilot.
  - Cursor (camelCase, `beforeShellExecution`, ...) and Gemini CLI (`BeforeTool`/`AfterTool`) differ.
  - Agent Plugins 1.1.0 standardises exactly those five PascalCase events ([AP-spec]).
- **Agent Plugins (agent-plugins.org).**
  - A plugin is a directory with `plugin.json` plus fixed component locations: `skills/` (Agent Skills format), `mcp.json` and `hooks.json`. Client-specific files go under a reverse-domain directory such as `dev.kiro/` ([AP-spec], [KI-powers]).
  - Version 1.0.0 is published and covers skills + MCP. 1.1.0 is a working draft that adds hooks; its last commit was 2026-12-04 ([AP-readme], [AP-spec]).
  - Distribution and installation are left to each client ([AP-site]).
- **Precedence is not uniform.**
  - Project over user: the spec's guide ([AS-impl]), Gemini CLI ([GM-skills]), Kiro ([KI-skills]), OpenCode ([OC-skills]).
  - User over project: Claude Code ([CC-skills]), Cline ([CL-skills]), Amp ([AM-skills]).
  - Codex shows both ([CX-skills]).
- **The frontmatter core is small.** Every agent requires or uses `name` + `description` ([AS-spec]).
  - `disable-model-invocation` is honoured by Claude Code, Cursor, VS Code/Copilot, OpenCode, Factory and pi.
  - `user-invocable` by Claude Code, VS Code and Factory.
  - `argument-hint` by Claude Code, VS Code and Devin.
  - `context: fork` by Claude Code and VS Code.
  - `paths` by Claude Code, Cursor and OpenHands.

  Codex keeps its extras in `agents/openai.yaml` instead of frontmatter ([CX-skills]). OpenCode ignores `name` for identity ([OC-skills]).
- **Install commands and catalogs agents already have.** Codex `$skill-installer` ([CX-skills]), `gemini skills install ... --scope workspace` ([GM-skills]), `amp skill add <source>` ([AM-skills]), OpenCode HTTP catalogs with versioned `index.json` ([OC-skills]), and Kiro power install from catalogs and repos ([KI-powers]).

## Unverified

- unverified: **Whether Claude Code reads `.agents/skills/` for skills.** The skills docs list only `.claude/` locations ([CC-skills]). This is absence of evidence; no source says it does not.
- unverified: **Cline's support for `.agents/skills/`.** The config page says yes ([CL-config]); the skills page omits it ([CL-skills]). I couldn't settle this from Cline's source in this session.
- unverified: **Cline's file-based hooks in `.cline/hooks/`.** The directory is listed ([CL-config]), but neither the file format nor the events are documented on the pages I read.
- unverified: **The "Open Plugins hooks specification" (open-plugins.com) that Goose cites** ([GO-hooks]). The site redirects to a Vercel sign-in, so its relation to Agent Plugins is unknown.
- unverified: **Cursor's project-level commands path (`.cursor/commands/`).** Only `~/.cursor/commands/` and "workspace-level commands" are stated ([CU-cust], [CU-skills]).
- unverified: **Why Cursor's docs redirect to docs.grok.com.** The redirect and the "Grok Build" naming are observed facts; the corporate relationship behind them was not researched.
- unverified: **Start dates of skill support** for Cursor, Amp, OpenCode, Goose, Cline and Devin/Windsurf. Only agentskills.io listing dates were confirmed.
- unverified: **When Codex hooks first shipped.** The earliest hooks entry I found in the changelog HTML is 2026-05-08 ([CX-log]), but the page may not include all entries.
- unverified: **The full list of legacy Windsurf Cascade hook events.** Only `post_setup_worktree` in `.windsurf/hooks.json` was confirmed ([DV-cascade]).
- unverified: **Project-level MCP config for Goose and Cline.** Only user-level files are documented in the pages read ([GO-ext], [CL-mcp]).
- unverified: **The Copilot custom-agent repository path from GitHub's own docs.** `.github/agents` is confirmed only by VS Code's reference ([VS-agentsref]); the GitHub pages fetched don't state the path ([GH-agents], [GH-agents2]).
- unverified: **Gemini CLI subagent hook events.** They appear in the v0.68.0 notes ([GM-log]) but not in the hooks reference ([GM-hooks]).
- unverified: **Paths for the other ~34 showcase clients** (ZeroClaw, Mux, Firebender, TRAE, Mistral Vibe, Tabnine, and so on). Only their instruction URLs were collected ([AS-clients]).
- unverified: **Which clients besides Kiro implement Agent Plugins.** The site lists no adopters ([AP-site]).

## Sources

[AS-spec]: https://agentskills.io/specification
[AS-impl]: https://agentskills.io/client-implementation/adding-skills-support
[AS-clients]: https://github.com/agentskills/agentskills/blob/main/docs/snippets/clients.jsx
[AS-hist0]: https://github.com/agentskills/agentskills/blob/75287b28fb7a8106d7798de99e13189f7bea5ca0/docs/home.mdx
[AS-hist1]: https://github.com/agentskills/agentskills/commits/main/docs/snippets/LogoCarousel.jsx
[AS-hist2]: https://github.com/agentskills/agentskills/commits/main/docs/snippets/clients.jsx
[AN-blog]: https://claude.com/blog/skills
[CC-skills]: https://code.claude.com/docs/en/skills
[CC-hooks]: https://code.claude.com/docs/en/hooks
[CC-sub]: https://code.claude.com/docs/en/sub-agents
[CC-mem]: https://code.claude.com/docs/en/memory
[CC-mcp]: https://code.claude.com/docs/en/mcp
[CX-skills]: https://learn.chatgpt.com/docs/build-skills
[CX-hooks]: https://learn.chatgpt.com/docs/hooks
[CX-agentsmd]: https://learn.chatgpt.com/docs/agent-configuration/agents-md
[CX-sub]: https://learn.chatgpt.com/docs/agent-configuration/subagents
[CX-prompts]: https://learn.chatgpt.com/docs/custom-prompts
[CX-mcp]: https://learn.chatgpt.com/docs/extend/mcp
[CX-config]: https://learn.chatgpt.com/docs/config-file/config-basic
[CX-rules]: https://learn.chatgpt.com/docs/agent-configuration/rules
[CX-log]: https://learn.chatgpt.com/docs/changelog
[CU-cust]: https://docs.grok.com/build/agents-window/customize-cursor
[CU-skills]: https://docs.grok.com/build/agents-window/skills
[CU-rules]: https://docs.grok.com/build/agents-window/rules
[CU-hooks]: https://docs.grok.com/build/agents-window/hooks
[CU-3p]: https://docs.grok.com/build/agents-window/reference/third-party-hooks
[CU-sub]: https://docs.grok.com/build/agents-window/subagents
[CU-mcp]: https://docs.grok.com/build/agents-window/mcp
[GM-skills]: https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/skills.md
[GM-create]: https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/creating-skills.md
[GM-cmd]: https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/custom-commands.md
[GM-md]: https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/gemini-md.md
[GM-sub]: https://github.com/google-gemini/gemini-cli/blob/main/docs/core/subagents.md
[GM-hooks]: https://github.com/google-gemini/gemini-cli/blob/main/docs/hooks/index.md
[GM-mcp]: https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md
[GM-trust]: https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/trusted-folders.md
[GM-log]: https://github.com/google-gemini/gemini-cli/blob/main/docs/changelogs/index.md
[GH-skills]: https://docs.github.com/en/copilot/concepts/agents/about-agent-skills
[GH-hooks]: https://docs.github.com/en/copilot/reference/hooks-reference
[GH-agents]: https://docs.github.com/en/copilot/reference/custom-agents-configuration
[GH-agents2]: https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-custom-agents
[GH-instr]: https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions
[GH-mcp]: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/extend-cloud-agent-with-mcp
[GH-log]: https://github.blog/changelog/2025-12-18-github-copilot-now-supports-agent-skills/
[VS-skillsref]: https://github.com/microsoft/vscode-docs/blob/main/docs/agents/reference/agent-skills-reference.md
[VS-hooks]: https://github.com/microsoft/vscode-docs/blob/main/docs/agent-customization/hooks.md
[VS-agentsref]: https://github.com/microsoft/vscode-docs/blob/main/docs/agents/reference/custom-agent-file-reference.md
[VS-instrref]: https://github.com/microsoft/vscode-docs/blob/main/docs/agents/reference/custom-instructions-reference.md
[VS-prompts]: https://github.com/microsoft/vscode-docs/blob/main/docs/agent-customization/prompt-files.md
[VS-mcpref]: https://github.com/microsoft/vscode-docs/blob/main/docs/agents/reference/mcp-configuration.md
[VS-harness]: https://github.com/microsoft/vscode-docs/blob/main/docs/agents/run/agent-harnesses.md
[DV-faq]: https://docs.devin.ai/desktop/devin-desktop-faq
[DV-cust]: https://docs.devin.ai/desktop/devin-local/customizations
[DV-cascade]: https://docs.devin.ai/desktop/cascade
[DV-import]: https://docs.devin.ai/cli/reference/configuration/read-config-from
[DV-hooks]: https://docs.devin.ai/cli/extensibility/hooks/overview
[DV-skills]: https://docs.devin.ai/cli/extensibility/skills/overview
[DV-create]: https://docs.devin.ai/cli/extensibility/skills/creating-skills
[DV-ext]: https://docs.devin.ai/cli/extensibility/index
[OC-skills]: https://opencode.ai/docs/skills/
[OC-agents]: https://opencode.ai/docs/agents/
[OC-cmd]: https://opencode.ai/docs/commands/
[OC-rules]: https://opencode.ai/docs/instructions/
[OC-plugins]: https://opencode.ai/docs/plugins/
[OC-server]: https://opencode.ai/docs/build/plugins/server
[OC-mcp]: https://opencode.ai/docs/mcp-servers/
[OC-migrate]: https://opencode.ai/docs/migrate-v1/
[AM-skills]: https://ampcode.com/docs/customize/skills
[AM-plugins]: https://ampcode.com/docs/customize/plugins
[AM-mcp]: https://ampcode.com/docs/customize/mcp
[AM-agentsmd]: https://ampcode.com/docs/customize/agents-md
[AM-sub]: https://ampcode.com/docs/models-and-subagents
[GO-skills]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/using-skills.md
[GO-hooks]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/hooks.md
[GO-plugins]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/plugins.md
[GO-agents]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/custom-agents.md
[GO-hints]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/using-goosehints.md
[GO-cmd]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/context-engineering/slash-commands.md
[GO-ext]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/getting-started/using-extensions.md
[CL-skills]: https://docs.cline.bot/customization/skills
[CL-rules]: https://docs.cline.bot/customization/cline-rules
[CL-config]: https://docs.cline.bot/getting-started/config
[CL-plugins]: https://docs.cline.bot/customization/plugins
[CL-sdk]: https://docs.cline.bot/sdk/plugins
[CL-hooks]: https://docs.cline.bot/customization/hooks
[CL-mcp]: https://docs.cline.bot/mcp/mcp-overview
[CL-cmd]: https://docs.cline.bot/core-workflows/using-commands
[KI-skills]: https://kiro.dev/docs/skills
[KI-steer]: https://kiro.dev/docs/steering
[KI-hooks]: https://kiro.dev/docs/hooks
[KI-types]: https://kiro.dev/docs/hooks/types
[KI-v1hooks]: https://kiro.dev/docs/ide/whats-new-v1/hooks
[KI-agents]: https://kiro.dev/docs/custom-agents/creating
[KI-mcp]: https://kiro.dev/docs/mcp/configuration
[KI-powers]: https://kiro.dev/docs/powers/create
[AP-site]: https://agent-plugins.org/
[AP-spec]: https://github.com/agentplugins/agent-plugins-spec/blob/main/spec/1.1.0.md
[AP-readme]: https://github.com/agentplugins/agent-plugins-spec/blob/main/README.md
[AP-maint]: https://github.com/agentplugins/agent-plugins-spec/blob/main/MAINTAINERS.md
[JU]: https://junie.jetbrains.com/docs/agent-skills.html
[OH]: https://docs.openhands.dev/overview/skills
[RC]: https://roocodeinc.github.io/Roo-Code/features/skills
[FA]: https://docs.factory.com/cli/configuration/skills
[LE]: https://docs.letta.com/letta-code/skills/
[PI]: https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/skills.md

Readable list of the same sources:

- Agent Skills: https://agentskills.io/specification · https://agentskills.io/client-implementation/adding-skills-support · https://github.com/agentskills/agentskills (clients.jsx and commit history)
- Anthropic / Claude Code: https://claude.com/blog/skills · https://code.claude.com/docs/en/skills · https://code.claude.com/docs/en/hooks · https://code.claude.com/docs/en/sub-agents · https://code.claude.com/docs/en/memory · https://code.claude.com/docs/en/mcp
- OpenAI Codex (developers.openai.com/codex/* redirects here): https://learn.chatgpt.com/docs/build-skills · https://learn.chatgpt.com/docs/hooks · https://learn.chatgpt.com/docs/agent-configuration/agents-md · https://learn.chatgpt.com/docs/agent-configuration/subagents · https://learn.chatgpt.com/docs/custom-prompts · https://learn.chatgpt.com/docs/extend/mcp · https://learn.chatgpt.com/docs/config-file/config-basic · https://learn.chatgpt.com/docs/agent-configuration/rules · https://learn.chatgpt.com/docs/changelog
- Cursor (cursor.com/docs/* redirects here): https://docs.grok.com/build/agents-window/customize-cursor · /skills · /rules · /hooks · /reference/third-party-hooks · /subagents · /mcp
- Gemini CLI: https://github.com/google-gemini/gemini-cli/tree/main/docs (cli/skills.md, cli/creating-skills.md, cli/custom-commands.md, cli/gemini-md.md, core/subagents.md, hooks/index.md, tools/mcp-server.md, cli/trusted-folders.md, changelogs/index.md)
- GitHub Copilot: https://docs.github.com/en/copilot/concepts/agents/about-agent-skills · https://docs.github.com/en/copilot/reference/hooks-reference · https://docs.github.com/en/copilot/reference/custom-agents-configuration · https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-custom-agents · https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions · https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/extend-cloud-agent-with-mcp · https://github.blog/changelog/2025-12-18-github-copilot-now-supports-agent-skills/
- VS Code: https://github.com/microsoft/vscode-docs/tree/main/docs (agents/reference/*, agent-customization/*, agents/run/agent-harnesses.md)
- Windsurf / Devin: https://docs.devin.ai/desktop/devin-desktop-faq · https://docs.devin.ai/desktop/devin-local/customizations · https://docs.devin.ai/desktop/cascade · https://docs.devin.ai/cli/reference/configuration/read-config-from · https://docs.devin.ai/cli/extensibility/hooks/overview · https://docs.devin.ai/cli/extensibility/skills/overview · https://docs.devin.ai/cli/extensibility/skills/creating-skills · https://docs.devin.ai/cli/extensibility/index
- OpenCode: https://opencode.ai/docs/skills/ · /agents/ · /commands/ · /instructions/ · /plugins/ · /build/plugins/server · /mcp-servers/ · /migrate-v1/
- Amp: https://ampcode.com/docs/customize/skills · /customize/plugins · /customize/mcp · /customize/agents-md · /models-and-subagents
- Goose: https://github.com/aaif-goose/goose/tree/main/documentation/docs/guides/context-engineering
- Cline: https://docs.cline.bot/customization/skills · /customization/cline-rules · /getting-started/config · /customization/plugins · /sdk/plugins · /customization/hooks · /mcp/mcp-overview · /core-workflows/using-commands
- Kiro: https://kiro.dev/docs/skills · /steering · /hooks · /hooks/types · /ide/whats-new-v1/hooks · /custom-agents/creating · /mcp/configuration · /powers/create
- Agent Plugins: https://agent-plugins.org/ · https://github.com/agentplugins/agent-plugins-spec
- Long tail: https://junie.jetbrains.com/docs/agent-skills.html · https://docs.openhands.dev/overview/skills · https://roocodeinc.github.io/Roo-Code/features/skills · https://docs.factory.com/cli/configuration/skills · https://docs.letta.com/letta-code/skills/ · https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/skills.md
