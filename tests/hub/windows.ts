// Native Windows PowerShell 5.1. The optional discovery run uses isolated agent homes.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

assert.equal(process.platform, 'win32')
const root = resolve(import.meta.dirname, '../..')
const temp = mkdtempSync(join(tmpdir(), 'hub windows '))
let project = join(temp, 'consumer [test]')
const source = join(temp, 'local source')
const plugin = join(root, 'packages/huhhb')
const read = (file: string) => readFileSync(file, 'utf8')
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const version = read(join(plugin, 'manifest')).split('|')[2]
const home = join(temp, 'home')
const env = {
  ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex'),
  CLAUDE_CONFIG_DIR: join(home, '.claude'), HUHHB_SOURCE: source,
  PSExecutionPolicyPreference: 'Restricted',
}
// Only historical reads from a local Git checkout should see developer tools.
const system = join(process.env.SystemRoot!, 'System32')
const windowsPath = [system, join(system, 'WindowsPowerShell/v1.0')].join(';')
const run = (file: string, args: string[], input = '') =>
  execFileSync(file, args, { cwd: project, env, encoding: 'utf8', input, timeout: 60000 })
let manager = join(temp, 'plugin cache/bin/hub.ps1')

function invoke(args: string[], ok = true, input = '') {
  const runtime = args.includes('--ref') ? env : { ...env, PATH: windowsPath }
  const result = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', manager, ...args,
  ], { cwd: project, env: runtime, encoding: 'utf8', input, timeout: 60000 })
  assert.ifError(result.error)
  assert.equal(result.status, ok ? 0 : 1, [args.join(' '), result.stdout.slice(-1000), result.stderr].join('\n'))
  return ok ? result.stdout : result.stderr
}
const hub = (...args: string[]) => invoke(args)
const reject = (...args: string[]) => invoke(args, false)
function token(plan: string) {
  const match = plan.match(/--approve ([a-f0-9]{64})\s*$/)
  assert.ok(match, plan)
  return match[1]
}
function apply(...args: string[]) {
  assert.match(hub(...args, '--approve', token(hub(...args))), /Applied\./)
}

// Query the actual local plugin registries without a model request.
async function codexSkills() {
  const child = spawn('codex.exe', ['app-server'], { cwd: project, env })
  let output = ''
  let errors = ''
  child.stderr.on('data', data => { errors += data })
  const send = (message: object) => child.stdin.write(JSON.stringify(message) + '\n')
  const timer = setTimeout(() => child.kill(), 30000)
  try {
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'hub-test', version: '1' },
      capabilities: { experimentalApi: true } } })
    for await (const chunk of child.stdout) {
      output += chunk
      const lines = output.split('\n')
      output = lines.pop()!
      for (const line of lines) {
        const msg = JSON.parse(line)
        if (msg.id === 1) {
          send({ method: 'initialized' })
          send({ id: 2, method: 'skills/list', params: { cwds: [project] } })
        }
        if (msg.id === 2) return JSON.stringify(msg.result)
      }
    }
    throw new Error('Codex discovery failed ' + errors)
  } finally {
    clearTimeout(timer)
    child.stdin.end()
    child.kill()
  }
}

async function installPlugins() {
  run('git.exe', ['init', '-q'])
  run('codex.exe', ['plugin', 'marketplace', 'add', root])
  run('codex.exe', ['plugin', 'add', 'huhhb@uhstray'])
  run('claude.exe', ['plugin', 'marketplace', 'add', root])
  run('claude.exe', ['plugin', 'install', 'huhhb@uhstray'])
  const caches = [env.CODEX_HOME, env.CLAUDE_CONFIG_DIR].map(dir =>
    join(dir, 'plugins/cache/uhstray/huhhb', version))
  appendFileSync(join(env.CODEX_HOME, 'config.toml'),
    '\n[projects.' + JSON.stringify(project) + ']\ntrust_level = "trusted"\n')
  const codex = await codexSkills()
  const claude = run('claude.exe', ['-p', '--input-format', 'stream-json', '--output-format',
    'stream-json', '--verbose', '--no-session-persistence'],
    '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}\n')
  for (const name of readdirSync(join(plugin, 'skills'))) {
    for (const log of [codex, claude]) assert.ok(log.includes('huhhb:' + name), 'Missing ' + name)
  }
  console.log('Both agents discovered all eight marketplace skills')
  return caches
}

