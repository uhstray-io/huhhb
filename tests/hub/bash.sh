#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HUHHB_SOURCE="$tmp/source"
src=$HUHHB_SOURCE
mkdir -p "$src/packages" "$tmp/child repo"
cp -R "$root/packages/huhhb" "$src/packages/"
hub() { bash "$root/packages/huhhb/bin/hub.sh" "$@"; }
publish() { bash "$root/scripts/hub/catalog.sh" "$src" > "$src/catalog.txt"; }
apply() {
  local preview
  preview=$(hub "$@")
  [[ $preview == *'--approve '* ]] || { echo "missing plan: $preview"; exit 1; }
  hub "$@" --approve "${preview##* }" > "$tmp/output"
  # Windows PowerShell reads exactly path and digest after the write tag.
  awk -F'|' '$1=="write" && NF!=3 {print "invalid shared write row: " $2; exit 1}' .huhhb/manifest.lock
  hub status > /dev/null
}
reject() {
  if "$@" > "$tmp/error" 2>&1; then echo "unexpected success: $*"; exit 1; fi
}
file_mode() {
  if [[ $(uname -s) == Darwin ]]; then stat -f '%Lp' "$1"; else stat -c '%a' "$1"; fi
}
check_session() {
  node <<'JS'
const assert = require('node:assert/strict')
const claude = require('./.claude/settings.json')
const action = claude.hooks.SessionStart[0].hooks[0]
assert.match(action.command, /^bash -c '.*CLAUDE_PROJECT_DIR.*' \.huhhb\/packages\/session\/hooks\/start\.sh$/)
action.command = 'bash .huhhb/packages/session/hooks/start.sh'
assert.deepEqual(claude, require('./.codex/hooks.json'))
JS
}
make_package() {
  mkdir -p "$src/packages/$1"
  cat > "$src/packages/$1/manifest" <<EOF
package|$1|1.0.0|$2|Sample $1
source|$1|first-party|https://example.org/test|packages/$1|self|Test|MIT|Copy the sample
EOF
}
make_package alpha -
make_package suite alpha,tools
make_package tools session
make_package session -
make_package other alpha
p=$src/packages/alpha
mkdir -p "$p/skills/alpha" "$src/packages/session/hooks"
echo 'skill|alpha|skills/alpha/SKILL.md|Example' >> "$p/manifest"
echo 'script|alpha|skills/alpha/scripts/run.sh|[executable] Run the named helper' >> "$p/manifest"
echo 'script|alpha|skills/alpha/scripts/ordinary.sh|Use when testing hooks, scripts, and ordinary helpers' >> "$p/manifest"
echo 'hook|session|hooks/start.sh|Initialize example|SessionStart' >> "$src/packages/session/manifest"
echo 'echo ready' > "$src/packages/session/hooks/start.sh"
mkdir -p "$p/skills/alpha/scripts"
file=$p/skills/alpha/SKILL.md
printf '%s\n' --- 'name: alpha' 'description: Use when testing hooks, scripts' 'hooks:' '  Stop:' '    - hooks:' '        - type: command' "          command: 'printf ''a quoted value'' | echo \$HOME'" '          timeout: 600' --- 'first version' > "$file"
printf '%s\n' '#!/bin/sh' 'echo helper' > "$p/skills/alpha/scripts/run.sh"
printf '%s\n' '#!/bin/sh' 'echo ordinary' > "$p/skills/alpha/scripts/ordinary.sh"
chmod 777 "$p/skills/alpha/scripts/run.sh" "$p/skills/alpha/scripts/ordinary.sh"
publish
git -C "$src" init -q
git -C "$src" add .
git -C "$src" -c user.name=fixture -c user.email=test@example.invalid -c commit.gpgsign=false commit -qm snapshot
rev=$(git -C "$src" rev-parse HEAD)
mkdir "$tmp/claude" "$tmp/codex"
# Mask only the final helper copy so temporary directories stay traversable.
mkdir "$tmp/masked-copy" "$tmp/copy-bin"
cat > "$tmp/copy-bin/cp" <<'CP'
#!/bin/sh
case "$1:$2" in
  */stage/.agents/skills/alpha/scripts/run.sh:.huhhb-installing/next) umask 0177 ;;
  */stage/.claude/skills/alpha/scripts/run.sh:.huhhb-installing/next) umask 0377 ;;
