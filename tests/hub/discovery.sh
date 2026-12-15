#!/usr/bin/env bash
# Optional local smoke test. Neither CLI receives a model prompt.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HUHHB_SOURCE="$tmp/source"
demo=$HUHHB_SOURCE/packages/demo
mkdir -p "$tmp/config" "$tmp/project" "$demo/hooks"
cp -R "$root/packages/huhhb" "$HUHHB_SOURCE/packages/"
cat > "$demo/manifest" <<'EOF'
package|demo|1.0.0|-|Discovery fixture
source|demo|first-party|https://example.org/demo|packages/demo|self|Test|MIT|Copy the sample
hook|demo|hooks/start.sh|Write a marker|SessionStart
EOF
echo 'echo ready > seen' > "$demo/hooks/start.sh"
bash "$root/scripts/hub/catalog.sh" "$HUHHB_SOURCE" > "$HUHHB_SOURCE/catalog.txt"
export CODEX_HOME="$tmp/config" CLAUDE_CONFIG_DIR="$tmp/config"
cd "$tmp/project"
git init -q
printf '[projects."%s"]\ntrust_level = "trusted"\n' "$(pwd -P)" > "$CODEX_HOME/config.toml"
bash "$HUHHB_SOURCE/packages/huhhb/bin/hub.sh" add huhhb demo --prompt <<< y > "$tmp/install"
{
  echo '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"hub-test","version":"1"},"capabilities":{"experimentalApi":true}}}'
  sleep 1
  echo '{"method":"initialized"}'
  echo '{"id":2,"method":"skills/list","params":{}}'
  echo '{"id":3,"method":"hooks/list","params":{}}'
  sleep 3
} | codex app-server > "$tmp/codex"
grep -Fq '/.agents/skills/huhhb/SKILL.md' "$tmp/codex"
grep -Fq 'bash .huhhb/packages/demo/hooks/start.sh' "$tmp/codex"
echo 'Codex discovered huhhb and the project hook'
echo '{"type":"control_request","request_id":"test","request":{"subtype":"initialize"}}' |
  claude -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence > "$tmp/claude"
grep -Fq '"name":"huhhb"' "$tmp/claude"
grep -qx ready seen
echo 'Claude Code discovered huhhb and ran the test hook'
