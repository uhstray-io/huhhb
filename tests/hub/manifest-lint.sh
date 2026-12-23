#!/usr/bin/env bash
# Exercise the publication gate and host routing without invoking any payload.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HUHHB_SOURCE="$tmp/source"
pkg=$HUHHB_SOURCE/packages/demo
mkdir -p "$pkg/agents" "$pkg/skills/demo/agents" "$pkg/skills/demo/scripts" "$tmp/project"
cp -R "$root/packages/huhhb" "$HUHHB_SOURCE/packages/"
cd "$tmp/project"
git init -q
manifest=$pkg/manifest
catalog() { bash "$root/scripts/hub/catalog.sh" "$HUHHB_SOURCE" > "$HUHHB_SOURCE/catalog.txt"; }
reject() {
  if catalog 2>"$tmp/error"; then echo "Accepted invalid manifest: $1"; exit 1; fi
  grep -Fq "$1" "$tmp/error" || { cat "$tmp/error"; exit 1; }
}
cat > "$manifest" <<'MANIFEST'
package|demo|1.0.0|-|Agent routing fixture
source|demo|first-party|https://example.org/demo|packages/demo|self|Test|MIT|Fixture
skill|demo|skills/demo/SKILL.md|Demo
asset|demo|skills/demo/agents/openai.yaml|Skill metadata
asset|demo|skills/demo/agents/demo_review.toml|Preserved upstream definition
MANIFEST
printf '%s\n' --- 'name: demo' 'description: Use when checking installation.' --- > "$pkg/skills/demo/SKILL.md"
echo 'interface: {}' > "$pkg/skills/demo/agents/openai.yaml"
echo 'name = "demo_review"' > "$pkg/skills/demo/agents/demo_review.toml"
reject 'needs a matching agent record'
echo 'agent|demo|agents/demo-review.toml|Review on request' >> "$manifest"
echo 'name = "stale"' > "$pkg/agents/demo-review.toml"
reject 'needs a matching agent record'
cp "$pkg/skills/demo/agents/demo_review.toml" "$pkg/agents/demo-review.toml"
echo '# [guide](../reference/guide.md)' >> "$pkg/skills/demo/agents/demo_review.toml"
reject 'needs a matching agent record'
echo '# [guide](../../.agents/skills/demo/reference/guide.md)' >> "$pkg/agents/demo-review.toml"
printf '%s\n' --- 'name: demo-review' 'description: Review on request' --- > "$pkg/agents/demo-review.md"
echo 'asset|demo|agents/demo-review.md|Review on request' >> "$manifest"
reject 'as agent'
sed 's/^asset|demo|agents/agent|demo|agents/' "$manifest" > "$tmp/base"
for rel in skills/demo/scripts/run.cmd skills/demo/scripts/run.PS1 skills/demo/scripts/run.sh hooks/start.sh; do
  mkdir -p "$pkg/${rel%/*}"
  echo 'exit 42' > "$pkg/$rel"
  cp "$tmp/base" "$manifest"
  echo "asset|demo|$rel|Upstream file" >> "$manifest"
  reject "declare $rel as"
  rm "$pkg/$rel"
done
cp "$tmp/base" "$manifest"
echo 'script|demo|skills/demo/scripts/run.cmd|Windows helper on request' >> "$manifest"
echo 'exit 42' > "$pkg/skills/demo/scripts/run.cmd"
catalog
hub() { bash "$root/packages/huhhb/bin/hub.sh" "$@"; }
hub add demo --agents codex,claude --prompt <<< y > "$tmp/preview"
cmp "$pkg/agents/demo-review.toml" .codex/agents/demo-review.toml
cmp "$pkg/agents/demo-review.md" .claude/agents/demo-review.md
[[ ! -e .claude/agents/demo-review.toml && ! -e .codex/agents/demo-review.md ]]
hub remove demo --prompt <<< y > /dev/null
[[ ! -e .codex/agents/demo-review.toml && ! -e .claude/agents/demo-review.md ]]
echo 'ok - manifest categories, registration and removal'