esac
exec /bin/cp "$@"
CP
chmod +x "$tmp/copy-bin/cp"
(
  cd "$tmp/masked-copy"
  umask 022
  PATH="$tmp/copy-bin:$PATH" apply add alpha --ref "$rev"
  [[ $(file_mode .agents/skills/alpha/scripts/run.sh) == 700 ]]
  [[ $(file_mode .claude/skills/alpha/scripts/run.sh) == 500 ]]
  [[ $(file_mode .agents/skills/alpha/scripts/ordinary.sh) == 644 ]]
)
echo 'ok - final copy restores only owner execute on declared helpers'
mkdir "$tmp/restrictive"
cd "$tmp/restrictive"
old_umask=$(umask)
umask 077
apply add alpha --ref "$rev"
umask "$old_umask"
[[ $(file_mode .agents/skills/alpha/scripts/run.sh) == 700 ]]
[[ $(file_mode .agents/skills/alpha/scripts/ordinary.sh) == 600 ]]
hub status > /dev/null
(
  git init -q
  git add -f .agents .claude .huhhb
  git -c user.name=fixture -c user.email=test@example.invalid -c commit.gpgsign=false commit -qm installed
  umask 002
  git clone -q . "$tmp/group-checkout"
  cd "$tmp/group-checkout"
  [[ $(file_mode .agents/skills/alpha/scripts/run.sh) == 775 ]]
  [[ $(file_mode .agents/skills/alpha/scripts/ordinary.sh) == 664 ]]
  hub status > /dev/null
  hub doctor > /dev/null
  apply remove alpha
)
echo 'ok - unchanged helpers in a group-writable Git checkout'
cd "$tmp/claude"
touch CLAUDE.md
preview=$(hub add alpha --ref "$rev")
[[ $preview == *"command=printf 'a quoted value' | echo \$HOME"* && $preview == *'timeout=600'* ]]
[[ ${preview#*"command=printf 'a quoted value' | echo \$HOME"} != *"command=printf 'a quoted value' | echo \$HOME"* ]]
old_umask=$(umask)
umask 000
apply add alpha --ref "$rev"
umask "$old_umask"
[[ -f .claude/skills/alpha/SKILL.md && ! -e .agents ]]
[[ -x .claude/skills/alpha/scripts/run.sh && ! -x .claude/skills/alpha/scripts/ordinary.sh ]]
[[ $(file_mode .claude/skills/alpha/scripts/run.sh) == 755 && $(file_mode .claude/skills/alpha/scripts/ordinary.sh) == 644 ]]
[[ ! -e .claude/settings.json ]]
touch AGENTS.md
apply add session
grep -Fq "pin|alpha|direct|$rev" .huhhb/manifest.lock
cmp .agents/skills/alpha/SKILL.md .claude/skills/alpha/SKILL.md
check_session
node -e 'const hooks = require("./.claude/settings.json").hooks; if (hooks.Stop) process.exit(1)'
cd "$tmp/codex"
touch AGENTS.override.md
apply add alpha session
[[ -f .agents/skills/alpha/SKILL.md && -f .codex/hooks.json && ! -e .claude ]]
[[ -x .agents/skills/alpha/scripts/run.sh && ! -x .agents/skills/alpha/scripts/ordinary.sh ]]
preview=$(hub add alpha session)
[[ $preview == *'Stop disclosure alpha skills/alpha/SKILL.md'* ]]
[[ $preview == *'Executable mode alpha skills/alpha/scripts/run.sh'* ]]
chmod g+x .agents/skills/alpha/scripts/ordinary.sh
reject hub status
chmod g-x .agents/skills/alpha/scripts/ordinary.sh
chmod o+w .agents/skills/alpha/scripts/ordinary.sh
reject hub status
chmod o-w .agents/skills/alpha/scripts/ordinary.sh
chmod u+s .agents/skills/alpha/scripts/run.sh
reject hub status
chmod u-s .agents/skills/alpha/scripts/run.sh
hub status > /dev/null
chmod a-x .agents/skills/alpha/scripts/run.sh
reject hub status
chmod a+x .agents/skills/alpha/scripts/run.sh
hub status > /dev/null
echo 'ok - each host separately and a second host joining a pinned project'
cd "$tmp/child repo"
hub list > "$tmp/list"
grep -Fq '| alpha | 1.0.0 |' "$tmp/list"
hub search Alpha SAMPLE > "$tmp/search"
grep -Fq '| 1 | alpha | 1.0.0 |' "$tmp/search"
grep -q '^1 package' "$tmp/search"
hub search '.*' | grep -q '^0 package'
hub info suite > "$tmp/info"
grep -q '^session 1.0.0' "$tmp/info"
grep -q 'Automatic SessionStart' "$tmp/info"
reject hub info unknown
reject hub search
hub doctor | grep -q 'No project packages yet'
mkdir "$tmp/platform"
cat > "$tmp/platform/uname" <<'HOST'
#!/bin/sh
echo "$TEST_HOST"
HOST
chmod +x "$tmp/platform/uname"
for host in Darwin Linux; do
  TEST_HOST="$host" PATH="$tmp/platform:$PATH" hub list > "$tmp/platform-list"
  cmp "$tmp/list" "$tmp/platform-list"
done
for host in MSYS_NT MINGW64_NT CYGWIN_NT Windows_NT Unknown; do
  TEST_HOST="$host" PATH="$tmp/platform:$PATH" reject hub add alpha --prompt
  grep -Eq 'Windows support|unsupported host' "$tmp/error"
done
[[ ! -e .huhhb ]]
echo 'ok - platform dispatch and unsupported host refusal'
reject hub list --prompt
hub outdated | grep -q 'No installed packages'
hub init > "$tmp/plan"
[[ ! -e .huhhb ]]
apply init
bash .huhhb/packages/huhhb/bin/hub.sh status
cmp .agents/skills/huhhb/SKILL.md .claude/skills/huhhb/SKILL.md
apply add alpha --ref "$rev"
[[ -x .agents/skills/alpha/scripts/run.sh ]]
grep -q '^write|\.agents/skills/alpha/scripts/run\.sh|[0-9a-f]*$' .huhhb/manifest.lock
cp .huhhb/manifest.lock "$tmp/old-lock"
awk -F'|' '$1=="write" && $2==".claude/skills/alpha/scripts/run.sh" {$0=$0 "|helper"} {print}' \
  "$tmp/old-lock" > .huhhb/manifest.lock
reject hub status
grep -q 'inconsistent lockfile write mode' "$tmp/error"
cp "$tmp/old-lock" .huhhb/manifest.lock
chmod a-x .claude/skills/alpha/scripts/run.sh
reject hub status
reject hub doctor
reject hub update alpha
reject hub remove alpha
cmp "$tmp/old-lock" .huhhb/manifest.lock
chmod a+x .claude/skills/alpha/scripts/run.sh
hub status > /dev/null
cp .agents/skills/alpha/SKILL.md "$tmp/old-skill"
echo drift >> .agents/skills/alpha/SKILL.md
reject hub status
cp "$tmp/old-skill" .agents/skills/alpha/SKILL.md
hub add alpha | grep 'Already up to date.' > /dev/null
cmp "$tmp/old-lock" .huhhb/manifest.lock
echo 'ok - shared three-field writes retain pinned mode checks on both hosts'
apply add suite other
grep -Fq "pin|alpha|direct|$rev" .huhhb/manifest.lock
grep -q '^pin|session|auto|' .huhhb/manifest.lock
check_session
node -e '
const hooks = require("./.codex/hooks.json").hooks
const command = hooks.SessionStart[0].hooks[0].command
if (command !== "bash .huhhb/packages/session/hooks/start.sh") process.exit(1)
'
[[ $(bash .huhhb/packages/session/hooks/start.sh) == ready ]]
# The previous local installer copied executable hook files as-is.
chmod a+x .huhhb/packages/session/hooks/start.sh
hub doctor > /dev/null
chmod o+w .huhhb/packages/session/hooks/start.sh
reject hub status
chmod o-w .huhhb/packages/session/hooks/start.sh
reject hub remove alpha
reject hub remove session
apply remove suite
[[ ! -e .codex/hooks.json && ! -e .claude/settings.json && ! -e .huhhb/packages/session/hooks/start.sh ]]
apply remove other
installed=.agents/skills/alpha/SKILL.md
cmp "$file" "$installed"
echo 'ok - init, nested dependencies, shared pins, hooks and removal'

mkdir .huhhb-installing
reject hub doctor
rmdir .huhhb-installing
cp .huhhb/manifest.lock "$tmp/valid-lock"
grep -v '^pin|alpha|' "$tmp/valid-lock" > .huhhb/manifest.lock
reject hub doctor
cp "$tmp/valid-lock" .huhhb/manifest.lock
echo 'second version' >> "$file"
publish
hub outdated alpha | grep -q 'alpha 1.0.0 -> 1.0.0 (changed)'
sed 's/1.0.0/1.0.1/' "$p/manifest" > "$tmp/m"
mv "$tmp/m" "$p/manifest"
publish
cp .huhhb/manifest.lock "$tmp/unchanged"
hub outdated alpha | grep -q 'alpha 1.0.0 -> 1.0.1 (changed)'
hub outdated huhhb | grep -q '(unchanged)'
reject hub outdated unknown
hub doctor | grep -q 'hashes match'
cmp .huhhb/manifest.lock "$tmp/unchanged"
preview=$(hub update alpha)
[[ $preview == *'+second version'* ]]
reject hub update alpha --approve stale
apply update alpha
cmp "$file" "$installed"
sed 's/\[executable\] Run the named helper/Run the named helper/' "$p/manifest" > "$tmp/m"
mv "$tmp/m" "$p/manifest"
publish
preview=$(hub update alpha)
[[ $preview == *'executable script alpha skills/alpha/scripts/run.sh'* ]]
cp "$src/catalog.txt" "$tmp/mode-change"
sed 's/|Run the named helper|/|[executable] Renamed helper|/' "$tmp/mode-change" > "$src/catalog.txt"
reject hub update alpha --approve "${preview##* }"
grep -q 'plan changed' "$tmp/error"
[[ -x .agents/skills/alpha/scripts/run.sh ]]
cp "$tmp/mode-change" "$src/catalog.txt"
apply update alpha
[[ ! -x .agents/skills/alpha/scripts/run.sh && ! -x .claude/skills/alpha/scripts/run.sh ]]
sed 's/script|alpha|skills\/alpha\/scripts\/run.sh|Run the named helper/script|alpha|skills\/alpha\/scripts\/run.sh|[executable] Run the named helper/' "$p/manifest" > "$tmp/m"
mv "$tmp/m" "$p/manifest"
publish
apply update alpha
[[ -x .agents/skills/alpha/scripts/run.sh && -x .claude/skills/alpha/scripts/run.sh ]]
echo 'local' >> "$installed"
reject hub status
reject hub doctor
reject hub update alpha
reject hub remove alpha
cp "$file" "$installed"
apply update alpha --ref "$rev"
grep -q 'first version' "$installed"
if grep -q second "$installed"; then exit 1; fi
mv "$p" "$tmp/retired"
reject publish
for name in suite other; do mv "$src/packages/$name" "$tmp/$name"; done
publish
reject hub update alpha
hub outdated alpha | grep -q '(unavailable)'
hub status > /dev/null
[[ -f $installed ]]
apply remove alpha
apply add alpha --ref "$rev"
grep -q 'first version' "$installed"
apply remove alpha
mv "$tmp/retired" "$p"
publish
echo 'ok - updates, local drift, stale approvals and historical commits'

preview=$(hub add alpha)
echo tampered >> "$file"
reject hub add alpha --approve "${preview##* }"
[[ ! -e $installed ]]
mkdir -p .claude
printf '{"unrelated":true}' > .claude/settings.json
cp .claude/settings.json "$tmp/original"
apply add session
node -e 'if (!require("./.claude/settings.json").unrelated) process.exit(1)'
awk -F'|' '$1=="write" && $2==".claude/settings.json" {$0=$0 "|ordinary"} {print}' \
  .huhhb/manifest.lock > "$tmp/legacy-lock"
cat "$tmp/legacy-lock" > .huhhb/manifest.lock
hub status > /dev/null
apply remove session
cmp "$tmp/original" .claude/settings.json
echo '{"unrelated":true,"hooks":{}}' > .claude/settings.json
apply add session
grep -q unrelated .claude/settings.json
apply remove session
printf '{"unrelated":true,"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"echo prior guard"}]}]}}' > .claude/settings.json
cp .claude/settings.json "$tmp/original"
cp .huhhb/manifest.lock "$tmp/lock"
rmdir .huhhb/packages/session/hooks
touch .huhhb/packages/session/hooks
preview=$(hub add session)
reject hub add session --approve "${preview##* }"
cmp "$tmp/original" .claude/settings.json
cmp "$tmp/lock" .huhhb/manifest.lock
[[ ! -e .codex/hooks.json && ! -e .huhhb-installing ]]
echo 'ok - preserving settings and rollback after a mid-install failure'
ln -s "$tmp" .agents/skills/redirect
sed 's,skills/alpha/,skills/redirect/,g' "$src/catalog.txt" > "$tmp/redirect"
mv "$tmp/redirect" "$src/catalog.txt"
reject hub add alpha
cp "$file" "$tmp/valid"
printf '%s\n' --- 'name: alpha' --- 'description: Use when hidden in body' > "$file"
reject publish
printf '%s\n' --- 'name: alpha' 'description: Use when malformed: example' --- > "$file"
reject publish
cp "$tmp/valid" "$file"
invalid_hook() {
  printf '%s\n' --- 'name: alpha' 'description: Use when testing hooks, scripts' "$@" --- body > "$file"
  reject publish
}
invalid_hook 'hooks: {Stop: [{command: "echo unsafe"}]}'
invalid_hook '"hooks": {}'
invalid_hook '"hoo\u006bs": {Stop: []}'
invalid_hook 'hooks: &stop [*stop]'
invalid_hook '<<: {hooks: *stop}'
invalid_hook '? hooks' ': {Stop: []}'
invalid_hook '!!str hooks: remove'
invalid_hook '  hooks: []'
printf '%s\n' --- 'name: alpha' 'description: Use when testing hooks, scripts' 'hooks:' '  Stop:' '    - hooks:' '        - type: command' '          command: "echo unsupported quote"' '          timeout: 600' --- body > "$file"
reject publish
cp "$tmp/valid" "$file"
publish
cp "$src/catalog.txt" "$tmp/valid-catalog"
awk -F'|' 'BEGIN {OFS="|"} $1=="skill" && $2=="alpha" {$4="[executable] invalid skill marker"} {print}' \
  "$src/catalog.txt" > "$tmp/invalid-catalog"
cp "$tmp/invalid-catalog" "$src/catalog.txt"
mkdir -p "$tmp/invalid-catalog-project"
cd "$tmp/invalid-catalog-project"
reject hub add alpha
grep -q 'invalid executable' "$tmp/error"
cp "$tmp/valid-catalog" "$src/catalog.txt"
mkdir -p "$src/skills/alpha/scripts"
cp "$p/skills/alpha/scripts/run.sh" "$src/skills/alpha/scripts/run.sh"
awk -F'|' 'BEGIN {OFS="|"} $1=="script" && $2=="alpha" {$3="@skills/alpha/scripts/run.sh"} {print}' \
  "$src/catalog.txt" > "$tmp/shared-executable"
cp "$tmp/shared-executable" "$src/catalog.txt"
reject hub add alpha
grep -q 'invalid executable helper' "$tmp/error"
cp "$tmp/valid-catalog" "$src/catalog.txt"
awk -F'|' 'BEGIN {OFS="|"} $1=="script" && $2=="alpha" {$4="[executable]  "} {print}' \
  "$src/catalog.txt" > "$tmp/empty-executable"
cp "$tmp/empty-executable" "$src/catalog.txt"
reject hub add alpha
grep -q 'empty executable description' "$tmp/error"
cp "$tmp/valid-catalog" "$src/catalog.txt"
awk -F'|' 'BEGIN {OFS="|"} $1=="skill" && $2=="alpha" {sub(/ \[embedded Stop hook:.*/,"",$4)} {print}' \
  "$src/catalog.txt" > "$tmp/missing-disclosure"
cp "$tmp/missing-disclosure" "$src/catalog.txt"
mkdir -p "$tmp/missing-disclosure-project"
cd "$tmp/missing-disclosure-project"
preview=$(hub add alpha)
[[ $preview != *'Stop disclosure alpha skills/alpha/SKILL.md'* ]]
reject hub add alpha --approve "${preview##* }"
[[ ! -e .huhhb && ! -e .agents && ! -e .claude ]]
grep -q 'missing or mismatched automation disclosure' "$tmp/error"
cp "$tmp/valid-catalog" "$src/catalog.txt"
cd "$tmp/child repo"
cp "$p/manifest" "$tmp/alpha.manifest"
mkdir "$p/skills/alpha/inner"
printf '%s\n' --- 'name: inner' 'description: Use when testing nested paths' --- > "$p/skills/alpha/inner/SKILL.md"
echo 'skill|alpha|skills/alpha/inner/SKILL.md|Nested skill' >> "$p/manifest"
reject publish
grep -Fq 'invalid skill path: skills/alpha/inner/SKILL.md' "$tmp/error"
rm "$p/skills/alpha/inner/SKILL.md"
rmdir "$p/skills/alpha/inner"
cp "$tmp/alpha.manifest" "$p/manifest"
mkdir -p "$p/references"
echo reference > "$p/references/notes.md"
echo 'script|alpha|references/notes.md|[executable] Invalid helper path' >> "$p/manifest"
reject publish
cp "$tmp/alpha.manifest" "$p/manifest"
echo empty > "$p/skills/alpha/scripts/empty.sh"
echo 'script|alpha|skills/alpha/scripts/empty.sh|[executable] ' >> "$p/manifest"
reject publish
cp "$tmp/alpha.manifest" "$p/manifest"
rm -rf "$p/references" "$p/skills/alpha/scripts/empty.sh"
echo 'script|alpha|@skills/alpha/scripts/run.sh|[executable] Shared executable helper' >> "$p/manifest"
reject publish
cp "$tmp/alpha.manifest" "$p/manifest"
echo 'asset|alpha|@skills/other/notes.md|Shared source' >> "$p/manifest"
mkdir -p "$src/skills/other"
touch "$src/skills/other/notes.md"
reject publish
sed 's,packages/alpha,packages/other,' "$tmp/alpha.manifest" > "$p/manifest"
reject publish
cp "$tmp/alpha.manifest" "$p/manifest"
touch "$p/unlisted"
reject publish
mv "$p/unlisted" "$tmp/unlisted"
publish
echo 'ok - package boundaries, first-party provenance and complete manifests'
mkdir -p "$tmp/remote/packages/remote/skills/remote/scripts" "$tmp/remote-bin" "$tmp/remote-project"
printf '%s\n' '#!/bin/sh' 'echo from curl' > "$tmp/remote/payload"
chmod 777 "$tmp/remote/payload"
remote_digest=$(if command -v sha256sum >/dev/null; then sha256sum < "$tmp/remote/payload"; else shasum -a 256 < "$tmp/remote/payload"; fi | cut -d ' ' -f1)
cat > "$tmp/remote/catalog.txt" <<EOF
package|remote|1.0.0|-|Remote fixture
source|remote|third-party|https://example.org/remote|skills/remote|$rev|Test fixture|MIT|Use the disposable curl fixture
script|remote|skills/remote/scripts/run.sh|[executable] Remote helper fixture|$remote_digest
EOF
cat > "$tmp/remote-bin/curl" <<'CURL'
#!/bin/sh
while [ "$#" -gt 0 ]; do
  case $1 in
    -o) out=$2; shift 2 ;;
    https://*) url=$1; shift ;;
    *) shift ;;
  esac
done
case $url in
  */catalog.txt) cp "$REMOTE_FIXTURE/catalog.txt" "$out" ;;
  */skills/remote/scripts/run.sh) cp "$REMOTE_FIXTURE/payload" "$out" ;;
  */skills/remote/scripts/zz/fail.sh) cp "$REMOTE_FIXTURE/failpayload" "$out" ;;
  *) exit 1 ;;
