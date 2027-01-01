import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n')
const page = read('SKILLS.md')

test('the published skill directory matches catalog.txt', () => {
  const generated = execFileSync(process.execPath, ['scripts/hub/skill-directory.ts'], { cwd: root, encoding: 'utf8' })
  assert.equal(page, generated, 'Regenerate with node scripts/hub/skill-directory.ts > SKILLS.md')
})

test('summaries keep actions and skip introductory triggers', t => {
  const cwd = mkdtempSync(resolve(tmpdir(), 'hub-directory-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  writeFileSync(resolve(cwd, 'catalog.txt'), [
    'skill|demo|skills/polish/SKILL.md|Apply design guidance to the page. No hooks|digest',
    'skill|demo|skills/debug/SKILL.md|"Apply when debugging. Find the cause."|digest',
  ].join('\n'))
  const output = execFileSync(process.execPath, [resolve(root, 'scripts/hub/skill-directory.ts')], { cwd, encoding: 'utf8' })
  assert.match(output, /Apply design guidance to the page\./)
  assert.match(output, /Find the cause\./)
  assert.doesNotMatch(output, /No hooks|Apply when debugging/)
})

test('every catalog skill and owning manifest has one working link', () => {
  const expected = new Set<string>()
  for (const row of read('catalog.txt').split('\n')) {
    const [kind, id, path] = row.split('|')
    if (kind !== 'skill') continue
    expected.add(`packages/${id}/${path}`)
    expected.add(`packages/${id}/manifest`)
  }
  const links = [...page.matchAll(/\]\((packages\/[^)]+)\)/g)].map(match => match[1])
  assert.deepEqual(links.sort(), [...expected].sort())
  for (const file of links) assert.ok(statSync(resolve(root, file)).isFile(), file)
  assert.match(read('README.md').split('\n## ')[0], /\]\(SKILLS\.md\)/)
})
