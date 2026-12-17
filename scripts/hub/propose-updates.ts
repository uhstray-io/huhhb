#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFileSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

type Source = { name: string; repository: string; directory: string; revision: string; license: string };
type Finding = { skill: string; status: string; commit?: string; changes?: string[] };
type Proposal = { id: string; base: string; names: string[]; revisions: Record<string, string>; createdAt: string; patchSha256: string };
type ManifestSource = { repository: string; directory: string; revision: string; retrieval: string; license: string };
type DiffEntry = { path: string; status: string; oldMode: string; newMode: string };
type ApiRequest = (url: string, token: string, init?: RequestInit) => Promise<any>;
const root = resolve(process.env.HUB_ROOT ?? process.cwd());
const updater = fileURLToPath(import.meta.url);
const upstream = join(root, 'scripts/hub/upstream.ts');
class SafeFailure extends Error {
  readonly category: string;
  constructor(category: string) { super(category); this.category = category; }
}
const fail = (message: string): never => {
  const category = message.includes('default branch') ? 'public source default branch is invalid'
    : message.includes('revision moved') || message.includes('source pin') ? 'public source revision changed'
      : message.includes('manifest') || message.includes('source identity') || message.includes('opt-in') || message.includes('package source data') ? 'source manifest is invalid'
        : message.includes('scope') || message.includes('out-of-scope') ? 'proposal scope is invalid'
          : 'operation failed';
  throw new SafeFailure(category);
};
const sha = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
const isOid = (value: string): boolean => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
const read = (path: string) => readFileSync(path, 'utf8');
const childEnv = () => ({
  PATH: process.env.PATH ?? '/usr/bin:/bin',
  HOME: process.env.HOME ?? tmpdir(),
  TMPDIR: process.env.TMPDIR ?? tmpdir(),
  LANG: process.env.LANG ?? 'C.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: 'https:file',
});

