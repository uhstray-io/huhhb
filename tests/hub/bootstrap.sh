#!/usr/bin/env bash
# Exercise catalog and payload fetching by the installed manager without depending on a published branch.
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
manager="$FIXTURE_ROOT/packages/huhhb/bin/hub.sh"
bash "$manager" info grounding --ref "$REV" > "$tmp/output"
grep -q 'Automatic UserPromptSubmit' "$tmp/output"
[[ ! -e .huhhb ]]
if grep -q 'api.github.com' "$REQUESTS"; then exit 1; fi
plan=$(bash "$manager" add grounding)
[[ ! -e .huhhb ]]
[[ $(wc -l < "$REQUESTS") -eq 3 ]]
bash "$manager" add grounding --approve "${plan##* }" >> "$tmp/output"
[[ $(grep -c 'api.github.com' "$REQUESTS") == 2 ]]
grep -Fxq "pin|grounding|direct|$REV" .huhhb/manifest.lock
: > "$REQUESTS"
{
  bash "$manager" status
  bash "$manager" doctor
  bash "$manager" remove grounding --prompt <<< y
} >> "$tmp/output"
[[ ! -s $REQUESTS && ! -e .huhhb/packages/huhhb ]]
echo 'ok - simulated pinned catalog, main resolution and offline operations'
