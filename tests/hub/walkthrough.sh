#!/usr/bin/env bash
# Run the documented Bash blocks in sequence with a disposable project.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export TMPDIR="$tmp" HOME="$tmp/home"
mkdir "$HOME"
awk '/^```bash$/ {copy=1;next} /^```$/ {copy=0} copy' WALKTHROUGH.md > "$tmp/steps"
cat >> "$tmp/steps" <<'CHECK'
[[ -f "$project/.huhhb/manifest.lock" ]]
[[ -z $(find "$project/.agents" "$project/.claude" "$project/.codex" "$project/.huhhb/packages" -type f) ]]
CHECK
# Five interactive approvals. Extra unexpected prompts should fail on EOF.
printf 'y\ny\ny\ny\ny\n' | bash -eo pipefail "$tmp/steps" > "$tmp/log" || { cat "$tmp/log"; exit 1; }
for expected in 'huhhb-search/SKILL.md' 'Automatic UserPromptSubmit' 'Managed file hashes match' \
  'Warning: includes dependent packages' '+ evolve-suite (direct)' ' (auto)' \
  ' (unchanged)' 'Already up to date.' 'No installed packages.'; do
  grep -Fq "$expected" "$tmp/log" || { echo "Missing walkthrough result: $expected"; exit 1; }
done
echo 'ok - all walkthrough commands and approval prompts'
