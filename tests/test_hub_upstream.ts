import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../scripts/hub/upstream.ts', import.meta.url).pathname;
const temp = mkdtempSync(join(tmpdir(), 'hub-upstream-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const runGit = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
function fixture(name='demo', sourceDirectory=`skills/${name}`) {
  const base=join(temp,name); const work=join(base,'work'); const bare=join(base,'source.git');
  mkdirSync(work,{recursive:true}); runGit(temp,'init','-q',work); runGit(work,'config','user.name','Fixture Author'); runGit(work,'config','user.email','fixture@example.invalid');
  const upstream = join(work, sourceDirectory);
  mkdirSync(upstream,{recursive:true});
  writeFileSync(join(upstream,'SKILL.md'),`---\nname: ${name}\ndescription: Use when checking fixtures.\n---\nBody.\n`);
  writeFileSync(join(upstream,'helper.sh'),'#!/bin/sh\necho safe\n'); chmodSync(join(upstream,'helper.sh'),0o755);
  writeFileSync(join(work,'LICENSE'),'MIT License\nFixture copyright.\n');
  writeFileSync(join(work,'ThirdPartyNoticeText.txt'),'Fixture notice.\n');
  runGit(work,'add','.'); runGit(work,'commit','-qm','initial'); runGit(work,'branch','-M','main');
  execFileSync('git',['clone','-q','--bare',work,bare],{stdio:'ignore'});
  const hub=join(base,'hub'); mkdirSync(join(hub,'packages'),{recursive:true});
  const shim=join(base,'shim'); mkdirSync(shim);
  mkdirSync(join(hub,'scripts','hub'),{recursive:true});
  writeFileSync(join(hub,'catalog.txt'),'fixture-catalog\n');
  writeFileSync(join(hub,'scripts','hub','catalog.sh'),"#!/bin/sh\nprintf 'fixture-catalog\\n'\n");
  const pinned=runGit(work,'rev-parse','HEAD'); const pkg=join(hub,'packages',name); mkdirSync(join(pkg,'skills',name),{recursive:true}); mkdirSync(join(pkg,'licenses'),{recursive:true});
  copyFileSync(join(upstream,'SKILL.md'),join(pkg,'skills',name,'SKILL.md')); copyFileSync(join(upstream,'helper.sh'),join(pkg,'skills',name,'helper.sh'));
  copyFileSync(join(work,'LICENSE'),join(pkg,'licenses','LICENSE')); copyFileSync(join(work,'ThirdPartyNoticeText.txt'),join(pkg,'licenses','ThirdPartyNoticeText.txt'));
  const github=`https://github.com/fixture/${name}`;
  writeFileSync(join(pkg,'manifest'),[
    `package|${name}|0.1.0|-|Fixture skill`,
    `source|${name}|third-party|${github}|${sourceDirectory === '.' ? '.' : `${sourceDirectory}/`}|${pinned}|Fixture Author|MIT|[daily] offline test fixture`,
    `skill|${name}|skills/${name}/SKILL.md|Use when checking fixtures.`,
    `script|${name}|skills/${name}/helper.sh|[executable] Fixture helper`,
    `asset|${name}|licenses/LICENSE|MIT license`,
    `asset|${name}|licenses/ThirdPartyNoticeText.txt|Third party notice`,
  ].join('\n')+'\n');
  const selection=join(base,'selection.json');
  const row={skill:name,repository:github,directory:`${sourceDirectory}/`,branch:'main',author:'Fixture Author',license:'MIT',attributionVerified:true};
  writeFileSync(selection,JSON.stringify([row]));
  const realGit=execFileSync('which',['git'],{encoding:'utf8'}).trim();
  writeFileSync(join(shim,'git'),`#!/usr/bin/env node\nconst {execFileSync}=require('node:child_process');\nconst args=process.argv.slice(2).map(a=>a===${JSON.stringify(github)}?${JSON.stringify(`file://${bare}`)}:a);\nif(args.some(a=>/^https?:/.test(a)))process.exit(1);\nexecFileSync(${JSON.stringify(realGit)},args,{stdio:'inherit'});\n`);
  chmodSync(join(shim,'git'),0o755);
  return {base,work,bare,hub,selection,row,shim,pinned};
}
function cli(f:any, command='check', selection=f.selection, explicitNames?:string[]) {
  const args=['--experimental-strip-types',script,command,'--selection',selection];
  if (command === 'stage') {
    const names = explicitNames ?? JSON.parse(readFileSync(selection, 'utf8'))
      .filter((x: any) => !x.private)
      .map((x: any) => x.skill);
    args.push('--', ...names);
  }
  return execFileSync(process.execPath,args,{cwd:f.hub,env:{...process.env,HUB_ROOT:f.hub,PATH:`${f.shim}:${process.env.PATH}`},encoding:'utf8',stdio:['ignore','pipe','pipe']});
}
function result(f:any,command='check',selection=f.selection) { return JSON.parse(cli(f,command,selection)); }

test('offline compare resolves a repository once, includes notice and ignores unrelated commits', () => {
  const f=fixture();
  try {
    assert.equal(result(f).findings[0].status,'unchanged');
    writeFileSync(join(f.work,'unrelated.txt'),'irrelevant'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','unrelated');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.equal(result(f).findings[0].status,'unchanged');
    writeFileSync(join(f.work,'ThirdPartyNoticeText.txt'),'Changed notice.\n'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','notice change');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.ok(result(f).findings[0].changes.includes('licenses/ThirdPartyNoticeText.txt'));
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('complete subtree comparison detects helper bytes, executable mode, additions and removals', () => {
  const f=fixture();
  try {
    const before=result(f).findings[0];
    assert.equal(before.status,'unchanged');
    assert.equal(before.files,2);
    chmodSync(join(f.work,'skills/demo/helper.sh'),0o644);
    runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','mode change');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.ok(result(f).findings[0].changes.includes('skills/demo/helper.sh'));
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'#!/bin/sh\necho changed\n');
    writeFileSync(join(f.work,'skills/demo/new.txt'),'new');
    runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','payload changes');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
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
    const moved=join(f.base,'moved.json'); writeFileSync(moved,JSON.stringify([{...f.row,directory:'skills/other/'}]));
    assert.equal(result(f,'check',moved).findings[0].status,'source-moved');
    const privateInput=join(f.base,'private.json'); writeFileSync(privateInput,JSON.stringify([{...f.row,private:true}]));
    const privateOutput=cli(f,'check',privateInput); assert.match(privateOutput,/private-detected/); assert.doesNotMatch(privateOutput,/Fixture notice|Fixture Author|[0-9a-f]{40}/);
    const localPrivateInput=join(f.base,'private-local.json'); writeFileSync(localPrivateInput,JSON.stringify([{...f.row,private:true,localBare:f.bare,baselineRevision:f.pinned}]));
    rmSync(join(f.hub,'packages/demo'),{recursive:true,force:true});
    assert.equal(result(f,'check',localPrivateInput).findings[0].status,'private-unchanged');
    assert.throws(()=>cli(f,'stage',localPrivateInput,['demo']));
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'secret-private-change'); runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','private change');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    const redacted=cli(f,'check',localPrivateInput); assert.match(redacted,/private-changed/); assert.doesNotMatch(redacted,/secret-private-change|Fixture Author|[0-9a-f]{40}/);
    const link=join(f.work,'skills/demo/link'); execFileSync('ln',['-s','SKILL.md',link]); runGit(f.work,'add','-A'); runGit(f.work,'commit','-qm','symlink');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.equal(result(f,'check',localPrivateInput).findings[0].status,'private-unavailable');
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});

test('stage refuses changed license terms and undeclared hook automation', () => {
  const license=fixture('license');
  try {
    writeFileSync(join(license.work,'LICENSE'),'MIT License\nReplacement terms that do not match the pinned license.\n');
    runGit(license.work,'add','.'); runGit(license.work,'commit','-qm','license change');
    execFileSync('git',['-C',license.bare,'fetch','-q',license.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.throws(()=>cli(license,'stage',license.selection));
    assert.equal(readFileSync(join(license.hub,'packages/license/manifest'),'utf8').match(/^package\|license\|0\.1\.0\|/m)?.length,1);
  } finally { rmSync(license.base,{recursive:true,force:true}); }
  const hook=fixture('hooked');
  try {
    writeFileSync(join(hook.work,'skills/hooked/SKILL.md'),'---\nname: hooked\ndescription: Use when checking fixtures.\n"hooks":\n  SessionStart: echo unsafe\n---\nBody.\n');
    runGit(hook.work,'add','.'); runGit(hook.work,'commit','-qm','hook update');
    execFileSync('git',['-C',hook.bare,'fetch','-q',hook.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.equal(result(hook).findings[0].status,'unavailable');
    assert.throws(()=>cli(hook,'stage',hook.selection));
  } finally { rmSync(hook.base,{recursive:true,force:true}); }
});

test('root license ambiguity and executable license modes fail closed', () => {
  const duplicate=fixture('licenses');
  try {
    writeFileSync(join(duplicate.work,'LICENCE'),'MIT License\n'); runGit(duplicate.work,'add','.'); runGit(duplicate.work,'commit','-qm','second license');
    execFileSync('git',['-C',duplicate.bare,'fetch','-q',duplicate.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.equal(result(duplicate).findings[0].status,'unavailable');
  } finally { rmSync(duplicate.base,{recursive:true,force:true}); }
  const mode=fixture('license-mode');
  try {
    chmodSync(join(mode.work,'LICENSE'),0o755); runGit(mode.work,'add','-A'); runGit(mode.work,'commit','-qm','license mode');
    execFileSync('git',['-C',mode.bare,'fetch','-q',mode.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    assert.equal(result(mode).findings[0].status,'unavailable');
  } finally { rmSync(mode.base,{recursive:true,force:true}); }
});

test('explicit stage updates a package and catalog; failed catalog validation rolls back bytes', () => {
  const f=fixture();
  try {
    writeFileSync(join(f.work,'skills/demo/helper.sh'),'#!/bin/sh\necho updated\n');
    runGit(f.work,'add','.'); runGit(f.work,'commit','-qm','helper update');
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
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
      execFileSync('git',['-C',removed.bare,'fetch','-q',removed.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
      cli(removed,'stage',removed.selection);
      assert.throws(()=>readFileSync(join(removed.hub,'packages/removed/skills/removed/helper.sh'),'utf8'));
    } finally { rmSync(removed.base,{recursive:true,force:true}); }
    const second=fixture('rollback');
    try {
      writeFileSync(join(second.work,'skills/rollback/helper.sh'),'#!/bin/sh\necho changed\n');
      runGit(second.work,'add','.'); runGit(second.work,'commit','-qm','helper update');
      execFileSync('git',['-C',second.bare,'fetch','-q',second.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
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
    execFileSync('git',['-C',f.bare,'fetch','-q',f.work,'+refs/heads/main:refs/heads/main'],{stdio:'ignore'});
    cli(f,'stage',f.selection);
    assert.match(readFileSync(join(f.hub,'packages/agents-probe/manifest'),'utf8'),/^script\|agents-probe\|skills\/agents-probe\/helper\.sh\|\[executable\] Maintainer helper description$/m);
    assert.match(readFileSync(join(f.hub,'packages/agents-probe/skills/agents-probe/helper.sh'),'utf8'),/echo updated/);
  } finally { rmSync(f.base,{recursive:true,force:true}); }
});
