import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, copyFileSync, readFileSync, existsSync, symlinkSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/hub/upstream.ts', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'hub-upstream-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const fixtureGitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: 'file',
};
const gitCall = (...args: string[]) => execFileSync('git', args, {
  env: fixtureGitEnv,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();
const runGit = (cwd: string, ...args: string[]) => gitCall('-C', cwd, ...args);
function fixture(name='demo', sourceDirectory=`skills/${name}`, includeNestedLicense=false, helperKind='script', helperExecutable=true) {
  const base=join(temp,name); const work=join(base,'work'); const bare=join(base,'source.git');
  mkdirSync(work,{recursive:true}); runGit(temp,'init','-q',work); runGit(work,'config','user.name','Fixture Author'); runGit(work,'config','user.email','fixture@example.invalid');
  const upstream = join(work, sourceDirectory);
  mkdirSync(upstream,{recursive:true});
  writeFileSync(join(upstream,'SKILL.md'),`---\nname: ${name}\ndescription: Use when checking fixtures.\n---\nBody.\n`);
  writeFileSync(join(upstream,'helper.sh'),'#!/bin/sh\necho safe\n'); chmodSync(join(upstream,'helper.sh'),helperExecutable ? 0o755 : 0o644);
  writeFileSync(join(work,'LICENSE'),'MIT License\nFixture copyright.\n');
  writeFileSync(join(work,'ThirdPartyNoticeText.txt'),'Fixture notice.\n');
  if (includeNestedLicense) {
    mkdirSync(join(upstream, 'licenses'), { recursive: true });
    writeFileSync(join(upstream, 'licenses', 'LICENSE'), readFileSync(join(work, 'LICENSE')));
  }
  runGit(work,'add','.'); runGit(work,'commit','-qm','initial'); runGit(work,'branch','-M','main');
  gitCall('clone','-q','--bare',work,bare);
  const hub=join(base,'hub'); mkdirSync(join(hub,'packages'),{recursive:true});
  const shim=join(base,'shim'); mkdirSync(shim);
  mkdirSync(join(hub,'scripts','hub'),{recursive:true});
  writeFileSync(join(hub,'catalog.txt'),'fixture-catalog\n');
  writeFileSync(join(hub,'scripts','hub','catalog.sh'),"#!/bin/sh\nprintf 'fixture-catalog\\n'\n");
  const pinned=runGit(work,'rev-parse','HEAD'); const pkg=join(hub,'packages',name); mkdirSync(join(pkg,'skills',name),{recursive:true}); mkdirSync(join(pkg,'licenses'),{recursive:true});
  copyFileSync(join(upstream,'SKILL.md'),join(pkg,'skills',name,'SKILL.md')); copyFileSync(join(upstream,'helper.sh'),join(pkg,'skills',name,'helper.sh'));
  if (!helperExecutable) chmodSync(join(pkg,'skills',name,'helper.sh'), 0o644);
  copyFileSync(join(work,'LICENSE'),join(pkg,'licenses','LICENSE')); copyFileSync(join(work,'ThirdPartyNoticeText.txt'),join(pkg,'licenses','ThirdPartyNoticeText.txt'));
  const github=`https://github.com/fixture/${name}`;
  writeFileSync(join(pkg,'manifest'),[
    `package|${name}|0.1.0|-|Fixture skill`,
    `source|${name}|third-party|${github}|${sourceDirectory === '.' ? '.' : `${sourceDirectory}/`}|${pinned}|Fixture Author|MIT|[daily] offline test fixture`,
    `skill|${name}|skills/${name}/SKILL.md|Use when checking fixtures.`,
    `${helperKind}|${name}|skills/${name}/helper.sh|${helperExecutable && helperKind === 'script' ? '[executable] ' : ''}Fixture helper`,
    `asset|${name}|licenses/LICENSE|MIT license`,
    `asset|${name}|licenses/ThirdPartyNoticeText.txt|Third party notice`,
  ].join('\n')+'\n');
  if (includeNestedLicense) {
    const nested = join(pkg, 'skills', name, 'licenses', 'LICENSE');
    mkdirSync(join(pkg, 'skills', name, 'licenses'), { recursive: true });
    copyFileSync(join(upstream, 'licenses', 'LICENSE'), nested);
    writeFileSync(join(pkg, 'manifest'), readFileSync(join(pkg, 'manifest'), 'utf8') + `asset|${name}|skills/${name}/licenses/LICENSE|Upstream nested license\n`);
  }
  const selection=join(base,'selection.json');
  const row={skill:name,repository:github,directory:sourceDirectory === '.' ? '.' : `${sourceDirectory}/`,branch:'main',private:false,author:'Fixture Author',license:'MIT',attributionVerified:true};
  writeFileSync(selection,JSON.stringify([row]));
  const realGit=execFileSync('which',['git'],{encoding:'utf8'}).trim();
  writeFileSync(join(shim,'git'),`#!/usr/bin/env node\nconst {execFileSync}=require('node:child_process');\nconst {appendFileSync,existsSync,unlinkSync}=require('node:fs');\nconst args=process.argv.slice(2).map(a=>a===${JSON.stringify(github)}?${JSON.stringify(`file://${bare}`)}:a);\nconst real=${JSON.stringify(realGit)};const bare=${JSON.stringify(bare)};const work=${JSON.stringify(work)};const move=${JSON.stringify(join(base,'advance-on-exact-fetch'))};\nif(args.includes('ls-remote')&&args.includes('HEAD')&&process.env.FIXTURE_GIT_LOG)appendFileSync(process.env.FIXTURE_GIT_LOG,'head\\n');\nif(args.includes('fetch')&&process.env.FIXTURE_GIT_LOG){const target=args.at(-1);appendFileSync(process.env.FIXTURE_GIT_LOG,/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(target)?'oid:'+target+'\\n':'ref:'+target+'\\n');}\nif(args.includes('fetch')&&/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(args.at(-1))&&existsSync(move)){unlinkSync(move);execFileSync(real,['-C',bare,'fetch','-q',work,'+refs/heads/main:refs/heads/main']);}\nif(args.some(a=>/^https?:/.test(a)))process.exit(1);\nexecFileSync(real,args,{stdio:'inherit'});\n`);
  chmodSync(join(shim,'git'),0o755);
  return {base,work,bare,hub,packageDir:pkg,selection,row,shim,pinned,gitLog:join(base,'git.log')};
}
function cli(f:any, command='check', selection=f.selection, explicitNames?:string[]) {
  const args=['--experimental-strip-types',script,command,'--selection',selection];
  if (command === 'stage' || command === 'propose') {
    const names = explicitNames ?? JSON.parse(readFileSync(selection, 'utf8'))
      .filter((x: any) => !x.private)
      .map((x: any) => x.skill);
    args.push('--', ...names);
  }
  return execFileSync(process.execPath,args,{cwd:f.hub,env:{...process.env,HUB_ROOT:f.hub,FIXTURE_GIT_LOG:f.gitLog,PATH:`${f.shim}:${process.env.PATH}`},encoding:'utf8',stdio:['ignore','pipe','pipe']});
}
function result(f:any,command='check',selection=f.selection) { return JSON.parse(cli(f,command,selection)); }

test('offline compare resolves a repository once, includes notice and ignores unrelated commits', () => {
  const f=fixture();
  try {
    assert.equal(result(f).findings[0].status,'unchanged');
    writeFileSync(join(f.work,'unrelated.txt'),'irrelevant'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','unrelated');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(f).findings[0].status,'unchanged');
    writeFileSync(join(f.work,'ThirdPartyNoticeText.txt'),'Changed notice.\n'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','notice change');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    assert.ok(result(f).findings[0].changes.includes('licenses/ThirdPartyNoticeText.txt'));
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('proposal snapshots one default HEAD and stages only the changed subset from that immutable revision', () => {
  const f = fixture('demo');
  try {
    const secondDir = join(f.work, 'skills/second');
    mkdirSync(secondDir, { recursive: true });
    writeFileSync(join(secondDir, 'SKILL.md'), '---\nname: second\ndescription: Use when checking fixtures.\n---\nSecond skill.\n');
    writeFileSync(join(secondDir, 'helper.sh'), '#!/bin/sh\necho safe second\n');
    chmodSync(join(secondDir, 'helper.sh'), 0o755);
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'add second selected skill');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const secondPin = runGit(f.work, 'rev-parse', 'HEAD');
    const secondPackage = join(f.hub, 'packages/second');
    mkdirSync(join(secondPackage, 'skills/second'), { recursive: true });
    mkdirSync(join(secondPackage, 'licenses'), { recursive: true });
    copyFileSync(join(secondDir, 'SKILL.md'), join(secondPackage, 'skills/second/SKILL.md'));
    copyFileSync(join(secondDir, 'helper.sh'), join(secondPackage, 'skills/second/helper.sh'));
    copyFileSync(join(f.work, 'LICENSE'), join(secondPackage, 'licenses/LICENSE'));
    copyFileSync(join(f.work, 'ThirdPartyNoticeText.txt'), join(secondPackage, 'licenses/ThirdPartyNoticeText.txt'));
    writeFileSync(join(secondPackage, 'manifest'), [
      'package|second|0.1.0|-|Second fixture skill',
      `source|second|third-party|${f.row.repository}|skills/second/|${secondPin}|Fixture Author|MIT|[daily] offline test fixture`,
      'skill|second|skills/second/SKILL.md|Use when checking fixtures.',
      'script|second|skills/second/helper.sh|[executable] Fixture helper',
      'asset|second|licenses/LICENSE|MIT license',
      'asset|second|licenses/ThirdPartyNoticeText.txt|Third party notice',
    ].join('\n') + '\n');
    writeFileSync(join(f.hub, 'catalog.txt'), execFileSync('bash', [join(f.hub, 'scripts/hub/catalog.sh')], { cwd: f.hub, encoding: 'utf8' }));
    const secondRow = { ...f.row, skill: 'second', directory: 'skills/second/' };
    const selection = join(f.base, 'two-skills.json');
    writeFileSync(selection, JSON.stringify([f.row, secondRow]));

    const demoManifestBeforeNoop = readFileSync(join(f.packageDir, 'manifest'));
    const secondManifestBeforeNoop = readFileSync(join(secondPackage, 'manifest'));
    const catalogBeforeNoop = readFileSync(join(f.hub, 'catalog.txt'));
    writeFileSync(f.gitLog, '');
    const noop = JSON.parse(cli(f, 'propose', selection, ['demo', 'second']));
    assert.equal(noop.ok, true);
    assert.deepEqual(noop.staged, []);
    assert.deepEqual(noop.findings.map((item: any) => item.status), ['unchanged', 'unchanged']);
    let records = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.equal(records.filter(line => line === 'head').length, 1);
    assert.equal(records.filter(line => line === `oid:${secondPin}`).length, 1);
    assert.equal(records.some(line => line.startsWith('ref:+refs/heads/main:')), false);
    assert.deepEqual(readFileSync(join(f.packageDir, 'manifest')), demoManifestBeforeNoop);
    assert.deepEqual(readFileSync(join(secondPackage, 'manifest')), secondManifestBeforeNoop);
    assert.deepEqual(readFileSync(join(f.hub, 'catalog.txt')), catalogBeforeNoop);

    writeFileSync(join(secondDir, 'helper.sh'), '#!/bin/sh\necho second updated\n');
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'change only second skill');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const snapshotRevision = runGit(f.work, 'rev-parse', 'HEAD');
    writeFileSync(join(f.work, 'skills/demo/helper.sh'), `#!/bin/sh\ntouch ${join(f.base, 'snapshot-sentinel')}\n`);
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'advance demo after HEAD resolution');
    writeFileSync(join(f.base, 'advance-on-exact-fetch'), 'move bare main after HEAD lookup');
    writeFileSync(f.gitLog, '');

    const proposed = JSON.parse(cli(f, 'propose', selection, ['demo', 'second']));
    assert.equal(proposed.ok, true);
    assert.deepEqual(proposed.staged, ['second']);
    assert.deepEqual(proposed.findings.map((item: any) => [item.skill, item.status, item.commit]), [
      ['demo', 'unchanged', snapshotRevision],
      ['second', 'changed', snapshotRevision],
    ]);
    records = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.equal(records.filter(line => line === 'head').length, 1);
    assert.equal(records.filter(line => line === `oid:${snapshotRevision}`).length, 1);
    assert.equal(records.some(line => line.startsWith('ref:+refs/heads/main:')), false);
    assert.equal(runGit(f.bare, 'rev-parse', 'refs/heads/main'), runGit(f.work, 'rev-parse', 'HEAD'));
    const secondManifest = readFileSync(join(secondPackage, 'manifest'), 'utf8');
    assert.match(secondManifest, new RegExp(`^source\\|second\\|third-party\\|.*\\|${snapshotRevision}\\|`, 'm'));
    assert.equal(readFileSync(join(secondPackage, 'skills/second/helper.sh'), 'utf8'), '#!/bin/sh\necho second updated\n');
    assert.doesNotMatch(readFileSync(join(f.packageDir, 'manifest'), 'utf8'), new RegExp(`\\|${runGit(f.work, 'rev-parse', 'HEAD')}\\|`));
    assert.equal(existsSync(join(f.base, 'snapshot-sentinel')), false);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('proposal refuses a non-main symbolic default branch before fetching source content', () => {
  const f = fixture('demo');
  try {
    runGit(f.work, 'branch', 'release');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, 'refs/heads/release:refs/heads/release');
    gitCall('-C', f.bare, 'symbolic-ref', 'HEAD', 'refs/heads/release');
    writeFileSync(f.gitLog, '');
    const output = JSON.parse(cli(f, 'propose', f.selection, ['demo']));
    assert.equal(output.ok, false);
    assert.equal(output.findings[0].status, 'default-branch-moved');
    assert.deepEqual(output.staged, []);
    const records = readFileSync(f.gitLog, 'utf8').trim().split('\n').filter(Boolean);
    assert.deepEqual(records, ['head']);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('proposal requires an explicit daily public opt-in before resolving any repository', () => {
  const f = fixture('demo');
  try {
    const manifest = join(f.packageDir, 'manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[daily] offline test fixture', '[manual] reviewed only'));
    writeFileSync(f.gitLog, '');
    assert.throws(() => cli(f, 'propose', f.selection, ['demo']));
    assert.equal(readFileSync(f.gitLog, 'utf8'), '');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[manual] reviewed only', '[daily] offline test fixture'));
    assert.throws(() => cli(f, 'propose', f.selection, []));
    assert.equal(readFileSync(f.gitLog, 'utf8'), '');
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('proposal staging preserves the opted-in retrieval field verbatim', () => {
  const f = fixture('retrieval-spacing');
  try {
    const sourceRetrieval = '[daily]   retain the exact spacing';
    const manifest = join(f.packageDir, 'manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[daily] offline test fixture', sourceRetrieval));
    writeFileSync(join(f.work, 'skills/retrieval-spacing/support.txt'), 'changed public support file\n');
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'fixture opted-in update');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const result = JSON.parse(cli(f, 'propose'));
    assert.equal(result.ok, true);
    assert.deepEqual(result.staged, ['retrieval-spacing']);
    const stagedSource = readFileSync(manifest, 'utf8').split(/\r?\n/).find(line => line.startsWith('source|'))!;
    assert.equal(stagedSource.split('|')[8], sourceRetrieval);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('complete subtree comparison detects helper bytes, executable mode, additions and removals', () => {
  const f=fixture();
  try {
    const before=result(f).findings[0];
    assert.equal(before.status,'unchanged');
    assert.equal(before.files,2);
    chmodSync(join(f.work,'skills/demo/helper.sh'),0o644);
    runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','mode change');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    assert.ok(result(f).findings[0].changes.includes('skills/demo/helper.sh'));
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'#!/bin/sh\necho changed\n');
    writeFileSync(join(f.work,'skills/demo/new.txt'),'new');
    runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','payload changes');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const finding=result(f).findings[0];
    assert.equal(finding.status,'changed');
    assert.ok(finding.changes.includes('skills/demo/helper.sh'));
    assert.ok(finding.changes.includes('skills/demo/new.txt'));
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('unavailable, duplicate, unsafe paths, symlinks and private exports fail closed without content', () => {
  const f=fixture();
  try {
    const missing={...f.row,repository:'https://github.com/fixture/missing',skill:'missing'};
    const bad=join(f.base,'bad.json'); writeFileSync(bad,JSON.stringify([missing]));
    assert.equal(result(f,'check',bad).findings[0].status,'unavailable');
    const duplicate=join(f.base,'duplicate.json'); writeFileSync(duplicate,JSON.stringify([f.row,f.row]));
    assert.throws(()=>cli(f,'check',duplicate));
    const unsafe=join(f.base,'unsafe.json'); writeFileSync(unsafe,JSON.stringify([{...f.row,directory:'../private'}]));
    assert.throws(()=>cli(f,'check',unsafe));
    const missingPrivate=join(f.base,'missing-private.json'); const {private:_private,...noPrivate}=f.row; writeFileSync(missingPrivate,JSON.stringify([noPrivate]));
    assert.throws(()=>cli(f,'check',missingPrivate));
    const normalized=join(f.base,'normalized.json'); writeFileSync(normalized,JSON.stringify([{...f.row,repository:`${f.row.repository}.git/`} ]));
    assert.equal(result(f,'check',normalized).findings[0].status,'unchanged');
    const sourceManifest = join(f.hub, 'packages/demo/manifest');
    writeFileSync(sourceManifest, readFileSync(sourceManifest, 'utf8').replace(f.row.repository, `${f.row.repository}.git/`));
    assert.equal(result(f).findings[0].status,'unchanged');
    const nonMain=join(f.base,'non-main.json'); writeFileSync(nonMain,JSON.stringify([{...f.row,branch:'release'}]));
    writeFileSync(f.gitLog, '');
    assert.throws(()=>cli(f,'stage',nonMain));
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    const moved=join(f.base,'moved.json'); writeFileSync(moved,JSON.stringify([{...f.row,directory:'skills/other/'}]));
    writeFileSync(f.gitLog,'');
    assert.equal(result(f,'check',moved).findings[0].status,'source-moved');
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    assert.throws(()=>cli(f,'stage',moved,['demo']));
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    assert.throws(()=>cli(f,'propose',moved,['demo']));
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    const changedOwner=join(f.base,'changed-owner.json'); writeFileSync(changedOwner,JSON.stringify([{...f.row,repository:'https://github.com/Fixture/demo'}]));
    assert.equal(result(f,'check',changedOwner).findings[0].status,'source-moved');
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    const mixed=join(f.base,'mixed.json');
    writeFileSync(mixed,JSON.stringify([f.row,{...f.row,skill:'private-probe',private:true,localBare:f.bare,baselineRevision:f.pinned}]));
    assert.throws(()=>cli(f,'check',mixed));
    assert.equal(existsSync(f.gitLog) ? readFileSync(f.gitLog,'utf8') : '', '');
    const privateRow={...f.row,skill:'private-probe',private:true};
    const privateInput=join(f.base,'private.json'); writeFileSync(privateInput,JSON.stringify([privateRow]));
    const privateOutput=cli(f,'check',privateInput); assert.match(privateOutput,/private-detected/); assert.doesNotMatch(privateOutput,/Fixture notice|Fixture Author|[0-9a-f]{40}/);
    const localPrivateInput=join(f.base,'private-local.json'); writeFileSync(localPrivateInput,JSON.stringify([{...privateRow,localBare:f.bare,baselineRevision:f.pinned}]));
    rmSync(join(f.hub,'packages/demo'),{recursive:true,force:true});
    assert.equal(result(f,'check',localPrivateInput).findings[0].status,'private-unchanged');
    assert.throws(()=>cli(f,'stage',localPrivateInput,[privateRow.skill]));
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'secret-private-change'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','private change');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const redacted=cli(f,'check',localPrivateInput); assert.match(redacted,/private-changed/); assert.doesNotMatch(redacted,/secret-private-change|Fixture Author|[0-9a-f]{40}/);
    const link=join(f.work,'skills/demo/link'); execFileSync('ln',['-s','SKILL.md',link]); runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','symlink');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(f,'check',localPrivateInput).findings[0].status,'private-unavailable');
  } finally { rmSync(f.base,{recursive:true,force:true}); }

  const privateIdentity=fixture('private-identity');
  try {
    const manifest = join(privateIdentity.hub, 'packages/private-identity/manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[daily] offline test fixture', '[private] offline test fixture'));
    writeFileSync(privateIdentity.gitLog, '');
    const output = cli(privateIdentity, 'check');
    assert.match(output, /private-unavailable/);
    assert.doesNotMatch(output, /private-identity|Fixture Author|Fixture notice/);
    assert.equal(readFileSync(privateIdentity.gitLog, 'utf8'), '');
    assert.throws(()=>cli(privateIdentity,'stage',privateIdentity.selection,['private-identity']));
    assert.equal(readFileSync(privateIdentity.gitLog, 'utf8'), '');
  } finally { rmSync(privateIdentity.base,{recursive:true,force:true}); }
});

test('stage refuses changed license terms and undeclared hook automation', () => {
  const license=fixture('license');
  try {
    writeFileSync(join(license.work,'LICENSE'),'MIT License\nReplacement terms that do not match the pinned license.\n');
    runGit(license.work,'add','.'); runGit(license.work,'commit','-qm','license change');
    gitCall('-C', license.bare, 'fetch', '-q', license.work, '+refs/heads/main:refs/heads/main');
    assert.throws(()=>cli(license,'stage',license.selection));
    assert.equal(readFileSync(join(license.hub,'packages/license/manifest'),'utf8').match(/^package\|license\|0\.1\.0\|/m)?.length,1);
  } finally { rmSync(license.base,{recursive:true,force:true}); }
  const hook=fixture('hooked');
  try {
    writeFileSync(join(hook.work,'skills/hooked/SKILL.md'),'---\nname: hooked\ndescription: Use when checking fixtures.\n"hooks":\n  SessionStart: echo unsafe\n---\nBody.\n');
    runGit(hook.work,'add','.'); runGit(hook.work,'commit','-qm','hook update');
    gitCall('-C', hook.bare, 'fetch', '-q', hook.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(hook).findings[0].status,'unavailable');
    assert.throws(()=>cli(hook,'stage',hook.selection));
  } finally { rmSync(hook.base,{recursive:true,force:true}); }
});

test('folded descriptions and a Hub-supported embedded Stop hook stage with a disclosure', () => {
  const f = fixture('folded-stop');
  try {
    const catalogScript = join(f.hub, 'scripts/hub/catalog.sh');
    const manager = join(f.hub, 'packages/huhhb/bin/hub.sh');
    mkdirSync(join(f.hub, 'packages/huhhb/bin'), { recursive: true });
    copyFileSync(fileURLToPath(new URL('../scripts/hub/catalog.sh', import.meta.url)), catalogScript);
    copyFileSync(fileURLToPath(new URL('../packages/huhhb/bin/hub.sh', import.meta.url)), manager);
    chmodSync(manager, 0o644);
    writeFileSync(join(f.hub, 'packages/huhhb/manifest'), 'package|huhhb|0.1.0|-|Fixture manager\nsource|huhhb|first-party|https://github.com/fixture/huhhb|packages/huhhb|self|Fixture|MIT|Fixture source\nscript|huhhb|bin/hub.sh|Trusted fixture parser\n');
    const skill = join(f.work, 'skills/folded-stop/SKILL.md');
    const content = [
      '---',
      'name: folded-stop',
      'description: >-',
      '  Use when reviewing careful Stop behavior with quoted text,',
      '  percent % and pipe | characters.',
      'hooks:',
      '  Stop:',
      '    - hooks:',
      '        - type: command',
      "          command: 'echo \"literal [embedded Stop hook: inner] % and |, plus doubled ''quote''\"'",
      '          timeout: 17',
      '---',
      'Body.',
    ].join('\n') + `\n${'a'.repeat(1_000_000)}\n`;
    writeFileSync(skill, content);
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'add Stop hook');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    writeFileSync(join(f.hub, 'catalog.txt'), execFileSync('bash', [catalogScript], { cwd: f.hub }));

    const checked = result(f).findings[0];
    assert.equal(checked.status, 'changed');
    assert.ok(checked.changes.includes('skills/folded-stop/SKILL.md'));
    assert.deepEqual(checked.disclosureChange, {
      before: null,
      after: `[embedded Stop hook: timeout=17; command=echo "literal [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`,
    });
    const staged = JSON.parse(cli(f, 'stage', f.selection));
    assert.deepEqual(staged.disclosures, [{
      skill: 'folded-stop',
      before: null,
      after: `[embedded Stop hook: timeout=17; command=echo "literal [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`,
    }]);
    const manifest = readFileSync(join(f.hub, 'packages/folded-stop/manifest'), 'utf8');
    assert.match(manifest, /^skill\|folded-stop\|skills\/folded-stop\/SKILL\.md\|Use when reviewing careful Stop behavior with quoted text, percent % and pipe characters\.$/m);
    assert.doesNotMatch(manifest, /embedded Stop hook/);
    const catalog = execFileSync('bash', [catalogScript], { cwd: f.hub, encoding: 'utf8' });
    const disclosure = `[embedded Stop hook: timeout=17; command=echo "literal [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`;
    assert.equal(catalog.split(disclosure).length - 1, 1);
    const previewProject = join(f.base, 'preview project');
    mkdirSync(previewProject);
    const preview = execFileSync('bash', [manager, 'add', 'folded-stop', '--agents', 'codex'], {
      cwd: previewProject, env: { ...process.env, HUHHB_SOURCE: f.hub }, encoding: 'utf8',
    });
    assert.match(preview, /Stop disclosure folded-stop skills\/folded-stop\/SKILL\.md - \[embedded Stop hook: timeout=17; command=echo "literal \[embedded Stop hook: inner\] % and \|, plus doubled 'quote'"\]/);
    assert.match(preview, /--approve [0-9a-f]{64}/);
    assert.equal(existsSync(join(previewProject, '.huhhb')), false);
    assert.equal(existsSync(join(previewProject, '.agents')), false);
    assert.equal(readFileSync(join(f.hub, 'packages/folded-stop/skills/folded-stop/SKILL.md'), 'utf8'), content);
    const correctCatalog = readFileSync(join(f.hub, 'catalog.txt'));
    const installedManifest = readFileSync(join(f.hub, 'packages/folded-stop/manifest'));
    const installedSkill = readFileSync(join(f.hub, 'packages/folded-stop/skills/folded-stop/SKILL.md'));
    for (const stale of [
      catalog.replace('[embedded Stop hook: timeout=17;', '[embedded Stop hook: timeout=18;'),
      catalog.replace('[embedded Stop hook: timeout=17; command=', 'command='),
      catalog.replace(disclosure, `${disclosure} ${disclosure}`),
    ]) {
      writeFileSync(join(f.hub, 'catalog.txt'), stale);
      assert.equal(result(f).findings[0].status, 'local-drift');
      assert.throws(() => cli(f, 'stage', f.selection));
      assert.deepEqual(readFileSync(join(f.hub, 'packages/folded-stop/manifest')), installedManifest);
      assert.deepEqual(readFileSync(join(f.hub, 'packages/folded-stop/skills/folded-stop/SKILL.md')), installedSkill);
      assert.deepEqual(readFileSync(join(f.hub, 'catalog.txt')), Buffer.from(stale));
    }
    writeFileSync(join(f.hub, 'catalog.txt'), correctCatalog);
    assert.equal(result(f).findings[0].status, 'unchanged');
    assert.equal(result(f).findings[0].disclosureChange, undefined);
    assert.equal(JSON.parse(cli(f, 'stage', f.selection)).disclosures, undefined);

    const changed = content.replace('literal [embedded Stop hook: inner] % and |', 'updated [embedded Stop hook: inner] % and |').replace('timeout: 17', 'timeout: 23');
    writeFileSync(skill, changed);
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'change Stop timeout');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const changeResult = JSON.parse(cli(f, 'stage', f.selection));
    assert.deepEqual(changeResult.disclosures, [{
      skill: 'folded-stop',
      before: `[embedded Stop hook: timeout=17; command=echo "literal [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`,
      after: `[embedded Stop hook: timeout=23; command=echo "updated [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`,
    }]);
    assert.match(execFileSync('bash', [catalogScript], { cwd: f.hub, encoding: 'utf8' }), /timeout=23/);

    const removed = changed.replace(/^hooks:\n(?:  Stop:\n(?:    - hooks:\n(?:        - type: command\n          command: .*\n          timeout: 23\n)))/m, '')
      .replace('description: >-', 'description: |');
    writeFileSync(skill, removed);
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'remove Stop hook');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    const removeResult = JSON.parse(cli(f, 'stage', f.selection));
    assert.deepEqual(removeResult.disclosures, [{
      skill: 'folded-stop',
      before: `[embedded Stop hook: timeout=23; command=echo "updated [embedded Stop hook: inner] %25 and %7C, plus doubled 'quote'"]`,
      after: null,
    }]);
    assert.doesNotMatch(execFileSync('bash', [catalogScript], { cwd: f.hub, encoding: 'utf8' }), /embedded Stop hook/);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('invalid embedded hooks and spoofed disclosures fail without package or catalog writes', () => {
  const invalid: [string, (name: string) => string][] = [
    ['malformed', name => `---\nname: ${name}\ndescription: Use when malformed\nhooks:\n  Stop:\n    - hooks:\n---\n`],
    ['duplicate', name => `---\nname: ${name}\ndescription: Use when duplicated\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo safe'\n          timeout: 17\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo unsafe'\n          timeout: 17\n---\n`],
    ['quoted', name => `---\nname: ${name}\ndescription: Use when quoted\n"hooks":\n  SessionStart: echo unsafe\n---\n`],
    ['ambiguous', name => `---\nname: ${name}\ndescription: Use when ambiguous\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo safe'\n          extra: unsafe\n          timeout: 17\n---\n`],
    ['unsupported', name => `---\nname: ${name}\ndescription: Use when unsupported\nhooks:\n  SessionStart:\n    - hooks:\n        - type: command\n          command: 'echo unsafe'\n          timeout: 17\n---\n`],
    ['disguised', name => `---\nname: ${name}\ndescription: Use when disguised\nother:\n  hooks:\n    Stop: echo unsafe\n---\n`],
    ['spoofed', name => `---\nname: ${name}\ndescription: Use when spoofed [embedded Stop hook: timeout=17; command=echo safe]\n---\n`],
    ['blank-description', name => `---\nname: ${name}\ndescription: >-\n---\n`],
    ['zero-timeout', name => `---\nname: ${name}\ndescription: Use when timeout is invalid\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo unsafe'\n          timeout: 0\n---\n`],
    ['large-timeout', name => `---\nname: ${name}\ndescription: Use when timeout is too large\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: 'echo unsafe'\n          timeout: 2147483648\n---\n`],
  ];
  for (const [suffix, make] of invalid) {
    const name = `invalid-${suffix}`;
    const f = fixture(name);
    try {
      writeFileSync(join(f.work, `skills/${name}/SKILL.md`), make(name));
      runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', `invalid ${suffix}`);
      gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
      assert.equal(result(f).findings[0].status, 'unavailable', suffix);
      const packageDir = join(f.hub, 'packages', name);
      const before = [
        readFileSync(join(packageDir, 'manifest')),
        readFileSync(join(packageDir, `skills/${name}/SKILL.md`)),
        readFileSync(join(f.hub, 'catalog.txt')),
      ];
      assert.throws(() => cli(f, 'stage', f.selection), suffix);
      assert.deepEqual([
        readFileSync(join(packageDir, 'manifest')),
        readFileSync(join(packageDir, `skills/${name}/SKILL.md`)),
        readFileSync(join(f.hub, 'catalog.txt')),
      ], before, suffix);
    } finally { rmSync(f.base, { recursive: true, force: true }); }
  }
  const encoding = fixture('invalid-encoding');
  try {
    const valid = Buffer.from('---\nname: invalid-encoding\ndescription: Use when checking encoding.\n---\nBody.\n');
    writeFileSync(join(encoding.work, 'skills/invalid-encoding/SKILL.md'), Buffer.concat([valid, Buffer.from([0xff])]));
    runGit(encoding.work, 'add', '.'); runGit(encoding.work, 'commit', '-qm', 'invalid skill encoding');
    gitCall('-C', encoding.bare, 'fetch', '-q', encoding.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(encoding).findings[0].status, 'unavailable');
    const manifest = readFileSync(join(encoding.hub, 'packages/invalid-encoding/manifest'));
    const skill = readFileSync(join(encoding.hub, 'packages/invalid-encoding/skills/invalid-encoding/SKILL.md'));
    const catalog = readFileSync(join(encoding.hub, 'catalog.txt'));
    assert.throws(() => cli(encoding, 'stage', encoding.selection));
    assert.deepEqual(readFileSync(join(encoding.hub, 'packages/invalid-encoding/manifest')), manifest);
    assert.deepEqual(readFileSync(join(encoding.hub, 'packages/invalid-encoding/skills/invalid-encoding/SKILL.md')), skill);
    assert.deepEqual(readFileSync(join(encoding.hub, 'catalog.txt')), catalog);
  } finally { rmSync(encoding.base, { recursive: true, force: true }); }
});

test('a stale embedded Stop marker in a local manifest is drift and blocks staging', () => {
  const f = fixture('stale-stop');
  try {
    const manifest = join(f.hub, 'packages/stale-stop/manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('Use when checking fixtures.', 'Use when checking fixtures. [embedded Stop hook: timeout=17; command=echo stale]'));
    const beforeManifest = readFileSync(manifest);
    const beforeSkill = readFileSync(join(f.hub, 'packages/stale-stop/skills/stale-stop/SKILL.md'));
    const beforeCatalog = readFileSync(join(f.hub, 'catalog.txt'));
    assert.equal(result(f).findings[0].status, 'local-drift');
    assert.throws(() => cli(f, 'stage', f.selection));
    assert.deepEqual(readFileSync(manifest), beforeManifest);
    assert.deepEqual(readFileSync(join(f.hub, 'packages/stale-stop/skills/stale-stop/SKILL.md')), beforeSkill);
    assert.deepEqual(readFileSync(join(f.hub, 'catalog.txt')), beforeCatalog);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('root license ambiguity and executable license modes fail closed', () => {
  const duplicate=fixture('licenses');
  try {
    writeFileSync(join(duplicate.work,'LICENCE'),'MIT License\n'); runGit(duplicate.work,'add','.'); runGit(duplicate.work,'commit','-qm','second license');
    gitCall('-C', duplicate.bare, 'fetch', '-q', duplicate.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(duplicate).findings[0].status,'unavailable');
  } finally { rmSync(duplicate.base,{recursive:true,force:true}); }
  const mode=fixture('license-mode');
  try {
    chmodSync(join(mode.work,'LICENSE'),0o755); runGit(mode.work,'add','-A'); runGit(mode.work,'commit','-qm','license mode');
    gitCall('-C', mode.bare, 'fetch', '-q', mode.work, '+refs/heads/main:refs/heads/main');
    assert.equal(result(mode).findings[0].status,'unavailable');
  } finally { rmSync(mode.base,{recursive:true,force:true}); }
});

test('explicit stage updates a package and catalog; failed catalog validation rolls back bytes', () => {
  const f=fixture();
  try {
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'#!/bin/sh\necho updated\n');
    runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','helper update');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    writeFileSync(join(f.hub,'packages/demo/manual.txt'),'maintainer metadata\n');
    const manifestPath=join(f.hub,'packages/demo/manifest');
    writeFileSync(manifestPath,readFileSync(manifestPath,'utf8')+'asset|demo|manual.txt|Maintainer note\n');
    cli(f,'stage',f.selection);
    assert.match(readFileSync(join(f.hub,'packages/demo/manifest'),'utf8'),/^package\|demo\|0\.1\.1\|/m);
    assert.match(readFileSync(join(f.hub,'packages/demo/skills/demo/helper.sh'),'utf8'),/echo updated/);
    assert.equal(readFileSync(join(f.hub,'packages/demo/manual.txt'),'utf8'),'maintainer metadata\n');
    assert.equal(readFileSync(join(f.hub,'catalog.txt'),'utf8'),'fixture-catalog\n');
    assert.deepEqual(JSON.parse(cli(f,'stage',f.selection)),{ok:true,staged:[]});
    assert.equal(readFileSync(join(f.hub,'packages/demo/manifest'),'utf8').match(/^package\|demo\|0\.1\.1\|/m)?.length,1);
    const removed=fixture('removed');
    try {
      rmSync(join(removed.work,'skills/removed/helper.sh'));
      runGit(removed.work,'add','-A'); runGit(removed.work,'commit','-qm','helper removed');
      gitCall('-C', removed.bare, 'fetch', '-q', removed.work, '+refs/heads/main:refs/heads/main');
      cli(removed,'stage',removed.selection);
      assert.throws(()=>readFileSync(join(removed.hub,'packages/removed/skills/removed/helper.sh'),'utf8'));
    } finally { rmSync(removed.base,{recursive:true,force:true}); }
    const second=fixture('rollback');
    try {
      writeFileSync(join(second.work,'skills/rollback/helper.sh'),'#!/bin/sh\necho changed\n');
      runGit(second.work,'add','.'); runGit(second.work,'commit','-qm','helper update');
      gitCall('-C', second.bare, 'fetch', '-q', second.work, '+refs/heads/main:refs/heads/main');
      writeFileSync(join(second.hub,'packages/rollback/manual.txt'),'preserve this maintainer file\n');
      writeFileSync(join(second.hub,'packages/rollback/manifest'),readFileSync(join(second.hub,'packages/rollback/manifest'),'utf8')+'asset|rollback|manual.txt|Maintainer file\n');
      const skill=join(second.hub,'packages/rollback/skills/rollback/SKILL.md'); const skillOriginal=readFileSync(skill,'utf8'); writeFileSync(skill,skillOriginal+'local drift\n');
      assert.throws(()=>cli(second,'stage',second.selection)); assert.match(readFileSync(skill,'utf8'),/local drift/);
      writeFileSync(skill,skillOriginal);
      writeFileSync(join(second.hub,'scripts/hub/catalog.sh'),"#!/bin/sh\ngrep -q '^package|rollback|0.1.0|' packages/rollback/manifest && printf 'fixture-catalog\\n' || exit 1\n");
      const original=readFileSync(join(second.hub,'packages/rollback/skills/rollback/helper.sh'),'utf8');
      assert.throws(()=>cli(second,'stage',second.selection));
      assert.equal(readFileSync(join(second.hub,'packages/rollback/skills/rollback/helper.sh'),'utf8'),original);
      assert.equal(readFileSync(join(second.hub,'packages/rollback/manual.txt'),'utf8'),'preserve this maintainer file\n');
      assert.equal(readFileSync(join(second.hub,'catalog.txt'),'utf8'),'fixture-catalog\n');
    } finally { rmSync(second.base,{recursive:true,force:true}); }
    const recovery=fixture('restore-failure');
    try {
      writeFileSync(join(recovery.work,'skills/restore-failure/helper.sh'),'#!/bin/sh\necho changed\n');
      runGit(recovery.work,'add','.'); runGit(recovery.work,'commit','-qm','helper update');
      gitCall('-C', recovery.bare, 'fetch', '-q', recovery.work, '+refs/heads/main:refs/heads/main');
      const originalManifest = readFileSync(join(recovery.hub, 'packages/restore-failure/manifest'));
      writeFileSync(join(recovery.hub,'scripts/hub/catalog.sh'),"#!/bin/sh\nif grep -q '^package|restore-failure|0.1.1|' packages/restore-failure/manifest; then rm -rf packages; printf 'blocks restore\\n' > packages; exit 1; fi\nprintf 'fixture-catalog\\n'\n");
      let failure:any;
      try { cli(recovery,'stage',recovery.selection); } catch (error) { failure=error; }
      const message=String(failure?.stderr ?? '');
      assert.match(message,/recovery data retained at/);
      const retained=message.match(/recovery data retained at ([^;]+);/)?.[1];
      assert.ok(retained && existsSync(retained));
      const backup = join(retained!, 'restore-failure.previous');
      assert.deepEqual(readFileSync(join(backup, 'manifest')), originalManifest);
    } finally { rmSync(recovery.base,{recursive:true,force:true}); }
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('explicit external selection bootstraps a new pinned package at 0.1.0', () => {
  const f=fixture('bootstrap');
  try {
    rmSync(join(f.hub,'packages/bootstrap'),{recursive:true,force:true});
    const original=readFileSync(join(f.work,'skills/bootstrap/SKILL.md'));
    const output=JSON.parse(cli(f,'stage',f.selection));
    assert.deepEqual(output,{ok:true,staged:['bootstrap']});
    assert.match(readFileSync(join(f.hub,'packages/bootstrap/manifest'),'utf8'),/^package\|bootstrap\|0\.1\.0\|/m);
    assert.deepEqual(readFileSync(join(f.hub,'packages/bootstrap/skills/bootstrap/SKILL.md')),original);
    const missing=fixture('no-attribution');
    try {
      rmSync(join(missing.hub,'packages/no-attribution'),{recursive:true,force:true});
      writeFileSync(missing.selection,JSON.stringify([{...missing.row,author:undefined,attributionVerified:false}]));
      assert.throws(()=>cli(missing,'stage',missing.selection));
      assert.throws(()=>readFileSync(join(missing.hub,'packages/no-attribution/manifest')));
    } finally { rmSync(missing.base,{recursive:true,force:true}); }
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('bootstrap and updates accept .agents/skills source paths only', () => {
  const f=fixture('agents-probe','.agents/skills/agents-probe');
  try {
    rmSync(join(f.hub,'packages/agents-probe'),{recursive:true,force:true});
    const input=JSON.parse(readFileSync(f.selection,'utf8'));
    writeFileSync(f.selection,JSON.stringify([{...input[0],directory:'.agents/skills/agents-probe'}]));
    const sourceSkill=join(f.work,'.agents/skills/agents-probe/SKILL.md');
    const sourceHelper=join(f.work,'.agents/skills/agents-probe/helper.sh');
    cli(f,'stage',f.selection);
    assert.deepEqual(readFileSync(join(f.hub,'packages/agents-probe/skills/agents-probe/SKILL.md')),readFileSync(sourceSkill));
    assert.match(readFileSync(join(f.hub,'packages/agents-probe/manifest'),'utf8'),/^source\|agents-probe\|third-party\|.*\|\.agents\/skills\/agents-probe\|/m);
    const manifest = join(f.hub, 'packages/agents-probe/manifest');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('[executable] Upstream file', '[executable] Maintainer helper description'));
    writeFileSync(join(f.hub, 'catalog.txt'), 'fixture-catalog\n');
    writeFileSync(join(f.hub, 'scripts/hub/catalog.sh'), "#!/bin/sh\nprintf 'fixture-catalog\\n'\n");
    writeFileSync(sourceHelper,'#!/bin/sh\necho updated\n');
    runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','helper update');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    cli(f,'stage',f.selection);
    assert.match(readFileSync(join(f.hub,'packages/agents-probe/manifest'),'utf8'),/^script\|agents-probe\|skills\/agents-probe\/helper\.sh\|\[executable\] Maintainer helper description$/m);
    assert.match(readFileSync(join(f.hub,'packages/agents-probe/skills/agents-probe/helper.sh'),'utf8'),/echo updated/);
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('nested licenses are checked on bootstrap and cannot drift from the pin', () => {
  const validBootstrap = fixture('nested-valid', 'skills/nested-valid', true);
  try {
    rmSync(join(validBootstrap.hub, 'packages/nested-valid'), { recursive: true, force: true });
    cli(validBootstrap, 'stage', validBootstrap.selection);
    assert.equal(readFileSync(join(validBootstrap.hub, 'packages/nested-valid/skills/nested-valid/licenses/LICENSE'), 'utf8'), 'MIT License\nFixture copyright.\n');
  } finally { rmSync(validBootstrap.base, { recursive: true, force: true }); }

  const update = fixture('nested-update', 'skills/nested-update', true);
  try {
    const nested = join(update.work, 'skills/nested-update/licenses/LICENSE');
    writeFileSync(nested, 'MIT License\nChanged nested terms.\n');
    runGit(update.work, 'add', '.'); runGit(update.work, 'commit', '-qm', 'nested license change');
    gitCall('-C', update.bare, 'fetch', '-q', update.work, '+refs/heads/main:refs/heads/main');
    assert.throws(() => cli(update, 'stage', update.selection));
    assert.equal(readFileSync(join(update.hub, 'packages/nested-update/skills/nested-update/licenses/LICENSE'), 'utf8'), 'MIT License\nFixture copyright.\n');
  } finally { rmSync(update.base, { recursive: true, force: true }); }

  const bootstrap = fixture('nested-bootstrap');
  try {
    const upstreamNested = join(bootstrap.work, 'skills/nested-bootstrap/COPYING');
    writeFileSync(upstreamNested, 'GNU AFFERO GENERAL PUBLIC LICENSE\n');
    runGit(bootstrap.work, 'add', '.'); runGit(bootstrap.work, 'commit', '-qm', 'add nested license');
    gitCall('-C', bootstrap.bare, 'fetch', '-q', bootstrap.work, '+refs/heads/main:refs/heads/main');
    rmSync(join(bootstrap.hub, 'packages/nested-bootstrap'), { recursive: true, force: true });
    assert.throws(() => cli(bootstrap, 'stage', bootstrap.selection));
    assert.equal(existsSync(join(bootstrap.hub, 'packages/nested-bootstrap')), false);
  } finally { rmSync(bootstrap.base, { recursive: true, force: true }); }
});

test('root source skips only repository metadata directories and files', () => {
  const f = fixture('root-probe', '.');
  try {
    mkdirSync(join(f.work, '.github/workflows'), { recursive: true });
    writeFileSync(join(f.work, '.github/workflows/check.yml'), 'name: ignored repository automation\n');
    writeFileSync(join(f.work, '.gitignore'), 'ignored\n');
    writeFileSync(join(f.work, '.gitattributes'), 'ignored\n');
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'repository metadata');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    rmSync(join(f.hub, 'packages/root-probe'), { recursive: true, force: true });
    cli(f, 'stage', f.selection);
    const manifest = readFileSync(join(f.hub, 'packages/root-probe/manifest'), 'utf8');
    assert.doesNotMatch(manifest, /\.github|\.gitignore|\.gitattributes/);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('restaging preserves command kind and description without executable marking', () => {
  const f = fixture('command-kind', 'skills/command-kind', false, 'command', false);
  try {
    writeFileSync(join(f.work, 'skills/command-kind/helper.sh'), '#!/bin/sh\necho updated\n');
    runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'command update');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    cli(f, 'stage', f.selection);
    const manifest = readFileSync(join(f.hub, 'packages/command-kind/manifest'), 'utf8');
    assert.match(manifest, /^command\|command-kind\|skills\/command-kind\/helper\.sh\|Fixture helper$/m);
    assert.doesNotMatch(manifest, /^command\|command-kind\|skills\/command-kind\/helper\.sh\|\[executable\]/m);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('restaging preserves executable markers on script and asset rows', () => {
  for (const [name, kind] of [['script-marker', 'script'], ['asset-marker', 'asset']]) {
    const f = fixture(name, `skills/${name}`, false, kind, true);
    try {
      writeFileSync(join(f.work, `skills/${name}/helper.sh`), '#!/bin/sh\necho updated\n');
      runGit(f.work, 'add', '.'); runGit(f.work, 'commit', '-qm', 'helper update');
      gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
      cli(f, 'stage', f.selection);
      const manifest = readFileSync(join(f.hub, `packages/${name}/manifest`), 'utf8');
      assert.match(manifest, new RegExp(`^${kind}\\|${name}\\|skills/${name}/helper\\.sh\\|\\[executable\\] Fixture helper$`, 'm'));
    } finally { rmSync(f.base, { recursive: true, force: true }); }
  }
});

test('regular file guards reject linked selection and package inputs', () => {
  const input = fixture('linked-selection');
  try {
    const link = join(input.base, 'selection-link.json');
    symlinkSync(input.selection, link);
    assert.throws(() => cli(input, 'check', link));
  } finally { rmSync(input.base, { recursive: true, force: true }); }

  const payload = fixture('linked-payload');
  try {
    const helper = join(payload.hub, 'packages/linked-payload/skills/linked-payload/helper.sh');
    const moved = `${helper}.saved`;
    renameSync(helper, moved);
    symlinkSync(moved, helper);
    assert.equal(result(payload).findings[0].status, 'unavailable');
  } finally { rmSync(payload.base, { recursive: true, force: true }); }

  const ancestor = fixture('linked-ancestor');
  try {
    const skills = join(ancestor.hub, 'packages/linked-ancestor/skills');
    const saved = `${skills}.saved`;
    renameSync(skills, saved);
    symlinkSync(saved, skills, 'dir');
    assert.equal(result(ancestor).findings[0].status, 'unavailable');
  } finally { rmSync(ancestor.base, { recursive: true, force: true }); }

  const manifest = fixture('linked-manifest');
  try {
    const path = join(manifest.hub, 'packages/linked-manifest/manifest');
    const saved = `${path}.saved`;
    renameSync(path, saved);
    symlinkSync(saved, path);
    assert.throws(() => cli(manifest, 'check'));
  } finally { rmSync(manifest.base, { recursive: true, force: true }); }

  const retained = fixture('linked-retained');
  try {
    const packageDir = join(retained.hub, 'packages/linked-retained');
    const external = join(retained.base, 'outside.txt');
    writeFileSync(external, 'external maintainer file\n');
    writeFileSync(join(packageDir, 'manifest'), readFileSync(join(packageDir, 'manifest'), 'utf8') + 'asset|linked-retained|manual.txt|Maintainer file\n');
    symlinkSync(external, join(packageDir, 'manual.txt'));
    writeFileSync(join(retained.work, 'skills/linked-retained/helper.sh'), '#!/bin/sh\necho update\n');
    runGit(retained.work, 'add', '.'); runGit(retained.work, 'commit', '-qm', 'payload update');
    gitCall('-C', retained.bare, 'fetch', '-q', retained.work, '+refs/heads/main:refs/heads/main');
    assert.throws(() => cli(retained, 'stage', retained.selection));
  } finally { rmSync(retained.base, { recursive: true, force: true }); }

  const catalog = fixture('linked-catalog');
  try {
    const path = join(catalog.hub, 'catalog.txt');
    const saved = `${path}.saved`;
    renameSync(path, saved);
    symlinkSync(saved, path);
    assert.throws(() => cli(catalog, 'stage', catalog.selection));
  } finally { rmSync(catalog.base, { recursive: true, force: true }); }
});

test('one product stages its selected skills together and refuses missing members', () => {
  const f = fixture('product', 'skills/first');
  const publish = () => {
    runGit(f.work, 'add', '.');
    runGit(f.work, 'commit', '-qm', 'update product');
    gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    return runGit(f.work, 'rev-parse', 'HEAD');
  };
  const body = (name: string) => `---\nname: ${name}\ndescription: Use when testing ${name}.\n---\n`;
  const dir = (name: string) => join(f.work, 'skills', name);
  for (const name of ['first', 'second', 'excluded']) {
    mkdirSync(dir(name), { recursive: true });
    writeFileSync(join(dir(name), 'SKILL.md'), body(name));
  }
  const pin = publish();
  renameSync(join(f.packageDir, 'skills/product'), join(f.packageDir, 'skills/first'));
  mkdirSync(join(f.packageDir, 'skills/second'));
  for (const name of ['first', 'second']) {
    copyFileSync(join(dir(name), 'SKILL.md'), join(f.packageDir, 'skills', name, 'SKILL.md'));
  }
  const manifest = join(f.packageDir, 'manifest');
  writeFileSync(manifest, readFileSync(manifest, 'utf8')
    .replace('skills/first/|', 'skills|').replace(f.pinned, pin).replaceAll('skills/product/', 'skills/first/')
    + 'skill|product|skills/second/SKILL.md|Second skill\n');
  writeFileSync(f.selection, JSON.stringify([{ ...f.row, directory: 'skills' }]));
  writeFileSync(join(dir('excluded'), 'SKILL.md'), 'unreviewed');
  publish();
  assert.equal(result(f).findings[0].status, 'unchanged');
  writeFileSync(join(dir('second'), 'SKILL.md'), body('second') + 'new content');
  const revision = publish();
  assert.deepEqual(result(f).findings[0].changes, ['skills/second/SKILL.md']);
  assert.deepEqual(result(f, 'stage').staged, ['product']);
  const updated = readFileSync(manifest, 'utf8');
  assert.match(updated, /^package\|product\|0\.1\.1\|/);
  assert.ok(updated.includes(revision));
  assert.ok(updated.includes('skill|product|skills/first/SKILL.md|Use when checking fixtures.'));
  assert.equal(updated.match(/^skill\|product\|/gm)?.length, 2);
  assert.ok(!existsSync(join(f.packageDir, 'skills/excluded')));
  assert.equal(result(f).findings[0].status, 'unchanged');
  rmSync(dir('first'), { recursive: true });
  publish();
  assert.throws(() => cli(f, 'stage'));
  assert.equal(readFileSync(manifest, 'utf8'), updated);
});

test('staging keeps delegated profiles in sync without overwriting unrelated registrations', () => {
  const f = fixture('delegates');
  try {
    const agents = join(f.work, 'skills/delegates/agents');
    mkdirSync(agents);
    const upstream = join(agents, 'demo_review.toml');
    const copy = join(f.packageDir, 'agents/demo-review.toml');
    const manifest = join(f.packageDir, 'manifest');
    function publish(message: string) {
      runGit(f.work, 'add', '.');
      runGit(f.work, 'commit', '-qm', message);
      gitCall('-C', f.bare, 'fetch', '-q', f.work, '+refs/heads/main:refs/heads/main');
    }
    for (const version of ['initial', 'updated']) {
      writeFileSync(upstream, version + ' [guide](../reference/guide.md)\n');
      publish(version);
      assert.ok(result(f).findings[0].changes.includes('agents/demo-review.toml'));
      cli(f, 'stage');
      assert.equal(readFileSync(copy, 'utf8'), version + ' [guide](../../.agents/skills/delegates/reference/guide.md)\n');
      assert.match(readFileSync(manifest, 'utf8'), /^agent\|delegates\|agents\/demo-review\.toml\|/m);
      assert.equal(result(f).findings[0].status, 'unchanged');
    }
    writeFileSync(copy, 'edited');
    assert.equal(result(f).findings[0].status, 'local-drift');
    writeFileSync(copy, 'updated [guide](../../.agents/skills/delegates/reference/guide.md)\n');
    rmSync(upstream);
    publish('removed');
    cli(f, 'stage');
    assert.ok(!existsSync(copy));
    mkdirSync(join(f.packageDir, 'agents'), { recursive: true });
    writeFileSync(copy, 'independent');
    writeFileSync(manifest, readFileSync(manifest, 'utf8') + 'agent|delegates|agents/demo-review.toml|Local reviewer\n');
    writeFileSync(upstream, 'new');
    publish('conflict');
    assert.throws(() => cli(f, 'stage'), /retained file collision/);
    assert.equal(readFileSync(copy, 'utf8'), 'independent');
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});