function run(args: string[], cwd = root): string {
  try {
    return execFileSync(process.execPath, args, { cwd, env: childEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    fail('upstream operation failed');
  }
}

function git(args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: root, env: childEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    fail('repository validation failed');
  }
}

function gitWithToken(args: string[], token: string): string {
  const expectedOrigin = /^https:\/\/github\.com\/uhstray-io\/huhhb(?:\.git)?$/;
  const fetchUrls = git(['remote', 'get-url', '--all', 'origin']).split(/\r?\n/).filter(Boolean);
  const pushUrls = git(['remote', 'get-url', '--push', '--all', 'origin']).split(/\r?\n/).filter(Boolean);
  if (fetchUrls.length !== 1 || pushUrls.length !== 1 || !expectedOrigin.test(fetchUrls[0]) || !expectedOrigin.test(pushUrls[0])) fail('publisher origin is not approved');
  const remote = args[0] === 'push' ? pushUrls[0] : fetchUrls[0];
  const remoteIndex = args[0] === 'ls-remote' || args[0] === 'push' ? 1 : args[0] === 'fetch' ? 2 : -1;
  if (remoteIndex < 0 || args[remoteIndex] !== 'origin') fail('publisher remote target is not approved');
  const validAutomationRef = (ref: string) => /^refs\/heads\/automation\/upstream-(?:[0-9a-f]{20}|[0-9a-f]{64}-base-(?:[0-9a-f]{40}|[0-9a-f]{64}))$/.test(ref);
  const validLocalRef = (ref: string) => /^refs\/remotes\/proposal\/[0-9a-f]{64}$/.test(ref);
  if (args[0] === 'ls-remote') {
    const ref = args.at(-1) ?? '';
    if (ref !== 'refs/heads/main' && !validAutomationRef(ref)) fail('publisher reference target is not approved');
  } else if (args[0] === 'fetch') {
    const refspec = (args.at(-1) ?? '').replace(/^\+/, '').split(':');
    if (refspec.length !== 2 || !validAutomationRef(refspec[0]) || !validLocalRef(refspec[1])) fail('publisher reference target is not approved');
  } else {
    const refspec = (args.at(-1) ?? '').split(':');
    if (refspec.length !== 2 || !isOid(refspec[0]) || !validAutomationRef(refspec[1])) fail('publisher reference target is not approved');
  }
  const authKey = `http.${remote}.extraheader`;
  const env = { ...childEnv(), GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: authKey, GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`, GIT_CONFIG_KEY_1: 'http.followRedirects', GIT_CONFIG_VALUE_1: 'false' };
  try { return execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch { fail('repository request failed'); }
}

function setOutput(values: Record<string, string>): void {
  const output = process.env.GITHUB_OUTPUT;
  if (output) appendFileSync(output, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
}

function optedInPublicSources(): Source[] {
  const packages = join(root, 'packages');
  try {
    const rootStat = lstatSync(packages);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) fail('package root is unsafe');
    return readdirSync(packages).sort((a, b) => a.localeCompare(b)).flatMap(packageName => {
      if (!/^[a-z][a-z0-9-]*$/.test(packageName)) fail('package identity is invalid');
      const packageDir = join(packages, packageName);
      const packageStat = lstatSync(packageDir);
      if (!packageStat.isDirectory() || packageStat.isSymbolicLink()) fail('package directory is unsafe');
      const manifest = join(packageDir, 'manifest');
      const manifestStat = lstatSync(manifest);
      if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) fail('package manifest is unsafe');
      const lines = read(manifest).split(/\r?\n/).filter(Boolean);
      const packageRows = lines.filter(line => line.split('|', 1)[0] === 'package');
      if (packageRows.length !== 1 || packageRows[0].split('|').length !== 5 || packageRows[0].split('|')[1] !== packageName) fail('package manifest identity is invalid');
      const sourceRows = lines.filter(line => line.split('|', 1)[0] === 'source');
      if (!sourceRows.length) fail('package source identity is missing');
      if (sourceRows.length !== 1) fail('package source identity is ambiguous');
      const fields = sourceRows[0].split('|');
      if (fields.length !== 9 || fields[0] !== 'source' || fields[1] !== packageName) fail('package source identity is invalid');
      const [, name, owner, repository, directory, revision, author, license, retrieval] = fields;
      if (!name || !repository || !directory || !author || !license || !retrieval || /[\r\n]/.test(retrieval)) fail('package source record is incomplete');
      const optedIn = retrieval.startsWith('[daily] ');
      if (retrieval.includes('[daily]') && !optedIn) fail('public opt-in marker is malformed');
      if (!optedIn) return [];
      if (owner !== 'third-party' || retrieval.includes('[private]')) fail('public opt-in identity is invalid');
      if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/.test(repository) ||
        !(directory === '.' || /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\/?$/.test(directory)) || directory.split('/').includes('..') ||
        !isOid(revision) || /[|\r\n]/.test(license)) fail('public opt-in data is malformed');
      return [{ name, repository: repository.replace(/\.git\/?$/, '').replace(/\/$/, ''), directory, revision, license }];
    });
  } catch {
    fail('package source data is unavailable or unsafe');
  }
}

function parseCheck(output: string, selected: Source[]): Finding[] {
  let result: any;
  try { result = JSON.parse(output); } catch { fail('source check returned malformed data'); }
  if (Array.isArray(result?.findings) && result.findings.some((finding: any) => finding?.status === 'default-branch-moved')) fail('public source default branch is not trusted main');
  if (!result || result.ok !== true || !Array.isArray(result.findings)) fail('source check did not pass');
  const byName = new Map<string, Finding>();
  for (const finding of result.findings) {
    if (!finding || typeof finding.skill !== 'string' || byName.has(finding.skill) ||
      !['unchanged', 'changed'].includes(finding.status) || !isOid(finding.commit ?? '') ||
      !Array.isArray(finding.changes) || finding.changes.some((path: unknown) => typeof path !== 'string' || path.startsWith('/') || path.split('/').includes('..'))) {
      fail('source check returned invalid findings');
    }
    byName.set(finding.skill, finding);
  }
  if (byName.size !== selected.length || selected.some(source => !byName.has(source.name))) fail('source check did not match opted-in records');
  return selected.map(source => byName.get(source.name)!);
}

function manifestPin(name: string): string {
  const row = read(join(root, 'packages', name, 'manifest')).split(/\r?\n/).find(line => line.startsWith(`source|${name}|`));
  const fields = row?.split('|');
  if (!fields || fields.length !== 9 || !isOid(fields[5])) fail('staged source pin is invalid');
  return fields[5];
}

export function prepare(outputDir: string): { status: string; proposal?: Proposal } {
  if (process.env.HUB_UPDATES_ENABLED !== 'true') return { status: 'disabled' };
  mkdirSync(outputDir, { recursive: true });
  const noProposal = (status: string) => {
    const patch = '';
    writeFileSync(join(outputDir, 'proposal.json'), JSON.stringify({ status }));
    writeFileSync(join(outputDir, 'proposal.patch'), patch);
    setOutput({ patch_sha256: sha(patch), proposal_status: status });
    return { status };
  };
  const selected = optedInPublicSources();
  if (!selected.length) return noProposal('no-opted-in-public-sources');
  if (git(['status', '--porcelain', '--untracked-files=all'])) fail('prepare requires a clean checkout');
  const work = mkdtempSync(join(tmpdir(), 'huhhb-propose-'));
  try {
    const selection = join(work, 'selection.json');
    writeFileSync(selection, JSON.stringify(selected.map(source => ({ skill: source.name, repository: source.repository, directory: source.directory, branch: 'main', private: false }))));
    const proposalOutput = run([upstream, 'propose', '--selection', selection, '--', ...selected.map(source => source.name)]);
    let proposalResult: any;
    try { proposalResult = JSON.parse(proposalOutput); } catch { fail('source proposal returned malformed data'); }
    const findings = parseCheck(proposalOutput, selected);
    const changed = findings.filter(finding => finding.status === 'changed');
    if (!Array.isArray(proposalResult?.staged)) fail('source proposal omitted staged names');
    if (!changed.length) {
      if (proposalResult.staged.length) fail('source proposal staged unchanged records');
      return noProposal('unchanged');
    }
    const names = changed.map(finding => finding.skill).sort();
    const revisions = Object.fromEntries(names.map(name => [name, changed.find(finding => finding.skill === name)!.commit!]));
    if (proposalResult.staged.length !== names.length ||
      [...proposalResult.staged].sort().some((name: string, index: number) => name !== names[index])) fail('source proposal did not stage checked findings');
    for (const finding of changed) if (manifestPin(finding.skill) !== finding.commit) fail('source revision moved during staging');
    const catalog = execFileSync('bash', ['scripts/hub/catalog.sh'], { cwd: root, env: childEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (catalog !== read(join(root, 'catalog.txt'))) fail('staged catalog is invalid');
    execFileSync('git', ['add', '-f', '--', 'catalog.txt', ...names.map(name => `packages/${name}`)], { cwd: root, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const paths = git(['diff', '--cached', '--name-only', '--no-renames']).split('\n').filter(Boolean).sort();
    if (!paths.includes('catalog.txt') || paths.some(path => !(path === 'catalog.txt' || names.some(name => path.startsWith(`packages/${name}/`))))) fail('staged changes exceed package scope');
    const patch = execFileSync('git', ['diff', '--cached', '--binary', '--no-renames'], { cwd: root, env: childEnv(), maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    const base = git(['rev-parse', 'HEAD']);
    const id = sha(JSON.stringify({ names, revisions }));
    const proposal: Proposal = { id, base, names, revisions, createdAt: new Date().toISOString(), patchSha256: sha(patch) };
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, 'proposal.json'), JSON.stringify(proposal));
    writeFileSync(join(outputDir, 'proposal.patch'), patch);
    setOutput({ patch_sha256: proposal.patchSha256, proposal_status: 'prepared' });
    return { status: 'prepared', proposal };
  } finally { rmSync(work, { recursive: true, force: true }); }
}

export function checkPrivate(selectionJson: string): { status: 'unchanged' | 'change-detected' | 'unavailable' } {
  const work = mkdtempSync(join(tmpdir(), 'huhhb-private-check-'));
  try {
    let rows: any;
    try { rows = JSON.parse(selectionJson); } catch { return { status: 'unavailable' }; }
    if (!Array.isArray(rows) || !rows.length || rows.some(item => !item || item.private !== true || typeof item.localBare !== 'string' || !item.localBare.startsWith('/') || !isOid(item.baselineRevision ?? '') || !/^[a-z][a-z0-9-]*$/.test(item.skill ?? '') || typeof item.repository !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/.test(item.repository) || typeof item.directory !== 'string' || !item.directory || item.branch !== 'main') || new Set(rows.map(item => item.skill)).size !== rows.length) return { status: 'unavailable' };
    for (const localBare of new Set(rows.map(item => item.localBare as string))) {
      const stat = lstatSync(localBare);
      if (!stat.isDirectory() || stat.isSymbolicLink() || git(['-C', localBare, 'rev-parse', '--is-bare-repository']) !== 'true' ||
        git(['-C', localBare, 'symbolic-ref', 'HEAD']) !== 'refs/heads/main') return { status: 'unavailable' };
    }
    const selection = join(work, 'selection.json');
    writeFileSync(selection, selectionJson, { mode: 0o600 });
    const output = run([upstream, 'check', '--selection', selection]);
    let result: any;
    try { result = JSON.parse(output); } catch { return { status: 'unavailable' }; }
    if (!result || result.ok !== true || !Array.isArray(result.findings) || result.findings.length !== rows.length || result.findings.some((finding: any) => !['private-changed', 'private-unchanged'].includes(finding?.status))) return { status: 'unavailable' };
    return { status: result.findings.some((finding: any) => finding.status === 'private-changed') ? 'change-detected' : 'unchanged' };
  } catch { return { status: 'unavailable' }; }
  finally { rmSync(work, { recursive: true, force: true }); }
}

async function requestJson(url: string, token: string, authHeader: 'Authorization' | 'X-API-Key', init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    headers: { ...init.headers, [authHeader]: authHeader === 'Authorization' ? `Bearer ${token}` : token, 'Content-Type': 'application/json' },
  });
  if (!response.ok) fail(`service request failed (${response.status})`);
  return response.status === 204 ? null : response.json();
}

const githubApi: ApiRequest = (url, token, init = {}) => requestJson(url, token, 'Authorization', init);

/** Plane API v1 uses X-API-Key for personal access tokens. Its project work-item collection is /work-items/;
 * external_id and external_source provide retry lookup, and cursor/next_cursor provide pagination. See the
 * Plane v1 introduction, list work items, create work item, list labels, and project detail API references.
 */
const planeApi: ApiRequest = (url, token, init = {}) => requestJson(url, token, 'X-API-Key', init);

function validatePatch(patchBytes: Buffer, names: string[]): void {
  const patch = patchBytes.toString('utf8');
  if (!patchBytes.length || patch.includes('\0')) fail('proposal patch is empty or malformed');
  for (const match of patch.matchAll(/^diff --git a\/([^\n]+) b\/([^\n]+)$/gm)) {
    if (match[1] !== match[2]) fail('proposal renames are not allowed');
    const path = match[1];
    if (!/^[A-Za-z0-9_.\-/]+$/.test(path) || path.split('/').includes('..') || !(path === 'catalog.txt' || names.some(name => path.startsWith(`packages/${name}/`)))) fail('proposal contains an out-of-scope path');
  }
}

function indexGit(args: string[], index: string): Buffer {
  try { return execFileSync('git', args, { cwd: root, env: { ...childEnv(), GIT_INDEX_FILE: index }, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { fail('proposal index validation failed'); }
}

function parseManifestSource(text: string, name: string, error: string): ManifestSource {
  const rows = text.split(/\r?\n/).filter(line => line.split('|', 1)[0] === 'source');
  if (rows.length !== 1) fail(error);
  const fields = rows[0].split('|');
  if (fields.length !== 9 || fields[0] !== 'source' || fields[1] !== name || fields[2] !== 'third-party' ||
    !fields[3] || !fields[4] || !isOid(fields[5]) || !fields[7] ||
    !fields[8].startsWith('[daily] ') || fields[8].includes('[private]')) fail(error);
  return { repository: fields[3].replace(/\.git\/?$/, '').replace(/\/$/, ''), directory: fields[4], revision: fields[5], license: fields[7], retrieval: fields[8] };
}

function trustedManifest(name: string): ManifestSource {
  const lines = read(join(root, 'packages', name, 'manifest')).split(/\r?\n/);
  return parseManifestSource(lines.join('\n'), name, 'trusted source identity is unavailable');
}

function indexedManifest(name: string, index: string): ManifestSource {
  let text: string;
  try { text = execFileSync('git', ['show', `:packages/${name}/manifest`], { cwd: root, env: { ...childEnv(), GIT_INDEX_FILE: index }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { fail('proposal manifest is unavailable'); }
  return parseManifestSource(text, name, 'proposal manifest source identity is invalid');
}

function validateCachedIndex(index: string, names: string[], revisions: Record<string, string>): DiffEntry[] {
  const raw = indexGit(['diff', '--cached', '--raw', '-z', '--no-renames'], index).toString('utf8').split('\0').filter(Boolean);
  const entries: DiffEntry[] = [];
  for (let at = 0; at < raw.length;) {
    const metadata = raw[at++];
    const path = raw[at++];
    const match = metadata.match(/^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]+) ([0-9a-f]+) ([ACDMRTUXB])$/);
    if (!match || !path || ![match[1], match[2]].every(mode => ['000000', '100644', '100755'].includes(mode))) fail('proposal index diff is malformed or has an unsupported mode');
    if (!(path === 'catalog.txt' || names.some(name => path.startsWith(`packages/${name}/`)))) fail('proposal index exceeds trusted package scope');
    entries.push({ path, status: match[5], oldMode: match[1], newMode: match[2] });
  }
  if (new Set(entries.map(entry => entry.path)).size !== entries.length || !entries.some(entry => entry.path === 'catalog.txt')) fail('proposal index scope is incomplete');
  for (const name of names) {
    if (!entries.some(entry => entry.path === `packages/${name}/manifest`)) fail('proposal omits an affected package manifest');
    const before = trustedManifest(name);
    const after = indexedManifest(name, index);
    if (after.repository !== before.repository || after.directory !== before.directory || after.revision !== revisions[name] || after.revision === before.revision || after.retrieval !== before.retrieval) fail('proposal source identity or pin changed unexpectedly');
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

function reviewerText(value: string, maxCodePoints = 160): string {
  const points = [...value];
  const truncated = points.length > maxCodePoints;
  const text = points.slice(0, maxCodePoints).map(character => {
    const code = character.codePointAt(0)!;
    const visible = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(character) ? `\\u{${code.toString(16)}}` : character;
    return visible.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#39;').replaceAll('`', '&#96;').replaceAll('@', '&#64;')
      .replaceAll('[', '&#91;').replaceAll(']', '&#93;').replaceAll('(', '&#40;').replaceAll(')', '&#41;');
  }).join('');
  return text + (truncated ? '… [truncated]' : '');
}

