import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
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

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const original = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, init });
    return handler(url, init);
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fixture(name: string, options: { privateSource?: boolean; race?: boolean; headMove?: boolean; initialStop?: boolean } = {}) {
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
  const initialSkill = options.initialStop
    ? `---\nname: demo\ndescription: Use when checking offline proposals.\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo previous safe command'\n          timeout: 10\n---\nFixture body.\n`
    : '---\nname: demo\ndescription: Use when checking offline proposals.\n---\nFixture body.\n';
  writeFileSync(join(sourceDir, 'SKILL.md'), initialSkill);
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
  let shimBody = `#!/usr/bin/env node\nconst {execFileSync}=require('node:child_process');\nconst {appendFileSync,existsSync,readFileSync,writeFileSync}=require('node:fs');\nconst args=process.argv.slice(2);\nconst real=${JSON.stringify(realGit)};\nconst bare=${JSON.stringify(bare)};\nconst work=${JSON.stringify(work)};\nconst audit=${JSON.stringify(envAudit)};\nconst gitLog=${JSON.stringify(join(base, 'git-fetch.log'))};\nconst override=${JSON.stringify(join(base, 'origin-override'))};\nconst repo='https://github.com/fixture/demo';\nappendFileSync(audit,JSON.stringify({githubToken:Boolean(process.env.GITHUB_TOKEN),planeToken:Boolean(process.env.PLANE_API_TOKEN),gitConfigCount:Boolean(process.env.GIT_CONFIG_COUNT),gitConfigKey:Boolean(process.env.GIT_CONFIG_KEY_0),gitConfigValue:Boolean(process.env.GIT_CONFIG_VALUE_0),gitAuthorization:Boolean(process.env.GIT_CONFIG_VALUE_0&&/authorization:/i.test(process.env.GIT_CONFIG_VALUE_0)),scopedGitAuthorization:Boolean(process.env.GIT_CONFIG_KEY_0?.startsWith('http.https://github.com/uhstray-io/huhhb')&&process.env.GIT_CONFIG_KEY_0.endsWith('.extraheader'))})+'\\n');\nif(args.includes('ls-remote')&&args.includes('HEAD'))appendFileSync(gitLog,'head\\n');\nif(args.includes('fetch'))appendFileSync(gitLog,'fetch:'+args.at(-1)+'\\n');\nif(args[0]==='remote'&&args[1]==='get-url'){const urls=existsSync(override)?JSON.parse(readFileSync(override,'utf8')):{};const key=args.includes('--push')?'push':'fetch';const values=urls[key]||'https://github.com/uhstray-io/huhhb';for(const value of Array.isArray(values)?values:[values])process.stdout.write(value+'\\n');process.exit(0);}\n`;
  if (options.race) shimBody += `if(args.includes('fetch')&&/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(args.at(-1)))execFileSync(real,['-C',bare,'fetch','-q',work,'+refs/heads/main:refs/heads/main']);\n`;
  if (options.headMove) shimBody += `if(args.includes('ls-remote')&&args.includes('--symref'))execFileSync(real,['-C',bare,'fetch','-q',work,'+refs/heads/main:refs/heads/main']);\n`;
  shimBody += `const mapped=args.map(a=>a===repo?'file://'+bare:a);if(mapped.some(a=>/^https?:/.test(a)))process.exit(1);execFileSync(real,mapped,{stdio:'inherit'});\n`;
  writeFileSync(join(shim, 'git'), shimBody); chmodSync(join(shim, 'git'), 0o755);
  return { base, work, bare, hub, shim, pinned, sourceDir, packageDir: pkg, envAudit, gitLog: join(base, 'git-fetch.log') };
}

