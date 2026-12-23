#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync, lstatSync, renameSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

type Selection = {
  skill: string;
  repository: string;
  directory: string;
  branch: string;
  private: boolean;
  localBare?: string;
  baselineRevision?: string;
  author?: string;
  license?: string;
  attributionVerified?: boolean;
};
type Source = {
  id: string;
  repository: string;
  directory: string;
  revision: string;
  author: string;
  license: string;
  retrieval: string;
  private: boolean;
  thirdParty: boolean;
  rows: string[];
};
type TreeFile = { path: string; mode: string; oid: string; bytes: Buffer };
const root = resolve(process.env.HUB_ROOT ?? process.cwd());
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: 'https:file',
};
const git = (args: string[], cwd?: string): string => {
  try {
    return execFileSync('git', ['-c', 'http.followRedirects=false', ...args], {
      cwd,
      env,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return fail('source operation failed');
  }
};
class CliError extends Error {}
const fail = (message: string): never => { throw new CliError(message); };
const hash = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const validId = (s: string): boolean => /^[a-z][a-z0-9-]*$/.test(s);
function normalizedRepository(value: string): string {
  const match = value.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!match) fail('invalid source repository');
  return `https://github.com/${match[1]}/${match[2]}`;
}
function regularFile(path: string, label: string, trustedRoot?: string): void {
  const final = resolve(path);
  if (trustedRoot) {
    const base = resolve(trustedRoot);
    const relative = final.slice(base.length).replace(/^[/\\]/, '');
    if (!relative || relative.startsWith('..') || isAbsolute(relative)) fail(`unsafe ${label} path`);
    let current = dirname(final);
    while (current === base || current.startsWith(`${base}/`)) {
      let ancestor;
      try { ancestor = lstatSync(current); }
      catch { fail(`${label} unavailable`); }
      if (ancestor.isSymbolicLink() || !ancestor.isDirectory()) fail(`unsafe ${label} ancestor`);
      if (current === base) break;
      current = dirname(current);
    }
  }
  let stat;
  try { stat = lstatSync(final); }
  catch { fail(`${label} unavailable`); }
  if (stat.isSymbolicLink() || !stat.isFile()) fail(`unsafe ${label}`);
}
function blobs(bare: string, oids: string[]): Buffer[] {
  if (!oids.length) return [];
  const raw = execFileSync('git',['-C',bare,'cat-file','--batch'],{env,input:`${oids.join('\n')}\n`,maxBuffer:128*1024*1024,stdio:['pipe','pipe','pipe']});
  const out: Buffer[]=[]; let offset=0;
  for (const oid of oids) {
    const end=raw.indexOf(10,offset); if(end<0) fail('source object unavailable');
    const head=raw.subarray(offset,end).toString('ascii').split(' '); offset=end+1;
    if(head[0]!==oid || head[1]!=='blob' || !/^\d+$/.test(head[2]??'')) fail('source object unavailable');
    const size=Number(head[2]); if(!Number.isSafeInteger(size) || offset+size>=raw.length || raw[offset+size]!==10) fail('source object unavailable');
    out.push(raw.subarray(offset,offset+size)); offset+=size+1;
  }
  return out;
}
function safePath(p: string): boolean {
  return !!p && !p.startsWith('/') && !p.includes('\\') &&
    p.split('/').every(x => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x));
}
function safeSourceDirectory(p: string): boolean {
  if (p === '.') return true;
  if (p.startsWith('.agents/skills/')) return safePath(p.slice('.agents/'.length).replace(/\/$/, ''));
  return safePath(p.replace(/\/$/, ''));
}
function safeSourcePath(p: string): boolean {
  if (p.startsWith('.agents/skills/')) return safePath(p.slice('.agents/'.length));
  return safePath(p);
}
function parseSelection(file: string): Selection[] {
  regularFile(file, 'selection file');
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(data)) fail('selection must be an array');
  const seen = new Set<string>();
  return data.map((x: any) => {
    const validRepo = typeof x?.repository === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(?:\.git)?\/?$/.test(x.repository);
    if (!x || !validId(x.skill) || !validRepo ||
      typeof x.directory !== 'string' || !safeSourceDirectory(x.directory) ||
      typeof x.branch !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(x.branch) || x.branch.startsWith('-') || x.branch.includes('..') || x.branch.includes('@{') || x.branch.includes('//') || x.branch.endsWith('/') || typeof x.private !== 'boolean' ||
      x.localBare !== undefined && (typeof x.localBare !== 'string' || !isAbsolute(x.localBare)) ||
      x.baselineRevision !== undefined && (typeof x.baselineRevision !== 'string' || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(x.baselineRevision)) ||
      x.author !== undefined && (typeof x.author !== 'string' || /[|\r\n]/.test(x.author)) ||
      x.license !== undefined && typeof x.license !== 'string' ||
      x.attributionVerified !== undefined && typeof x.attributionVerified !== 'boolean') fail('invalid selection row');
    if (seen.has(x.skill)) fail('duplicate selection name');
    seen.add(x.skill);
    return {
      skill: x.skill,
      repository: normalizedRepository(x.repository),
      directory: x.directory,
      branch: x.branch,
      private: x.private === true,
      localBare: x.localBare,
      baselineRevision: x.baselineRevision,
      author: x.author,
      license: x.license,
      attributionVerified: x.attributionVerified,
    };
  });
}
function parseSources(): Source[] {
  const out: Source[] = [];
  const packageRoot=join(root,'packages'); if(lstatSync(packageRoot).isSymbolicLink() || !lstatSync(packageRoot).isDirectory()) fail('unsafe package root');
  for (const id of readdirSync(packageRoot).sort()) {
    if (!validId(id)) continue;
    const packageDir=join(packageRoot,id); if(lstatSync(packageDir).isSymbolicLink() || !lstatSync(packageDir).isDirectory()) fail('unsafe package directory');
    const manifest = join(packageDir, 'manifest');
    if (!existsSync(manifest)) continue;
    regularFile(manifest, 'package manifest', root);
    const lines = readFileSync(manifest, 'utf8').split(/\r?\n/).filter(Boolean);
    const row = lines.find(x => x.startsWith(`source|${id}|`));
    if (!row) continue;
    const fields = row.split('|'); if (fields.length !== 9 || fields[0] !== 'source') fail('invalid source row');
    const thirdParty=fields[2]==='third-party';
    const validSourceRepo=/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(?:\.git)?\/?$/.test(fields[3]);
    if (!['first-party','third-party'].includes(fields[2]) ||
      (thirdParty && (!validSourceRepo || !safeSourceDirectory(fields[4]) || !/^[0-9a-f]{40,64}$/.test(fields[5]))) ||
      !fields[6] || /[\r\n]/.test(fields[6]) || !fields[7] || /[\r\n]/.test(fields[7])) fail('invalid source row');
    out.push({
      id,
      repository: normalizedRepository(fields[3]),
      directory: fields[4],
      revision: fields[5],
      author: fields[6],
      license: fields[7],
      retrieval: fields[8],
      private: fields[8].includes('[private]'),
      thirdParty,
      rows: lines,
    });
  }
  return out;
}
function validateSelection(s: Selection[]): void {
  const names = new Set<string>();
  const repos = new Map<string, { branch: string; private: boolean; source: string }>();
  for (const x of s) {
    if (names.has(x.skill)) fail('duplicate selection name');
    names.add(x.skill);
    const source = x.private ? x.localBare ?? '' : x.repository;
    const prior = repos.get(x.repository);
    if (prior && (prior.branch !== x.branch || prior.private !== !!x.private || prior.source !== source)) {
      fail('conflicting source identity or branch');
    }
    repos.set(x.repository, { branch: x.branch, private: !!x.private, source });
  }
}
function validateSourceIdentities(items: Selection[], sources: Source[]): Set<string> {
  const moved = new Set<string>();
  for (const item of items) {
    const installed = sources.find(source => source.id === item.skill);
    if (!installed) continue;
    if (!installed.thirdParty || installed.private !== item.private ||
      normalizedRepository(installed.repository) !== item.repository ||
      installed.directory.replace(/\/$/, '') !== item.directory.replace(/\/$/, '')) {
      moved.add(item.skill);
    }
  }
  return moved;
}
function resolveRepos(items: Selection[], temp: string, orderItems: Selection[] = items, immutablePublic = false): Map<string, { commit: string; bare: string; moved?: boolean }> {
  validateSelection(items);
  const repos = new Map<string, { commit: string; bare: string; moved?: boolean }>();
  const repositoryOrder = [...new Set(orderItems.map(item => item.repository))];
  for (const item of items) {
    if (repos.has(item.repository)) continue;
    if (item.private && (!item.localBare || !item.baselineRevision)) continue;
    if (!item.private && !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(item.repository)) {
      repos.set(item.repository, { commit: '', bare: '' });
      continue;
    }
    const bare = join(temp, `${repositoryOrder.indexOf(item.repository)}.git`);
    try {
      git(['init', '--bare', bare]);
      let commit: string;
      if (immutablePublic && !item.private) {
        if (item.branch !== 'main') fail('source root moved');
        const head = resolvedPublicHead(item.repository);
        git(['-C', bare, 'fetch', '--no-tags', '--depth=1', item.repository, head.commit]);
        commit = git(['-C', bare, 'rev-parse', 'FETCH_HEAD^{commit}']);
        if (commit !== head.commit) fail('source did not resolve to the announced revision');
      } else {
        git(['-C', bare, 'fetch', '--no-tags', '--depth=1', item.private ? item.localBare! : item.repository, `+refs/heads/${item.branch}:refs/remotes/upstream/${item.branch}`]);
        commit = git(['-C', bare, 'rev-parse', `refs/remotes/upstream/${item.branch}^{commit}`]);
      }
      if (!/^[0-9a-f]{40,64}$/.test(commit)) fail('source did not resolve to an immutable commit');
      repos.set(item.repository, { commit, bare });
    } catch (error) {
      repos.set(item.repository, { commit:'', bare, ...(immutablePublic && !item.private && error instanceof CliError && error.message === 'source root moved' ? { moved: true } : {}) });
    }
  }
  return repos;
}
function resolvedPublicHead(repository: string): { branch: string; commit: string } {
  const records = git(['ls-remote', '--symref', repository, 'HEAD']).split(/\r?\n/).filter(Boolean);
  const symbolic = records.filter(record => record.split('\t').length === 2 && record.split('\t')[1] === 'HEAD' && record.startsWith('ref: '));
  const objects = records.filter(record => /^(?:[0-9a-f]{40}|[0-9a-f]{64})\tHEAD$/.test(record));
  if (symbolic.length !== 1 || objects.length !== 1 || symbolic[0] !== 'ref: refs/heads/main\tHEAD') fail('source root moved');
  return { branch: 'main', commit: objects[0].split('\t')[0] };
}
function privateBaseline(bare: string, item: Selection): string {
  const revision = item.baselineRevision;
  if (!item.localBare || !revision || !/^[0-9a-f]{40,64}$/.test(revision)) fail('private baseline unavailable');
  try {
    const existing = git(['-C', bare, 'rev-parse', `${revision}^{commit}`]);
    if (existing === revision) return existing;
  } catch { }
  git(['-C', bare, 'fetch', '--no-tags', '--depth=1', item.localBare, revision]);
  const fetched = git(['-C', bare, 'rev-parse', 'FETCH_HEAD^{commit}']);
  if (fetched !== revision) fail('private baseline mismatch');
  return fetched;
}
function approvedPin(bare:string,source:Source,item:Selection):string {
  if(!/^[0-9a-f]{40,64}$/.test(source.revision)) fail('approved source pin unavailable');
  try { return git(['-C',bare,'rev-parse',`${source.revision}^{commit}`]); }
  catch {
    git(['-C',bare,'fetch','--no-tags','--depth=1',item.private?item.localBare!:item.repository,source.revision]);
    const pin=git(['-C',bare,'rev-parse','FETCH_HEAD^{commit}']);
    if(pin!==source.revision) fail('approved source pin mismatch');
    return pin;
  }
}
function treeAt(bare: string, commit: string, directory: string, members?: Set<string>): TreeFile[] {
  const prefix = directory === '.' ? '' : `${directory.replace(/\/$/, '')}/`;
  if (!safeSourceDirectory(directory)) fail('unsafe source directory');
  const output = execFileSync('git', ['-C', bare, 'ls-tree', '-rz', '-r', '--full-tree', commit], { env, maxBuffer:128*1024*1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const files:TreeFile[]=[]; const records: {path:string;mode:string;oid:string}[]=[];
  for (const record of output.toString('utf8').split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t'); const meta = record.slice(0, tab).split(' '); const p = record.slice(tab + 1);
    if (!p.startsWith(prefix)) continue;
    const rel = p.slice(prefix.length);
    if (members && !members.has(rel.split('/')[0])) {
      if (directory !== '.' && /^(?:LICENSE|LICENCE|COPYING)(?:\..*)?$/i.test(rel)) fail('shared license requires review');
      continue;
    }
    if (directory === '.' && (rel === '.gitignore' || rel === '.gitattributes' || rel.startsWith('.github/'))) continue;
    if (!safeSourcePath(p) || !safePath(rel)) fail('unsafe upstream path');
    if (meta[0] === '120000' || meta[0] === '160000') fail('symlink or submodule rejected');
    if (meta[0] !== '100644' && meta[0] !== '100755') fail('unsupported upstream mode');
    records.push({path:rel,mode:meta[0],oid:meta[2]});
  }
  if (!records.length) fail('source directory is missing or empty');
  const seen = new Set<string>(); for (const f of records) { if (seen.has(f.path) || seen.has(f.path.toLocaleLowerCase('en-US'))) fail('duplicate or colliding upstream path'); seen.add(f.path); seen.add(f.path.toLocaleLowerCase('en-US')); }
  const contents=blobs(bare,records.map(x=>x.oid)); files.push(...records.map((r,i)=>({...r,bytes:contents[i]})));
  return files.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
function metadata(bare: string, commit: string, directory: string): { license: TreeFile; notices: TreeFile[] } {
  const parseEntries = (tree: string) => {
    const output = execFileSync('git', ['-C', bare, 'ls-tree', '-z', tree], {
      env,
      maxBuffer: 128 * 1024 * 1024,
    }).toString('utf8');
    return output.split('\0').filter(Boolean).map(record => {
      const tab = record.indexOf('\t');
      const [mode, , oid] = record.slice(0, tab).split(' ');
      return { name: record.slice(tab + 1), mode, oid };
    });
  };
  const rootEntries = parseEntries(commit);
  const licenses = rootEntries.filter(entry => /^(LICENSE|LICENCE)(\..*)?$/i.test(entry.name));
  if (licenses.length !== 1 || licenses[0].mode !== '100644') fail('root license unavailable or ambiguous');

  const selectedEntries = directory === '.' ? [] : parseEntries(`${commit}:${directory.replace(/\/$/, '')}`);
  const noticePattern = /^(NOTICE|NOTICE\..+|.*NOTICES?\.md|ThirdPartyNoticeText\.txt)$/i;
  const notices = [
    ...rootEntries.filter(entry => noticePattern.test(entry.name)).map(entry => ({ ...entry, path: `licenses/${entry.name}` })),
    ...selectedEntries.filter(entry => noticePattern.test(entry.name)).map(entry => ({ ...entry, path: `licenses/selected/${entry.name}` })),
  ];
  if (notices.some(entry => entry.mode !== '100644')) fail('unsafe notice mode');

  const contents = blobs(bare, [licenses[0].oid, ...notices.map(entry => entry.oid)]);
  return {
    license: { path: licenses[0].name, mode: '100644', oid: licenses[0].oid, bytes: contents[0] },
    notices: notices.map((entry, i) => ({ path: entry.path, mode: '100644', oid: entry.oid, bytes: contents[i + 1] })),
  };
}
// A package rooted above several skills imports only the reviewed directories.
// Normalize both layouts to installed paths before comparing or staging bytes.
function registrationPath(path: string): string | undefined {
  const match = /^skills\/[^/]+\/agents\/([^/]+\.(?:toml|md))$/.exec(path);
  if (!match) return;
  const file = match[1].replaceAll('_', '-');
  if (!/^[a-z][a-z0-9-]*\.(toml|md)$/.test(file)) fail('invalid agent filename');
  return 'agents/' + file;
}

function packageFiles(bare: string, commit: string, item: Selection, source?: Source): TreeFile[] {
  const names = source?.rows.filter(row => row.startsWith('skill|')).map(row => {
    const path = row.split('|')[2];
    const name = path?.split('/')[1];
    if (!validId(name) || path !== `skills/${name}/SKILL.md`) fail('invalid skill member');
    return name;
  }) ?? [];
  const members = names.length > 1 ? new Set(names) : undefined;
  const files = treeAt(bare, commit, item.directory, members).map(file => ({
    ...file, path: members ? `skills/${file.path}` : `skills/${item.skill}/${file.path}`,
  }));
  for (const name of members ?? [item.skill]) {
    if (!files.some(file => file.path === `skills/${name}/SKILL.md`)) fail('missing member SKILL.md');
  }
  const registered = new Set<string>();
  for (const file of files.slice()) {
    const path = registrationPath(file.path);
    if (!path) continue;
    if (registered.has(path)) fail('colliding agent registration');
    registered.add(path);
    const host = path.endsWith('.toml') ? '../../.agents' : '..';
    const skill = file.path.split('/')[1];
    const text = file.bytes.toString('utf8');
    if (!Buffer.from(text).equals(file.bytes)) fail('invalid agent profile encoding');
    const bytes = Buffer.from(text.replaceAll('](../reference/', `](${host}/skills/${skill}/reference/`));
    files.push({ ...file, path, bytes, mode: '100644' });
  }
  return files;
}

function packageTree(files: TreeFile[], meta: { license: TreeFile; notices: TreeFile[] }): TreeFile[] {
  return [
    ...files,
    { ...meta.license, path: 'licenses/LICENSE' },
    ...meta.notices,
  ];
}
function nestedLicenses(files: TreeFile[]): TreeFile[] {
  return files.filter(file => /^(?:LICENSE|LICENCE|COPYING)(?:\..*)?$/i.test(file.path.split('/').at(-1) ?? ''));
}
function validateNestedLicenses(files: TreeFile[], licenseId: string, rootLicense: TreeFile): void {
  const nested = nestedLicenses(files);
  for (const file of nested) {
    if (file.mode !== '100644' || !licenseMatches(licenseId, file.bytes.toString('utf8')) || !file.bytes.equals(rootLicense.bytes)) {
      fail('staging refused: nested license requires review');
    }
  }
}
function sameNestedLicenses(before: TreeFile[], after: TreeFile[]): boolean {
  const signature = (files: TreeFile[]) => new Map(nestedLicenses(files).map(file => [file.path, `${file.mode}:${hash(file.bytes)}`]));
  const left = signature(before);
  const right = signature(after);
  return left.size === right.size && [...left].every(([path, value]) => right.get(path) === value);
}
function treeMap(files: TreeFile[]): Map<string, string> {
  return new Map(files.map(file => [file.path, `${file.mode}:${hash(file.bytes)}`]));
}
function description(bytes: Buffer, id: string): { text: string; disclosure: string } {
  const file = resolve(dirname(fileURLToPath(import.meta.url)), '../../packages/huhhb/bin/hub.sh');
  const s = bytes.toString('utf8');
  if (!Buffer.from(s).equals(bytes)) fail('invalid upstream skill encoding');
  const match = s.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) fail('invalid upstream skill metadata or embedded automation');
  let disclosure: string;
  try {
    disclosure = execFileSync('bash', [file, '--skill-disclosure', '-', id, 'third-party'], {
      input: Buffer.from(match[0]), encoding: 'utf8', maxBuffer: 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch {
    fail('invalid upstream skill metadata or embedded automation');
  }
  const lines = match[1].split(/\r?\n/);
  const names = lines.map((line, index) => /^name: /.test(line) ? index : -1).filter(index => index >= 0);
  const descriptions = lines.map((line, index) => /^description:\s*.+$/.test(line) ? index : -1).filter(index => index >= 0);
  if (names.length !== 1 || descriptions.length !== 1 || lines[names[0]].slice(6).trim() !== id) {
    fail('invalid upstream skill name or description');
  }
  const descriptionLine = lines[descriptions[0]];
  const value = descriptionLine.slice(descriptionLine.indexOf(':') + 1).trim();
  let text = value;
  if (/^[>|][+-]?$/.test(value)) {
    const block: string[] = [];
    for (const line of lines.slice(descriptions[0] + 1)) {
      if (line && !/^\s/.test(line)) break;
      block.push(line);
    }
    text = block.map(line => line.trim()).join(' ').trim();
  }
  text = text.replace(/[|\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) fail('invalid upstream skill description');
  if (text.includes('[embedded Stop hook:')) fail('spoofed embedded Stop hook disclosure');
  return { text, disclosure: disclosure.trim() };
}
function inspect(items: Selection[], sources: Source[], temp: string, resolved?: Map<string, { commit: string; bare: string; moved?: boolean }>): any[] {
  validateSelection(items);
  const moved = validateSourceIdentities(items, sources);
  const repos = resolved ?? resolveRepos(items.filter(item => !moved.has(item.skill)), temp, items);
  const managed = new Map(sources.map(source => [source.id, managedExisting(source)]));
  const results: any[] = [];

  for (const item of items) {
    if (moved.has(item.skill)) {
      const stored = sources.find(source => source.id === item.skill);
      results.push(item.private || stored?.private
        ? { status: 'private-unavailable' }
        : { skill: item.skill, status: 'source-moved' });
      continue;
    }
    if (item.private && !item.localBare) {
      results.push({ status: 'private-detected' });
      continue;
    }
    if (item.private && !item.baselineRevision) {
      results.push({ status: 'private-unavailable' });
      continue;
    }

    const repo = repos.get(item.repository);
    try {
      if (repo?.moved) {
        results.push({ skill: item.skill, status: 'default-branch-moved' });
        continue;
      }
      if (!repo?.commit) fail('source unavailable');
      if (item.private) {
        const baseline = privateBaseline(repo.bare, item);
        const before = treeMap(treeAt(repo.bare, baseline, item.directory));
        const current = treeMap(treeAt(repo.bare, repo.commit, item.directory));
        const changed = [...new Set([...before.keys(), ...current.keys()])].some(path => before.get(path) !== current.get(path));
        results.push({ status: changed ? 'private-changed' : 'private-unchanged' });
        continue;
      }

      const existing = sources.find(source => source.id === item.skill);

      const files = packageFiles(repo.bare, repo.commit, item, existing);
      const meta = metadata(repo.bare, repo.commit, item.directory);
      const priorCommit = existing?.revision;
      const priorFiles = existing ? readPackage(existing) : [];
      const catalogPath = join(root, 'catalog.txt');
      if (existing) regularFile(catalogPath, 'catalog', root);
      const catalog = existing ? readFileSync(catalogPath, 'utf8').split(/\r?\n/) : [];
      const disclosures: { skill: string; before: string | null; after: string | null }[] = [];
      for (const opening of files.filter(file => /^skills\/[^/]+\/SKILL\.md$/.test(file.path))) {
        const name = opening.path.split('/')[1];
        const currentSkill = description(opening.bytes, name);
        const oldSkillFile = priorFiles.find(file => file.path === `skills/${name}/SKILL.md`);
        const oldSkill = oldSkillFile ? description(oldSkillFile.bytes, name) : { text: '', disclosure: '' };
        const oldRow = existing?.rows.find(line => line.startsWith(`skill|${item.skill}|skills/${name}/SKILL.md|`));
        if (existing && (!oldRow || /\[embedded Stop hook:/.test(oldRow))) fail('local package drift');
        if (existing) {
          const catalogRows = catalog
            .filter(line => line.startsWith(`skill|${item.skill}|skills/${name}/SKILL.md|`));
          const catalogDescription = catalogRows.length === 1 ? catalogRows[0].split('|')[3] : undefined;
          const markers = catalogDescription?.match(/\[embedded Stop hook:/g) ?? [];
          const suffix = oldSkill.disclosure && ` ${oldSkill.disclosure}`;
          const prefix = suffix && catalogDescription?.endsWith(suffix)
            ? catalogDescription.slice(0, -suffix.length)
            : '';
          if (catalogRows.length > 1 || (suffix
            ? !catalogDescription?.endsWith(suffix) || prefix.includes('[embedded Stop hook:')
            : markers.length > 0)) fail('local catalog drift');
        }

        if (oldSkill.disclosure !== currentSkill.disclosure) {
          disclosures.push({ skill: name, before: oldSkill.disclosure || null, after: currentSkill.disclosure || null });
        }
      }

      if (existing) {
        const pin = approvedPin(repo.bare, existing, item);
        const baseline = packageTree(packageFiles(repo.bare, pin, item, existing), metadata(repo.bare, pin, existing.directory));
        const expected = treeMap(baseline);
        const local = treeMap(priorFiles.filter(file => managed.get(existing.id)!.has(file.path)));
        if ([...new Set([...expected.keys(), ...local.keys()])].some(path => expected.get(path) !== local.get(path))) {
          fail('local package drift');
        }
      }

      const now = treeMap(packageTree(files, meta));
      const old = treeMap(existing ? priorFiles.filter(file => managed.get(existing.id)!.has(file.path)) : []);
      const paths = [...new Set([...now.keys(), ...old.keys()])];
      const changed = !priorCommit || paths.some(path => now.get(path) !== old.get(path));
      results.push({
        skill: item.skill,
        status: changed ? priorCommit ? 'changed' : 'new' : 'unchanged',
        commit: repo.commit,
        files: files.length,
        changes: paths.filter(path => now.get(path) !== old.get(path)).sort(),
        ...(disclosures.length === 1 && disclosures[0].skill === item.skill
          ? { disclosureChange: { before: disclosures[0].before, after: disclosures[0].after } }
          : disclosures.length ? { disclosureChanges: disclosures } : {}),
      });
    } catch (error) {
      if (item.private) {
        results.push({ status: 'private-unavailable' });
      } else {
        const status = error instanceof CliError && ['local package drift', 'local catalog drift'].includes(error.message)
          ? 'local-drift'
          : error instanceof CliError && error.message === 'source root moved' ? 'source-moved' : 'unavailable';
        results.push({ skill: item.skill, status });
      }
    }
  }
  return results;
}
function readPackage(s: Source): TreeFile[] {
  const dir = join(root, 'packages', s.id); const list: TreeFile[] = [];
  if (lstatSync(dir).isSymbolicLink()) fail('local package symlink rejected');
  regularFile(join(dir, 'manifest'), 'local manifest', root);
  const declared=new Set<string>();
  for (const line of s.rows) {
    const [kind, , rel] = line.split('|'); if (!['skill','script','command','asset','config','hook','agent'].includes(kind)) continue;
    if (!safePath(rel)) fail('unsafe package manifest path');
    if (declared.has(rel)) fail('duplicate local package path'); declared.add(rel);
    const file = join(dir, rel);
    regularFile(file, 'local package payload', root);
    list.push({ path: rel, mode: (lstatSync(file).mode & 0o111) ? '100755':'100644', oid: '', bytes: readFileSync(file) });
  }
  const diskFiles:string[]=[];
  const walk=(base:string,rel='')=>{ for(const e of readdirSync(base,{withFileTypes:true})){ if(rel==='' && e.name==='manifest') continue; const child=rel?`${rel}/${e.name}`:e.name; if(!safePath(child)) fail('unsafe local package path'); const full=join(base,e.name); if(e.isSymbolicLink()) fail('local package symlink rejected'); if(e.isDirectory()) walk(full,child); else if(e.isFile()) diskFiles.push(child); else fail('unsupported local package entry'); } };
  walk(dir);
  if(diskFiles.some(p=>!declared.has(p)) || [...declared].some(p=>!diskFiles.includes(p))) fail('local package file inventory drift');
  return list;
}
function managedExisting(s:Source):Set<string> {
  const paths = new Set(s.rows
    .filter(line=>['skill','script','command','asset','config','hook','agent'].includes(line.split('|')[0]))
    .map(line=>line.split('|')[2])
    .filter(p=>p.startsWith('skills/') || p==='licenses/LICENSE' || /^licenses\/(?:selected\/)?(?:NOTICE(?:\..+)?|.*NOTICES?\.md|ThirdPartyNoticeText\.txt)$/i.test(p)));
  for (const path of [...paths]) {
    const registration = registrationPath(path);
    if (registration) paths.add(registration);
  }
  return paths;
}
function stage(items: Selection[], sources: Source[], temp: string, resolved?: Map<string, { commit: string; bare: string; moved?: boolean }>, inspected?: any[], preserveRetrieval = false): {staged:string[]; disclosures?:{skill:string;before:string|null;after:string|null}[]} {
  validateSelection(items);
  const moved = validateSourceIdentities(items, sources);
  const repos = resolved ?? resolveRepos(items.filter(item => !moved.has(item.skill)), temp, items);
  const findings = inspected ?? inspect(items, sources, temp, repos);
  if (findings.some(x => ['unavailable','local-drift','source-moved','private-detected','private-unavailable'].includes(x.status))) fail('staging refused: source unavailable, moved, private or locally drifted');
  const packageRoot=join(root,'packages'), catalogPath=join(root,'catalog.txt');
  if (lstatSync(packageRoot).isSymbolicLink() || !lstatSync(packageRoot).isDirectory()) fail('unsafe local package path');
  regularFile(catalogPath, 'catalog', root);
  const oldCatalog=readFileSync(catalogPath);
  const currentCatalog=execFileSync('bash',['scripts/hub/catalog.sh'],{cwd:root,env,maxBuffer:128*1024*1024});
  if(!currentCatalog.equals(oldCatalog)) fail('local catalog drift');
  const byName = new Map(items.map(x => [x.skill, x]));
  const work=mkdtempSync(join(root,'.upstream-stage-'));
  let preserveWork = false;
  const plans:{id:string;dir:string;staged:string;source?:Source}[]=[];
  try {
  for (const finding of findings) {
    if (finding.status === 'unchanged') continue;
    const item = byName.get(finding.skill)!; const source = sources.find(x => x.id === item.skill);
    if (!finding.commit) fail('staging refused: package is not public');
    const resolution = repos.get(item.repository);
    if (!resolution?.commit || !resolution.bare || resolution.commit !== finding.commit) fail('staging refused: resolved source changed');
    const bare = resolution.bare;
    const repo = resolution.commit;
    const files = packageFiles(bare, repo, item, source);
    const meta = metadata(bare, repo, item.directory);
    if(source){
      const pinned=approvedPin(bare,source,item);
      const baselineFiles = packageFiles(bare, pinned, item, source);
      const baselineMeta = metadata(bare, pinned, source.directory);
      if(hash(baselineMeta.license.bytes)!==hash(meta.license.bytes) ||
        !sameNestedLicenses(baselineFiles, files)) fail('staging refused: license change requires review');
    }
    const licenseId = source?.license ?? item.license;
    if (!/^(MIT|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|ISC|MPL-2\.0)$/.test(licenseId ?? '') || !licenseMatches(licenseId!,meta.license.bytes.toString('utf8'))) fail('staging refused: ambiguous license change');
    validateNestedLicenses(files, licenseId!, meta.license);
    const id = item.skill; const dir = join(root, 'packages', id);
    if (source && !lstatSync(dir).isDirectory() || !source && exists(dir)) fail('staging refused: invalid or untracked local package');
    const existingRows = source?.rows ?? [];
    const oldVersion = source?.rows.find(x=>x.startsWith(`package|${id}|`))?.split('|')[2];
    const version = source ? bump(oldVersion!, finding.status === 'changed') : '0.1.0';
    const author = source?.author || (item.attributionVerified ? item.author : undefined);
    if (!author || /[|\r\n]/.test(author)) fail('staging refused: ambiguous author');
    const component = (file: TreeFile, dest: string, defaultKind: string) => {
      const previous = existingRows.find(line => line.split('|')[2] === dest);
      const previousFields = previous?.split('|');
      const kind = defaultKind === 'skill' || defaultKind === 'agent'
        ? defaultKind
        : ['script', 'command', 'asset', 'config'].includes(previousFields?.[0] ?? '')
          ? previousFields![0]
          : /\.(?:sh|bash|cmd|bat|ps1)$/i.test(dest) ? 'script' : 'asset';
      if (['command', 'config'].includes(kind) && file.mode === '100755') fail(`staging refused: executable ${kind} mode requires review`);
      const previousDescription = previousFields?.slice(3).join('|');
      const rawDescription = kind === 'skill' && (!previousDescription || finding.changes.includes(dest))
        ? description(file.bytes, dest.split('/')[1]).text
        : previousDescription ?? (kind === 'agent' ? 'Delegated agent on request' : 'Upstream file');
      const executable = dest.startsWith('skills/') && ['script', 'asset'].includes(kind);
      const text = executable
        ? `${file.mode === '100755' ? '[executable] ' : ''}${rawDescription.replace(/^\[executable\] /, '')}`
        : rawDescription;
      return { ...file, dest, kind, description: text };
    };
    const all = [
      ...files.map(file => component(file, file.path, file.path.startsWith('agents/') ? 'agent'
        : /^skills\/[^/]+\/SKILL\.md$/.test(file.path) ? 'skill' : 'asset')),
      component(meta.license, 'licenses/LICENSE', 'asset'),
      ...meta.notices.map(file => component(file, file.path, 'asset')),
    ];
    if (all.some(f=>!safePath(f.dest))) fail('staging refused: unsafe path');
    const dep = existingRows.find(x=>x.startsWith(`package|${id}|`))?.split('|')[3] ?? '-';
    const summary = existingRows.find(x=>x.startsWith(`package|${id}|`))?.split('|').slice(4).join('|') ?? `Upstream ${id} skill`;
    const repoUrl = item.repository.replace(/\.git$/,'');
    const managed = source ? managedExisting(source) : new Set<string>();
    const retainedRows = existingRows.filter(line => !line.startsWith(`package|${id}|`) && !line.startsWith(`source|${id}|`) && !managed.has(line.split('|')[2]));
    if (retainedRows.some(row => all.some(f => f.dest === row.split('|')[2]))) fail('staging refused: retained file collision');
    const retrieval=preserveRetrieval && source ? source.retrieval : `[daily] ${source?.retrieval.replace(/^\[daily\]\s*/, '') ?? 'Retrieve selected upstream files at the pinned commit'}`;
    const rows = [`package|${id}|${version}|${dep}|${summary}`, `source|${id}|third-party|${repoUrl}|${item.directory}|${repo}|${author}|${licenseId}|${retrieval}`, ...retainedRows];
    for (const file of all) rows.push(`${file.kind}|${id}|${file.dest}|${file.description}`);
    const staged=join(work,id); mkdirSync(staged,{recursive:true});
    const replacements=new Set(all.map(f=>f.dest));
    if(source) for(const line of retainedRows){ const [kind,,rel]=line.split('|'); if(['skill','script','command','asset','config','hook','agent'].includes(kind)&&!replacements.has(rel)){ if(!safePath(rel)) fail('unsafe retained manifest path'); const from=join(dir,rel); regularFile(from, 'retained package file', root); const to=join(staged,rel); mkdirSync(dirname(to),{recursive:true}); writeFileSync(to,readFileSync(from),{mode:(lstatSync(from).mode&0o111)?0o755:0o644}); } }
    for (const f of all) { const dest=join(staged,f.dest); mkdirSync(dirname(dest),{recursive:true}); writeFileSync(dest,f.bytes,{mode:f.mode==='100755'?0o755:0o644}); }
    writeFileSync(join(staged,'manifest'), rows.join('\n')+'\n'); plans.push({id,dir,staged,source});
  }
  const moved:{id:string;dir:string;backup:string;existed:boolean}[]=[];
  try {
    for(const p of plans){
      const backup=join(work,`${p.id}.previous`);
      const existed=!!p.source;
      if(existed) renameSync(p.dir,backup);
      moved.push({id:p.id,dir:p.dir,backup,existed});
      renameSync(p.staged,p.dir);
    }
    if(plans.length){ const catalog=execFileSync('bash',['scripts/hub/catalog.sh'],{cwd:root,env,maxBuffer:128*1024*1024}); writeFileSync(join(root,'catalog.txt'),catalog); }
  } catch {
    const restoreFailures: string[] = [];
    for(const p of [...moved].reverse()){
      try {
        if(exists(p.dir)) rmSync(p.dir,{recursive:true,force:true});
        if(p.existed) {
          if(!exists(p.backup)) fail('package backup is missing');
          renameSync(p.backup,p.dir);
        }
      } catch { restoreFailures.push(p.id); }
    }
    try { writeFileSync(join(root,'catalog.txt'),oldCatalog); }
    catch { restoreFailures.push('catalog.txt'); }
    if(restoreFailures.length) {
      preserveWork = true;
      fail(`staging failed; recovery data retained at ${work}; restore failed for ${restoreFailures.join(', ')}`);
    }
    fail('staging failed and changes were rolled back');
  }
  } finally { if(!preserveWork) rmSync(work,{recursive:true,force:true}); }
  const disclosures = findings.flatMap(x => x.disclosureChanges ?? (x.disclosureChange ? [{ skill: x.skill, ...x.disclosureChange }] : []));
  return {
    staged: findings.filter(x=>x.status!=='unchanged').map(x=>x.skill),
    ...(disclosures.length ? { disclosures } : {}),
  };
}
function propose(items: Selection[], sources: Source[], temp: string): { ok: boolean; findings: any[]; staged: string[]; disclosures?: { skill: string; before: string | null; after: string | null }[] } {
  validateSelection(items);
  for (const item of items) {
    const source = sources.find(candidate => candidate.id === item.skill);
    if (item.private || !source || !source.thirdParty || source.private || !source.retrieval.startsWith('[daily] ') ||
      normalizedRepository(source.repository) !== item.repository || source.directory.replace(/\/$/, '') !== item.directory.replace(/\/$/, '')) {
      fail('proposal requires opted-in public source identities');
    }
  }
  const moved = validateSourceIdentities(items, sources);
  const repos = resolveRepos(items.filter(item => !moved.has(item.skill)), temp, items, true);
  const findings = inspect(items, sources, temp, repos);
  const failures = findings.some(item => ['unavailable','private-unavailable','local-drift','source-moved','default-branch-moved','private-detected'].includes(item.status));
  if (failures) return { ok: false, findings, staged: [] };
  const changed = findings.filter(item => item.status === 'changed');
  if (!changed.length) return { ok: true, findings, staged: [] };
  const names = new Set(changed.map(item => item.skill));
  const changedItems = items.filter(item => names.has(item.skill));
  const staged = stage(changedItems, sources, temp, repos, changed, true);
  return { ok: true, findings, ...staged };
}
function bump(v: string, changed: boolean): string { if (!/^\d+\.\d+\.\d+$/.test(v)) fail('invalid package version'); if (!changed) return v; const [a,b,c]=v.split('.').map(Number); return `${a}.${b}.${c+1}`; }
function exists(p:string):boolean { try { lstatSync(p); return true; } catch { return false; } }
function licenseMatches(id:string,text:string):boolean {
  switch(id){
    case 'MIT': return /\bMIT License\b/i.test(text);
    case 'Apache-2.0': return /Apache License,?\s*Version 2\.0/i.test(text);
    case 'BSD-2-Clause': return /Redistribution and use in source and binary forms/i.test(text) && /^\s*2\./m.test(text);
    case 'BSD-3-Clause': return /Redistribution and use in source and binary forms/i.test(text) && /^\s*3\./m.test(text);
    case 'ISC': return /Permission to use, copy, modify, and\/or distribute/i.test(text);
    case 'MPL-2.0': return /Mozilla Public License\s*Version 2\.0/i.test(text);
    default: return false;
  }
}
function main(): void {
  const [, , command, ...args] = process.argv;
  if (command!=='check' && command!=='stage' && command!=='propose') fail('command must be check, stage or propose');
  const sources = parseSources();
  let items: Selection[];
  if (args[0] === '--selection') items = parseSelection(resolve(args[1]));
  else {
    items = sources
      .filter(source => source.thirdParty && source.retrieval.startsWith('[daily] '))
      .map(source => ({
        skill: source.id,
        repository: source.repository,
        directory: source.directory,
        branch: 'main',
        private: source.private,
      }));
    if (!items.length) fail('no opted-in sources; use --selection for bootstrap');
  }
  const namesArg = args.includes('--') ? args.slice(args.indexOf('--')+1) : [];
  if (['stage','propose'].includes(command) && (!namesArg.length || new Set(namesArg).size!==namesArg.length || namesArg.some(n=>!items.some(i=>i.skill===n && !i.private)))) fail(`${command} requires explicitly named public skills`);
  const selected = ['stage','propose'].includes(command) ? items.filter(i=>namesArg.includes(i.skill)) : items;
  if (['stage','propose'].includes(command) && selected.some(item => item.branch !== 'main')) fail('staging requires public main-branch sources');
  const temp=mkdtempSync(join(tmpdir(),'huhhb-upstream-'));
  try {
    if (command === 'stage') process.stdout.write(JSON.stringify({ok:true,...stage(selected,sources,temp)},null,2)+'\n');
    else if (command === 'propose') process.stdout.write(JSON.stringify(propose(selected,sources,temp),null,2)+'\n');
    else { const findings=inspect(selected,sources,temp); process.stdout.write(JSON.stringify({ok:findings.every(x=>!['unavailable','private-unavailable','local-drift','source-moved'].includes(x.status)),findings},null,2)+'\n'); }
  } finally { rmSync(temp,{recursive:true,force:true}); }
}
try { main(); } catch (e) { process.stderr.write(`upstream: ${e instanceof CliError ? e.message : 'operation failed'}\n`); process.exitCode=1; }
