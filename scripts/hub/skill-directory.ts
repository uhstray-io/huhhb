// Run from the repository root with Node 22.18+.
import { readFileSync } from 'node:fs'

// Long imported descriptions often include examples and operating instructions.
// Quote a sentence or introductory clause and link to the full text.
function summary(raw: string): string {
  let text = raw.trim()
  if (text.startsWith('"') && text.endsWith('"')) {
    text = text.slice(1, -1).replaceAll('\\"', '"')
  }
  const [first, second] = text.split(/(?<=[.!?])\s+/)
  // Some principles lead with a trigger ("Apply when debugging.") before the action.
  const trigger = /^Apply (when|during|after|to) /.test(first)
  const sentence = trigger && second && !second.startsWith('No hooks') ? second : first
  const line = sentence.length > 150 ? sentence.split(/: | \(/)[0] : sentence
  return line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\\`*_\[\]~]/g, '\\$&')
}

const groups = new Map<string, { link: string, description: string }[]>()
for (const row of readFileSync('catalog.txt', 'utf8').split(/\r?\n/)) {
  const [kind, id, path, description] = row.split('|')
  if (kind !== 'skill') continue
  const name = /^skills\/([a-z][a-z0-9-]*)\/SKILL\.md$/.exec(path)?.[1]
  if (!name || !/^[a-z][a-z0-9-]*$/.test(id) || !description?.trim()) {
    throw new Error(`Invalid skill record for ${id} at ${path}`)
  }
  const skills = groups.get(id) ?? []
  skills.push({ link: `[${name}](packages/${id}/${path})`, description: summary(description) })
  groups.set(id, skills)
}

const count = [...groups.values()].reduce((total, skills) => total + skills.length, 0)
const bundles = [...groups].filter(([, skills]) => skills.length > 1)
const manifest = (id: string) => `[${id}](packages/${id}/manifest)`
const page = [
  '<!-- Generated from catalog.txt by scripts/hub/skill-directory.ts. -->',
  '# Hub skills',
  '',
  `Browse **${count} skills** in **${groups.size} packages**. Select a skill for its instructions or a package for its file list.`,
  '',
  'You install a whole package and use its skills individually. After you [install the Hub](README.md#install-the-hub),',
  'replace `NAME` with a package name below. Run `/huhhb-info NAME` for requirements and `/huhhb-add NAME` to preview the installation.',
  '',
  ['[Single-skill packages](#single-skill-packages)', ...bundles.map(([id, skills]) =>
    `[${id} (${skills.length})](#${id})`)].join(' · '),
  '',
  '## Single-skill packages',
  '',
  '| Skill | What it does | Package |',
  '| --- | --- | --- |',
]
for (const [id, skills] of groups) {
  if (skills.length === 1) {
    page.push(`| ${skills[0].link} | ${skills[0].description} | ${manifest(id)} |`)
  }
}
for (const [id, skills] of bundles) {
  page.push('', `## ${manifest(id)}`, '')
  for (const skill of skills) page.push(`- ${skill.link} — ${skill.description}`)
}
console.log(page.join('\n'))
