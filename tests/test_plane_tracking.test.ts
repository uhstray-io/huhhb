// Offline branch and SessionStart fixtures. No Plane API or installed hook is used.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const pkg = resolve(import.meta.dirname, "../packages/plane-work-tracking");
const script = join(pkg, "skills/plane-work-tracking/scripts/claim.sh");
const hook = join(pkg, "hooks/plane-binding.sh");
const item = "EXAMPLE-123";
const branch = "sample/topic";

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "plane tracking "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: "1", TZ: "UTC" };
  function run(cmd: string, args: string[], extra = {}) {
    const r = spawnSync(cmd, args, { cwd, env: { ...env, ...extra }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  }
  run("git", ["init", "-q", "-b", branch]);
  const cfg = (name: string, ...values: string[]) =>
    run("git", ["config", "--local", "branch." + branch + ".plane" + name, ...values]);
  const claim = (...args: string[]) => run("bash", [script, branch, ...args]);
  const context = (extra = {}) => JSON.parse(run("sh", [hook], { HUHHB_PLANE: "1", ...extra }))
    .hookSpecificOutput.additionalContext as string;
  return { cwd, env, cfg, claim, context, run };
}

test("claim admits one concurrent owner before any remote operation", async t => {
  const { cwd, env, cfg, claim } = fixture(t);
  const ids = [item, "EXAMPLE-456", item, "EXAMPLE-789"];
  const results = await Promise.allSettled(ids.map(id =>
    promisify(execFile)("bash", [script, branch, "claim", id], { cwd, env })));
  const winners = results.flatMap((r, i) => r.status === "fulfilled" ? [ids[i]] : []);
  assert.deepEqual(winners, [cfg("Item")]);
  assert.match(cfg("ItemStart"), /^[1-9]\d+$/);
  assert.match(cfg("ItemLog"), /^ready:segment\./);
  assert.throws(() => claim("claim", item));
});

test("claim refuses partial and ambiguous records without changing them", t => {
  const { cfg, claim, run } = fixture(t);
  cfg("ItemStart", "100");
  assert.throws(() => claim("claim", item));
  assert.equal(cfg("ItemStart"), "100");
  assert.throws(() => cfg("Item"));
  cfg("Item", item);
  const key = "branch." + branch + ".planeItem";
  run("git", ["config", "--local", "--add", key, item]);
  assert.throws(() => claim("adopt", item, "100"));
  assert.equal(run("git", ["config", "--local", "--get-all", key]), item + "\n" + item);
});

test("log preserves an uncertain attempt and skips a confirmed segment on retry", t => {
  const { claim, cfg } = fixture(t);
  const [token, start] = claim("claim", item).split(" ");
  const begin = () => claim("begin-log", item, start, token, start, "");
  assert.equal(begin(), token + " 1 elapsed");
  // Simulate a timeout, followed by a successful read-back and a failed outcome comment.
  assert.throws(begin);
  assert.throws(() => claim("close", item, start, token));
  assert.equal(cfg("ItemLog"), "pending:1:" + token);
  claim("confirm-log", item, start, token);
  assert.throws(begin);
  assert.equal(cfg("ItemLog"), "logged:" + token);
  const [next] = claim("resume", item, start, token).split(" ");
  assert.notEqual(next, token);
  assert.throws(begin);
  assert.equal(cfg("ItemLog"), "ready:" + next);
  const current = cfg("ItemStart");
  const reserve = () => claim("begin-log", item, current, next, current, "");
  reserve();
  claim("rejected-log", item, current, next);
  reserve();
  assert.throws(reserve);
});

test("cleanup requires the original branch, item, start and segment", t => {
  const { claim, cfg, run } = fixture(t);
  cfg("Module", "fixture");
  const [token, start] = claim("claim", item).split(" ");
  claim("begin-log", item, start, token, start, "");
  claim("confirm-log", item, start, token);
  const close = () => claim("close", item, start, token);
  for (const [key, value] of [["Item", "EXAMPLE-456"], ["ItemStart", "12"], ["ItemLog", "logged:other"]]) {
    const old = cfg(key);
    cfg(key, value);
    assert.throws(close);
    assert.equal(cfg(key), value);
    assert.equal(cfg("ItemStart"), key === "ItemStart" ? value : start);
    cfg(key, old);
  }
  assert.throws(() => run("bash", [script, "wrong", "close", item, start, token]));
  close();
  assert.equal(cfg("Module"), "fixture");
  for (const key of ["Item", "ItemStart", "ItemLog"]) assert.throws(() => cfg(key));
  claim("claim", item);
  assert.throws(close);
});

test("recovery handles interrupted, invalid and future starts without counting idle time", t => {
  const { cfg, claim } = fixture(t);
  for (const [start, end, estimate, expected] of [
    ["", "200", "12", "12 estimate"], ["invalid", "200", "", "1 floor"],
    ["9999999999", "9999999999", "8", "8 estimate"], ["300", "200", "", "1 floor"],
    ["100", "", "points", "1 floor"], ["100", "161", "", "2 elapsed"],
  ]) {
    cfg("Item", item);
    if (start) cfg("ItemStart", start);
    assert.throws(() => claim("claim", item));
    const [token] = claim("adopt", item, start).split(" ");
    assert.equal(claim("begin-log", item, start, token, end, estimate), token + " " + expected);
    claim("confirm-log", item, start, token);
    claim("close", item, start, token);
  }
});

test("date formats epoch seconds even beside a file named for the epoch", t => {
  const { cfg, cwd, env, context } = fixture(t);
  cfg("Item", item);
  cfg("ItemStart", "1700000000");
  writeFileSync(join(cwd, "1700000000"), "");
  assert.match(context(), /2023-11-14 22:13/);
  const PATH = cwd + ":" + env.PATH;
  for (const variant of ["gnu", "bsd"]) {
    writeFileSync(join(cwd, "date"), `#!/bin/sh
case "$VARIANT:$1:$2" in
  gnu:-d:@0) echo 0 ;;
  gnu:-d:@1700000000|bsd:-r:1700000000) echo correct ;;
  gnu:-r:*) echo wrong-file ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    assert.match(context({ PATH, VARIANT: variant }), /since correct\./);
  }
});

test("json preserves quotes, backslashes, Unicode and embedded controls only when opted in", t => {
  const { cfg, context, run } = fixture(t);
  const value = 'sample"\\…' + Array.from({ length: 31 }, (_, i) => String.fromCharCode(i + 1)).join("") + "end";
  cfg("Module", value);
  assert.equal(run("sh", [hook]), "");
  assert.ok(context().includes(value));
});

test("cleanup retries each interrupted removal without reopening the log", t => {
  const { cwd, env, claim, cfg, run, context } = fixture(t);
  const git = run("sh", ["-c", "command -v git"]);
  writeFileSync(join(cwd, "git"), `#!/bin/sh
if [ "$4" = "--unset" ] && [ "$5" = "$FAIL_KEY" ]; then exit 4; fi
exec "$REAL_GIT" "$@"
`, { mode: 0o755 });
  for (const field of ["ItemStart", "Item", "ItemLog"]) {
    const [token, start] = claim("claim", item).split(" ");
    const args = [item, start, token];
    claim("begin-log", ...args, start, "");
    claim("confirm-log", ...args);
    assert.throws(() => run("bash", [script, branch, "close", ...args], {
      PATH: cwd + ":" + env.PATH, REAL_GIT: git, FAIL_KEY: "branch." + branch + ".plane" + field,
    }));
    const partial = cfg("ItemLog");
    if (field === "ItemLog") {
      assert.doesNotMatch(context(), /OPEN CLAIM/);
      assert.equal(partial, ["closing", item, start, token].join(":"));
    }
    assert.throws(() => claim("claim", item));
    assert.throws(() => claim("begin-log", ...args, start, ""));
    assert.throws(() => claim("close", item, "wrong", token));
    assert.throws(() => claim("close", "EXAMPLE-456", start, token));
    assert.throws(() => claim("close", item, start, "segment.other"));
    assert.equal(cfg("ItemLog"), partial);
    claim("close", ...args);
    for (const key of ["Item", "ItemStart", "ItemLog"]) assert.throws(() => cfg(key));
  }
});

test("resume recovers a failed start or ready write only for the logged owner", t => {
  const { cwd, env, claim, cfg, run } = fixture(t);
  const git = run("sh", ["-c", "command -v git"]);
  writeFileSync(join(cwd, "git"), `#!/bin/sh
case "$FAIL_AT:$3:$4" in
  start:*.planeItemStart:*|ready:*.planeItemLog:ready:*) exit 4 ;;
esac
exec "$REAL_GIT" "$@"
`, { mode: 0o755 });
  // The interrupted process saw an earlier clock than the retry.
  writeFileSync(join(cwd, "date"), "#!/bin/sh\necho 200\n", { mode: 0o755 });
  for (const step of ["start", "ready"]) {
    for (const action of ["resume", "close"]) {
      // Use a distinct old epoch so the test cannot pass by finishing in one second.
      cfg("Item", item);
      cfg("ItemStart", "100");
      const [token] = claim("adopt", item, "100").split(" ");
      const args = [item, "100", token];
      claim("begin-log", ...args, "160", "");
      claim("confirm-log", ...args);
      assert.throws(() => run("bash", [script, branch, "resume", ...args], {
        PATH: cwd + ":" + env.PATH, REAL_GIT: git, FAIL_AT: step,
      }));
      const partial = cfg("ItemLog");
      const start = cfg("ItemStart");
      assert.equal(start === "100", step === "start");
      assert.throws(() => claim("begin-log", ...args, "160", ""));
      assert.throws(() => claim(action, item, "101", token));
      assert.throws(() => claim(action, item, "100", "segment.other"));
      assert.throws(() => claim(action, "EXAMPLE-456", "100", token));
      assert.throws(() => run("bash", [script, "other", action, ...args]));
      assert.equal(cfg("ItemLog"), partial);
      assert.equal(cfg("ItemStart"), start);
      cfg("ItemStart", "999");
      assert.throws(() => claim(action, ...args));
      assert.equal(cfg("ItemStart"), "999");
      cfg("ItemStart", start);
      if (action === "resume") {
        const [next, epoch] = claim("resume", ...args).split(" ");
        assert.notEqual(next, token);
        assert.equal(cfg("ItemLog"), "ready:" + next);
        assert.equal(cfg("ItemStart"), epoch);
        if (step === "ready") assert.equal(epoch, "200");
        else assert.ok(Number(epoch) > 200);
        assert.throws(() => claim("resume", ...args));
        assert.throws(() => claim("close", ...args));
        claim("begin-log", item, epoch, next, epoch, "");
        claim("confirm-log", item, epoch, next);
        claim("close", item, epoch, next);
      } else {
        claim("close", ...args);
      }
      for (const key of ["Item", "ItemStart", "ItemLog"]) assert.throws(() => cfg(key));
    }
  }
});

test("guidance covers manual host context and receipt-only close recovery", () => {
  const dir = join(pkg, "skills/plane-work-tracking");
  const guide = readFileSync(join(dir, "README.md"), "utf8");
  const skill = readFileSync(join(dir, "SKILL.md"), "utf8");
  assert.match(guide, /git config --local --get .*planeItemLog/);
  assert.match(guide, /branch being deleted.*planeItemLog/);
  assert.match(guide, /closing:.*segment/);
  assert.match(skill, /--agents claude/);
  assert.match(skill, /Codex[^.]*hook/i);
  for (const field of ["planeProject", "planeModule", "planeItem", "planeItemStart", "planeItemLog"]) {
    assert.ok(skill.slice(0, skill.indexOf("## The worktree binding")).includes(field));
  }
});