try {
  for (const dir of [project, env.CODEX_HOME, env.CLAUDE_CONFIG_DIR]) mkdirSync(dir, { recursive: true })
  assert.equal(run('powershell.exe', ['-NoProfile', '-Command',
    '$PSVersionTable.PSVersion.ToString(2)']).trim(), '5.1')
  cpSync(join(root, 'packages'), join(source, 'packages'), { recursive: true })
  const catalog = read(join(root, 'catalog.txt'))
  const index = join(source, 'catalog.txt')
  writeFileSync(index, catalog)
  const cached = join(temp, 'plugin cache')
  cpSync(plugin, cached, { recursive: true })
  const installs = process.argv.includes('--discovery') ? await installPlugins() : [cached]
  for (const dir of installs) {
    manager = join(dir, 'bin/hub.ps1')
    assert.equal(read(manager), read(join(plugin, 'bin/hub.ps1')))
    assert.equal(JSON.parse(read(join(dir, '.claude-plugin/plugin.json'))).version, version)
    const skills = readdirSync(join(dir, 'skills'))
    assert.equal(skills.length, 8)
    for (const name of skills) {
      const skill = join(dir, 'skills', name)
      const text = read(join(skill, 'SKILL.md'))
      assert.match(text, /disable-model-invocation: true/)
      assert.match(read(join(skill, 'agents/openai.yaml')), /allow_implicit_invocation: false/)
      if (name !== 'huhhb') {
        assert.ok(text.includes('../../bin/hub.ps1') && text.includes('../../bin/hub.sh'))
        assert.ok(text.includes('powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File'))
        assert.equal(resolve(skill, '../../bin/hub.ps1'), manager)
      }
    }
    const initial = readdirSync(project)
    assert.match(hub('list'), /\| grounding \|/)
    assert.match(hub('search', 'rage'), /\| rage-prompt \|/)
    assert.match(hub('search', 'RAGE', 'prompt'), /\| 1 \| rage-prompt \|/)
    assert.match(hub('search', '.*'), /0 package\(s\)/)
    assert.match(hub('search', 'KETCHUP-VIDEO'), /\| 1 \| pstack \|/)
    assert.match(hub('search', 'pick-ui-library'), /\| 1 \| emil-design \|/)
    assert.match(hub('info', 'evolve-suite'), /Automatic SessionStart/)
    assert.match(hub('info', 'rage-prompt'), /skills\/rage-prompt\/SKILL.md/)
    assert.match(hub('doctor'), /No project packages yet/)
    assert.match(hub('status'), /No installed packages/)
    assert.match(hub('outdated'), /No installed packages/)
    assert.match(reject('list', '--prompt'), /read-only/)
    assert.match(invoke(['add', 'grounding', '--prompt'], false, 'n\n'), /cancelled/)
    assert.deepEqual(readdirSync(project), initial)
  }
  console.log('Read-only commands and cancellation left the project unchanged')

  const consumerProject = project
  project = join(temp, 'embedded stop preview [test]')
  mkdirSync(project)
  const previewInitial = readdirSync(project)
  const stopCommand = 'echo "pipe | percent % literal %7C and %25"'
  const newStopCommand = 'echo "updated | percent % literal %7C and %25"'
  const stopDescription = (command: string) =>
    `Use when testing the Windows preview and preserving literal %7C and %25 [embedded Stop hook: timeout=17; command=${command.replaceAll('%', '%25').replaceAll('|', '%7C')}]`
  const skillContent = [
    '---', 'name: taste', 'description: Use when testing a native Windows preview.',
    'hooks:', '  Stop:', '    - hooks:', '        - type: command',
    `          command: '${stopCommand}'`, '          timeout: 17', '---', '',
  ].join('\n')
  const tasteSkill = 'packages/taste/skills/taste/SKILL.md'
  const tastePath = join(source, tasteSkill)
  mkdirSync(join(source, 'packages/taste/skills/taste'), { recursive: true })
  writeFileSync(tastePath, skillContent)
  const reviewer = 'name = "taste_review"'
  const reviewerMd = '---\nname: taste-review\ndescription: Fixture reviewer\n---\n'
  mkdirSync(join(source, 'packages/taste/agents'))
  writeFileSync(join(source, 'packages/taste/agents/taste-review.toml'), reviewer)
  writeFileSync(join(source, 'packages/taste/agents/taste-review.md'), reviewerMd)
  const tasteRow = `skill|taste|skills/taste/SKILL.md|${stopDescription(stopCommand)}|${hash(skillContent)}`
  const tasteRecords = [
    'package|taste|0.1.0|-|Windows preview disclosure fixture',
    'source|taste|first-party|https://example.invalid/taste|packages/taste|self|Fixture|MIT|Disposable preview fixture',
    tasteRow,
    `agent|taste|agents/taste-review.toml|Review on request|${hash(reviewer)}`,
    `agent|taste|agents/taste-review.md|Review on request|${hash(reviewerMd)}`,
  ].join('\n') + '\n'
  writeFileSync(index, catalog + tasteRecords)
  const stopDisclosure = `[embedded Stop hook: timeout=17; command=${stopCommand}]`
  const tasteLock = join(project, '.huhhb/manifest.lock')
  const tastePreview = hub('add', 'taste', '--agents', 'codex')
  assert.ok(tastePreview.indexOf(stopDisclosure) < tastePreview.indexOf('--approve'))
  assert.equal(tastePreview.split(stopDisclosure).length - 1, 1)
  assert.match(tastePreview, /preserving literal %7C and %25/)
  assert.ok(!tastePreview.split(/\r?\n/).includes('pipe | percent % literal %7C and %25'))
  assert.deepEqual(readdirSync(project), previewInitial)
  assert.ok(!existsSync(tasteLock))
  assert.ok(!existsSync(join(project, '.agents/skills/taste/SKILL.md')))
  assert.ok(!existsSync(join(project, '.codex/hooks.json')))
  apply('add', 'taste', '--agents', 'codex')
  assert.equal(read(join(project, '.codex/agents/taste-review.toml')), reviewer)
  assert.ok(!existsSync(join(project, '.claude/agents/taste-review.md')))
  assert.equal(read(join(project, '.agents/skills/taste/SKILL.md')), skillContent)
  assert.ok(!existsSync(join(project, '.codex/hooks.json')))
  const installedTasteLock = read(tasteLock)
  const unchangedTaste = hub('add', 'taste', '--agents', 'codex')
  assert.match(unchangedTaste, /Already up to date/)
  assert.equal(unchangedTaste.split(stopDisclosure).length - 1, 1)
  assert.equal(read(tasteLock), installedTasteLock)

  const newTasteRow = tasteRow.replace(stopDescription(stopCommand), stopDescription(newStopCommand))
  const newSkillContent = skillContent.replace(stopCommand, newStopCommand)
  const changedCatalog = catalog + tasteRecords
    .replace('package|taste|0.1.0|-|', 'package|taste|0.2.0|-|')
    .replace(tasteRow, newTasteRow.replace(hash(skillContent), hash(newSkillContent)))
  writeFileSync(tastePath, newSkillContent)
  writeFileSync(index, changedCatalog)
  const secondAgent = hub('add', 'taste', '--agents', 'codex,claude')
  assert.equal(secondAgent.split(stopDisclosure).length - 1, 1)
  assert.ok(!secondAgent.includes(newStopCommand))
  assert.equal(read(tasteLock), installedTasteLock)
  assert.ok(!existsSync(join(project, '.claude/skills/taste/SKILL.md')))
  assert.ok(!existsSync(join(project, '.claude/settings.json')))
  assert.ok(secondAgent.indexOf(stopDisclosure) < secondAgent.indexOf('--approve'))
  assert.ok(!secondAgent.split(/\r?\n/).includes('pipe | percent % literal %7C and %25'))
  apply('add', 'taste', '--agents', 'codex,claude')
  assert.equal(read(join(project, '.claude/agents/taste-review.md')), reviewerMd)
  assert.ok(!existsSync(join(project, '.claude/agents/taste-review.toml')))
  assert.ok(!existsSync(join(project, '.codex/agents/taste-review.md')))
  assert.equal(read(join(project, '.claude/skills/taste/SKILL.md')), skillContent)
  assert.ok(!existsSync(join(project, '.claude/settings.json')))

  const secondAgentLock = read(tasteLock)
  const changedStop = hub('update', 'taste', '--agents', 'codex,claude')
  assert.ok(changedStop.includes(`Stop disclosure - taste skills/taste/SKILL.md - [embedded Stop hook: timeout=17; command=${stopCommand}]`))
  assert.equal(changedStop.split(`[embedded Stop hook: timeout=17; command=${newStopCommand}]`).length - 1, 1)
  assert.equal(read(tasteLock), secondAgentLock)
  assert.equal(read(join(project, '.agents/skills/taste/SKILL.md')), skillContent)
  assert.equal(read(join(project, '.claude/skills/taste/SKILL.md')), skillContent)
  apply('update', 'taste', '--agents', 'codex,claude')
  const removeTaste = hub('remove', 'taste')
  assert.equal(removeTaste.split(`Stop disclosure - taste skills/taste/SKILL.md - [embedded Stop hook: timeout=17; command=${newStopCommand}]`).length - 1, 1)
  assert.ok(read(tasteLock).includes('package|taste|0.2.0|'))
  assert.equal(read(tasteLock).includes('agents|codex,claude'), true)
  assert.equal(read(join(project, '.agents/skills/taste/SKILL.md')), newSkillContent)
  assert.equal(read(join(project, '.claude/skills/taste/SKILL.md')), newSkillContent)
  writeFileSync(index, catalog)
  project = consumerProject
  console.log('Windows approval previews disclose embedded commands on add, no-op, pinned second-agent, update and removal')

  const lock = join(project, '.huhhb/manifest.lock')
  const skill = 'skills/rage-prompt/SKILL.md'
  const payload = join(source, 'packages/rage-prompt', skill)
  const installed = join(project, '.agents', skill)
  const other = join(project, '.claude', skill)
  const original = read(payload)
  const git = (...args: string[]) => run('git.exe', ['-C', source, ...args]).trim()
  git('init', '-q')
  git('-c', 'core.autocrlf=false', 'add', 'catalog.txt', 'packages/rage-prompt')
  git('-c', 'user.name=fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'snapshot')
  const rev = git('rev-parse', 'HEAD')
  assert.match(reject('add', 'rage-prompt', '--ref', 'main'), /invalid --ref/)
  writeFileSync(join(project, 'AGENTS.override.md'), '')
  const plan = hub('add', 'rage-prompt', '--ref', rev)
  assert.ok(!existsSync(lock))
  assert.match(reject('add', 'rage-prompt', '--approve', token(plan)), /plan changed/)
  hub('add', 'rage-prompt', '--ref', rev, '--approve', token(plan))
  assert.equal(read(installed), original)
  assert.ok(!existsSync(other))
  assert.ok(read(lock).includes('pin|rage-prompt|direct|' + rev))
  const second = original + '\nSecond version\n'
  const updated = catalog.replace(hash(original), hash(second))
    .replace(/package\|rage-prompt\|[\d.]+\|/, 'package|rage-prompt|9.9.9|')
  writeFileSync(index, updated)
  writeFileSync(payload, second)
  writeFileSync(join(project, 'CLAUDE.md'), '')
  manager = join(installs[0], 'bin/hub.ps1')
  apply('add', 'rage-prompt')
  assert.equal(read(other), original)
  assert.ok(read(lock).includes('pin|rage-prompt|direct|' + rev))
  const oldLock = read(lock)
  assert.match(hub('outdated', 'rage-prompt'), /9\.9\.9 \(changed\)/)
  assert.match(hub('update', 'rage-prompt'), /\+Second version/)
  assert.equal(read(lock), oldLock)
  const approval = token(hub('update', 'rage-prompt'))
  appendFileSync(payload, 'tampered')
  assert.match(reject('update', 'rage-prompt', '--approve', approval), /hash mismatch/)
  assert.equal(read(lock), oldLock)
  writeFileSync(payload, second)
  hub('update', 'rage-prompt', '--approve', approval)
  assert.equal(read(other), second)
  assert.equal(read(installed), second)
  appendFileSync(other, 'local edit')
  for (const args of [['doctor'], ['status'], ['remove', 'rage-prompt'], ['update', 'rage-prompt']]) {
    assert.match(reject(...args), /Local change or missing file/)
  }
  writeFileSync(other, second)
  apply('update', 'rage-prompt', '--ref', rev)
  assert.equal(read(installed), original)
  writeFileSync(index, catalog)
  writeFileSync(payload, original)
  assert.match(hub('outdated', 'rage-prompt'), /unchanged/)
  writeFileSync(lock, read(lock).replace(/^pin\|rage-prompt\|.*\n/m, ''))
  assert.match(reject('doctor'), /inconsistent lockfile/)
  writeFileSync(lock, oldLock.replace(/^write\|.*\n/m, ''))
  assert.match(reject('doctor'), /inconsistent lockfile/)
  writeFileSync(lock, oldLock + 'write|.claude/skills/unrelated/SKILL.md|' + hash('unrelated') + '\n')
  assert.match(reject('remove', 'rage-prompt'), /unexpected write/)
  writeFileSync(lock, oldLock)
  env.HUHHB_SOURCE = join(temp, 'offline')
  assert.match(hub('doctor'), /hashes match/)
  apply('remove', 'rage-prompt')
  assert.ok(!existsSync(installed) && !existsSync(other))
  env.HUHHB_SOURCE = source
  console.log('Verified historical pins, updates, stale approvals, drift and offline removal')

  const settings = join(project, '.claude/settings.json')
  const hooks = join(project, '.codex/hooks.json')
  function checkHookTargets() {
    const events = JSON.parse(read(settings)).hooks
    for (const groups of Object.values(events) as { hooks: { command: string }[] }[][]) {
      for (const action of groups.flatMap(group => group.hooks)) {
        assert.match(action.command, /^bash -c '.*CLAUDE_PROJECT_DIR.*' \.huhhb\/packages\//)
        action.command = 'bash ' + action.command.split(' ').at(-1)
      }
    }
    assert.deepEqual(events, JSON.parse(read(hooks)).hooks)
  }
  const base = '{\r\n  "untouched": "café"\r\n}\r\n'
  writeFileSync(settings, '{"hooks":{}}')
  apply('add', 'grounding')
  apply('remove', 'grounding')
  writeFileSync(settings, base)
  const preview = hub('add', 'grounding')
  assert.match(preview, /UserPromptSubmit\|bash .huhhb\/packages\/grounding\/hooks\/grounding-check.sh/)
  writeFileSync(settings, '{}')
  assert.match(reject('add', 'grounding', '--approve', token(preview)), /plan changed/)
  writeFileSync(settings, base)
  apply('add', 'grounding', 'evolve-suite')
  assert.equal(JSON.parse(read(settings)).untouched, 'café')
  checkHookTargets()
  assert.equal(read(lock).match(/^pin\|.+\|auto\|/gm)?.length, 6)
  assert.match(reject('remove', 'evolve'), /still required/)
  apply('remove', 'evolve-suite')
  assert.ok(existsSync(join(project, '.agents/skills/grounding/SKILL.md')))
  apply('remove', 'grounding')
  assert.equal(read(settings), base)
  assert.ok(!existsSync(hooks))
  const cleanLock = read(lock)
  const marker = join(project, '.huhhb-installing')
  mkdirSync(marker)
  assert.match(reject('doctor'), /installation marker/)
  assert.match(reject('add', 'grounding', '--approve', token(hub('add', 'grounding'))), /another installation/)
  rmSync(marker, { recursive: true })
  // A file obstructs the last destination after both settings files have changed.
  const guarded = '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"echo guard"}]}]}}'
  writeFileSync(settings, guarded)
  const obstruction = join(project, '.huhhb/packages/grounding/hooks')
  rmSync(obstruction, { recursive: true })
  writeFileSync(obstruction, 'unrelated')
  reject('add', 'grounding', '--approve', token(hub('add', 'grounding')))
  assert.equal(read(lock), cleanLock)
  assert.equal(read(settings), guarded)
  assert.equal(read(obstruction), 'unrelated')
  assert.ok(!existsSync(hooks) && !existsSync(marker))
  assert.ok(!existsSync(join(project, '.agents/skills/grounding/SKILL.md')))
  rmSync(obstruction)
  rmSync(settings)
  console.log('Preserved dependencies, existing settings and unrelated files through rollback')

  const redirect = join(project, '.agents/skills/rage-prompt')
  rmSync(redirect, { recursive: true })
  symlinkSync(home, redirect, 'junction')
  assert.match(reject('add', 'rage-prompt'), /linked path/)
  rmSync(redirect)
  for (const bad of ['../escape.md', 'CON.txt', 'bad.', 'file:other']) {
    writeFileSync(index, catalog.replace(skill, 'skills/rage-prompt/' + bad))
    assert.match(reject('add', 'rage-prompt'), /invalid/)
  }
  writeFileSync(index, catalog.replace(/(package\|rage-prompt\|[\d.]+\|)-/, '$1rage-prompt'))
  assert.match(reject('add', 'rage-prompt'), /dependency cycle/)
  writeFileSync(index, catalog)
  apply('init', '--agents', 'claude')
  assert.ok(!existsSync(join(project, '.agents/skills/huhhb/SKILL.md')))
  const cachedManager = manager
  manager = join(project, '.huhhb/packages/huhhb/bin/hub.ps1')
  assert.match(hub('status'), /Agents: claude/)
  manager = cachedManager
  apply('remove', 'huhhb')
  const rows = catalog.trim().split('\n').map(line => line.split('|'))
  const names = rows.filter(r => r[0] === 'package').map(r => r[1])
  assert.match(invoke(['add', ...names, '--prompt'], true, 'y\n'), /Applied\./)
  assert.match(hub('doctor'), /hashes match/)
  assert.match(hub('update', 'huhhb'), /Already up to date/)
  assert.equal(read(lock).includes('\r'), false)
  const paths = read(lock).split('\n').filter(line => line.startsWith('write|'))
  for (const row of paths) {
    const [, path, digest] = row.split('|')
    assert.equal(hash(readFileSync(join(project, path))), digest, path)
  }
  for (const [kind, , rel, , digest] of rows) {
    if (kind === 'agent') {
      const host = rel.endsWith('.toml') ? '.codex' : '.claude'
      assert.equal(hash(readFileSync(join(project, host, rel))), digest, rel)
    }
    if (kind !== 'skill') continue
    for (const agent of ['.claude', '.agents']) {
      assert.equal(hash(readFileSync(join(project, agent, rel))), digest, rel)
    }
  }
  checkHookTargets()
  assert.equal((read(hooks).match(/"command":/g) || []).length, rows.filter(r => r[0] === 'hook').length)
  apply('remove', ...names)
  for (const row of paths) assert.ok(!existsSync(join(project, row.split('|')[1])), row)
  assert.match(hub('status'), /No installed packages/)
  console.log('Installed and removed', names.length, 'packages with', paths.length, 'managed files')
  await import('./project-hooks.ts')
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5 })
}
