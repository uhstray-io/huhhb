---
name: onboarding
description: Use when setting up Codex or Claude Code for the first time, configuring personal agent settings, enabling Claude Auto Mode or Agent Teams, or responding to "set up Claude", "set up Codex", "configure my assistant", "onboard me" or "enable auto mode".
---

# Onboard an agent

Start with the agent the user named. If the request is ambiguous, identify the
current host and ask which tools to configure before touching personal settings.
A project can use both agents even when this user wants only one configured.

## Inspect first

Resolve the chosen agent's configuration directory, accounting for custom
locations. Read only the relevant settings. Keep credentials, server secrets
and unrelated values out of the conversation and proposed diff.

| Agent | Default personal settings | Personal instructions |
| --- | --- | --- |
| Codex | `~/.codex/config.toml` | `~/.codex/AGENTS.md` |
| Claude Code | `~/.claude/settings.json` | `~/.claude/CLAUDE.md` |

Check the installed version and effective settings. Respect managed policies.
Flag project overrides that affect the requested change. Installing a hub
package never authorizes changing global settings. For personal voice and
style, use `user-kickstart` when available.

## Propose only requested changes

- **Codex.** Check `CODEX_HOME` before using the default. Review the active
  profile and any project overrides. Explain the existing approval and
  sandbox settings in plain language. Use the installed version's configuration
  reference for any requested TOML edits. Preserve unrelated tables and comments.
- **Claude Code.** Check `CLAUDE_CONFIG_DIR` before using the default. Treat
  Auto Mode and Agent Teams as separate choices. Check availability in the
  installed version before proposing `permissions.defaultMode` of `auto` or
  `env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` of `"1"`. Explain what each
  changes. Ask whether to add organization context only when configuring
  Auto Mode. Keep current permission lists and existing environment values.
  Propose individual rule changes only when requested.

If the desired settings are already active, report that and stop. If an
option is unavailable, explain why and leave it out of the proposal.

## Apply and verify

Show the affected paths and a focused before/after diff. Wait for approval.
Back up each existing file privately beside the original. Record newly created
paths. Check for concurrent edits, merge only approved fields, validate the
result with the host, and report the backup path and any required restart.
If validation fails, restore the pre-edit contents and explain the failure.

## Undo

Compare current settings with the backup and the approved edit. Restore only
values introduced or changed by this setup and preserve later edits. Show
conflicts to the user. If the original values are unknown, request the desired
values. Never clear a whole permissions table, rule list or environment block.
Show the reversal and wait for approval before applying it.