function catalogDeclarations(text: string, names: string[]): { stops: Map<string, string>; executables: Set<string> } {
  const selected = new Set(names);
  const stops = new Map<string, string>();
  const executables = new Set<string>();
  for (const line of text.split(/\r?\n/).filter(Boolean)) {
    const fields = line.split('|');
    const [kind, name, path, description, digest] = fields;
    if (!selected.has(name) || !['skill', 'script', 'asset'].includes(kind)) continue;
    if (!path || !/^[A-Za-z0-9_.\-/]+$/.test(path) || path.split('/').includes('..') || !/^[0-9a-f]{64}$/.test(digest ?? '')) fail('catalog summary is malformed');
    if (kind === 'skill') {
      const marker = ' [embedded Stop hook: ';
      const at = description?.indexOf(marker) ?? -1;
      if (at >= 0) {
        if (!description.endsWith(']')) fail('catalog Stop disclosure is malformed');
        const encoded = description.slice(at + 1);
        const decoded = encoded.replace(/%7C/g, '|').replace(/%25/g, '%');
        stops.set(`${name}:${path}`, decoded);
      }
    }
    if ((kind === 'script' || kind === 'asset') && description?.startsWith('[executable] ')) executables.add(`${name}:${path}`);
  }
  return { stops, executables };
}

