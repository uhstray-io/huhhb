#!/usr/bin/env bash
# Exercise the catalog in an isolated consumer repository.
set -euo pipefail
export HUHHB_SOURCE
HUHHB_SOURCE=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" CLAUDE_CONFIG_DIR="$tmp/home/.claude" CODEX_HOME="$tmp/home/.codex"
unset XDG_CONFIG_HOME XDG_DATA_HOME HONCHO_URL HONCHO_API_KEY EVOLVE_MODE CLAUDE_PLUGIN_ROOT
mkdir -p "$CODEX_HOME" "$CLAUDE_CONFIG_DIR" "$tmp/project"
cd "$tmp/project"
git init -q
hub() { bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" "$@"; }
names=()
while IFS='|' read -r kind name _; do
  if [[ $kind == package ]]; then names+=("$name"); fi
done < "$HUHHB_SOURCE/catalog.txt"
hub add "${names[@]}" --prompt <<< y > "$tmp/install"
hub status > "$tmp/status"
diff -r .agents/skills .claude/skills
cmp .claude/settings.json .codex/hooks.json
node <<'JS'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const root = process.env.HUHHB_SOURCE
const rows = fs.readFileSync(root + '/catalog.txt','utf8').trim().split('\n').map(line => line.split('|'))
const expected = rows.filter(([kind]) => kind === 'skill').map(row => row[2].split('/')[1])
const retired = new Set(['memory','memory-mine','memory-search','memory-status','memory-suite',
  'brainstorming','finishing-a-development-branch','receiving-code-review','requesting-code-review',
  'systematic-debugging','test-driven-development','using-superpowers','verification-before-completion',
  'writing-plans','writing-skills'])
for (const [,name] of rows) assert.ok(!retired.has(name) && !/^(caveman(-|$)|cavecrew$)/.test(name), name)
const installed = fs.readdirSync('.agents/skills')
assert.deepEqual(installed.sort(), expected.sort())
for (const name of installed) {
  const text = fs.readFileSync('.agents/skills/' + name + '/SKILL.md', 'utf8')
  assert.ok(text.startsWith('---\nname: ' + name + '\n'), name)
}
const hooks = require('./.codex/hooks.json').hooks
const entries = Object.values(hooks).flat().flatMap(group => group.hooks)
assert.equal(entries.length, rows.filter(([kind]) => kind === 'hook').length)
for (const {command} of entries) assert.ok(fs.existsSync(command.slice(5)), command)
assert.ok(hooks.PreToolUse.some(group => group.matcher === 'Write|Edit'))
assert.ok(hooks.PreToolUse.some(group => group.matcher === 'Bash'))
console.log('Installed', installed.length, 'skills and registered', entries.length, 'hooks per agent')
for (const [kind,, file] of rows) {
  if (kind !== 'agent') continue
  const dir = file.endsWith('.md') ? '.claude' : '.codex'
  assert.ok(fs.existsSync(dir + '/' + file), file)
}
JS
if [[ ${1:-} == --discovery ]]; then
  node .huhhb/packages/evolve/scripts/evolve/skill_graph.ts inventory --tier repo --json > "$tmp/inventory"
  node - "$tmp/inventory" <<'JS'
const fs = require('node:fs')
const actual = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).map(row => row.name)
require('node:assert/strict').deepEqual(actual.sort(), fs.readdirSync('.agents/skills').sort())
JS
  # Local opt-in only. Never execute submitted package code in catalog checks.
  while IFS='|' read -r kind id rel _; do
    [[ $kind == hook ]] || continue
    env -i PATH="$PATH" HOME="$HOME" CLAUDE_CONFIG_DIR="$CLAUDE_CONFIG_DIR" \
      bash ".huhhb/packages/$id/$rel" <<< '{}' > "$tmp/output"
  done < "$HUHHB_SOURCE/catalog.txt"
  echo 'Declared Bash hooks accepted an empty event'
  printf '[projects."%s"]\ntrust_level = "trusted"\n' "$(pwd -P)" > "$CODEX_HOME/config.toml"
  {
    echo '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"hub-test","version":"1"},"capabilities":{"experimentalApi":true}}}'
    sleep 1
    echo '{"method":"initialized"}'
    echo '{"id":2,"method":"skills/list","params":{}}'
    echo '{"id":3,"method":"hooks/list","params":{}}'
    sleep 4
  } | codex app-server > "$tmp/codex"
  while IFS='|' read -r kind id rel _; do
    [[ $kind == hook ]] || continue
    grep -Fq "bash .huhhb/packages/$id/$rel" "$tmp/codex" || { echo "Missing hook $rel"; exit 1; }
  done < "$HUHHB_SOURCE/catalog.txt"
  echo '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}' |
    claude -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence > "$tmp/claude"
  for file in .agents/skills/*/SKILL.md; do
    name=${file%/*}
    grep -Fq "/$file" "$tmp/codex" || { echo "Codex missed $file"; exit 1; }
    grep -Fq "\"name\":\"${name##*/}\"" "$tmp/claude" || { echo "Claude missed $file"; exit 1; }
  done
  echo 'Both agents discovered every installed skill'
fi
hub remove "${names[@]}" --prompt <<< y > "$tmp/remove"
[[ ! -e .claude/settings.json && ! -e .codex/hooks.json ]]
[[ -z $(find .claude .agents .codex .huhhb/packages -type f) ]]
echo 'Removed all packages cleanly'
