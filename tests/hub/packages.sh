#!/usr/bin/env bash
# Exercise the catalog in an isolated consumer repository.
set -euo pipefail
export HUHHB_SOURCE
HUHHB_SOURCE=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" CLAUDE_CONFIG_DIR="$tmp/home/.claude" CODEX_HOME="$tmp/home/.codex"
export HUHHB_TEST_TMP="$tmp"
unset XDG_CONFIG_HOME XDG_DATA_HOME HONCHO_URL HONCHO_API_KEY EVOLVE_MODE CLAUDE_PLUGIN_ROOT
mkdir -p "$CODEX_HOME" "$CLAUDE_CONFIG_DIR" "$tmp/project"
cd "$tmp/project"
git init -q
hub() { bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" "$@"; }
hub search KETCHUP-VIDEO > "$tmp/search"
grep -Fq '| 1 | pstack |' "$tmp/search"
hub search pick-ui-library > "$tmp/search"
grep -Fq '| 1 | emil-design |' "$tmp/search"
names=()
while IFS='|' read -r kind name _; do
  if [[ $kind == package ]]; then names+=("$name"); fi
done < "$HUHHB_SOURCE/catalog.txt"
hub add "${names[@]}" --prompt <<< y > "$tmp/install"
hub status > "$tmp/status"
diff -r .agents/skills .claude/skills
node <<'JS'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const root = process.env.HUHHB_SOURCE
const testTmp = process.env.HUHHB_TEST_TMP
const rows = fs.readFileSync(root + '/catalog.txt','utf8').trim().split('\n').map(line => line.split('|'))
// One upstream product has one owner and one pin, even for internal cross-skill calls.
for (const [id, repo, examples] of [
  ['pstack', 'backnotprop/pstack', ['bro', 'how', 'why', 'ketchup', 'typescript-best-practices']],
  ['emil-design', 'emilkowalski/skills', ['emil-design-eng', 'choreograph', 'review-animations']],
]) {
  const owners = rows.filter(r => r[0] === 'source' && r[3] === 'https://github.com/' + repo)
  assert.deepEqual(owners.map(r => [r[1], r[4]]), [[id, 'skills']])
  assert.equal(rows.find(r => r[0] === 'package' && r[1] === id)[3], '-')
  const skills = rows.filter(r => r[0] === 'skill' && r[1] === id).map(r => r[2].split('/')[1])
  for (const name of examples) {
    assert.ok(skills.includes(name), name)
    assert.ok(!rows.some(r => r[0] === 'package' && r[1] === name))
  }
}
const expected = rows.filter(([kind]) => kind === 'skill').map(row => row[2].split('/')[1])
for (const [kind, id, rel] of rows) {
  if (kind !== 'agent') continue
  const host = rel.endsWith('.toml') ? '.codex' : '.claude'
  assert.deepEqual(fs.readFileSync(host + '/' + rel), fs.readFileSync(root + '/packages/' + id + '/' + rel))
}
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
function frontmatter(text) {
  assert.ok(text.startsWith('---\n'), 'Missing skill frontmatter')
  const end = text.indexOf('\n---\n', 4)
  assert.ok(end >= 0, 'Malformed skill frontmatter delimiter')
  const fields = new Map()
  for (const line of text.slice(4, end).split('\n')) {
    const match = /^([a-z][a-z0-9-]*): (.+)$/.exec(line)
    assert.ok(match, 'Malformed skill metadata field')
    assert.ok(!fields.has(match[1]), 'Duplicate skill metadata field ' + match[1])
    fields.set(match[1], match[2])
  }
  return fields
}
function scopedMetadata(text) {
  const fields = frontmatter(text)
  assert.deepEqual([...fields.keys()].sort(), [
    'description', 'disable-model-invocation', 'name', 'paths',
  ])
  assert.equal(fields.get('name'), 'typescript-best-practices')
  assert.ok(fields.get('description'))
  assert.deepEqual(JSON.parse(fields.get('paths')), ['**/*.ts', '**/*.tsx'])
  assert.equal(fields.get('disable-model-invocation'), 'true')
  return fields.get('name')
}
const scopedSource = root + '/packages/pstack/skills/typescript-best-practices/SKILL.md'
const scopedText = fs.readFileSync(scopedSource, 'utf8')
const scopedName = scopedMetadata(scopedText)
function checkDelivered(candidate) {
  assert.ok(fs.existsSync(candidate), 'Missing delivered skill ' + candidate)
  const delivered = fs.readFileSync(candidate)
  assert.deepEqual(delivered, fs.readFileSync(scopedSource), 'Changed delivered skill ' + candidate)
  assert.equal(scopedMetadata(delivered.toString('utf8')), scopedName)
}
checkDelivered('.agents/skills/' + scopedName + '/SKILL.md')
checkDelivered('.claude/skills/' + scopedName + '/SKILL.md')
for (const malformed of [
  scopedText.replace(/^paths: .*\n/m, ''),
  scopedText.replace(/^paths: .*\n/m, 'paths ["**/*.ts", "**/*.tsx"]\n'),
  scopedText.replace(/^paths: .*\n/m, 'paths: not-json\n'),
  scopedText.replace(/^paths: .*\n/m, 'paths: ["**/*.ts"]\n'),
  scopedText.replace(/^paths: .*\n/m, 'paths: ["**/*.ts", "**/*.tsx"]\npaths: ["**/*.ts", "**/*.tsx"]\n'),
  scopedText.replace('disable-model-invocation: true', 'disable-model-invocation: false'),
]) assert.throws(() => scopedMetadata(malformed))
const missingSkill = testTmp + '/missing-typescript-skill/SKILL.md'
assert.throws(() => checkDelivered(missingSkill), /Missing delivered skill/)
const alteredSkill = testTmp + '/altered-typescript-skill.md'
fs.writeFileSync(alteredSkill, scopedText + '\n')
assert.throws(() => checkDelivered(alteredSkill), /Changed delivered skill/)
fs.writeFileSync(testTmp + '/path-scoped-skill-name', scopedName + '\n')
const claude = require('./.claude/settings.json')
for (const group of Object.values(claude.hooks).flat()) {
  for (const action of group.hooks) {
    assert.match(action.command, /^bash -c '.*CLAUDE_PROJECT_DIR.*' \.huhhb\/packages\//)
    action.command = 'bash ' + action.command.split(' ').at(-1)
  }
}
assert.deepEqual(claude, require('./.codex/hooks.json'))
const hooks = require('./.codex/hooks.json').hooks
const entries = Object.values(hooks).flat().flatMap(group => group.hooks)
assert.equal(entries.length, rows.filter(([kind]) => kind === 'hook').length)
for (const {command} of entries) assert.ok(fs.existsSync(command.slice(5)), command)
assert.ok(hooks.PreToolUse.some(group => group.matcher === 'Write|Edit'))
assert.ok(hooks.PreToolUse.some(group => group.matcher === 'Bash'))
console.log('Installed', installed.length, 'skills and registered', entries.length, 'hooks per agent')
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
  mkdir "$tmp/paths-omitted"
  cp -R .agents .claude .codex .huhhb "$tmp/paths-omitted/"
  git -C "$tmp/paths-omitted" init -q
  node - "$tmp/paths-omitted" "$tmp/path-scoped-skill-name" <<'JS'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const project = process.argv[2]
const name = fs.readFileSync(process.argv[3], 'utf8').trim()
const original = fs.readFileSync('.claude/skills/' + name + '/SKILL.md', 'utf8')
const expected = original.replace(/^paths: \["\*\*\/\*\.ts", "\*\*\/\*\.tsx"\]\n/m, '')
assert.notEqual(expected, original, 'Path-scoped field was not found')
const control = path.join(project, '.claude/skills', name, 'SKILL.md')
fs.writeFileSync(control, expected)
assert.equal(fs.readFileSync(control, 'utf8'), expected)
JS
  while IFS='|' read -r kind id rel _; do
    [[ $kind == hook ]] || continue
    grep -Fq "bash .huhhb/packages/$id/$rel" "$tmp/codex" || { echo "Missing hook $rel"; exit 1; }
  done < "$HUHHB_SOURCE/catalog.txt"
  echo '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}' |
    claude -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence > "$tmp/claude"
  (
    cd "$tmp/paths-omitted"
    echo '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}' |
      claude -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence > "$tmp/claude-paths-omitted"
  )
  for file in .agents/skills/*/SKILL.md; do
    name=${file%/*}
    grep -Fq "/$file" "$tmp/codex" || { echo "Codex missed $file"; exit 1; }
  done
  node - "$tmp/claude" "$tmp/claude-paths-omitted" "$tmp/path-scoped-skill-name" <<'JS'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const original = fs.readFileSync(process.argv[2], 'utf8')
const withoutPaths = fs.readFileSync(process.argv[3], 'utf8')
const scoped = fs.readFileSync(process.argv[4], 'utf8').trim()
const names = fs.readdirSync('.agents/skills').sort()
const ordinary = names.filter(name => name !== scoped)
function assertSkills(log, expected) {
  for (const name of expected) assert.ok(log.includes('"name":"' + name + '"'), 'Claude missed ' + name)
}
assert.ok(ordinary.includes('bro'), 'Ordinary discovery control is missing')
assertSkills(original, ordinary)
assertSkills(withoutPaths, names)
assert.ok(!original.includes('"name":"' + scoped + '"'), 'Path-scoped skill unexpectedly appeared at startup')
assert.ok(withoutPaths.includes('"name":"' + scoped + '"'), 'Removing only paths did not expose the startup control')
const missingControl = original.replaceAll('"name":"bro"', '')
assert.notEqual(missingControl, original, 'Ordinary discovery control was not present to remove')
assert.throws(() => assertSkills(missingControl, ['bro']), /Claude missed bro/)
console.log('Claude discovered every ordinary skill and showed the path-scoped skill only when paths were omitted')
JS
  echo 'Codex discovered every installed skill'
fi
hub remove "${names[@]}" --prompt <<< y > "$tmp/remove"
[[ ! -e .claude/settings.json && ! -e .codex/hooks.json ]]
[[ -z $(find .claude .agents .codex .huhhb/packages -type f) ]]
echo 'Removed all packages cleanly'