function reviewBody(base: string, index: string, names: string[], revisions: Record<string, string>, entries: DiffEntry[], proposalId: string): string {
  const oldCatalog = git(['show', `${base}:catalog.txt`]);
  let newCatalog: string;
  try { newCatalog = indexGit(['show', ':catalog.txt'], index).toString('utf8'); }
  catch { fail('proposal catalog is unavailable'); }
  const before = catalogDeclarations(oldCatalog, names);
  const after = catalogDeclarations(newCatalog, names);
  const oldManifests = new Map(names.map(name => [name, parseManifestSource(git(['show', `${base}:packages/${name}/manifest`]), name, 'base package source is unavailable')]));
  const newManifests = new Map(names.map(name => [name, indexedManifest(name, index)]));
  const maxPackages = 8;
  const maxFiles = 12;
  const maxLicenseFiles = 6;
  const maxAutomation = 8;
  const maxStops = 3;
  const packages = names.slice(0, maxPackages);
  const packageRows = packages.map(name => `<li><code>${reviewerText(name, 48)}</code>: <code>${oldManifests.get(name)!.revision}</code> &rarr; <code>${revisions[name]}</code></li>`);
  if (names.length > packages.length) packageRows.push(`<li>Additional packages omitted: ${names.length - packages.length}</li>`);
  const shownFiles = entries.slice(0, maxFiles);
  const fileRows = shownFiles.map(entry => `<li><code>${reviewerText(entry.path, 80)}</code> (${entry.status}; mode ${entry.oldMode} &rarr; ${entry.newMode})</li>`);
  if (entries.length > shownFiles.length) fileRows.push(`<li>Additional changed files omitted: ${entries.length - shownFiles.length}</li>`);
  const licenseRows = packages.map(name => {
    const prior = oldManifests.get(name)!.license;
    const next = newManifests.get(name)!.license;
    return `<li><code>${reviewerText(name, 48)}</code>: <code>${reviewerText(prior, 48)}</code> &rarr; <code>${reviewerText(next, 48)}</code></li>`;
  });
  const licensePaths = entries.filter(entry => {
    const basename = entry.path.split('/').at(-1) ?? '';
    return /\/licenses\//i.test(entry.path) || /^(LICENSE|LICENCE)(\..*)?$/i.test(basename) || /^(NOTICE|NOTICE\..+|.*NOTICES?\.md|ThirdPartyNoticeText\.txt)$/i.test(basename);
  });
  const licenseFiles = licensePaths.slice(0, maxLicenseFiles).map(entry => `<li><code>${reviewerText(entry.path, 80)}</code> (${entry.status})</li>`);
  if (licensePaths.length > licenseFiles.length) licenseFiles.push(`<li>Additional license and notice paths omitted: ${licensePaths.length - licenseFiles.length}</li>`);
  if (!licenseFiles.length) licenseFiles.push('<li>No license or notice payload files changed.</li>');
  const automationFiles = entries.filter(entry => /\/(?:hooks|scripts)\//.test(entry.path) || entry.oldMode === '100755' || entry.newMode === '100755' ||
    (entry.oldMode !== '000000' && entry.newMode !== '000000' && entry.oldMode !== entry.newMode));
  const oldExec = before.executables;
  const newExec = after.executables;
  const executableChanges = [...new Set([...oldExec, ...newExec])].filter(item => oldExec.has(item) !== newExec.has(item));
  const automationRows = automationFiles.slice(0, maxAutomation).map(entry => `<li><code>${reviewerText(entry.path, 80)}</code> (${entry.status}; mode ${entry.oldMode} &rarr; ${entry.newMode})</li>`);
  const shownExecutable = executableChanges.slice(0, Math.max(0, maxAutomation - automationRows.length));
  for (const item of shownExecutable) automationRows.push(`<li>Executable declaration ${oldExec.has(item) ? 'removed' : 'added'}: <code>${reviewerText(item, 80)}</code></li>`);
  if (!automationRows.length) automationRows.push('<li>No executable declarations or automation files changed.</li>');
  const omittedAutomation = automationFiles.length + executableChanges.length - automationFiles.slice(0, maxAutomation).length - shownExecutable.length;
  if (omittedAutomation > 0) automationRows.push(`<li>Additional automation and executable declaration changes omitted: ${omittedAutomation}</li>`);
  const stopChanges = [...new Set([...before.stops.keys(), ...after.stops.keys()])].sort().filter(key => before.stops.get(key) !== after.stops.get(key));
  const shownStops = stopChanges.slice(0, maxStops);
  const stopRows = shownStops.map(key => {
    const prior = before.stops.get(key);
    const next = after.stops.get(key);
    return `<li><code>${reviewerText(key, 64)}</code><br>Before: <code>${prior === undefined ? '(none)' : reviewerText(prior, 120)}</code><br>After: <code>${next === undefined ? '(none)' : reviewerText(next, 120)}</code></li>`;
  });
  if (stopChanges.length > shownStops.length) stopRows.push(`<li>Additional Stop disclosures omitted: ${stopChanges.length - shownStops.length}</li>`);
  if (!stopRows.length) stopRows.push('<li>No Stop commands or timeouts changed.</li>');
  const sections = [
    `<h3>Public source revisions</h3><ul>${packageRows.join('')}</ul>`,
    `<h3>Changed files</h3><ul>${fileRows.join('')}</ul>`,
    `<h3>License identifiers</h3><ul>${licenseRows.join('')}</ul><h4>License and notice files</h4><ul>${licenseFiles.join('')}</ul>`,
    `<h3>Automation and modes</h3><ul>${automationRows.join('')}</ul>`,
    `<h3>Stop commands and timeouts</h3><ul>${stopRows.join('')}</ul>`,
  ];
  const fixed = `<p>Status codes: A = added, M = modified, D = deleted, T = type change. Review this public upstream update. This proposal does not install, merge, or release package content.</p><p>Proposal marker: <code>huhhb-upstream-proposal:${proposalId}</code></p>`;
  const maxBody = 24_000;
  const body = [fixed, ...sections].join('\n');
  if (body.length > maxBody) fail('review summary exceeded its size cap');
  return body;
}

