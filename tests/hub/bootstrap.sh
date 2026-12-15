#!/usr/bin/env bash
# Exercise the documented HTTPS bootstrap without depending on a published branch.
set -euo pipefail
cd "$(dirname "$0")/../.."
export FIXTURE_ROOT="$PWD"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export REV=1111111111111111111111111111111111111111
export REQUESTS="$tmp/requests"
unset HUHHB_SOURCE
mkdir "$tmp/project" "$tmp/bin"
cat > "$tmp/bin/curl" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
url= out=
while (( $# )); do
  case $1 in
    -fsSL) ;;
    --proto) [[ $2 == '=https' ]]; shift ;;
    -H) [[ $2 == 'Accept: application/vnd.github.sha' ]]; shift ;;
    -o) out=$2; shift ;;
    https://*) url=$1 ;;
    *) exit 2 ;;
  esac
  shift
done
echo "$url" >> "$REQUESTS"
case $url in
  https://api.github.com/repos/uhstray-io/huhhb/commits/main) echo "$REV" ;;
  "https://raw.githubusercontent.com/uhstray-io/huhhb/$REV/"*)
    path=${url#*"/$REV/"}
    if [[ -z $out ]]; then cat "$FIXTURE_ROOT/$path"; else cp "$FIXTURE_ROOT/$path" "$out"; fi ;;
  *) exit 2 ;;
esac
STUB
chmod +x "$tmp/bin/curl"
export PATH="$tmp/bin:$PATH"
cd "$tmp/project"
# Keep the bootstrap command in the guide executable and tested.
grep '^installer=' "$FIXTURE_ROOT/docs/hub-v2.md" > "$tmp/init"
bash -e "$tmp/init" <<< y > "$tmp/output"
grep -Fxq "pin|huhhb|direct|$REV" .huhhb/manifest.lock
if grep -q 'api.github.com' "$REQUESTS"; then exit 1; fi
manager=.huhhb/packages/huhhb/bin/hub.sh
bash "$manager" add grounding --prompt <<< y >> "$tmp/output"
[[ $(grep -c 'api.github.com' "$REQUESTS") == 1 ]]
grep -Fxq "pin|grounding|direct|$REV" .huhhb/manifest.lock
: > "$REQUESTS"
{
  bash "$manager" status
  bash "$manager" doctor
  bash "$manager" remove grounding huhhb --prompt <<< y
} >> "$tmp/output"
[[ ! -s $REQUESTS && ! -e $manager ]]
echo 'ok - simulated pinned bootstrap, main resolution and offline operations'
