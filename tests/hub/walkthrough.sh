#!/usr/bin/env bash
# Exercise the agent workflow from outside the project, without project bootstrap.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" CODEX_HOME="$tmp/codex" CLAUDE_CONFIG_DIR="$tmp/claude"
mkdir -p "$HOME" "$CODEX_HOME" "$CLAUDE_CONFIG_DIR" "$tmp/child project"
cd "$tmp/child project"
git init -q
export HUHHB_SOURCE="$root"
version=$(awk -F'|' '$1=="package" {print $3}' "$root/packages/huhhb/manifest")
node <<'JS'
const assert = require('node:assert/strict')
const root = process.env.HUHHB_SOURCE
const fs = require('node:fs')
const market = require(root + '/.claude-plugin/marketplace.json')
assert.equal(market.name, 'uhstray')
assert.deepEqual(market.plugins, [{name:'huhhb',source:'./packages/huhhb'}])
const plugin = require(root + '/packages/huhhb/.claude-plugin/plugin.json')
assert.equal(plugin.name, 'huhhb')
const manifest = fs.readFileSync(root + '/packages/huhhb/manifest','utf8')
assert.equal(plugin.version, manifest.split('|')[2])
assert.equal(manifest.match(/^skill\|/gm).length, 8)
for (const row of manifest.split('\n').filter(line => line.startsWith('skill|'))) {
  const path = row.split('|')[2]
  const name = path.split('/')[1]
  const skill = fs.readFileSync(root + '/packages/huhhb/' + path, 'utf8')
  assert.ok(skill.split('\n---\n')[0].split('\n').includes('disable-model-invocation: true'), name)
  const config = 'skills/' + name + '/agents/openai.yaml'
  assert.ok(manifest.includes('config|huhhb|' + config + '|'), name)
  assert.equal(fs.readFileSync(root + '/packages/huhhb/' + config, 'utf8'),
    'policy:\n  allow_implicit_invocation: false\n', name)
}
console.log('All eight management skills require explicit invocation on both hosts')
JS
manager="$root/packages/huhhb/bin/hub.sh"
other=$manager
if [[ ${1:-} == --discovery ]]; then
  claude plugin validate "$root/.claude-plugin/marketplace.json"
  claude plugin marketplace add "$root"
  claude plugin install huhhb@uhstray
  codex plugin marketplace add "$root"
  codex plugin add huhhb@uhstray
  manager="$CODEX_HOME/plugins/cache/uhstray/huhhb/$version/bin/hub.sh"
  other="$CLAUDE_CONFIG_DIR/plugins/cache/uhstray/huhhb/$version/bin/hub.sh"
  for file in "$manager" "$other"; do cmp "$root/packages/huhhb/bin/hub.sh" "$file"; done
  printf '\n[projects."%s"]\ntrust_level = "trusted"\n' "$(pwd -P)" >> "$CODEX_HOME/config.toml"
  {
    echo '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"hub-test","version":"1"},"capabilities":{"experimentalApi":true}}}'
    sleep 1
    echo '{"method":"initialized"}'
    echo '{"id":2,"method":"skills/list","params":{}}'
    sleep 3
  } | codex app-server > "$tmp/codex.log"
  echo '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}' |
    claude -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence > "$tmp/claude.log"
  for skill in "$root"/packages/huhhb/skills/*; do
    for runtime in "$manager" "$other"; do
      installed="${runtime%/bin/hub.sh}/skills/${skill##*/}"
      cmp "$skill/SKILL.md" "$installed/SKILL.md"
      cmp "$runtime" "$installed/../../bin/hub.sh"
      cmp "$skill/agents/openai.yaml" "$installed/agents/openai.yaml"
    done
    for log in "$tmp/codex.log" "$tmp/claude.log"; do
      grep -Fq "\"name\":\"huhhb:${skill##*/}\"" "$log" || { echo "Missing $skill in $log"; exit 1; }
    done
  done
  echo 'Both hosts loaded all eight marketplace skills'
fi
approve_plan() {
  local preview token
  preview=$(bash "$manager" "$@")
  token=${preview##* }
  [[ $token =~ ^[a-f0-9]{64}$ ]]
  bash "$manager" "$@" --approve "$token" > "$tmp/applied"
}
bash "$manager" list > "$tmp/list"
grep -Fq '| grounding |' "$tmp/list"
bash "$other" search memory > "$tmp/search"
grep -Fq '| repo-memory |' "$tmp/search"
bash "$manager" search session grounding > "$tmp/results"
grep -Fq '| # | Package | Version | Purpose | Requires |' "$tmp/results"
selection=$(awk -F' *[|] *' '$2=="1" {print $3}' "$tmp/results")
[[ $selection == grounding ]]
bash "$manager" info "$selection" > "$tmp/info"
grep -q 'Automatic UserPromptSubmit' "$tmp/info"
bash "$manager" add "$selection" > "$tmp/preview"
grep -q 'bash .huhhb/packages/grounding/hooks/grounding-check.sh' "$tmp/preview"
[[ ! -e .huhhb && ! -e .agents && ! -e .claude ]]
approve_plan add "$selection"
cmp .agents/skills/grounding/SKILL.md .claude/skills/grounding/SKILL.md
[[ ! -e .huhhb/packages/huhhb && ! -e .agents/skills/huhhb ]]
# A second host can manage the same project from its own cached plugin.
manager=$other
bash "$manager" doctor > "$tmp/check"
bash "$manager" info evolve-suite > "$tmp/suite"
grep -q '^evolve-status ' "$tmp/suite"
approve_plan add evolve-suite
[[ $(grep -c '^pin|.*|auto|' .huhhb/manifest.lock) == 6 ]]
bash "$manager" outdated > "$tmp/comparison"
grep -q 'grounding .* (unchanged)' "$tmp/comparison"
bash "$manager" update grounding | grep -q 'Already up to date'
approve_plan remove evolve-suite
[[ -f .agents/skills/grounding/SKILL.md && ! -e .agents/skills/evolve/SKILL.md ]]
approve_plan remove grounding
bash "$manager" status | grep -q 'No installed packages'
[[ -z $(find .agents .claude .codex .huhhb/packages -type f) ]]
echo 'ok - browse, preview, approve, compare and remove without installing the manager into the project'