async function listAll(url: string, token: string, request: ApiRequest): Promise<any[]> {
  const rows: any[] = [];
  const seen = new Set<string>();
  let next: string | null = url;
  while (next) {
    const current = next;
    if (seen.has(current)) fail('service pagination repeated');
    seen.add(current);
    const page = await request(current, token);
    if (!page || !Array.isArray(page.results)) fail('service listing is invalid');
    rows.push(...page.results);
    if (typeof page.next_page_results !== 'boolean') fail('service listing pagination is unknown');
    if (!page.next_page_results) {
      next = null;
    } else if (typeof page.next_cursor === 'string' && page.next_cursor) {
      const parsed = new URL(current);
      parsed.searchParams.set('cursor', page.next_cursor);
      if (parsed.origin !== new URL(url).origin) fail('service pagination escaped its host');
      next = parsed.toString();
    } else fail('service listing pagination is invalid');
  }
  return rows;
}

async function listPullRequests(url: string, token: string, request: ApiRequest): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const separator = url.includes('?') ? '&' : '?';
    const result = await request(`${url}${separator}per_page=100&page=${page}`, token);
    if (!Array.isArray(result)) fail('pull request listing is invalid');
    rows.push(...result);
    if (result.length < 100) return rows;
  }
}

function checkedWorkItem(item: any, project: string, proposalId: string, requireExternalIdentity = true, sequenceRequired = true): boolean {
  if (!item || typeof item.id !== 'string' || !item.id ||
    (requireExternalIdentity && (item.external_id !== proposalId || item.external_source !== 'huhhb-upstream')) ||
    (item.external_id !== undefined && item.external_id !== proposalId) ||
    (item.external_source !== undefined && item.external_source !== 'huhhb-upstream') ||
    (sequenceRequired && (!Number.isSafeInteger(item.sequence_id) || item.sequence_id <= 0)) ||
    (item.project !== undefined && item.project !== project)) return false;
  return true;
}

