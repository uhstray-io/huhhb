#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

type Source = { name: string; repository: string; directory: string; revision: string };
type Finding = { skill: string; status: string; commit?: string; changes?: string[] };
type Proposal = { id: string; base: string; names: string[]; revisions: Record<string, string>; createdAt: string; patchSha256: string };
const root = resolve(process.env.HUB_ROOT ?? process.cwd());
const updater = fileURLToPath(import.meta.url);
const upstream = join(root, 'scripts/hub/upstream.ts');
const fail = (message: string): never => { throw new Error(message); };
const sha = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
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
  if (!expectedOrigin.test(git(['remote', 'get-url', 'origin'])) || !expectedOrigin.test(git(['remote', 'get-url', '--push', 'origin']))) fail('publisher origin is not approved');
  const remoteOk = args[0] === 'fetch' ? args[2] === 'origin' : args[1] === 'origin';
  if (['ls-remote', 'fetch', 'push'].includes(args[0]) && !remoteOk) fail('publisher remote target is not approved');
  const ref = args[0] === 'ls-remote' ? args[2] : args[0] === 'fetch' ? args.at(-1)?.split(':').at(-1) : args[0] === 'push' ? args[2]?.split(':').at(-1) : undefined;
  if (ref !== undefined && ref !== 'refs/heads/main' && !/^refs\/(?:heads\/automation\/upstream-[0-9a-f]{20}|remotes\/proposal\/[0-9a-f]{64})$/.test(ref)) fail('publisher reference target is not approved');
  const env = { ...childEnv(), GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` };
  try { return execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch { fail('repository request failed'); }
}

function setOutput(values: Record<string, string>): void {
  const output = process.env.GITHUB_OUTPUT;
  if (output) appendFileSync(output, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
}

function optedInPublicSources(): Source[] {
  const packages = join(root, 'packages');
  return readdirSync(packages, { withFileTypes: true }).filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const manifest = join(packages, entry.name, 'manifest');
    let lines: string[];
    try { lines = read(manifest).split(/\r?\n/).filter(Boolean); }
    catch { return []; }
    const rows = lines.filter(line => line.startsWith(`source|${entry.name}|`));
    if (!rows.length) return [];
    if (rows.length !== 1) fail('invalid opted-in source data');
    const fields = rows[0].split('|');
    if (fields.length !== 9) fail('invalid opted-in source data');
    const [, name, owner, repository, directory, revision, , , retrieval] = fields;
    if (owner !== 'third-party' || !retrieval.startsWith('[daily] ') || retrieval.includes('[private]')) return [];
    if (!/^[a-z][a-z0-9-]*$/.test(name) || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/.test(repository) ||
      !directory || /[|\r\n]/.test(directory) || !/^[0-9a-f]{40,64}$/.test(revision)) fail('invalid opted-in source data');
    return [{ name, repository: repository.replace(/\.git\/?$/, '').replace(/\/$/, ''), directory, revision }];
  });
}

function parseCheck(output: string, selected: Source[]): Finding[] {
  let result: any;
  try { result = JSON.parse(output); } catch { fail('source check returned malformed data'); }
  if (!result || result.ok !== true || !Array.isArray(result.findings)) fail('source check did not pass');
  const byName = new Map<string, Finding>();
  for (const finding of result.findings) {
    if (!finding || typeof finding.skill !== 'string' || byName.has(finding.skill) ||
      !['unchanged', 'changed'].includes(finding.status) || !/^[0-9a-f]{40,64}$/.test(finding.commit ?? '') ||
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
  if (!fields || fields.length !== 9 || !/^[0-9a-f]{40,64}$/.test(fields[5])) fail('staged source pin is invalid');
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
    const checkOutput = run([upstream, 'check', '--selection', selection]);
    const findings = parseCheck(checkOutput, selected);
    const changed = findings.filter(finding => finding.status === 'changed');
    if (!changed.length) return noProposal('unchanged');
    const names = changed.map(finding => finding.skill).sort();
    const revisions = Object.fromEntries(names.map(name => [name, changed.find(finding => finding.skill === name)!.commit!]));
    const stageOutput = run([upstream, 'stage', '--selection', selection, '--', ...names]);
    let staged: any;
    try { staged = JSON.parse(stageOutput); } catch { fail('source stage returned malformed data'); }
    if (staged?.ok !== true || !Array.isArray(staged.staged) || staged.staged.length !== names.length ||
      [...staged.staged].sort().some((name: string, index: number) => name !== names[index])) fail('source stage did not match checked findings');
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
    if (!Array.isArray(rows) || !rows.length || rows.some(item => !item || item.private !== true || typeof item.localBare !== 'string' || !item.localBare.startsWith('/') || !/^[0-9a-f]{40,64}$/.test(item.baselineRevision ?? '') || !/^[a-z][a-z0-9-]*$/.test(item.skill ?? '') || typeof item.repository !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/.test(item.repository) || typeof item.directory !== 'string' || !item.directory || item.branch !== 'main') || new Set(rows.map(item => item.skill)).size !== rows.length) return { status: 'unavailable' };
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

async function api(url: string, token: string, init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, { ...init, redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } });
  if (!response.ok) fail(`service request failed (${response.status})`);
  return response.status === 204 ? null : response.json();
}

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

function trustedManifest(name: string): { repository: string; directory: string; revision: string; retrieval: string } {
  const lines = read(join(root, 'packages', name, 'manifest')).split(/\r?\n/);
  const rows = lines.filter(line => line.startsWith(`source|${name}|`));
  if (rows.length !== 1) fail('trusted source identity is unavailable');
  const fields = rows[0].split('|');
  if (fields.length !== 9 || fields[2] !== 'third-party' || !fields[8].startsWith('[daily] ') || fields[8].includes('[private]')) fail('trusted source identity is unavailable');
  return { repository: fields[3].replace(/\.git\/?$/, '').replace(/\/$/, ''), directory: fields[4], revision: fields[5], retrieval: fields[8] };
}

function indexedManifest(name: string, index: string): { repository: string; directory: string; revision: string; retrieval: string } {
  let text: string;
  try { text = execFileSync('git', ['show', `:packages/${name}/manifest`], { cwd: root, env: { ...childEnv(), GIT_INDEX_FILE: index }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { fail('proposal manifest is unavailable'); }
  const rows = text.split(/\r?\n/).filter(line => line.startsWith(`source|${name}|`));
  if (rows.length !== 1) fail('proposal manifest source identity is invalid');
  const fields = rows[0].split('|');
  if (fields.length !== 9 || fields[2] !== 'third-party' || !fields[8].startsWith('[daily] ') || fields[8].includes('[private]')) fail('proposal manifest source identity is invalid');
  return { repository: fields[3].replace(/\.git\/?$/, '').replace(/\/$/, ''), directory: fields[4], revision: fields[5], retrieval: fields[8] };
}

function validateCachedIndex(index: string, names: string[], revisions: Record<string, string>): string[] {
  const raw = indexGit(['diff', '--cached', '--raw', '-z', '--no-renames'], index).toString('utf8').split('\0').filter(Boolean);
  const paths: string[] = [];
  for (let at = 0; at < raw.length;) {
    const metadata = raw[at++];
    const path = raw[at++];
    const match = metadata.match(/^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]+) ([0-9a-f]+) ([ACDMRTUXB])$/);
    if (!match || !path || ![match[1], match[2]].every(mode => ['000000', '100644', '100755'].includes(mode))) fail('proposal index diff is malformed or has an unsupported mode');
    if (!(path === 'catalog.txt' || names.some(name => path.startsWith(`packages/${name}/`)))) fail('proposal index exceeds trusted package scope');
    paths.push(path);
  }
  if (new Set(paths).size !== paths.length || !paths.includes('catalog.txt')) fail('proposal index scope is incomplete');
  for (const name of names) {
    if (!paths.includes(`packages/${name}/manifest`)) fail('proposal omits an affected package manifest');
    const before = trustedManifest(name);
    const after = indexedManifest(name, index);
    if (after.repository !== before.repository || after.directory !== before.directory || after.revision !== revisions[name] || after.revision === before.revision || after.retrieval !== before.retrieval) fail('proposal source identity or pin changed unexpectedly');
  }
  return paths.sort();
}

async function listAll(url: string, token: string, request: typeof api): Promise<any[]> {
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

async function listPullRequests(url: string, token: string, request: typeof api): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const separator = url.includes('?') ? '&' : '?';
    const result = await request(`${url}${separator}per_page=100&page=${page}`, token);
    if (!Array.isArray(result)) fail('pull request listing is invalid');
    rows.push(...result);
    if (result.length < 100) return rows;
  }
}

export async function publish(proposalPath: string, patchPath: string, request: typeof api = api): Promise<{ status: string }> {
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
  if (!proposal || !/^[0-9a-f]{64}$/.test(proposal.id) || !/^[0-9a-f]{40,64}$/.test(proposal.base) ||
    !Array.isArray(proposal.names) || !proposal.names.length || proposal.names.some(name => !/^[a-z][a-z0-9-]*$/.test(name)) ||
    new Set(proposal.names).size !== proposal.names.length || !proposal.revisions || Object.keys(proposal.revisions).sort().join() !== [...proposal.names].sort().join() ||
    Object.values(proposal.revisions).some(revision => !/^[0-9a-f]{40,64}$/.test(revision)) || !/^[0-9a-f]{64}$/.test(proposal.patchSha256 ?? '')) fail('proposal metadata is invalid');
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
    if (!/^[0-9a-f]{40,64}$/.test(tree)) fail('proposal tree is invalid');

    const marker = `huhhb-upstream-proposal:${proposal.id}`;
    const branch = `automation/upstream-${proposal.id.slice(0, 20)}`;
    const gh = 'https://api.github.com';
    const repo = process.env.GITHUB_REPOSITORY;
    if (!repo || repo !== 'uhstray-io/huhhb') fail('publisher repository is not the trusted project');
    const [owner] = repo.split('/');
    const pullRequests = await listPullRequests(`${gh}/repos/${repo}/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&base=main`, githubToken, request);
    const existingPrs = pullRequests.filter((pr: any) => pr?.head?.ref === branch && pr?.base?.ref === 'main');
    if (existingPrs.some((pr: any) => pr?.head?.repo?.full_name && pr.head.repo.full_name !== repo)) fail('existing review head identity is ambiguous');
    if (existingPrs.length) return { status: 'existing-review' };

    const planeRoot = `${endpoint.origin}/api/v1/workspaces/${encodeURIComponent(workspace)}/projects/${encodeURIComponent(project)}`;
    const projectRecord = await request(`${planeRoot}/`, planeToken);
    if (!projectRecord || projectRecord.id !== project || projectRecord.identifier !== projectKey) fail('Plane project identity is invalid');
    const issues = await listAll(`${planeRoot}/issues/`, planeToken, request);
    let issue = issues.find((item: any) => item.external_id === proposal.id);
    if (issue && (issue.project !== project || issue.external_id !== proposal.id || !Number.isSafeInteger(issue.sequence_id) || issue.sequence_id <= 0)) fail('existing Plane item identity is invalid');
    const remote = gitWithToken(['ls-remote', 'origin', `refs/heads/${branch}`], githubToken).split(/\s+/)[0];
    let commit = '';
    if (remote) {
      gitWithToken(['fetch', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/proposal/${proposal.id}`], githubToken);
      commit = git([`rev-parse`, `refs/remotes/proposal/${proposal.id}^{commit}`]);
      if (git(['rev-parse', `${commit}^{tree}`]) !== tree || git(['show', '-s', '--format=%P', commit]) !== proposal.base) fail('proposal branch exists with different review work');
    }
    if (!remote) {
      const message = 'chore(hub): stage public upstream skill updates';
      commit = execFileSync('git', ['-c', 'user.name=Joseph A. Wisneski IV', '-c', 'user.email=stray@uhstray.io', 'commit-tree', tree, '-p', proposal.base, '-m', message], { cwd: root, env: childEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      if (!/^[0-9a-f]{40,64}$/.test(commit)) fail('proposal commit could not be created');
      if (gitWithToken(['ls-remote', 'origin', 'refs/heads/main'], githubToken).split(/\s+/)[0] !== proposal.base) fail('trusted main branch moved');
      try { gitWithToken(['push', 'origin', `${commit}:refs/heads/${branch}`], githubToken); }
      catch { fail('proposal branch could not be created without overwrite'); }
    }
    if (!issue) {
      const labels = await listAll(`${planeRoot}/labels/`, planeToken, request);
      const labelIds = ['enhancement', 'skills'].map(name => {
        const label = labels.find((item: any) => item.name === name);
        if (!label || typeof label.id !== 'string') fail(`required Plane label is unavailable: ${name}`);
        return label.id;
      });
      const html = `<p>Review the public upstream changes for ${names.join(', ')} at their recorded source revisions.</p><p>${names.map(name => `${name}: ${revisions[name]}`).join('<br>')}</p><p>${marker}</p>`;
      issue = await request(`${planeRoot}/issues/`, planeToken, { method: 'POST', body: JSON.stringify({ name: `Review public upstream skill updates (${names.join(', ')})`, description_html: html, external_id: proposal.id, labels: labelIds }) });
    }
    if (!issue || issue.project !== project || issue.external_id !== proposal.id || !Number.isSafeInteger(issue.sequence_id) || issue.sequence_id <= 0) fail('Plane item identity is invalid');
    const key = `${projectKey}-${issue.sequence_id}`;
    const body = `${marker}\nReview only the public source revisions: ${names.map(name => `${name} (${revisions[name]})`).join(', ')}.\n\nNo merge or release is performed by this workflow.`;
    const pr = await request(`${gh}/repos/${repo}/pulls`, githubToken, { method: 'POST', body: JSON.stringify({ title: `chore(hub): review upstream skill updates [${key}]`, head: branch, base: 'main', body }) });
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

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(updater)) main().catch(() => { process.stderr.write('upstream proposal: operation failed\n'); process.exitCode = 1; });