esac
CURL
chmod +x "$tmp/remote-bin/curl"
remote_hub() {
  env HUHHB_SOURCE= REMOTE_FIXTURE="$tmp/remote" PATH="$tmp/remote-bin:$PATH" \
    bash "$root/packages/huhhb/bin/hub.sh" "$@"
}
remote_reject() {
  if remote_hub "$@" > "$tmp/remote-error" 2>&1; then echo "unexpected success: $*"; exit 1; fi
}
cd "$tmp/remote-project"
remote_ref=0123456789abcdef0123456789abcdef01234567
preview=$(remote_hub add remote --ref "$remote_ref")
old_umask=$(umask)
umask 000
remote_hub add remote --ref "$remote_ref" --approve "${preview##* }" > "$tmp/remote-output"
umask "$old_umask"
# Reconstruct the previous manager's token for the same fresh install.
legacy_token=$(node - "$PWD" <<'JS'
const sha = data => require('node:crypto').createHash('sha256').update(data).digest('hex')
const lock = require('node:fs').readFileSync('.huhhb/manifest.lock')
console.log(sha([process.argv[2], 'add', 'remote', '', sha(''), sha(lock), sha(''), ''].join('\n')))
JS
)
[[ ${preview##* } != "$legacy_token" ]]
[[ -x .agents/skills/remote/scripts/run.sh ]]
[[ $(file_mode .agents/skills/remote/scripts/run.sh) == 755 ]]
cmp "$tmp/remote/payload" .agents/skills/remote/scripts/run.sh
cp .agents/skills/remote/scripts/run.sh "$tmp/remote-installed"
printf '%s\n' '#!/bin/sh' 'echo changed' > "$tmp/remote/payload"
chmod 777 "$tmp/remote/payload"
printf '%s\n' '#!/bin/sh' 'echo late write' > "$tmp/remote/failpayload"
remote_digest=$(if command -v sha256sum >/dev/null; then sha256sum < "$tmp/remote/payload"; else shasum -a 256 < "$tmp/remote/payload"; fi | cut -d ' ' -f1)
fail_digest=$(if command -v sha256sum >/dev/null; then sha256sum < "$tmp/remote/failpayload"; else shasum -a 256 < "$tmp/remote/failpayload"; fi | cut -d ' ' -f1)
cat > "$tmp/remote/catalog.txt" <<EOF
package|remote|1.0.1|-|Remote fixture
source|remote|third-party|https://example.org/remote|skills/remote|$rev|Test fixture|MIT|Use the disposable curl fixture
script|remote|skills/remote/scripts/run.sh|[executable] Remote helper fixture|$remote_digest
script|remote|skills/remote/scripts/zz/fail.sh|[executable] Rollback fixture|$fail_digest
EOF
printf '%s\n' blocked > .agents/skills/remote/scripts/zz
preview=$(remote_hub update remote --ref 1123456789abcdef0123456789abcdef01234567)
remote_reject update remote --ref 1123456789abcdef0123456789abcdef01234567 --approve "${preview##* }"
cmp "$tmp/remote-installed" .agents/skills/remote/scripts/run.sh
[[ -x .agents/skills/remote/scripts/run.sh && ! -e .huhhb-installing ]]
echo 'ok - executable mode from a disposable remote curl fixture'
make_package cycle cycle
reject publish
echo 'ok - digest, existing config, linked destinations and dependency cycles'
node "$root/tests/hub/project-hooks.ts"
