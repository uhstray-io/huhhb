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
  hub status > /dev/null
}
reject() {
  if "$@" > "$tmp/error" 2>&1; then echo "unexpected success: $*"; exit 1; fi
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
echo 'hook|session|hooks/start.sh|Initialize example|SessionStart' >> "$src/packages/session/manifest"
echo 'echo ready' > "$src/packages/session/hooks/start.sh"
file=$p/skills/alpha/SKILL.md
printf '%s\n' --- 'name: alpha' 'description: Use when testing a local package' --- 'first version' > "$file"
publish
git -C "$src" init -q
git -C "$src" add .
git -C "$src" -c user.name=fixture -c user.email=test@example.invalid -c commit.gpgsign=false commit -qm snapshot
rev=$(git -C "$src" rev-parse HEAD)
mkdir "$tmp/claude" "$tmp/codex"
cd "$tmp/claude"
touch CLAUDE.md
apply add alpha --ref "$rev"
[[ -f .claude/skills/alpha/SKILL.md && ! -e .agents ]]
touch AGENTS.md
apply add session
grep -Fq "pin|alpha|direct|$rev" .huhhb/manifest.lock
cmp .agents/skills/alpha/SKILL.md .claude/skills/alpha/SKILL.md
cmp .codex/hooks.json .claude/settings.json
cd "$tmp/codex"
touch AGENTS.override.md
apply add alpha session
[[ -f .agents/skills/alpha/SKILL.md && -f .codex/hooks.json && ! -e .claude ]]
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
apply add suite other
grep -Fq "pin|alpha|direct|$rev" .huhhb/manifest.lock
grep -q '^pin|session|auto|' .huhhb/manifest.lock
cmp .codex/hooks.json .claude/settings.json
node -e '
const hooks = require("./.codex/hooks.json").hooks
const command = hooks.SessionStart[0].hooks[0].command
if (command !== "bash .huhhb/packages/session/hooks/start.sh") process.exit(1)
'
[[ $(bash .huhhb/packages/session/hooks/start.sh) == ready ]]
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
apply remove session
cmp "$tmp/original" .claude/settings.json
echo '{"unrelated":true,"hooks":{}}' > .claude/settings.json
reject hub add session
grep -q unrelated .claude/settings.json
cp "$tmp/original" .claude/settings.json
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
cp "$p/manifest" "$tmp/alpha.manifest"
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
make_package cycle cycle
reject publish
echo 'ok - digest, existing config, linked destinations and dependency cycles'