export async function publish(proposalPath: string, patchPath: string): Promise<{ status: string }> {
  const proposalData = JSON.parse(read(proposalPath));
  if (proposalData?.status === 'unchanged' || proposalData?.status === 'no-opted-in-public-sources') return { status: 'no-op' };
  const githubToken = process.env.GITHUB_TOKEN;
  const planeToken = process.env.PLANE_API_TOKEN;
  const planeUrl = process.env.PLANE_API_URL;
  const workspace = process.env.PLANE_WORKSPACE_SLUG;
  const project = process.env.PLANE_PROJECT_ID;
  const projectKey = process.env.PLANE_PROJECT_KEY;
  const allowedPlaneOrigin = process.env.PLANE_API_ALLOWED_ORIGIN;
  const expectedPatch = process.env.EXPECTED_PATCH_SHA256;
  if (!githubToken || !planeToken || !planeUrl || !workspace || !project || !projectKey || !allowedPlaneOrigin || !expectedPatch) fail('protected publisher configuration is unavailable');
  if (process.env.GITHUB_REPOSITORY !== 'uhstray-io/huhhb' || process.env.GITHUB_REF !== 'refs/heads/main') fail('publisher requires the trusted main workflow context');
  let endpoint: URL;
  try { endpoint = new URL(planeUrl); } catch { fail('Plane endpoint is invalid'); }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.origin !== allowedPlaneOrigin || projectKey !== 'HUHHB') fail('Plane endpoint or project identity is not approved');
  const proposal = proposalData as Proposal;
  const patch = readFileSync(patchPath);
  if (!proposal || !/^[0-9a-f]{64}$/.test(proposal.id) || !isOid(proposal.base) ||
    !Array.isArray(proposal.names) || !proposal.names.length || proposal.names.some(name => !/^[a-z][a-z0-9-]*$/.test(name)) ||
    new Set(proposal.names).size !== proposal.names.length || !proposal.revisions || Object.keys(proposal.revisions).sort().join() !== [...proposal.names].sort().join() ||
    Object.values(proposal.revisions).some(revision => !isOid(revision)) || !/^[0-9a-f]{64}$/.test(proposal.patchSha256 ?? '')) fail('proposal metadata is invalid');
  const names = [...proposal.names].sort();
  const revisions = Object.fromEntries(names.map(name => [name, proposal.revisions[name]]));
  if (proposal.id !== sha(JSON.stringify({ names, revisions })) || !Number.isFinite(Date.parse(proposal.createdAt))) fail('proposal identity is invalid');
  if (proposal.patchSha256 !== expectedPatch || proposal.patchSha256 !== sha(patch)) fail('proposal digest does not match prepared output');
  validatePatch(patch, names);
  if (process.env.GITHUB_REF !== 'refs/heads/main' || process.env.GITHUB_SHA !== proposal.base || git(['rev-parse', 'HEAD']) !== proposal.base) fail('proposal base moved');
  const mainSha = gitWithToken(['ls-remote', 'origin', 'refs/heads/main'], githubToken).split(/\s+/)[0];
  if (mainSha !== proposal.base) fail('trusted main branch moved');
  const sources = optedInPublicSources();
  if (names.some(name => !sources.some(source => source.name === name))) fail('proposal is not based on trusted public opt-ins');
  for (const name of names) {
    const before = trustedManifest(name);
    const source = sources.find(item => item.name === name)!;
    if (before.revision !== source.revision || before.revision === revisions[name]) fail('proposal does not advance trusted source pin');
  }
  const indexDir = mkdtempSync(join(tmpdir(), 'huhhb-proposal-index-'));
  const index = join(indexDir, 'index');
  try {
    indexGit(['read-tree', proposal.base], index);
    const patchFile = resolve(patchPath);
    try { execFileSync('git', ['apply', '--cached', '--binary', patchFile], { cwd: root, env: { ...childEnv(), GIT_INDEX_FILE: index }, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch { fail('proposal patch failed cached-index validation'); }
    const paths = validateCachedIndex(index, names, revisions);
    const tree = indexGit(['write-tree'], index).toString('utf8').trim();
    if (!isOid(tree)) fail('proposal tree is invalid');
    const body = reviewBody(proposal.base, index, names, revisions, paths, proposal.id);

    const marker = `huhhb-upstream-proposal:${proposal.id}`;
    const legacyBranch = `automation/upstream-${proposal.id.slice(0, 20)}`;
    const baseBranch = `automation/upstream-${proposal.id}-base-${proposal.base}`;
    const gh = 'https://api.github.com';
    const repo = process.env.GITHUB_REPOSITORY;
    if (!repo || repo !== 'uhstray-io/huhhb') fail('publisher repository is not the trusted project');
    const pullRequests = await listPullRequests(`${gh}/repos/${repo}/pulls?state=all&base=main`, githubToken, githubApi);
    const isProposalBranch = (ref: unknown): ref is string => typeof ref === 'string' &&
      (ref === legacyBranch || new RegExp(`^automation/upstream-${proposal.id}-base-(?:[0-9a-f]{40}|[0-9a-f]{64})$`).test(ref));
    const matchingPullRequests = pullRequests.filter((pr: any) => isProposalBranch(pr?.head?.ref));
    if (matchingPullRequests.some((pr: any) => pr?.head?.repo?.full_name !== repo ||
      pr?.base?.ref !== 'main' || pr?.base?.repo?.full_name !== repo)) fail('existing review identity is ambiguous');
    if (matchingPullRequests.length) return { status: 'existing-review' };

    const planeRoot = `${endpoint.origin}/api/v1/workspaces/${encodeURIComponent(workspace)}/projects/${encodeURIComponent(project)}`;
    const projectRecord = await planeApi(`${planeRoot}/`, planeToken);
    if (!projectRecord || projectRecord.id !== project || projectRecord.identifier !== projectKey) fail('Plane project identity is invalid');
    const workItems = new URL(`${planeRoot}/work-items/`);
    workItems.searchParams.set('external_id', proposal.id);
    workItems.searchParams.set('external_source', 'huhhb-upstream');
    workItems.searchParams.set('fields', 'id,sequence_id,external_id,external_source,project');
    workItems.searchParams.set('per_page', '100');
    const workItemsCollection = `${planeRoot}/work-items/`;
    const issues = await listAll(workItems.toString(), planeToken, planeApi);
    if (issues.length > 1 || issues.some((item: any) => !checkedWorkItem(item, project, proposal.id))) fail('Plane work-item lookup is ambiguous');
    let issue = issues[0];
    let branch = baseBranch;
    let remote = gitWithToken(['ls-remote', 'origin', `refs/heads/${branch}`], githubToken).split(/\s+/)[0];
    let commit = '';
    if (remote) {
      gitWithToken(['fetch', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/proposal/${proposal.id}`], githubToken);
      commit = git([`rev-parse`, `refs/remotes/proposal/${proposal.id}^{commit}`]);
      if (git(['rev-parse', `${commit}^{tree}`]) !== tree || git(['show', '-s', '--format=%P', commit]) !== proposal.base) fail('proposal branch exists with different review work');
    }
    if (!remote) {
      const legacyRemote = gitWithToken(['ls-remote', 'origin', `refs/heads/${legacyBranch}`], githubToken).split(/\s+/)[0];
      if (legacyRemote) {
        gitWithToken(['fetch', '--no-tags', 'origin', `+refs/heads/${legacyBranch}:refs/remotes/proposal/${proposal.id}`], githubToken);
        const legacyCommit = git([`rev-parse`, `refs/remotes/proposal/${proposal.id}^{commit}`]);
        const legacyBase = git(['show', '-s', '--format=%P', legacyCommit]);
        if (legacyBase === proposal.base) {
          if (git(['rev-parse', `${legacyCommit}^{tree}`]) !== tree) fail('proposal branch exists with different review work');
          branch = legacyBranch;
          remote = legacyRemote;
          commit = legacyCommit;
        }
      }
    }
    if (!remote) {
      const message = 'chore(hub): stage public upstream skill updates';
      commit = execFileSync('git', ['-c', 'user.name=Joseph A. Wisneski IV', '-c', 'user.email=stray@uhstray.io', 'commit-tree', tree, '-p', proposal.base, '-m', message], { cwd: root, env: childEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      if (!isOid(commit)) fail('proposal commit could not be created');
      if (gitWithToken(['ls-remote', 'origin', 'refs/heads/main'], githubToken).split(/\s+/)[0] !== proposal.base) fail('trusted main branch moved');
      try { gitWithToken(['push', 'origin', `${commit}:refs/heads/${branch}`], githubToken); }
      catch { fail('proposal branch could not be created without overwrite'); }
    }
    if (!issue) {
      const labels = await listAll(`${planeRoot}/labels/`, planeToken, planeApi);
      const labelIds = ['enhancement', 'skills'].map(name => {
        const matches = labels.filter((item: any) => item?.name === name);
        if (matches.length !== 1 || typeof matches[0].id !== 'string' || !matches[0].id ||
          (matches[0].project !== undefined && matches[0].project !== project)) fail('required Plane label identity is ambiguous');
        return matches[0].id;
      });
      if (new Set(labelIds).size !== labelIds.length) fail('required Plane labels are ambiguous');
      const html = `<p>Review the public upstream changes for ${names.map(name => `<code>${reviewerText(name)}</code>`).join(', ')} at their recorded source revisions.</p><p>${names.map(name => `<code>${reviewerText(name)}</code>: <code>${revisions[name]}</code>`).join('<br>')}</p><p>${marker}</p>`;
      const created = await planeApi(workItemsCollection, planeToken, { method: 'POST', body: JSON.stringify({ name: `Review public upstream skill updates (${names.join(', ')})`, description_html: html, external_id: proposal.id, external_source: 'huhhb-upstream', labels: labelIds }) });
      if (!checkedWorkItem(created, project, proposal.id, false) ||
        (created.project !== undefined && created.project !== project)) fail('Plane create response identity is incomplete');
      const confirmed = await listAll(workItems.toString(), planeToken, planeApi);
      if (confirmed.length !== 1 || !checkedWorkItem(confirmed[0], project, proposal.id) ||
        confirmed[0].id !== created.id || confirmed[0].sequence_id !== created.sequence_id) fail('Plane create could not be verified');
      issue = confirmed[0];
    }
    const key = `${projectKey}-${issue.sequence_id}`;
    const pr = await githubApi(`${gh}/repos/${repo}/pulls`, githubToken, { method: 'POST', body: JSON.stringify({ title: `chore(hub): review upstream skill updates [${key}]`, head: branch, base: 'main', body }) });
    if (!pr || typeof pr.html_url !== 'string') fail('review pull request creation failed');
    return { status: 'review-opened' };
  } finally { rmSync(indexDir, { recursive: true, force: true }); }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'prepare') {
    const result = prepare(resolve(args[0] ?? '.upstream-proposal'));
    process.stdout.write(`${result.status}\n`);
    return;
  }
  if (command === 'private-check') {
    const json = process.env.HUB_PRIVATE_SELECTION_JSON;
    if (!json) fail('private check configuration is unavailable');
    const result = checkPrivate(json);
    if (result.status === 'unavailable') fail('private check unavailable');
    process.stdout.write(result.status === 'change-detected' ? '::notice::Private source changes need maintainer review.\n' : 'private-check-unchanged\n');
    return;
  }
  if (command === 'publish') {
    const result = await publish(resolve(args[0] ?? 'proposal.json'), resolve(args[1] ?? 'proposal.patch'));
    process.stdout.write(`${result.status}\n`);
    return;
  }
  if (command === undefined) { process.stdout.write('disabled\n'); return; }
  fail('command must be prepare, private-check or publish');
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(updater)) main().catch(error => {
  const category = error instanceof SafeFailure ? error.category : 'operation failed';
  process.stderr.write(`upstream proposal: ${category}\n`);
  process.exitCode = 1;
});
