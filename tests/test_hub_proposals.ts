import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const script = join(repoRoot, 'scripts/hub/propose-updates.ts');
const scratch = mkdtempSync(join(tmpdir(), 'hub-proposals-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
const fixtureEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'file',
};
const git = (cwd: string, ...args: string[]) => execFileSync(realGit, ['-C', cwd, ...args], { env: fixtureEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

function fixture(name: string, options: { privateSource?: boolean; race?: boolean } = {}) {
  const base = join(scratch, name);
  const work = join(base, 'source-work');
  const bare = join(base, 'source.git');
  const hub = join(base, 'hub');
  const shim = join(base, 'shim');
  const envAudit = join(base, 'child-env-audit.jsonl');
  const bin = join(hub, 'scripts/hub');
  const pkg = join(hub, 'packages/demo');
  const sourceDir = join(work, 'skills/demo');
  mkdirSync(sourceDir, { recursive: true });
  execFileSync(realGit, ['init', '-q', work], { env: fixtureEnv });
  git(work, 'config', 'user.name', 'Fixture Author'); git(work, 'config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(sourceDir, 'SKILL.md'), '---\nname: demo\ndescription: Use when checking offline proposals.\n---\nFixture body.\n');
  writeFileSync(join(sourceDir, 'support.txt'), 'support version one\n');
  writeFileSync(join(sourceDir, 'helper.sh'), '#!/bin/sh\ntouch proposal-sentinel\n');
  chmodSync(join(sourceDir, 'helper.sh'), 0o755);
  writeFileSync(join(work, 'LICENSE'), 'MIT License\nFixture license.\n');
  git(work, 'add', '.'); git(work, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture source');
  git(work, 'branch', '-M', 'main');
  execFileSync(realGit, ['clone', '-q', '--bare', work, bare], { env: fixtureEnv });
  const pinned = git(work, 'rev-parse', 'HEAD');

  mkdirSync(bin, { recursive: true });
  mkdirSync(pkg, { recursive: true });
  cpSync(join(repoRoot, 'scripts/hub/catalog.sh'), join(bin, 'catalog.sh'));
  cpSync(join(repoRoot, 'scripts/hub/upstream.ts'), join(bin, 'upstream.ts'));
  cpSync(join(repoRoot, 'scripts/hub/propose-updates.ts'), join(bin, 'propose-updates.ts'));
  cpSync(join(repoRoot, 'packages/huhhb'), join(hub, 'packages/huhhb'), { recursive: true });
  mkdirSync(join(pkg, 'skills/demo'), { recursive: true }); mkdirSync(join(pkg, 'licenses'), { recursive: true });
  cpSync(join(sourceDir, 'SKILL.md'), join(pkg, 'skills/demo/SKILL.md'));
  cpSync(join(sourceDir, 'support.txt'), join(pkg, 'skills/demo/support.txt'));
  cpSync(join(sourceDir, 'helper.sh'), join(pkg, 'skills/demo/helper.sh'));
  cpSync(join(work, 'LICENSE'), join(pkg, 'licenses/LICENSE'));
  const sourceKind = options.privateSource ? '[private] offline fixture' : '[daily] offline fixture';
  writeFileSync(join(pkg, 'manifest'), [
    'package|demo|0.1.0|-|Fixture package',
    `source|demo|third-party|https://github.com/fixture/demo|skills/demo/|${pinned}|Fixture Author|MIT|${sourceKind}`,
    'skill|demo|skills/demo/SKILL.md|Use when checking offline proposals.',
    'script|demo|skills/demo/helper.sh|[executable] Fixture helper',
    'asset|demo|skills/demo/support.txt|Fixture support file',
    'asset|demo|licenses/LICENSE|MIT license',
  ].join('\n') + '\n');
  writeFileSync(join(hub, 'catalog.txt'), execFileSync('bash', [join(bin, 'catalog.sh')], { cwd: hub, env: fixtureEnv, encoding: 'utf8' }));
  execFileSync(realGit, ['init', '-q', hub], { env: fixtureEnv });
  git(hub, 'config', 'user.name', 'Fixture Author'); git(hub, 'config', 'user.email', 'fixture@example.invalid');
  git(hub, 'branch', '-M', 'main');
  git(hub, 'add', '.'); git(hub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture hub');

  mkdirSync(shim, { recursive: true });
  let shimBody = `#!/usr/bin/env node\nconst {execFileSync}=require('node:child_process');\nconst {appendFileSync,existsSync,readFileSync,writeFileSync}=require('node:fs');\nconst args=process.argv.slice(2);\nconst real=${JSON.stringify(realGit)};\nconst bare=${JSON.stringify(bare)};\nconst work=${JSON.stringify(work)};\nconst audit=${JSON.stringify(envAudit)};\nconst override=${JSON.stringify(join(base, 'origin-override'))};\nconst repo='https://github.com/fixture/demo';\nappendFileSync(audit,JSON.stringify([Boolean(process.env.GITHUB_TOKEN),Boolean(process.env.PLANE_API_TOKEN)])+'\\n');\nif(args[0]==='remote'&&args[1]==='get-url'){const urls=existsSync(override)?JSON.parse(readFileSync(override,'utf8')):{};const key=args[2]==='--push'?'push':'fetch';process.stdout.write((urls[key]||'https://github.com/uhstray-io/huhhb')+'\\n');process.exit(0);}\n`;
  if (options.race) shimBody += `if(args.includes('fetch')){const c=${JSON.stringify(join(base, 'fetch-count'))};let n=existsSync(c)?Number(readFileSync(c,'utf8')):0;n++;writeFileSync(c,String(n));if(n===2)execFileSync(real,['-C',bare,'fetch','-q',work,'+refs/heads/main:refs/heads/main']);}\n`;
  shimBody += `const mapped=args.map(a=>a===repo?'file://'+bare:a);if(mapped.some(a=>/^https?:/.test(a)))process.exit(1);execFileSync(real,mapped,{stdio:'inherit'});\n`;
  writeFileSync(join(shim, 'git'), shimBody); chmodSync(join(shim, 'git'), 0o755);
  return { base, work, bare, hub, shim, pinned, sourceDir, packageDir: pkg, envAudit };
}

function advance(f: ReturnType<typeof fixture>, relative: string, content: string, publishToBare = true) {
  writeFileSync(join(f.work, relative), content);
  git(f.work, 'add', '.'); git(f.work, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture source update');
  if (publishToBare) execFileSync(realGit, ['-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
}

function cli(f: ReturnType<typeof fixture>, command: string, args: string[] = [], env: Record<string, string | undefined> = {}) {
  return spawnSync(process.execPath, ['--experimental-strip-types', join(f.hub, 'scripts/hub/propose-updates.ts'), command, ...args], {
    cwd: f.hub,
    env: { ...fixtureEnv, PATH: `${f.shim}:${process.env.PATH}`, HUB_ROOT: f.hub, ...env },
    encoding: 'utf8',
  });
}

test('default entry point is an offline no-op and unchanged opted-in records create an inert artifact', () => {
  const f = fixture('no-op');
  try {
    const disabled = spawnSync(process.execPath, ['--experimental-strip-types', script], { cwd: f.hub, env: fixtureEnv, encoding: 'utf8' });
    assert.equal(disabled.status, 0); assert.equal(disabled.stdout.trim(), 'disabled');
    const output = join(f.base, 'output');
    const result = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'unchanged', result.stderr || JSON.stringify(result));
    assert.deepEqual(JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8')), { status: 'unchanged' });
    assert.equal(readFileSync(join(output, 'proposal.patch'), 'utf8'), '');
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('support-file updates produce a scoped patch and never execute fetched helper content', () => {
  const f = fixture('support-change');
  try {
    advance(f, 'skills/demo/support.txt', 'support version two\n');
    const output = join(f.base, 'output');
    const result = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'prepared', result.stderr || JSON.stringify(result));
    const proposal = JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8'));
    const patch = readFileSync(join(output, 'proposal.patch'));
    assert.deepEqual(proposal.names, ['demo']);
    assert.equal(proposal.revisions.demo, git(f.bare, 'rev-parse', 'refs/heads/main'));
    assert.equal(proposal.patchSha256, hash(patch));
    assert.match(patch.toString('utf8'), /support\.txt/);
    assert.equal(existsSync(join(f.hub, 'proposal-sentinel')), false);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('proposal identity stays stable across retries from identical source revisions', () => {
  const f = fixture('repeat');
  const secondHub = join(f.base, 'hub-retry');
  try {
    advance(f, 'skills/demo/support.txt', 'support version two\n');
    cpSync(f.hub, secondHub, { recursive: true });
    const a = cli(f, 'prepare', [join(f.base, 'output-a')], { HUB_UPDATES_ENABLED: 'true' });
    const retry = { ...f, hub: secondHub };
    const b = cli(retry, 'prepare', [join(f.base, 'output-b')], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(a.status, 0, a.stderr); assert.equal(b.status, 0, b.stderr);
    assert.equal(JSON.parse(readFileSync(join(f.base, 'output-a/proposal.json'), 'utf8')).id,
      JSON.parse(readFileSync(join(f.base, 'output-b/proposal.json'), 'utf8')).id);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('prepare and publish a new support file through mocked offline services, then reuse the open PR', async () => {
  const f = fixture('publish-offline');
  const publisherHub = join(f.base, 'publisher-hub');
  const hubOrigin = join(f.base, 'hub-origin.git');
  try {
    cpSync(f.hub, publisherHub, { recursive: true });
    execFileSync(realGit, ['clone', '-q', '--bare', f.hub, hubOrigin], { env: fixtureEnv });
    git(publisherHub, 'remote', 'add', 'origin', hubOrigin);
    const base = git(publisherHub, 'rev-parse', 'HEAD');
    advance(f, 'skills/demo/new-support.txt', 'new support data\n');
    const output = join(f.base, 'proposal');
    const prepared = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(prepared.status, 0, prepared.stderr);
    const proposal = JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8'));
    assert.ok(readFileSync(join(output, 'proposal.patch'), 'utf8').includes('new-support.txt'));

    const previous = { ...process.env };
    Object.assign(process.env, {
      HUB_ROOT: publisherHub, GITHUB_TOKEN: 'fixture-github-token', PLANE_API_TOKEN: 'fixture-plane-token',
      PLANE_API_URL: 'https://plane.example.invalid', PLANE_API_ALLOWED_ORIGIN: 'https://plane.example.invalid',
      PLANE_WORKSPACE_SLUG: 'fixture-workspace', PLANE_PROJECT_ID: 'fixture-project', PLANE_PROJECT_KEY: 'HUHHB',
      EXPECTED_PATCH_SHA256: proposal.patchSha256, GITHUB_REPOSITORY: 'uhstray-io/huhhb', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: base,
      PATH: `${f.shim}:${process.env.PATH}`,
    });
    try {
      const module = await import(`../scripts/hub/propose-updates.ts?offline=${Date.now()}`);
      const calls: { url: string; token: string; init?: RequestInit }[] = [];
      const request = async (url: string, token: string, init?: RequestInit): Promise<any> => {
        calls.push({ url, token, init });
        if (url.includes('/pulls?')) return [];
        if (url.endsWith('/projects/fixture-project/')) return { id: 'fixture-project', identifier: 'HUHHB' };
        if (url.endsWith('/issues/') && !init) return { results: [], next_page_results: false };
        if (url.endsWith('/labels/')) return { results: [{ id: 'type-id', name: 'enhancement' }, { id: 'area-id', name: 'skills' }], next_page_results: false };
        if (url.endsWith('/issues/') && init?.method === 'POST') return { project: 'fixture-project', sequence_id: 90001, external_id: proposal.id };
        if (url.endsWith('/pulls') && init?.method === 'POST') throw new Error('simulated pull request API failure');
        throw new Error('unexpected mocked service request');
      };
      await assert.rejects(() => module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch'), request), /simulated pull request API failure/);
      const itemWrite = calls.find(call => call.url.endsWith('/issues/') && call.init?.method === 'POST');
      assert.ok(itemWrite);
      const itemBody = JSON.parse(String(itemWrite.init?.body));
      assert.equal(itemBody.external_id, proposal.id);
      assert.match(itemBody.description_html, /demo/);
      assert.deepEqual(itemBody.labels, ['type-id', 'area-id']);
      const branch = `automation/upstream-${proposal.id.slice(0, 20)}`;
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branch}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');
      const issue = { project: 'fixture-project', sequence_id: 90001, external_id: proposal.id };
      const retryCalls: { url: string; token: string; init?: RequestInit }[] = [];
      const retryRequest = async (url: string, token: string, init?: RequestInit): Promise<any> => {
        retryCalls.push({ url, token, init });
        if (url.includes('/pulls?')) return [];
        if (url.endsWith('/projects/fixture-project/')) return { id: 'fixture-project', identifier: 'HUHHB' };
        if (url.endsWith('/issues/') && !init) return { results: [issue], next_page_results: false };
        if (url.endsWith('/pulls') && init?.method === 'POST') return { html_url: 'https://github.com/uhstray-io/huhhb/pull/90001' };
        throw new Error('retry must reuse the existing item and branch');
      };
      const opened = await module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch'), retryRequest);
      assert.deepEqual(opened, { status: 'review-opened' });
      assert.equal(retryCalls.filter(call => call.url.endsWith('/issues/') && call.init?.method === 'POST').length, 0);
      assert.equal(retryCalls.filter(call => call.url.endsWith('/labels/')).length, 0);
      const prWrite = retryCalls.find(call => call.url.endsWith('/pulls') && call.init?.method === 'POST');
      assert.ok(prWrite);
      const prBody = JSON.parse(String(prWrite.init?.body));
      assert.match(prBody.title, /\[HUHHB-90001\]$/);
      assert.equal(prBody.base, 'main');
      assert.equal(git(publisherHub, 'status', '--porcelain'), '');
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branch}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');

      const existingCalls: string[] = [];
      const retry = await module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch'), async (url) => {
        existingCalls.push(url);
        if (url.includes('/pulls?')) return [{ head: { ref: branch, repo: { full_name: 'uhstray-io/huhhb' } }, base: { ref: 'main' }, body: 'Reviewer edited this text.' }];
        throw new Error('retry must preserve and reuse the open review');
      });
      assert.deepEqual(retry, { status: 'existing-review' });
      assert.equal(existingCalls.length, 1);
    } finally { for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous); }
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('a source race between check and stage is rejected by comparing the staged pin', () => {
  const f = fixture('race', { race: true });
  try {
    advance(f, 'skills/demo/support.txt', 'support version two\n');
    advance(f, 'skills/demo/support.txt', 'support version three\n', false);
    const output = join(f.base, 'output');
    const result = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.ok(Number(readFileSync(join(f.base, 'fetch-count'), 'utf8')) >= 2);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /operation failed/);
    assert.equal(existsSync(join(output, 'proposal.json')), false);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('malformed source rows and partial check failures fail closed', () => {
  const malformed = fixture('malformed');
  try {
    const manifest = join(malformed.packageDir, 'manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace(malformed.pinned, 'invalid-pin'));
    const bad = cli(malformed, 'prepare', [join(malformed.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
    assert.notEqual(bad.status, 0); assert.match(bad.stderr, /operation failed/);
  } finally { rmSync(malformed.base, { recursive: true, force: true }); }
  const partial = fixture('partial');
  try {
    writeFileSync(join(partial.hub, 'scripts/hub/upstream.ts'), "process.stdout.write(JSON.stringify({ok:false,findings:[{skill:'demo',status:'unavailable'}]}));\n");
    git(partial.hub, 'add', 'scripts/hub/upstream.ts');
    git(partial.hub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture partial source check');
    const failed = cli(partial, 'prepare', [join(partial.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
    assert.notEqual(failed.status, 0); assert.match(failed.stderr, /operation failed/);
  } finally { rmSync(partial.base, { recursive: true, force: true }); }
});

test('private read requires complete private selections and emits only a generic change notice', () => {
  const f = fixture('private-redaction', { privateSource: true });
  try {
    const invalid = cli(f, 'private-check', [], { HUB_PRIVATE_SELECTION_JSON: '[]' });
    assert.notEqual(invalid.status, 0); assert.doesNotMatch(invalid.stderr, /demo|Fixture|private-redaction/);
    const notPrivate = cli(f, 'private-check', [], { HUB_PRIVATE_SELECTION_JSON: JSON.stringify([{ skill: 'demo', repository: 'https://github.com/fixture/demo', directory: 'skills/demo/', branch: 'main', private: false }]) });
    assert.notEqual(notPrivate.status, 0);
    advance(f, 'skills/demo/support.txt', 'dummy-private-change-marker\n');
    const selection = JSON.stringify([{ skill: 'demo', repository: 'https://github.com/fixture/demo', directory: 'skills/demo/', branch: 'main', private: true, localBare: f.bare, baselineRevision: f.pinned }]);
    const result = cli(f, 'private-check', [], { HUB_PRIVATE_SELECTION_JSON: selection, GITHUB_TOKEN: 'fixture-github-token', PLANE_API_TOKEN: 'fixture-plane-token' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '::notice::Private source changes need maintainer review.');
    assert.doesNotMatch(result.stdout + result.stderr, /dummy-private-change-marker|Fixture Author|[0-9a-f]{40}/);
    assert.ok(readFileSync(f.envAudit, 'utf8').split('\n').filter(Boolean).every(row => row === '[false,false]'));
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('missing publisher credentials fail before any service transport is invoked', async () => {
  const f = fixture('missing-credentials');
  try {
    const module = await import(`../scripts/hub/propose-updates.ts?${Date.now()}`);
    const proposalPath = join(f.base, 'proposal.json');
    writeFileSync(proposalPath, JSON.stringify({ status: 'prepared' }));
    await assert.rejects(() => module.publish(proposalPath, join(f.base, 'patch'), async () => { throw new Error('transport must not run'); }), /protected publisher configuration/);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('publisher rejects hostile patch paths before any mocked external service call', async () => {
  const f = fixture('trust-boundary');
  try {
    const module = await import(`../scripts/hub/propose-updates.ts?trust=${Date.now()}`);
    const proposalPath = join(f.base, 'proposal.json'); const patchPath = join(f.base, 'proposal.patch');
    const patch = Buffer.from('diff --git a/packages/demo/../../outside b/packages/demo/../../outside\n');
    const base = git(f.hub, 'rev-parse', 'HEAD');
    const names = ['demo']; const revisions = { demo: 'a'.repeat(40) };
    const proposal = { id: hash(JSON.stringify({ names, revisions })), base, names, revisions, createdAt: new Date().toISOString(), patchSha256: hash(patch) };
    writeFileSync(proposalPath, JSON.stringify(proposal)); writeFileSync(patchPath, patch);
    const prior = { ...process.env };
    Object.assign(process.env, {
      GITHUB_TOKEN: 'fixture-token', PLANE_API_TOKEN: 'fixture-token', PLANE_API_URL: 'https://plane.example.invalid', PLANE_API_ALLOWED_ORIGIN: 'https://plane.example.invalid',
      PLANE_WORKSPACE_SLUG: 'fixture', PLANE_PROJECT_ID: 'fixture-project', PLANE_PROJECT_KEY: 'HUHHB', EXPECTED_PATCH_SHA256: proposal.patchSha256,
      GITHUB_REPOSITORY: 'uhstray-io/huhhb', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: base,
    });
    let calls = 0;
    try { await assert.rejects(() => module.publish(proposalPath, patchPath, async () => { calls++; return {}; }), /out-of-scope/); }
    finally { for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key]; Object.assign(process.env, prior); }
    assert.equal(calls, 0);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('publisher rejects unapproved fetch and push origins before passing a token or calling services', async () => {
  for (const key of ['FIXTURE_FETCH_ORIGIN', 'FIXTURE_PUSH_ORIGIN']) {
    const f = fixture(`origin-${key.toLowerCase()}`);
    try {
      const publisherHub = join(f.base, 'publisher-hub');
      const hubOrigin = join(f.base, 'hub-origin.git');
      cpSync(f.hub, publisherHub, { recursive: true });
      execFileSync(realGit, ['clone', '-q', '--bare', f.hub, hubOrigin], { env: fixtureEnv });
      git(publisherHub, 'remote', 'add', 'origin', hubOrigin);
      const base = git(publisherHub, 'rev-parse', 'HEAD');
      advance(f, 'skills/demo/support.txt', 'new support data\n');
      const output = join(f.base, 'proposal');
      const prepared = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
      assert.equal(prepared.status, 0, prepared.stderr);
      const proposal = JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8'));
      const previous = { ...process.env };
      Object.assign(process.env, {
        HUB_ROOT: publisherHub, GITHUB_TOKEN: 'fixture-github-token', PLANE_API_TOKEN: 'fixture-plane-token',
        PLANE_API_URL: 'https://plane.example.invalid', PLANE_API_ALLOWED_ORIGIN: 'https://plane.example.invalid',
        PLANE_WORKSPACE_SLUG: 'fixture-workspace', PLANE_PROJECT_ID: 'fixture-project', PLANE_PROJECT_KEY: 'HUHHB',
        EXPECTED_PATCH_SHA256: proposal.patchSha256, GITHUB_REPOSITORY: 'uhstray-io/huhhb', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: base,
        PATH: `${f.shim}:${process.env.PATH}`,
      });
      writeFileSync(join(f.base, 'origin-override'), JSON.stringify(key === 'FIXTURE_FETCH_ORIGIN'
        ? { fetch: 'https://attacker.example/repository' }
        : { push: 'https://attacker.example/repository' }));
      try {
        const module = await import(`../scripts/hub/propose-updates.ts?origin=${key}-${Date.now()}`);
        let writes = 0;
        await assert.rejects(() => module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch'), async (url, _token, init) => {
          if (init?.method === 'POST') writes++;
          if (url.includes('/pulls?')) return [];
          if (url.endsWith('/projects/fixture-project/')) return { id: 'fixture-project', identifier: 'HUHHB' };
          if (url.endsWith('/issues/')) return { results: [], next_page_results: false };
          if (url.endsWith('/labels/')) return { results: [{ id: 'type-id', name: 'enhancement' }, { id: 'area-id', name: 'skills' }], next_page_results: false };
          return {};
        }), /publisher origin is not approved/);
        assert.equal(writes, 0);
        assert.ok(readFileSync(f.envAudit, 'utf8').split('\n').filter(Boolean).every(row => row === '[false,false]'));
      } finally { for (const envKey of Object.keys(process.env)) if (!(envKey in previous)) delete process.env[envKey]; Object.assign(process.env, previous); }
    } finally { rmSync(f.base, { recursive: true, force: true }); }
  }
});

test('workflow triggers are inert and protected by exact repository and main-ref guards', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/upstream-skills.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /# schedule:/);
  assert.equal((workflow.match(/false && github\.repository == 'uhstray-io\/huhhb' && github\.ref == 'refs\/heads\/main'/g) ?? []).length, 3);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /self-hosted, upstream-private-read/);
});
