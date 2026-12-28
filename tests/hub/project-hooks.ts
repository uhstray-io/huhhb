import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const root = join(import.meta.dirname, '../..')
const windows = process.platform === 'win32'
const manager = join(root, 'packages/huhhb/bin', windows ? 'hub.ps1' : 'hub.sh')
const temp = mkdtempSync(join(tmpdir(), 'hub project hooks '))
const project = join(temp, 'consumer')
const settings = join(project, '.claude/settings.json')
const codex = join(project, '.codex/hooks.json')
const lock = join(project, '.huhhb/manifest.lock')
const read = (path: string) => readFileSync(path, 'utf8')
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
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

// Exercise the installed command with a fixture script only, never a live agent.
function exerciseLauncher() {
  const env = { ...process.env, HOME: temp, USERPROFILE: temp, GIT_CONFIG_NOSYSTEM: '1' }
  const nested = join(project, 'nested folder')
  mkdirSync(nested)
  execFileSync('git', ['init', '-q'], { cwd: project, env })
  const bash = windows
    ? resolve(dirname(execFileSync('where.exe', ['git.exe'], { encoding: 'utf8' }).split(/\r?\n/)[0]), '../bin/bash.exe')
    : 'bash'
  const source = join(temp, 'fixture')
  const path = '.huhhb/packages/sample/hooks/start.sh'
  const script = 'read -r message\nprintf "%s %s" "$message" "$(cat marker)"\n'
  mkdirSync(join(source, 'packages/sample/hooks'), { recursive: true })
  writeFileSync(join(source, 'packages/sample/hooks/start.sh'), script)
  writeFileSync(join(project, 'marker'), 'root')
  writeFileSync(join(source, 'catalog.txt'), [
    'package|sample|1.0.0|-|Sample',
    'source|sample|first-party|https://example.org/sample|packages/sample|self|Test|MIT|Copy the sample',
    'hook|sample|hooks/start.sh|Report fixture marker|' + hash(script) + '|SessionStart',
  ].join('\n') + '\n')
  const args = ['add', 'sample']
  const preview = run(args, true, source)
  apply(args, source)
  const command = JSON.parse(read(settings)).hooks.SessionStart[0].hooks[0].command
  assert.ok(preview.includes('SessionStart|' + command))
  assert.deepEqual(JSON.parse(read(codex)).hooks.SessionStart, [group('bash ' + path)])
  function check(cwd: string, anchor: string | undefined, expected = '') {
    const result = spawnSync(bash, ['-c', command], {
      // The fixture launcher skips silently. Include its branch trace on assertion failures.
      cwd, env: { ...env, CLAUDE_PROJECT_DIR: anchor, SHELLOPTS: 'xtrace' },
      encoding: 'utf8', input: 'hello\n', timeout: 15000,
    })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, expected, JSON.stringify({ cwd, anchor, stderr: result.stderr }))
  }
  check(project, project, 'hello root')
  if (windows) {
    check(temp, project.replaceAll('\\', '/'), 'hello root')
    check(project, project.slice(0, 2) + '.')
  }
  check(nested, project, 'hello root')
  check(temp, nested, 'hello root')
  for (const anchor of [undefined, '', '.', temp, join(temp, 'missing')]) check(project, anchor)
  const installed = read(lock)
  rmSync(lock)
  check(project, project)
  writeFileSync(lock, installed.replace('write|' + path, 'write|' + path + '.other'))
  check(project, project)
  writeFileSync(lock, installed + 'write|' + path + '|' + hash(script) + '\n')
  check(project, project)
  writeFileSync(lock, installed)
  const file = join(project, path)
  rmSync(file)
  check(project, project)
  writeFileSync(file, script + '\n')
  check(project, project)
  writeFileSync(file, script)
  console.log('ok - anchored Claude hooks and unchanged Codex hooks')

  // The old managers wrote precisely the Codex bytes on both hosts.
  const legacy = read(codex)
  function legacyFixture(body: string) {
    const previous = read(settings)
    writeFileSync(settings, body)
    writeFileSync(lock, read(lock).replace('write|.claude/settings.json|' + hash(previous),
      'write|.claude/settings.json|' + hash(body)))
  }
  // Even a matching write digest cannot authorize removal of an unknown form.
  legacyFixture(legacy + '\n')
  const modifiedLock = read(lock)
  assert.match(run(['remove', 'sample'], false), /missing settings base|inconsistent lockfile/)
  assert.equal(read(settings), legacy + '\n')
  assert.equal(read(lock), modifiedLock)
  legacyFixture(legacy)
  assert.match(run(['doctor']), /hashes match/)
  const pin = read(lock).split('\n').find(line => line.startsWith('pin|sample|'))
  assert.ok(pin)
  apply(args, source)
  assert.ok(read(lock).split('\n').includes(pin))
  assert.equal(read(codex), legacy)
  assert.equal(read(lock), installed)
  assert.match(run(args, true, source), /Already up to date/)
  check(temp, project, 'hello root')
  apply(['remove', 'sample'])
  assert.ok(!existsSync(settings) && !existsSync(codex))
  apply(args, source)
  legacyFixture(legacy)
  apply(['remove', 'sample'])
  assert.ok(!existsSync(settings) && !existsSync(codex))
  console.log('ok - legacy settings upgrade and exact removal')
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
  // Check identical launcher bytes across managers, including JSON escapes.
  const launcher = read(join(root, 'packages/huhhb/bin', windows ? 'hub.sh' : 'hub.ps1'))
    .match(/^bash -c 'unset [\s\S]*?exec bash "\$PWD\/\$0"'/m)![0].replace(/\r?\n/g, ' ')
  const anchoredPlane = group(launcher + plane.hooks[0].command.slice(4))
  assert.ok(preview.includes('SessionStart|' + anchoredPlane.hooks[0].command))
  assert.ok(run(['info', 'plane-work-tracking']).includes(anchoredPlane.hooks[0].command))
  assert.deepEqual(JSON.parse(read(settings)), {
    ...claudeBase, hooks: { PreToolUse: [guard], SessionStart: [...prior, anchoredPlane] },
  })
  assert.deepEqual(JSON.parse(read(codex)), { hooks: { PreToolUse: [guard], SessionStart: [plane] } })
  // Check the actual payloads without echoing guide contents on a failure.
  for (const name of ['README.md', 'SKILL.md']) {
    const relative = 'skills/plane-work-tracking/' + name
    const source = read(join(root, 'packages/plane-work-tracking', relative))
    for (const host of ['.agents', '.claude']) {
      const dest = host + '/' + relative
      const guide = read(join(project, dest))
      assert.ok(guide === source, dest + ' differs from the package')
      assert.ok(read(lock).split('\n').includes('write|' + dest + '|' + hash(guide)), dest + ' digest')
      assert.ok(!/\b(?!EXAMPLE-)[A-Z][A-Z0-9]+-\d+\b/.test(guide), dest + ' uses a non-example item key')
      if (name === 'README.md') {
        assert.ok(!/^\s*\|\s*Project\s*\|\s*Area labels?\s*\|/im.test(guide), dest + ' contains a project mapping')
        for (const required of ['<project-key>', '<area-label>', 'private configuration']) {
          assert.ok(guide.toLowerCase().includes(required), dest + ' needs ' + required)
        }
      }
    }
  }
  console.log('ok - installed Plane guides use instance-neutral examples on both hosts')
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
  const updated = [guard, { matcher: 'Bash', ...anchoredPlane }]
  assert.deepEqual(JSON.parse(read(settings)), {
    ...claudeBase, hooks: { PreToolUse: updated, SessionStart: prior },
  })
  assert.deepEqual(JSON.parse(read(codex)), { hooks: { PreToolUse: [guard, { matcher: 'Bash', ...plane }] } })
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
  rmSync(settings)
  rmSync(codex)
  exerciseLauncher()
  console.log('ok - project guards, event order, stale approval, drift, update and exact removal')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
