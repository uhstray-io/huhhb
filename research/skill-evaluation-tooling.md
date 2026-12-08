# Skill evaluation tooling, and whether any works across agents

Ticket: GitHub issue #85. Researched 2026-12-07 against primary sources (vendor docs, tool repos read with `gh api`, the local checkout of `huhhb` on branch `refactor/hub`). Nothing was run except read-only `gh api` calls and one read-only Node one-liner over `tests/bench/history.jsonl`.

## Question

1. What tools exist to evaluate an agent skill on two axes: (a) **triggering**, meaning it fires when it should and stays quiet when it shouldn't, and (b) **effect**, meaning it improves the result when used? For each tool: what it measures, how it measures (assertions, LLM judge, A/B against a no-skill baseline), rough cost, which agents and models it can drive, and whether its output can gate a release in CI.
2. Which of these can evaluate the **same** skill across several agents, and what would that take?
3. What does this repository's current tooling measure, and what weaknesses do its own docs record?

## Short answer

- **Anthropic ships two first-party tools, both limited to Claude.** `claude plugin eval` became generally available on 2026-09-11. It runs each case with and without the plugin in isolated `claude -p` sessions, scores them with six grader types, and exits 0, 1 or 2 against `--threshold` and `--max-cost-usd`, so it is built for CI. The **skill-creator** plugin runs the same comparison inside a conversation (`evals/evals.json`, a with/without benchmark, a blind A/B comparator, and a train/test description optimiser) but has no CI exit gate. The two tools don't read each other's case files. ([plugin-evals](https://code.claude.com/docs/en/plugin-evals), [changelog](https://claude.com/changelog/claude-plugin-eval), [skills](https://code.claude.com/docs/en/skills))
- **OpenAI has no skill-eval command.** What exists is a blog recipe (`codex exec --json` traces plus deterministic checks and an `--output-schema` rubric) and a Codex-only `plugin-eval` plugin that does static analysis and a `codex exec` benchmark without a no-skill arm. The OpenAI Evals API and dashboard **shut down on 2026-11-30**, and OpenAI's page for it is now a migration guide to Promptfoo. ([eval-skills](https://developers.openai.com/blog/eval-skills), [openai/plugins plugin-eval](https://github.com/openai/plugins/tree/main/plugins/plugin-eval), [evals guide](https://developers.openai.com/api/docs/guides/evals))
- **Google has no Gemini CLI skill-eval command.** The `evals/` suite in the Gemini CLI repo tests the CLI's own behaviour. Google's skill-specific offerings are **skill-reach**, which covers routing only and probes Claude Code, Antigravity, Goose and Pi but not Gemini CLI or Codex live, and a codelab that runs Inspect with Gemini CLI as the agent. ([gemini-cli docs/behavioral-evals.md](https://github.com/google-gemini/gemini-cli/blob/main/docs/behavioral-evals.md), [skill-reach](https://github.com/google/skill-reach), [codelab](https://codelabs.developers.google.com/codelabs/evaluate-agent-skills-using-open-source-frameworks))
- **Several agent-neutral harnesses can run one skill against several agents today:**
  - **Harbor** copies the same skill directory into Claude Code, Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode, Goose and others, then grades with container verifiers.
  - **NVIDIA SkillEvaluator** Tier 3 runs paired with/without trials on Harbor for `claude-code`, `codex`, `opencode`, `hermes` and `pi`, and reports "Skill Lift".
  - **promptfoo** provides `skill-used` / `not-skill-used` assertions that work the same way across the Claude Agent SDK, Codex SDK and OpenCode SDK providers, and exits 100 on failure.
  - **Skillgrade** drives Gemini, Claude, Codex, OpenCode, any ACP agent or any command, with a `--ci --threshold` mode.
  - **inspect_swe** provides agent solvers for Claude Code, Codex CLI, Gemini CLI, OpenCode and others.
- **Every agent signals a trigger differently, so a cross-agent trigger eval needs one detector per agent.**
  - Claude Code: a `Skill` tool call.
  - Gemini CLI: an `activate_skill` tool call.
  - OpenCode: a native `skill` tool call.
  - Codex: has no skill tool, so promptfoo infers a trigger from a successful read of `SKILL.md`.
  - The no-skill switch also differs per agent.
- **The tools have converged on a few habits.** They run paired with/without arms, repeat each case at least 3 times, apply deterministic graders before LLM judges, and cap cost. Two of the most mature tools deliberately keep "lift over baseline" out of the exit code: in `claude plugin eval` the delta never changes it, and SkillEvaluator's lift bands are advisory with thresholds "chosen for discussion".
- **This repo's G1 bench is a Claude-only, manually run cousin of `claude plugin eval`.** Its own records show it rarely discriminates:
  - Issue #53 found that 1 of 13 scenarios measured its skill, and that the global `CLAUDE.md` contaminates the baseline.
  - The code confirms that **no gate compares skill completion against baseline completion** (`scripts/skill-bench.ts:780-822`).
  - In the ledger, 35 of 60 scenario rows had both arms pass, or both fail.
- **The evidence on whether skills keep their value is mixed, which bears on the policy.**
  - Anthropic says capability-uplift skills "may become less necessary as models improve. Evals tell you when that's happened" ([blog](https://claude.com/blog/improving-skill-creator-test-measure-and-refine-agent-skills)).
  - SkillsBench measured curated skills raising the average pass rate from 33.9% to 50.5%, with gains from +4.1 to +25.7 pp depending on the model-harness configuration ([arXiv 2602.12670](https://arxiv.org/abs/2602.12670)).
  - The ACES paper found static scans and LLM-judge scores almost uncorrelated (Spearman ρ = 0.14) ([arXiv 2608.20614](https://arxiv.org/abs/2608.20614)), so lint alone is a weak proxy for effect.

## Findings

### Comparison table

"Trig" = measures triggering; "Effect" = measures output quality or task success; "Base" = has a built-in no-skill arm.

| Tool | Trig | Effect | How it grades | Base | Agents / models it drives | Rough cost | CI gate |
|---|---|---|---|---|---|---|---|
| **`claude plugin eval`** (Anthropic, GA 2026-09-11, Claude Code ≥ v2.1.269) | Yes: `tool_used` grader with `tool: Skill`, reported but excluded from the score in two-arm runs | Yes | 6 grader types: `regex`, `tool_used`, `tool_order`, `file_exists` (free), `llm` (judge, best 2 of 3 votes), `baseline` (judge vs a reference transcript). No custom-code graders | Yes, with/without arms and Δ (`--ablation`) | Claude Code only; `--model` and `--judge-model` pick Claude models | Roughly cases × runs × 2 agent runs, plus 3 judge calls per `llm` grader per run. The doc example is 1 case, 6 runs, $0.41 at list price | Exit 0/1/2/130/143. `--threshold` (default 1.0) applies to the with-arm score only; Δ never changes the exit code. JSON schema v1 output |
| **skill-creator plugin** (Anthropic, `claude-plugins-official`) | Yes: `run_eval.py` / `run_loop.py` run `claude -p` and look for the skill's tool call in stream-json, 3 runs per query, trigger-rate threshold 0.5, 60/40 train/test split, up to 5 iterations | Yes | Assertions graded by an LLM grader subagent into `grading.json`, aggregated into `benchmark.json` (pass rate, time, tokens, mean and stddev); blind comparator agent; HTML viewer for human review | Yes, `without_skill/` or `old_skill/` | Claude Code subagents; `--model` for the trigger loop | About 20 queries × 3 runs × up to 5 iterations of `claude -p` for description tuning, plus with/without subagent runs | None. `run_eval.py` prints JSON and exits 1 only when `SKILL.md` is missing |
| **Claude Code usage signals** (`/skill-doctor`, `claude plugin details`, OTel `skill_activated`) | Field usage only | No | Counts and token-cost estimates | n/a | Claude Code only | Free | No |
| **Codex eval recipe** (OpenAI blog "Testing Agent Skills Systematically with Evals") | Yes, as a prompt CSV with `should_trigger`, including a negative control | Yes | Deterministic checks over `codex exec --json` JSONL events, plus a model-graded rubric constrained by `--output-schema` | Not mentioned | Codex only | 10–20 prompts suggested; tracks `usage.input_tokens` and `usage.output_tokens` | Hand-rolled. The post says the Codex GitHub Action passes `--output-schema` |
| **OpenAI `plugin-eval`** (`openai/plugins`) | Static estimate of trigger *cost* (`trigger_cost_tokens`) only | Static checks, plus a live `codex exec` benchmark with verifier commands | Deterministic local engine with score, grade and risk; benchmark captures usage | No | Codex only | `analyze` is free; `benchmark` runs live Codex sessions | No documented exit-code gate |
| **OpenAI Evals API** | n/a | n/a | n/a | n/a | n/a | n/a | **Shut down 2026-11-30**; the docs page is now a migration guide to Promptfoo |
| **Gemini CLI `evals/` (EDK)** | Tests the CLI's own tool use, not user skills | Same | vitest evals with policies `ALWAYS_PASSES` / `USUALLY_PASSES` / `USUALLY_FAILS`; `eval:validate` exits 1 on errors | No | Gemini CLI (repo-internal) | Model calls | `eval:validate` only |
| **Google skill-reach** | Yes: `reach eval` measures selection accuracy, recall and CIs; `reach diff` tests changes against a replicate standard-error noise floor | **No**: "discovery and selection phase" only | Live routing probes, plus a zero-token BM25 `keyword` baseline; lint; vocabulary overlap | Keyword baseline, not a no-skill arm | `claude-code`, `antigravity-cli` / `antigravity-sdk`, `goose`, `pi` | Live probes cost tokens; `keyword`, `lint` and `overlap` are free; `check --budget` caps probes | `reach check` exits 0 (pass), 1 (static fail) or 2 (regression), with `--min-recall`, `--min-accuracy`, `--max-misroute` and `--changed --since` |
| **NVIDIA SkillEvaluator** (Apache-2.0, `pip install skillevaluator`) | Yes: Tier 3 "Discoverability" averages activation, script execution, workflow order and error recovery; `harness-check` checks without a key whether each agent will even *load* the skill | Yes: Tier 3 LLM judge plus goal accuracy; five dimensions | Tier 1: 500+ static rules, keyless. Tier 2: overlap and deduplication. Tier 3: paired live trials | Yes, Skill Lift = with − without | Tier 3 via Harbor: `claude-code`, `codex`, `opencode`, `hermes` (experimental), `pi` (experimental) | Tier 1 free; Tier 3 bills model calls; a free NVIDIA Build key works for prototyping | CI templates gate on the Tier 1 quality score (`--min-score`, default 70). Lift bands (+0.05 / −0.10) are advisory and don't set the verdict |
| **Harbor** (Terminal-Bench harness, Apache-2.0) | Not built in (see Unverified) | Yes: per-task deterministic verifier (`tests/test.sh`) | Container tasks with verifiers and oracle solutions | DIY: run with and without `--skill` | `--skill` injection is implemented for `claude_code`, `codex`, `gemini_cli`, `copilot_cli`, `cursor_cli`, `opencode`, `goose` and more | Model calls plus containers, locally (Docker) or on cloud sandboxes | Not documented (see Unverified) |
| **promptfoo** (v0.127.0, 2026-12-02) | Yes: `skill-used` / `not-skill-used`, the same assertion across providers | Yes: deterministic, JS scorers, `trajectory:*`, `cost`, `latency`, weighted `max-score` | Assertions and optional model-graded checks | DIY: the guide compares v1 and v2 working dirs; a no-skill dir works the same way | `anthropic:claude-agent-sdk`, `openai:codex-sdk`, `opencode:sdk` | Model calls × `--repeat` | Exits 100 on any failure; `PROMPTFOO_PASS_RATE_THRESHOLD` sets the bar |
| **Inspect AI + inspect_swe** (inspect_swe 0.3.4, 2026-12-01) | No built-in trigger metric found | Yes, e.g. `model_graded_qa()` | Inspect scorers; `skill()` tool for model-level runs | DIY | Solvers `claude_code()`, `codex_cli()`, `gemini_cli()`, `opencode()`, `kimi_code()`, `mini_swe_agent()`, `antigravity()`. Skills support is documented for Claude Code and Codex CLI (0.2.30). "Any model" can drive the agents through Inspect's proxy | Model calls; Docker sandbox | No score-threshold exit; `--fail-on-error` gates on sample *errors* only |
| **Skillgrade** (repo `mgechev/skill-eval`, MIT) | Not built in | Yes | `deterministic` scripts, `llm_rubric` (judge from Gemini, Anthropic or OpenAI), `human`; `--validate` against reference solutions | Not built in | `gemini`, `claude`, `codex`, `opencode`, any ACP agent, or a shell `command` | Presets of 5 / 15 / 30 trials (`--smoke` / `--reliable` / `--regression`) | `--ci --threshold=0.8`, exits 1 below the threshold; JUnit/JSON export |
| **agentskills.io guidance** (spec site, not a tool) | Yes: protocol of about 20 queries, 3 runs each, trigger-rate threshold 0.5, 60/40 split, about 5 iterations | Yes: `evals/evals.json`, `grading.json`, `benchmark.json` | LLM grading with evidence, scripts for mechanical checks, blind comparison, human review | Yes, by convention (`without_skill/` or `old_skill/`) | Any client; detection "varies by client" | n/a | n/a |

### Notes by vendor

**Anthropic.**
- `claude plugin eval` is the most complete first-party option. Each run gets "a temporary home directory, working directory, and Claude Code configuration". Personal and project `CLAUDE.md`, settings, hooks, MCP servers, other plugins, memory and skills don't load. Most of the shell environment is withheld, and case definitions are hidden from the agent. ([plugin-evals, "How runs are isolated"](https://code.claude.com/docs/en/plugin-evals))
- Graders that can only pass with the plugin, such as `tool_used: Skill`, are excluded from both arms' scores so Δ isn't inflated. Set `arm: both` to score a "must not invoke" check with `min: 0, max: 0`.
- The docs warn that a small judge model can mark correct answers wrong, and recommend `--judge-model sonnet`.
- Shell grants require an OS sandbox. Native Windows has none, so suites that grant a shell must run under WSL2.
- It accepts a plugin directory, an installed plugin, or a "skills-directory plugin".
- The skills doc points to it for plugin skills. It also says `skillOverrides: "off"` is the baseline switch for personal and project skills, and that `skillOverrides` doesn't apply to plugin skills. ([skills](https://code.claude.com/docs/en/skills))
- skill-creator's trigger runner registers the description as a temporary `.claude/commands/<name>-skill-<id>.md`, runs `claude -p ... --output-format stream-json --include-partial-messages`, and detects the trigger early from stream events rather than waiting for tool execution. It reads the pipe with `select.select` ([run_eval.py, lines 43–108](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/skill-creator/skills/skill-creator/scripts/run_eval.py)).
- Its SKILL.md says the description optimisation "requires the `claude` CLI tool (specifically `claude -p`)" and that on Claude.ai, benchmarking should be skipped because "it relies on baseline comparisons which aren't meaningful without subagents".
- The platform best-practices page says "There is not currently a built-in way to run these evaluations" for its JSON eval example, and asks authors to test with Haiku, Sonnet and Opus ([best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)). That page predates or ignores `claude plugin eval`.
- The March 2026 announcement separates "capability uplift" skills from "encoded preference" skills. It says the former "may become less necessary as models improve", and that if "the base model starts passing your evals without the skill loaded, that's a signal". It also reports improved triggering on "5 out of 6 public skills" after description optimisation. ([blog](https://claude.com/blog/improving-skill-creator-test-measure-and-refine-agent-skills))
- Field signals are separate from evals:
  - `claude plugin details` reports always-on and on-invoke token cost.
  - `/skill-doctor` flags skills that were never invoked.
  - Org admins get OpenTelemetry `claude_code.skill_activated` events. A third-party plugin's skill name is redacted unless `OTEL_LOG_TOOL_DETAILS=1` is set.
  - Source: [measure](https://code.claude.com/docs/en/plugins/measure.md).

**OpenAI.**
- The blog defines an eval as "a prompt → a captured run (trace + artifacts) → a small set of checks → a score". Runs use `codex exec --json --sandbox workspace-write`, and the rubric pass is a second `codex exec` with `--output-schema`.
- The blog doesn't name an event for detecting skill invocation, and it doesn't mention a no-skill baseline. ([eval-skills](https://developers.openai.com/blog/eval-skills))
- Codex docs:
  - Implicit selection "depends on `description`".
  - The initial skills list uses at most 2% of context, and `skills.max_context_tokens` raises it to as much as 10,000.
  - `[[skills.config]] … enabled = false` disables a skill, which is the baseline switch.
  - `allow_implicit_invocation: false` in `agents/openai.yaml` leaves only explicit `$skill` invocation.
  - Source: [build-skills](https://learn.chatgpt.com/docs/build-skills), redirected from `developers.openai.com/codex/skills`.
- The `openai/skills` repo is deprecated in favour of `openai/plugins` (see the [README](https://github.com/openai/skills)). Its `skill-creator` ships `init_skill.py`, `quick_validate.py` and `generate_openai_yaml.py`, with no eval runner (repo tree via `gh api`).
- `plugin-eval`'s technical design calls v1 "intentionally static": "No live Codex benchmarking". The README now documents a `benchmark` command that "runs real `codex exec` sessions in isolated temp workspaces" ([README](https://github.com/openai/plugins/tree/main/plugins/plugin-eval); `references/technical-design.md`).

**Google.**
- Gemini CLI loads skills from `.gemini/skills/` or the `.agents/skills/` alias, at user and workspace level. It activates a skill by calling the `activate_skill` tool, which shows a consent prompt.
- The only documented disable switch is the interactive `/skills disable <name>`.
- The same page says Gemini CLI "was replaced by Antigravity CLI on June 18th, 2026, for unpaid tier and Google One users". ([geminicli.com skills](https://geminicli.com/docs/cli/skills/))
- The Google Cloud blog of 2026-11-03 names skill-reach, NVIDIA SkillEvaluator, `claude plugin eval` and Harbor. It describes paired "Arm A (no skill) / Arm B" trials, and warns that "An unassisted baseline agent can pass a cloud deployment test by inheriting a default project ID or token sitting in your local shell profile". ([blog](https://cloud.google.com/blog/topics/developers-practitioners/evaluate-agent-skills-before-they-bloat-your-context-window))

**Agent-neutral harnesses.**
- **Harbor** copies `--skill` directories into each agent's native location. For example, Codex uses `$HOME/.agents/skills` and Claude Code uses `$CLAUDE_CONFIG_DIR/skills`. Each skill's SHA-256 digest is recorded in the job lock file. ([docs-mintlify/jobs/skills.mdx](https://github.com/harbor-framework/harbor/blob/main/docs-mintlify/jobs/skills.mdx))
  - Copy steps for `skills_dir` exist in `gemini_cli.py`, `claude_code.py`, `codex.py`, `copilot_cli.py`, `cursor_cli.py`, `opencode.py` and `goose.py` under `src/harbor/agents/installed/` (read via `gh api`).
- **SkillEvaluator**: Tier 3 reads the dataset from `./my-skill/evals/evals.json`, the same path as the agentskills.io format ([tier3](https://docs.nvidia.com/skills/skillevaluator/tier3-live-evaluation)).
  - Its metrics page says the 0.50 pass threshold and the lift bands are "defaults chosen for discussion, not values derived from a measured error model" ([metrics](https://docs.nvidia.com/skills/skillevaluator/metrics-reference)).
- **promptfoo**: "Claude exposes `Skill` tool calls directly". For Codex, the `skill-used` signal "is inferred from successful reads of the matching `SKILL.md`", which needs `enable_streaming: true`. OpenCode's native `skill` tool calls are normalised. ([test-agent-skills](https://www.promptfoo.dev/docs/guides/test-agent-skills/))
  - Exit code 100 on failure; `PROMPTFOO_PASS_RATE_THRESHOLD` ([command-line](https://www.promptfoo.dev/docs/usage/command-line/)).
  - Issue #9203, "Support AgentSkills evals.json format as a test source", was still open on 2026-12-07 (`gh api`).
- **Inspect**: the `skill()` tool "takes a list of paths that contain standard skill specifications, copies them into the sample's sandbox" ([tools-standard](https://inspect.aisi.org.uk/tools-standard)). This tests skills at the model level rather than through a vendor CLI.

**Benchmarks, not tools.**
- SkillsBench has 87 tasks across 8 domains with deterministic verifiers, run on Harbor across 18 model-harness configurations. Average pass rate rose from 33.9% to 50.5%. "Focused Skills with at most three modules outperform larger or exhaustive bundles". ([arXiv 2602.12670 v4](https://arxiv.org/abs/2602.12670))
- ACES / SkillEvaluator covered 947 paired cases across 4 harnesses. Mean composite lift was 0.2134, and lift was positive in 72.8% of cases. ([arXiv 2608.20614](https://arxiv.org/abs/2608.20614))

### Cross-agent evaluation

**Tools that can already run one skill against several agents:**

| Tool | Agents | Trigger signal across agents | Effect signal | Baseline arm | Gate |
|---|---|---|---|---|---|
| Harbor | 7+ with skill injection, including Claude Code, Codex and Gemini CLI | Not built in; parse trajectories yourself | Deterministic container verifier | Run twice | DIY |
| NVIDIA SkillEvaluator Tier 3 | claude-code, codex, opencode (+ hermes, pi) | Discoverability dimension; activation detection is documented only for Hermes | LLM judge + goal accuracy | Built in (Skill Lift) | Static tier only |
| promptfoo | Claude Agent SDK, Codex SDK, OpenCode SDK | `skill-used`, normalised per provider | Any assertion | Run twice | Exit 100 plus a pass-rate threshold |
| Skillgrade | Gemini, Claude, Codex, OpenCode, ACP, command | Not built in | Script, rubric or human graders | Not built in | `--ci --threshold` |
| inspect_swe | Claude Code, Codex CLI, Gemini CLI, OpenCode, … | Not built in | Inspect scorers | Run twice | DIY over logs |
| skill-reach | Claude Code, Antigravity, Goose, Pi | Built in | None | Keyword baseline | `reach check` exits 0/1/2 |

No single tool covers all three of Claude Code, Codex and Gemini CLI with built-in trigger detection, a built-in no-skill arm and a CI gate. Harbor and inspect_swe reach all three agents but leave trigger detection and baselines to you. SkillEvaluator and promptfoo build those in but omit Gemini CLI. skill-reach measures routing only and probes neither Codex nor Gemini CLI live.

**What a cross-agent eval for this hub would take:**

1. **A case format.** The agentskills.io `evals/evals.json` (prompt, expected_output, files, assertions) is the closest thing to a shared format. skill-creator uses it, and SkillEvaluator Tier 3 reads it from the same path. promptfoo has an open request for it, and `claude plugin eval` uses its own `prompt.md` + `graders/` layout ("neither tool reads the other's case files"). Choosing one means converting for the others.
2. **One trigger detector per agent.**
   - Claude Code: a `Skill` tool_use with `input.skill`, used by `skill-bench.ts:158-160`, by plugin-eval's `tool_used` grader and by the agentskills.io sample script.
   - Gemini CLI: `activate_skill`.
   - OpenCode: `skill`.
   - Codex: a read of `SKILL.md`, an inference rather than an explicit signal.
   - agentskills.io states the general rule: "The skill triggered if the agent loaded your skill's `SKILL.md`".
3. **One "no skill" switch per agent.** Claude Code has a no-plugin arm or `skillOverrides: "off"`, Codex has `[[skills.config]] enabled = false`, and Gemini CLI documents only an interactive `/skills disable`. In a container harness the simplest switch is not copying the skill in.
4. **Isolation from each agent's ambient context.** Global instruction files, other installed skills and credentials leak into a baseline, as this repo found with `CLAUDE.md` and Google warns about for cloud credentials. `claude plugin eval` solves this for Claude with a temp home and config. For the other agents, containers (Harbor, SkillEvaluator, inspect_swe, Skillgrade's `docker` provider) are the documented route.
5. **Per-agent loading limits.** Description limits differ: Claude Code truncates the combined listing text at 1,536 chars and the spec allows 1,024, while SkillEvaluator's `harness-check` example shows Codex truncating near 1,021 and Copilot CLI rejecting more than 1,024 UTF-16 units. A keyless `harness-check` catches "won't even load" before any spend.
6. **Credentials and budget for every vendor in CI.** Cost scales as agents × arms × runs × cases. For comparison, this repo's ledger shows a median of $0.53 per recorded skill-arm run (below).
7. **Windows.** Shell-granting `claude plugin eval` suites need WSL2 on native Windows. Most container harnesses assume Docker.

### This repo's baseline

**What the docs say is measured**

AGENTS.md calls `skills/writing-skills/references/skill-authoring.md` the normative standard (`AGENTS.md:79-86`). That standard has five properties, one of which is "Evaluated" (`skill-authoring.md:104-125`). Enforcement is split as follows: "lint decides what is visible in the file, bench decides what the model actually does, battle decides which of two versions is better, and everything left is review" (`AGENTS.md:83-86`; `skill-authoring.md:127-159`).

| Gate | What it measures | Where |
|---|---|---|
| **G0 static lint** (`scripts/skill-lint.ts`) | S1–S8: manifest path, frontmatter is exactly name + description, name matches the directory, description 30–500 chars with trigger phrasing, no duplicate names or descriptions, body size (WARN above 6,000 chars, FAIL above 12,000), links resolve, versions in sync. S9–S12: name charset, reference depth, third-person description, 500-line body; all WARN-only. Pre-existing debt is grandfathered in `skill-lint-baseline.json`. Free and offline; runs on every PR. | `AGENTS.md:91-97`; `docs/evolve-plan.md:192-208`; `scripts/skill-lint.ts:1-9,21-28`; CI at `.github/workflows/test.yml:14-15` |
| **G1 merge bench** (`scripts/skill-bench.ts <skill>`) | Real `claude -p` runs against `tests/bench/<skill>.json`, scored against criteria B1–B11 (rows below). Default 3 runs, medians. | `docs/evolve-plan.md:210-225`; `scripts/skill-bench.ts:1-22` |
| ↳ B1/B2 | Completion and accuracy: a shell `assert` run under `sh -c` in the run's workdir against `result.txt` and `turns.txt`. Strict 3/3, or 2/3 for `phrasing`. | `skill-bench.ts:186-198,784-786` |
| ↳ B3 | LLM-judge rubric, 1–5, median ≥ 4. The judge is `claude -p` and must quote the response; a parse failure scores 0. | `skill-bench.ts:48-52,221-228,834-840` |
| ↳ B4/B5/B6/B8 | Tokens, cost and wall time against a per-skill budget. Ratios against the baseline: tokens ≤ 1.5×, time ≤ 2×, turns ≤ 1.5×. | `skill-bench.ts:40-42,790-822` |
| ↳ B9/B10 | Trigger recall ≥ 80% and precision ≥ 90%, from `triggers.positive/negative` probes that scan stream-json for a `Skill` tool_use. `expect_no_activation` scenarios run the probe only. A probe that did not run throws instead of counting as "declined". | `skill-bench.ts:132-170,719-744,859-879` |
| ↳ B11 | A strict assert must not flip across runs. | `skill-bench.ts:787-788` |
| ↳ R3 | Champion/challenger: a revision must hold its pass rate and stay within 1.1× the champion's tokens; the first lineage is "INCUBATING". | `skill-bench.ts:45,824-832`; `docs/evolve-plan.md:498-504` |
| **`--battle`** (E5) | Pairwise, position-swapped judging of banked outputs (challenger vs champion), with verified verbatim quotes. The gate is non-regression; superiority is reported only. An empty battle exits "NO VERDICT" with status 1. | `docs/evolve-plan.md:480-496`; `skill-bench.ts:53-68,995-1010` |
| **G2 field promotion** (`scripts/evolve/g2.ts report`) | F1 earned confidence = min(runs/10, 1) × success rate; F2 correction pressure; F3 freshness (re-bench after 90 days); F4 cross-model robustness is "advisory". Reads the Claude Code Stop-hook journal. | `docs/evolve-plan.md:233-253`; `scripts/evolve/g2.ts:11-29`; `scripts/evolve/digest.ts:28` |

Exit codes: the bench prints `GATE PASS` or `GATE FAIL` and exits 0 or 1 (`skill-bench.ts:1018-1023`). Every live run appends to the git-tracked ledger `tests/bench/history.jsonl` (`docs/evolve-plan.md:227-231`).

**Coverage and cost from the ledger and fixtures**

These figures come from Node one-liners over `tests/bench/` that I ran read-only.
- There are 18 bench fixtures with 44 scenarios, for 48 `marketplace.json` skills. All 18 fixtures have trigger probes, 7 have an `expect_no_activation` scenario and 16 use a judge.
- `history.jsonl` has 92 rows from 2026-07-05 to 2026-11-26.
- The recorded per-row `cost` is the median over the skill arm's runs (`skill-bench.ts:792,847`). Across non-zero rows it is $0.24 (p10), $0.53 (p50) and $1.26 (p90), with a maximum of $2.23.
- Rough estimate, not measured: one default scenario is 3 skill runs, 2 baseline runs and up to 3 judge calls, so on the order of $2–3.

**Known weaknesses the repo itself records**
- **Non-discriminating fixtures.** Issue #53 (open) found that "One scenario out of thirteen discriminates. The rest either pass for both arms or fail for both". Its root causes, in the issue's order:
  1. The repo's own docs teach the answer.
  2. Baseline contamination from the operator's global `CLAUDE.md`.
  3. Asserts that ban a phrase the correct answer uses.
  4. `--runs 1` is below the noise floor.
  5. Cached baselines were compared against changed asserts; fixed in `347a5cb`.

  Source: `gh issue view 53`.
- **Baseline contamination can't be sandboxed with the current harness.** The baseline is `--disallowedTools Skill`, which "removes the tool but still loads the operator's global `CLAUDE.md`". Sandboxing `HOME` or `CLAUDE_CONFIG_DIR` fails with `Not logged in`. (`AGENTS.md:101-107`; `skill-bench.ts:177`; `.claude/memory/feedback-skill-baselines-contaminated.md:10-19`)
- **The runs are fragile.**
  - `--runs 1` reuses a cached baseline, so the docs say to use `--runs 3 --rebaseline` "when the verdict has to mean something" (`AGENTS.md:107-109`).
  - Asserts run under `/bin/sh`, not the interactive shell (`AGENTS.md:111-116`).
  - Benching a branch needs a manual plugin install that "can self-revert to `main`" (`AGENTS.md:118-126`).
  - Past about 57 minutes, runs return `tokens=0`, and those rows must be purged (`AGENTS.md:128-141`).
  - `prompt_hash` semantics changed at `347a5cb` (`AGENTS.md:133-141`).
- **Bench cost is an open question in the docs:** "bench runs cost real tokens" (`docs/evolve-plan.md:471-473`).
- **G1 is not in CI.** CI runs G0 lint, the unit and hook tests, and the offline scenario catalog (`.github/workflows/test.yml:14-21`); G1 is run by hand.

**Gaps visible in the code, not recorded in the docs**
- **No gate compares the skill against the baseline on completion.**
  - Baseline completion is printed as `INFO … skill must beat or match this` (`skill-bench.ts:780-781`). It is used only to skip the ratio gates when the baseline passed nothing (`skill-bench.ts:807-811`). B1/B2 gate on the skill arm's absolute pass count (`skill-bench.ts:784-786`).
  - The B3 judge scores only the skill arm (`skill-bench.ts:837`).
  - So a scenario both arms pass returns `GATE PASS`. That is how issue #53's non-discriminating fixtures could pass, even though `AGENTS.md:99-100` describes "an A/B baseline … the skill must beat" and `skill-authoring.md:146-149` says such a scenario "is not evidence".
  - Classifying the ledger's 60 scenario rows by whether each arm passed at least once: 25 both passed, 10 both failed, 21 only the skill arm passed, 4 only the baseline passed.
- **The model isn't pinned.** `claudeProc` passes no `--model` (`skill-bench.ts:105-108`), so a model rollout can read as a skill regression. `claude plugin eval`'s CI guidance pins `--model` and `--judge-model` for exactly this reason.
- **It only works with Claude Code.**
  - The `claude` binary is hard-coded (`skill-bench.ts:108`), and trigger detection looks for the `Skill` tool name (`skill-bench.ts:159`).
  - G2's capture reads Claude Code hook payloads (`scripts/evolve/digest.ts:28`).
  - F4 "cross-model robustness" has no implementation in `g2.ts` (a grep for `F4` and `cross-model` finds nothing).
  - Side observation: `which()` splits `PATH` on `:` (`skill-bench.ts:889`), which looks wrong for native Windows `PATH`. I did not run it there.

**How the baseline maps onto the external tools (facts for the later decision, not a recommendation)**
- G1's B1–B11 cover the same ground as `claude plugin eval`: graders, a no-plugin arm, a trigger-tool grader, a cost ceiling and an exit code. The plugin eval also isolates the home and config directory, which removes cause #2 of #53 for Claude runs. It is still Claude-only and uses a different case format.
- G0's machine-checkable subset overlaps SkillEvaluator Tier 1 and skill-reach `lint`. Only SkillEvaluator's `harness-check` checks loadability per agent.
- `--battle` resembles skill-creator's blind comparator and plugin-eval's `baseline` grader. None of the agent-neutral harnesses ships pairwise champion/challenger judging out of the box, as far as their docs show.

## Unverified

- Whether Gemini CLI's `activate_skill` consent prompt blocks or is auto-approved in headless or YOLO runs. The skills page doesn't say ([geminicli.com](https://geminicli.com/docs/cli/skills/)).
- Whether a non-interactive `gemini skills disable` exists. Only `/skills disable` is documented.
- Whether Harbor records skill activation per trial, and whether it has a pass-threshold exit code. Neither is in the README or the skills docs I read.
- Whether inspect_swe's `gemini_cli()` supports skills. The changelog lists skills only for Claude Code and Codex CLI (0.2.30) and native skills for OpenCode (0.2.56).
- Whether Inspect's `skill()` tool works with every Inspect model provider. The page doesn't say "any model".
- How SkillEvaluator detects activation for `claude-code`, `codex` and `opencode`. The agents page documents only Hermes.
- Whether Skillgrade has a built-in no-skill baseline or trigger metric. The README mentions neither.
- Whether promptfoo's SDK providers (Claude Agent SDK, Codex SDK) discover and route skills exactly as the interactive CLIs do.
- The publication date of OpenAI's "Testing Agent Skills Systematically with Evals". The page shows none.
- Whether skill-creator's `run_eval.py` works on native Windows. It calls `select.select` on a subprocess pipe (`run_eval.py:108`); not tested here.
- Community reports from a search snippet, not opened at source:
  - cerbos/skills PRs saying Codex loaded the expected skill in 100% of runs against 91–94% for Claude Code.
  - uinaf/skillcheck PR #57 saying Codex runs leak the operator's `config.toml` plugins unless `features.plugins = false` is set.
- Tessl's registry shows "evals" pages for skills (e.g. tessl.io/registry/…/skill-creator/evals). I did not open them, so whether Tessl runs skill evals is unconfirmed.
- Whether the `openai/evals` OSS repo (not archived, last push 2026-04-14) supports running agent CLIs with skills. I found nothing saying so.
- The "$2–3 per default G1 scenario" figure is my arithmetic from ledger medians, not a measurement.

## Sources

**Anthropic**
- https://code.claude.com/docs/en/plugin-evals — `claude plugin eval` reference (requirements, scoring, baseline, graders, isolation, CLI options, exit codes, JSON fields)
- https://claude.com/changelog/claude-plugin-eval — GA entry, Sep 11, 2026
- https://code.claude.com/docs/en/skills — evaluating skills, skill-creator loop, `/skill-doctor`, description limits, `skillOverrides`
- https://code.claude.com/docs/en/plugins/measure.md — `claude plugin details`, `/skill-doctor`, OTel `skill_activated`
- https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices — "Build evaluations first"; test with Haiku, Sonnet and Opus
- https://claude.com/blog/improving-skill-creator-test-measure-and-refine-agent-skills — March 3, 2026; capability uplift vs encoded preference
- https://github.com/anthropics/claude-plugins-official/tree/main/plugins/skill-creator — `scripts/run_eval.py`, `run_loop.py`, `improve_description.py`, `aggregate_benchmark.py`, `SKILL.md` (read via `gh api`)

**Agent Skills spec**
- https://agentskills.io/skill-creation/evaluating-skills — the `evals.json` / `grading.json` / `benchmark.json` workflow
- https://agentskills.io/skill-creation/optimizing-descriptions — trigger-eval protocol
- https://agentskills.io/llms.txt — site index

**OpenAI**
- https://developers.openai.com/blog/eval-skills — Codex skill eval recipe
- https://learn.chatgpt.com/docs/build-skills — Codex skill selection, budget, disable switches
- https://github.com/openai/skills — deprecation notice; skill-creator contents (via `gh api`)
- https://github.com/openai/plugins/tree/main/plugins/plugin-eval — README, `references/benchmark-harness.md`, `references/technical-design.md` (via `gh api`)
- https://developers.openai.com/api/docs/guides/evals — Evals API shutdown on 2026-11-30; migration to Promptfoo

**Google**
- https://geminicli.com/docs/cli/skills/ — discovery, `activate_skill`, `/skills disable`, Antigravity CLI note
- https://github.com/google-gemini/gemini-cli/blob/main/docs/behavioral-evals.md — EDK and eval policies (via `gh api`)
- https://codelabs.developers.google.com/codelabs/evaluate-agent-skills-using-open-source-frameworks — Inspect plus Gemini CLI codelab
- https://cloud.google.com/blog/topics/developers-practitioners/evaluate-agent-skills-before-they-bloat-your-context-window — Nov 3, 2026
- https://google.github.io/skill-reach/ and https://github.com/google/skill-reach — skill-reach

**NVIDIA**
- https://github.com/NVIDIA/SkillEvaluator — README (via `gh api`)
- https://docs.nvidia.com/skills/skillevaluator/tier3-live-evaluation
- https://docs.nvidia.com/skills/skillevaluator/agents-and-sandboxes
- https://docs.nvidia.com/skills/skillevaluator/metrics-reference

**Agent-neutral harnesses**
- https://github.com/harbor-framework/harbor — README, `docs-mintlify/jobs/skills.mdx`, `docs-mintlify/tasks/skills.mdx`, `src/harbor/agents/installed/*.py` (via `gh api`)
- https://www.promptfoo.dev/docs/guides/test-agent-skills/ and https://www.promptfoo.dev/docs/usage/command-line/
- https://github.com/promptfoo/promptfoo/issues/9203 — status via `gh api`; v0.127.0 release date via `gh api`
- https://meridianlabs-ai.github.io/inspect_swe and https://meridianlabs-ai.github.io/inspect_swe/CHANGELOG.html
- https://inspect.aisi.org.uk/options.html and https://inspect.aisi.org.uk/tools-standard
- https://github.com/mgechev/skill-eval — Skillgrade README (via `gh api`)

**Papers**
- https://arxiv.org/abs/2602.12670 — SkillsBench, v4, 14 Jun 2026
- https://arxiv.org/abs/2608.20614 — ACES / SkillEvaluator, 20 Aug 2026

**Local, read-only (`A:\Claude\huhhb`, branch `refactor/hub`)**
- `AGENTS.md:53-61,77-144`
- `docs/evolve-plan.md:183-253,318-330,465-504`
- `skills/writing-skills/references/skill-authoring.md:1-159`
- `scripts/skill-bench.ts` (lines cited above)
- `scripts/skill-lint.ts:1-28`
- `scripts/skill-trends.ts:1-15`
- `scripts/evolve/g2.ts:11-29`
- `scripts/evolve/digest.ts:28`
- `.github/workflows/test.yml:1-21`
- `.claude/memory/feedback-skill-baselines-contaminated.md`
- `tests/bench/*.json`
- `tests/bench/history.jsonl`, aggregated with a read-only `node -e` script
- Issue #53, via `gh issue view 53 --repo uhstray-io/huhhb`