function advance(f: ReturnType<typeof fixture>, relative: string, content: string, publishToBare = true) {
  writeFileSync(join(f.work, relative), content);
  git(f.work, 'add', '.'); git(f.work, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture source update');
  if (publishToBare) execFileSync(realGit, ['-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
}

function commitHub(f: ReturnType<typeof fixture>, message: string) {
  git(f.hub, 'add', '-A');
  git(f.hub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', message);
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
    writeFileSync(f.gitLog, '');
    const result = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'unchanged', result.stderr || JSON.stringify(result));
    assert.deepEqual(JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8')), { status: 'unchanged' });
    assert.equal(readFileSync(join(output, 'proposal.patch'), 'utf8'), '');
    const gitLog = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.equal(gitLog.filter(line => line === 'head').length, 1);
    assert.equal(gitLog.filter(line => line === `fetch:${f.pinned}`).length, 1);
    assert.equal(gitLog.some(line => line.startsWith('fetch:+refs/heads/main:')), false);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('source discovery rejects missing, symlinked, malformed and identity-mismatched package manifests', () => {
  const cases = [
    ['missing', (f: ReturnType<typeof fixture>) => { unlinkSync(join(f.packageDir, 'manifest')); }],
    ['symlink', (f: ReturnType<typeof fixture>) => {
      const manifest = join(f.packageDir, 'manifest');
      writeFileSync(join(f.packageDir, 'manifest-copy'), readFileSync(manifest));
      unlinkSync(manifest); symlinkSync('manifest-copy', manifest);
    }],
    ['source-name', (f: ReturnType<typeof fixture>) => {
      const manifest = join(f.packageDir, 'manifest');
      writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('source|demo|third-party|', 'source|other|third-party|'));
    }],
    ['package-name', (f: ReturnType<typeof fixture>) => {
      const manifest = join(f.packageDir, 'manifest');
      writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('package|demo|', 'package|other|'));
    }],
    ['daily-marker', (f: ReturnType<typeof fixture>) => {
      const manifest = join(f.packageDir, 'manifest');
      writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[daily] offline fixture', '[daily]'));
    }],
    ['whitespace-marker', (f: ReturnType<typeof fixture>) => {
      const manifest = join(f.packageDir, 'manifest');
      writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[daily] offline fixture', ' [daily] offline fixture'));
    }],
  ] as const;
  for (const [name, edit] of cases) {
    const f = fixture(`manifest-${name}`);
    try {
      edit(f);
      commitHub(f, `fixture invalid ${name} manifest`);
      const result = cli(f, 'prepare', [join(f.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /source manifest is invalid/);
      assert.doesNotMatch(result.stderr, /other|manifest-copy/);
    } finally { rmSync(f.base, { recursive: true, force: true }); }
  }
});

test('source verification requires default main and binds the proposal to its resolved revision', () => {
  const wrongBranch = fixture('wrong-default-branch');
  try {
    git(wrongBranch.work, 'branch', 'release');
    git(wrongBranch.bare, 'fetch', wrongBranch.work, 'refs/heads/release:refs/heads/release');
    git(wrongBranch.bare, 'symbolic-ref', 'HEAD', 'refs/heads/release');
    advance(wrongBranch, 'skills/demo/support.txt', 'changed support\n');
    const result = cli(wrongBranch, 'prepare', [join(wrongBranch.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /public source default branch is invalid/);
    assert.doesNotMatch(result.stderr, /release|fixture\/demo/);
  } finally { rmSync(wrongBranch.base, { recursive: true, force: true }); }

  const movedHead = fixture('moved-head', { headMove: true });
  try {
    advance(movedHead, 'skills/demo/support.txt', 'newer but not fetched source revision\n', false);
    const result = cli(movedHead, 'prepare', [join(movedHead.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(result.status, 0, result.stderr);
    const proposal = JSON.parse(readFileSync(join(movedHead.base, 'out/proposal.json'), 'utf8'));
    assert.equal(proposal.revisions.demo, git(movedHead.bare, 'rev-parse', 'refs/heads/main'));
    assert.equal(readFileSync(join(movedHead.packageDir, 'manifest'), 'utf8').includes(proposal.revisions.demo), true);
  } finally { rmSync(movedHead.base, { recursive: true, force: true }); }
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
    const gitLog = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.equal(gitLog.filter(line => line === 'head').length, 1);
    assert.equal(gitLog.filter(line => line === `fetch:${proposal.revisions.demo}`).length, 1);
    assert.equal(gitLog.some(line => line.startsWith('fetch:+refs/heads/main:')), false);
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
  const f = fixture('publish-offline', { initialStop: true });
  const publisherHub = join(f.base, 'publisher-hub');
  const hubOrigin = join(f.base, 'hub-origin.git');
  try {
    cpSync(f.hub, publisherHub, { recursive: true });
    execFileSync(realGit, ['clone', '-q', '--bare', f.hub, hubOrigin], { env: fixtureEnv });
    git(publisherHub, 'remote', 'add', 'origin', hubOrigin);
    const base = git(publisherHub, 'rev-parse', 'HEAD');
    writeFileSync(join(f.sourceDir, 'SKILL.md'), `---
name: demo
description: Use when checking offline proposals.
hooks:
  Stop:
    - hooks:
        - type: command
          command: 'echo @here [link](https://attacker.invalid) \`tick\` <script> zero\u200b bidi\u202e percent %25 | pipe'
          timeout: 17
---
Fixture body.
`);
    chmodSync(join(f.sourceDir, 'helper.sh'), 0o644);
    writeFileSync(join(f.work, 'NOTICE'), 'Fixture notice changed for this proposal.\n');
    writeFileSync(join(f.sourceDir, 'NOTICE.md'), 'Nested fixture notice changed for this proposal.\n');
    writeFileSync(join(f.sourceDir, 'new-support.txt'), 'new support data\n');
    for (let index = 0; index < 18; index++) writeFileSync(join(f.sourceDir, `support-${String(index).padStart(2, '0')}.txt`), `bounded support row ${index}\n`);
    git(f.work, 'add', '.');
    git(f.work, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture source update with public metadata');
    execFileSync(realGit, ['-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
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
      let item: { id: string; sequence_id: number; external_id: string; external_source: string } | null = null;
      let failPullRequestAttempts = 2;
      let openPullRequest = false;
      let labelPageCalls = 0;
      const baseBranchName = (value: { id: string; base: string }) => `automation/upstream-${value.id}-base-${value.base}`;
      let openBranch = baseBranchName(proposal);
      const transport = mockFetch(async (url, init) => {
        const parsed = new URL(url);
        const headers = new Headers(init.headers);
        if (url.startsWith('https://api.github.com/')) {
          assert.equal(headers.get('authorization'), 'Bearer fixture-github-token');
          assert.equal(headers.has('x-api-key'), false);
          if (parsed.pathname.endsWith('/pulls') && init.method !== 'POST') return jsonResponse(openPullRequest ? [{ state: 'open', title: 'Reviewer changed the title.', head: { ref: openBranch, repo: { full_name: 'uhstray-io/huhhb' } }, base: { ref: 'main', repo: { full_name: 'uhstray-io/huhhb' } }, body: 'Reviewer replaced the entire body without the proposal marker.' }] : []);
          if (parsed.pathname.endsWith('/pulls') && init.method === 'POST') {
            if (failPullRequestAttempts > 0) { failPullRequestAttempts--; return jsonResponse({ detail: 'fixture failure' }, 500); }
            openPullRequest = true;
            openBranch = JSON.parse(String(init.body)).head;
            return jsonResponse({ html_url: 'https://github.com/uhstray-io/huhhb/pull/90001' }, 201);
          }
          throw new Error('unexpected mocked GitHub request');
        }
        assert.equal(parsed.origin, 'https://plane.example.invalid');
        assert.equal(headers.get('x-api-key'), 'fixture-plane-token');
        assert.equal(headers.has('authorization'), false);
        if (parsed.pathname.endsWith('/projects/fixture-project/')) return jsonResponse({ id: 'fixture-project', identifier: 'HUHHB' });
        if (parsed.pathname.endsWith('/work-items/')) {
          if (init.method === 'POST') {
            assert.equal(init.method, 'POST');
            assert.equal(parsed.search, '');
            assert.equal(parsed.pathname, '/api/v1/workspaces/fixture-workspace/projects/fixture-project/work-items/');
            assert.equal(init.redirect, 'error');
            const posted = JSON.parse(String(init.body));
            assert.equal(posted.external_id, proposal.id);
            assert.equal(posted.external_source, 'huhhb-upstream');
            assert.deepEqual(posted.labels, ['type-id', 'skills-id']);
            item = { id: 'fixture-work-item-90001', sequence_id: 90001, external_id: proposal.id, external_source: 'huhhb-upstream' };
            return jsonResponse({ id: item.id, sequence_id: item.sequence_id }, 201);
          }
          assert.equal(init.method ?? 'GET', 'GET');
          assert.equal(parsed.pathname, '/api/v1/workspaces/fixture-workspace/projects/fixture-project/work-items/');
          assert.equal(init.redirect, 'error');
          assert.equal(parsed.searchParams.get('external_id'), proposal.id);
          assert.equal(parsed.searchParams.get('external_source'), 'huhhb-upstream');
          assert.equal(parsed.searchParams.get('fields'), 'id,sequence_id,external_id,external_source,project');
          assert.equal(parsed.searchParams.get('per_page'), '100');
          if (parsed.searchParams.has('cursor')) return jsonResponse({ results: item ? [item] : [], next_page_results: false });
          return jsonResponse({ results: [], next_page_results: true, next_cursor: 'work-items:page-2' });
        }
        if (parsed.pathname.endsWith('/labels/')) {
          labelPageCalls++;
          if (!parsed.searchParams.has('cursor')) return jsonResponse({ results: [{ id: 'type-id', name: 'enhancement' }], next_page_results: true, next_cursor: 'labels:page-2' });
          return jsonResponse({ results: [{ id: 'skills-id', name: 'skills' }], next_page_results: false });
        }
        throw new Error('unexpected mocked Plane request');
      });
      try {
      await assert.rejects(() => module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch')), /operation failed/);
      const calls = transport.calls;
      const itemWrite = calls.find(call => new URL(call.url).pathname.endsWith('/work-items/') && call.init.method === 'POST');
      assert.ok(itemWrite);
      assert.equal(itemWrite.init.redirect, 'error');
      assert.equal(new URL(itemWrite.url).search, '');
      const itemBody = JSON.parse(String(itemWrite.init.body));
      assert.equal(itemBody.external_id, proposal.id);
      assert.equal(itemBody.external_source, 'huhhb-upstream');
      assert.match(itemBody.description_html, /demo/);
      assert.deepEqual(itemBody.labels, ['type-id', 'skills-id']);
      assert.equal(labelPageCalls, 2);
      assert.ok(calls.some(call => new URL(call.url).pathname.endsWith('/projects/fixture-project/') && call.init.method === undefined));
      assert.ok(calls.filter(call => call.url.includes('/work-items/')).some(call => new URL(call.url).searchParams.get('cursor') === 'work-items:page-2'));
      assert.ok(calls.filter(call => call.url.includes('/labels/')).some(call => new URL(call.url).searchParams.get('cursor') === 'labels:page-2'));
      const branchA = baseBranchName(proposal);
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branchA}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');
      const branchACommit = execFileSync(realGit, ['--git-dir', hubOrigin, 'rev-parse', `refs/heads/${branchA}`], { env: fixtureEnv, encoding: 'utf8' }).trim();
      const secondFailedAttemptCalls = calls.length;
      await assert.rejects(() => module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch')), /operation failed/);
      const secondFailureRequests = calls.slice(secondFailedAttemptCalls);
      assert.equal(secondFailureRequests.filter(call => call.url.endsWith('/work-items/') && call.init.method === 'POST').length, 0);
      assert.equal(secondFailureRequests.filter(call => call.url.endsWith('/pulls') && call.init.method === 'POST').length, 1);
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'rev-parse', `refs/heads/${branchA}`], { env: fixtureEnv, encoding: 'utf8' }).trim(), branchACommit);
      writeFileSync(join(publisherHub, 'docs-base-advance.txt'), 'unrelated trusted base change\n');
      git(publisherHub, 'add', 'docs-base-advance.txt');
      git(publisherHub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'advance trusted main after failed pull request fixture');
      execFileSync(realGit, ['-C', hubOrigin, 'fetch', '-q', publisherHub, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
      const nextBase = git(publisherHub, 'rev-parse', 'HEAD');
      const prepareHub = join(f.base, 'prepare-next-base');
      execFileSync(realGit, ['clone', '-q', hubOrigin, prepareHub], { env: fixtureEnv });
      const outputNext = join(f.base, 'proposal-next-base');
      const preparedNext = cli({ ...f, hub: prepareHub }, 'prepare', [outputNext], { HUB_UPDATES_ENABLED: 'true' });
      assert.equal(preparedNext.status, 0, preparedNext.stderr);
      const proposalNext = JSON.parse(readFileSync(join(outputNext, 'proposal.json'), 'utf8'));
      assert.equal(proposalNext.id, proposal.id);
      assert.equal(proposalNext.base, nextBase);
      process.env.GITHUB_SHA = nextBase;
      process.env.EXPECTED_PATCH_SHA256 = proposalNext.patchSha256;
      const retryCallsStart = calls.length;
      const opened = await module.publish(join(outputNext, 'proposal.json'), join(outputNext, 'proposal.patch'));
      assert.deepEqual(opened, { status: 'review-opened' });
      const retryCalls = calls.slice(retryCallsStart);
      assert.equal(retryCalls.filter(call => call.url.endsWith('/work-items/') && call.init.method === 'POST').length, 0);
      assert.equal(retryCalls.filter(call => call.url.endsWith('/labels/')).length, 0);
      const prWrite = retryCalls.find(call => call.url.endsWith('/pulls') && call.init.method === 'POST');
      assert.ok(prWrite);
      const prBody = JSON.parse(String(prWrite.init.body));
      assert.match(prBody.title, /\[HUHHB-90001\]$/);
      assert.equal(prBody.base, 'main');
      assert.ok(prBody.body.length <= 16_000);
      assert.match(prBody.body, /MIT/);
      assert.match(prBody.body, new RegExp(`<code>${f.pinned}</code> &rarr; <code>${proposalNext.revisions.demo}</code>`));
      assert.match(prBody.body, /licenses\/NOTICE/);
      assert.match(prBody.body, /licenses\/selected\/NOTICE\.md/);
      assert.match(prBody.body, /Status codes: A = added, M = modified, D = deleted, T = type change/);
      assert.match(prBody.body, /Additional changed files omitted: \d+/);
      assert.match(prBody.body, /<h3>License identifiers<\/h3>/);
      assert.match(prBody.body, /<h4>License and notice files<\/h4>/);
      assert.match(prBody.body, /<h3>Automation and modes<\/h3>/);
      assert.match(prBody.body, /<h3>Stop commands and timeouts<\/h3>/);
      assert.match(prBody.body, /100755 &rarr; 100644/);
      assert.match(prBody.body, /timeout=17/);
      assert.match(prBody.body, /Before: <code>&#91;embedded Stop hook: timeout=10; command=echo previous safe command&#93;<\/code>/);
      const automationSection = prBody.body.split('<h3>Automation and modes</h3>')[1]?.split('<h3>Stop commands and timeouts</h3>')[0] ?? '';
      assert.doesNotMatch(automationSection, /NOTICE/);
      assert.match(prBody.body, /&amp;#64;|&#64;here/);
      assert.doesNotMatch(prBody.body, /@/);
      assert.doesNotMatch(prBody.body, /@|<script>|\[link\]\(/);
      assert.match(prBody.body, /&lt;script&gt;/);
      assert.match(prBody.body, /&#96;tick&#96;/);
      assert.match(prBody.body, /\\u\{200b\}/);
      assert.match(prBody.body, /\\u\{202e\}/);
      assert.equal(git(publisherHub, 'status', '--porcelain'), '');
      const branch = baseBranchName(proposalNext);
      assert.notEqual(branch, branchA);
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branchA}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branch}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');

      const existingStart = calls.length;
      const retry = await module.publish(join(outputNext, 'proposal.json'), join(outputNext, 'proposal.patch'));
      assert.deepEqual(retry, { status: 'existing-review' });
      const existingCalls = calls.slice(existingStart);
      assert.equal(existingCalls.length, 1);
      assert.match(JSON.stringify(existingCalls[0]), /pulls\?/);
      assert.equal(JSON.parse(String(prWrite.init.body)).body, prBody.body);

      writeFileSync(join(publisherHub, 'docs-base-advance-again.txt'), 'second unrelated trusted base change\n');
      git(publisherHub, 'add', 'docs-base-advance-again.txt');
      git(publisherHub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'advance trusted main again for earlier review fixture');
      execFileSync(realGit, ['-C', hubOrigin, 'fetch', '-q', publisherHub, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
      const laterBase = git(publisherHub, 'rev-parse', 'HEAD');
      const laterProposalPath = join(f.base, 'proposal-later-base.json');
      writeFileSync(laterProposalPath, JSON.stringify({ ...proposalNext, base: laterBase }));
      process.env.GITHUB_SHA = laterBase;
      const crossBaseStart = calls.length;
      const reusedEarlierReview = await module.publish(laterProposalPath, join(outputNext, 'proposal.patch'));
      assert.deepEqual(reusedEarlierReview, { status: 'existing-review' });
      const crossBaseCalls = calls.slice(crossBaseStart);
      assert.equal(crossBaseCalls.length, 1);
      assert.match(JSON.stringify(crossBaseCalls[0]), /pulls\?/);
      assert.equal(openBranch, branch);
      assert.equal(execFileSync(realGit, ['--git-dir', hubOrigin, 'show', `refs/heads/${branch}:packages/demo/skills/demo/new-support.txt`], { env: fixtureEnv, encoding: 'utf8' }), 'new support data\n');
      const authAudit = readFileSync(f.envAudit, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
      assert.ok(authAudit.some((row: any) => row.gitAuthorization && row.scopedGitAuthorization));
      } finally { transport.restore(); }
    } finally { for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous); }
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('a source advance after HEAD resolution cannot change the staged revision', () => {
  const f = fixture('race', { race: true });
  try {
    advance(f, 'skills/demo/support.txt', 'support version two\n');
    const snapshotRevision = git(f.work, 'rev-parse', 'HEAD');
    advance(f, 'skills/demo/support.txt', 'support version three\n', false);
    const output = join(f.base, 'output');
    writeFileSync(f.gitLog, '');
    const result = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(result.status, 0, result.stderr);
    const proposal = JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8'));
    assert.equal(proposal.revisions.demo, snapshotRevision);
    assert.equal(git(f.bare, 'rev-parse', 'refs/heads/main'), git(f.work, 'rev-parse', 'HEAD'));
    assert.equal(readFileSync(join(f.packageDir, 'manifest'), 'utf8').includes(snapshotRevision), true);
    assert.equal(readFileSync(join(f.packageDir, 'manifest'), 'utf8').includes(git(f.work, 'rev-parse', 'HEAD')), false);
    const gitLog = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.equal(gitLog.filter(line => line === 'head').length, 1);
    assert.equal(gitLog.filter(line => line === `fetch:${snapshotRevision}`).length, 1);
    assert.equal(gitLog.some(line => line.startsWith('fetch:+refs/heads/main:')), false);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('malformed source rows and partial check failures fail closed', () => {
  const malformed = fixture('malformed');
  try {
    const manifest = join(malformed.packageDir, 'manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace(malformed.pinned, 'invalid-pin'));
    commitHub(malformed, 'fixture malformed source pin');
    const bad = cli(malformed, 'prepare', [join(malformed.base, 'out')], { HUB_UPDATES_ENABLED: 'true' });
    assert.notEqual(bad.status, 0); assert.match(bad.stderr, /source manifest is invalid/);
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
    const audit = readFileSync(f.envAudit, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    assert.ok(audit.every((row: any) => Object.values(row).every(value => value === false)));
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('missing publisher credentials fail before any service transport is invoked', async () => {
  const f = fixture('missing-credentials');
  try {
    const module = await import(`../scripts/hub/propose-updates.ts?${Date.now()}`);
    const proposalPath = join(f.base, 'proposal.json');
    writeFileSync(proposalPath, JSON.stringify({ status: 'prepared' }));
    const transport = mockFetch(async () => { throw new Error('fetch must not run'); });
    const priorPlaneToken = process.env.PLANE_API_TOKEN;
    delete process.env.PLANE_API_TOKEN;
    try {
      await assert.rejects(() => module.publish(proposalPath, join(f.base, 'patch')), /operation failed/);
      assert.equal(transport.calls.length, 0);
    } finally {
      transport.restore();
      if (priorPlaneToken === undefined) delete process.env.PLANE_API_TOKEN;
      else process.env.PLANE_API_TOKEN = priorPlaneToken;
    }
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
    const transport = mockFetch(async () => { throw new Error('fetch must not run'); });
    try { await assert.rejects(() => module.publish(proposalPath, patchPath), /proposal scope is invalid/); }
    finally { for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key]; Object.assign(process.env, prior); }
    assert.equal(transport.calls.length, 0);
    transport.restore();
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('publisher rejects unapproved fetch and push destinations before passing a token or calling services', async () => {
  for (const key of ['FIXTURE_FETCH_ORIGIN', 'FIXTURE_PUSH_ORIGIN', 'FIXTURE_PUSH_EXTRA_URL']) {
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
      const approved = 'https://github.com/uhstray-io/huhhb';
      writeFileSync(join(f.base, 'origin-override'), JSON.stringify(key === 'FIXTURE_FETCH_ORIGIN'
        ? { fetch: 'https://attacker.example/repository' }
        : key === 'FIXTURE_PUSH_EXTRA_URL'
          ? { push: [approved, 'https://attacker.example/repository'] }
          : { push: 'https://attacker.example/repository' }));
      try {
        const module = await import(`../scripts/hub/propose-updates.ts?origin=${key}-${Date.now()}`);
        const transport = mockFetch(async () => { throw new Error('fetch must not run'); });
        try {
          await assert.rejects(() => module.publish(join(output, 'proposal.json'), join(output, 'proposal.patch')), /operation failed/);
          assert.equal(transport.calls.length, 0);
        } finally { transport.restore(); }
        const audit = readFileSync(f.envAudit, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
        assert.ok(audit.every((row: any) => Object.values(row).every(value => value === false)));
      } finally { for (const envKey of Object.keys(process.env)) if (!(envKey in previous)) delete process.env[envKey]; Object.assign(process.env, previous); }
    } finally { rmSync(f.base, { recursive: true, force: true }); }
  }
});

test('publisher reuses an edited review on the original proposal branch after the base advances', async () => {
  const f = fixture('legacy-review');
  const publisherHub = join(f.base, 'publisher-hub');
  const hubOrigin = join(f.base, 'hub-origin.git');
  try {
    advance(f, 'skills/demo/support.txt', 'support version two\n');
    cpSync(f.hub, publisherHub, { recursive: true });
    execFileSync(realGit, ['clone', '-q', '--bare', f.hub, hubOrigin], { env: fixtureEnv });
    git(publisherHub, 'remote', 'add', 'origin', hubOrigin);
    const output = join(f.base, 'proposal');
    const prepared = cli(f, 'prepare', [output], { HUB_UPDATES_ENABLED: 'true' });
    assert.equal(prepared.status, 0, prepared.stderr);
    const proposal = JSON.parse(readFileSync(join(output, 'proposal.json'), 'utf8'));
    const patchPath = join(output, 'proposal.patch');
    const index = join(f.base, 'proposal.index');
    const indexEnv = { ...fixtureEnv, GIT_INDEX_FILE: index };
    execFileSync(realGit, ['read-tree', proposal.base], { cwd: publisherHub, env: indexEnv });
    execFileSync(realGit, ['apply', '--cached', '--binary', patchPath], { cwd: publisherHub, env: indexEnv });
    const tree = execFileSync(realGit, ['write-tree'], { cwd: publisherHub, env: indexEnv, encoding: 'utf8' }).trim();
    const branch = `automation/upstream-${proposal.id.slice(0, 20)}`;
    const commit = execFileSync(realGit, ['-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit-tree', tree, '-p', proposal.base, '-m', 'fixture legacy proposal'], { cwd: publisherHub, env: fixtureEnv, encoding: 'utf8' }).trim();
    execFileSync(realGit, ['-C', hubOrigin, 'fetch', '-q', publisherHub, `${commit}:refs/heads/${branch}`], { env: fixtureEnv });
    writeFileSync(join(publisherHub, 'base-advance.txt'), 'unrelated trusted main change\n');
    git(publisherHub, 'add', 'base-advance.txt');
    git(publisherHub, '-c', 'user.name=Fixture Author', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'advance trusted main');
    execFileSync(realGit, ['-C', hubOrigin, 'fetch', '-q', publisherHub, '+refs/heads/main:refs/heads/main'], { env: fixtureEnv });
    const base = git(publisherHub, 'rev-parse', 'HEAD');
    const nextProposalPath = join(f.base, 'proposal-next-base.json');
    writeFileSync(nextProposalPath, JSON.stringify({ ...proposal, base }));
    const prior = { ...process.env };
    Object.assign(process.env, {
      HUB_ROOT: publisherHub, GITHUB_TOKEN: 'fixture-github-token', PLANE_API_TOKEN: 'fixture-plane-token',
      PLANE_API_URL: 'https://plane.example.invalid', PLANE_API_ALLOWED_ORIGIN: 'https://plane.example.invalid',
      PLANE_WORKSPACE_SLUG: 'fixture-workspace', PLANE_PROJECT_ID: 'fixture-project', PLANE_PROJECT_KEY: 'HUHHB',
      EXPECTED_PATCH_SHA256: proposal.patchSha256, GITHUB_REPOSITORY: 'uhstray-io/huhhb', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: base,
      PATH: `${f.shim}:${process.env.PATH}`,
    });
    const module = await import(`../scripts/hub/propose-updates.ts?legacy=${Date.now()}`);
    const transport = mockFetch(async (url, init) => {
      const parsed = new URL(url);
      assert.equal(parsed.origin, 'https://api.github.com');
      assert.equal(parsed.pathname, '/repos/uhstray-io/huhhb/pulls');
      assert.equal(parsed.searchParams.get('state'), 'all');
      assert.equal(parsed.searchParams.get('base'), 'main');
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fixture-github-token');
      return jsonResponse([{ state: 'open', title: 'A fully edited reviewer title.', head: { ref: branch, repo: { full_name: 'uhstray-io/huhhb' } }, base: { ref: 'main', repo: { full_name: 'uhstray-io/huhhb' } }, body: 'A fully replaced reviewer body without the proposal marker.' }]);
    });
    try {
      const result = await module.publish(nextProposalPath, patchPath);
      assert.deepEqual(result, { status: 'existing-review' });
      assert.equal(transport.calls.length, 1);
    } finally {
      transport.restore();
      for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key];
      Object.assign(process.env, prior);
    }
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('workflow triggers are inert and protected by exact repository and main-ref guards', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/upstream-skills.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /# schedule:/);
  assert.equal((workflow.match(/false && github\.repository == 'uhstray-io\/huhhb' && github\.ref == 'refs\/heads\/main'/g) ?? []).length, 3);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /self-hosted, upstream-private-read/);
});
