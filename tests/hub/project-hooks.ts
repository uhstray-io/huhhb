import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const windows = process.platform === 'win32'
const manager = join(root, 'packages/huhhb/bin', windows ? 'hub.ps1' : 'hub.sh')
const temp = mkdtempSync(join(tmpdir(), 'hub project hooks '))
const project = join(temp, 'consumer')
const settings = join(project, '.claude/settings.json')
const codex = join(project, '.codex/hooks.json')
const lock = join(project, '.huhhb/manifest.lock')
const read = (path: string) => readFileSync(path, 'utf8')
const group = (command: string) => ({ hooks: [{ type: 'command', command }] })
const guard = { matcher: 'Bash', ...group('echo guard') }
const plane = group('bash .huhhb/packages/plane-work-tracking/hooks/plane-binding.sh')
const prior = [group('echo "first ]"'), group('echo second')]
const claudeBase = { unrelated: { text: 'café', hooks: true }, hooks: { PreToolUse: [guard], SessionStart: prior } }
const codexBase = { hooks: { PreToolUse: [guard] } }
const original = JSON.stringify(claudeBase, null, 2).replaceAll('\n', '\r\n') + '\r\n'
const compact = JSON.stringify(codexBase)
const add = ['add', 'plane-work-tracking']

function run(args: string[], ok = true, source = root) {
  const command = windows ? 'powershell.exe' : 'bash'
  const flags = windows ? ['-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File'] : []
  const result = spawnSync(command, [...flags, manager, ...args], {
    cwd: project, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, HUHHB_SOURCE: source, HOME: temp, USERPROFILE: temp,
      CODEX_HOME: join(temp, 'codex'), CLAUDE_CONFIG_DIR: join(temp, 'claude') },
  })
  assert.ifError(result.error)
  assert.equal(result.status, ok ? 0 : 1, [args.join(' '), result.stdout, result.stderr].join('\n'))
  return result.stdout + result.stderr
}
function token(plan: string) {
  const match = plan.match(/--approve ([a-f0-9]{64})\s*$/)
  assert.ok(match, plan)
  return match[1]
}
function apply(args: string[], source = root) {
  assert.match(run([...args, '--approve', token(run(args, true, source))], true, source), /Applied\./)
}

try {
  mkdirSync(join(project, '.claude'), { recursive: true })
  mkdirSync(join(project, '.codex'), { recursive: true })
  writeFileSync(settings, original)
  writeFileSync(codex, compact)
  const preview = run(add)
  assert.ok(preview.includes('SessionStart|' + plane.hooks[0].command))
  assert.equal(read(settings), original)
  assert.equal(read(codex), compact)
  assert.ok(!existsSync(lock))
  writeFileSync(settings, original + ' ')
  assert.match(run([...add, '--approve', token(preview)], false), /plan changed/)
  assert.equal(read(settings), original + ' ')
  assert.equal(read(codex), compact)
  assert.ok(!existsSync(lock))
  writeFileSync(settings, original)

  apply(add)
  const snapshot = () => [read(settings), read(codex), read(lock)]
  const installed = snapshot()
  assert.deepEqual(JSON.parse(read(settings)), {
    ...claudeBase, hooks: { PreToolUse: [guard], SessionStart: [...prior, plane] },
  })
  assert.deepEqual(JSON.parse(read(codex)), { hooks: { PreToolUse: [guard], SessionStart: [plane] } })
  // A consumer's trailing-whitespace check must leave every locked byte intact.
  const writes = [...read(lock).matchAll(/^write\|([^|]+)\|/gm)]
  assert.ok(writes.length)
  for (const path of [lock, ...writes.map(([, file]) => join(project, file))]) {
    const bytes = readFileSync(path, 'latin1')
    assert.ok(bytes.replace(/[ \t]+$/gm, '') === bytes, path)
  }
  assert.match(run(['status']), /plane-work-tracking/)
  assert.match(run(['doctor']), /hashes match/)
  console.log('ok - installed Plane bytes survive whitespace normalization and Hub verification')
  assert.match(run(add), /Already up to date/)
  assert.deepEqual(snapshot(), installed)

  // Exercise multiple installed ranges, including a new event and an existing array.
  apply(['add', 'grounding'])
  assert.match(read(lock), /^base\|\.claude\/settings.json\|\d+:\d+,\d+:\d+\|/m)
  apply(['remove', 'grounding'])
  assert.deepEqual(snapshot(), installed)

  // Move only the managed group to another event in a disposable catalog.
  const changed = join(temp, 'changed source')
  const pkg = 'packages/plane-work-tracking'
  cpSync(join(root, pkg), join(changed, pkg), { recursive: true })
  const rows = read(join(root, 'catalog.txt')).split('\n')
    .filter(row => row.split('|')[1] === 'plane-work-tracking')
    .map(row => row.startsWith('hook|') ? row.replace(/\|SessionStart$/, '|PreToolUse:Bash') : row)
  writeFileSync(join(changed, 'catalog.txt'), rows.join('\n') + '\n')
  apply(['update', 'plane-work-tracking'], changed)
  const updated = [guard, { matcher: 'Bash', ...plane }]
  assert.deepEqual(JSON.parse(read(settings)), {
    ...claudeBase, hooks: { PreToolUse: updated, SessionStart: prior },
  })
  assert.deepEqual(JSON.parse(read(codex)), { hooks: { PreToolUse: updated } })
  const clean = read(settings)
  writeFileSync(settings, clean + ' ')
  const drifted = snapshot()
  for (const args of [['doctor'], ['status'], ['remove', 'plane-work-tracking']]) {
    assert.match(run(args, false), /Local change/)
    assert.deepEqual(snapshot(), drifted)
  }
  writeFileSync(settings, clean)
  apply(['remove', 'plane-work-tracking'])
  assert.equal(read(settings), original)
  assert.equal(read(codex), compact)

  for (const invalid of [
    '{"hooks":{},"hooks":{}}', '{"hooks":{"SessionStart":[],"SessionStart":[]}}',
    '{"hooks":{"SessionStart":[{"hooks":"bad"}]}}', '{"hooks":{"PreToolUse":[{}]}}',
    '{"hooks":{"SessionStart":[', '{"hooks":{}} trailing', '{"hooks":null}', '{"hoo\\u006bs":{}}',
    JSON.stringify({ hooks: { SessionStart: [plane] } }),
  ]) {
    writeFileSync(settings, invalid)
    const before = snapshot()
    assert.match(run(add, false), /cannot safely combine/)
    assert.deepEqual(snapshot(), before)
  }
  console.log('ok - project guards, event order, stale approval, drift, update and exact removal')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
