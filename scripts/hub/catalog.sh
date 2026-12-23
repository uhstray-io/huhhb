#!/usr/bin/env bash
# Compile human-edited package manifests into the portable consumer catalog.
set -euo pipefail
export LC_ALL=C
cd "${1:-$(dirname "$0")/../..}"
hash() {
  if command -v sha256sum >/dev/null; then sha256sum < "$1"
  else shasum -a 256 < "$1"; fi | cut -d ' ' -f1
}
fail() { echo "$*" >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for dir in packages/*; do
  id=${dir##*/}
  [[ -d $dir && ! -L $dir && -f $dir/manifest && ! -L $dir/manifest ]] || fail "invalid package: $dir"
  [[ $id =~ ^[a-z][a-z0-9-]*$ ]] || fail "invalid name: $id"
  grep -q "^package|$id|" "$dir/manifest" || fail "missing package: $id"
  grep -q "^source|$id|" "$dir/manifest" || fail "missing source: $id"
  origin=$(awk -F'|' '$1=="source" { print $3 }' "$dir/manifest")
  : > "$tmp/declared"
  while IFS= read -r line || [[ -n $line ]]; do
    IFS='|' read -r kind name rel desc event extra <<< "$line"
    [[ $id == "$name" ]] || fail "wrong package in $line"
    case $kind in
      package) echo "$line" ;;
      source)
        [[ $rel == first-party || $rel == third-party ]] || fail "unknown origin: $rel"
        if [[ $rel == first-party ]]; then
          IFS='|' read -r _ _ _ _ directory revision _ <<< "$line"
          [[ $directory == "$dir" && $revision == self ]] || fail "first-party source must be $dir at self"
        fi
        echo "$line" ;;
      skill|hook|script|command|config|asset|agent)
        file="$dir/$rel"
        echo "$rel" >> "$tmp/declared"
        [[ $rel =~ ^[a-z][a-z0-9-]*/[a-zA-Z0-9_./-]+$ && $rel != */.* &&
           -f $file && ! -L $file && -z $extra ]] || fail "invalid file: $rel"
        # Check the source layout before the installer trusts the record kind.
        if [[ $rel =~ ^agents/[^/]+\.(toml|md)$ && $kind != agent ]]; then
          fail "$id: declare $rel as agent for host registration"
        fi
        if [[ $rel =~ ^skills/[^/]+/agents/([^/]+\.(toml|md))$ ]]; then
          # Preserve vendored files. Host registration filenames use hyphens.
          target="agents/${BASH_REMATCH[1]//_/-}"
          # A registered profile resolves skill references from the host's agents/ directory.
          expected=$file
          if grep -Fq '](../reference/' "$file"; then
            owner=${rel#skills/}
            links="../skills/${owner%%/*}/reference/"
            if [[ $target == *.toml ]]; then links="../../.agents/skills/${owner%%/*}/reference/"; fi
            expected="$tmp/profile"
            sed "s|](\\.\\./reference/|]($links|g" "$file" > "$expected"
          fi
          if [[ ! -f $dir/$target || -L $dir/$target ]] || ! cmp -s "$expected" "$dir/$target"; then
            fail "$id: $rel needs a matching agent record and registered file at $target"
          fi
        fi
        case $rel in
          hooks/*.sh) [[ $kind == hook ]] || fail "$id: declare $rel as hook with an event" ;;
          *.[cC][mM][dD]|*.[bB][aA][tT]|*.[pP][sS]1|bin/*.sh|scripts/*.sh|skills/*/scripts/*.sh|skills/*/scripts/*.bash)
            [[ $kind == script ]] || fail "$id: declare $rel as script for the approval preview" ;;
        esac
        if [[ $kind == skill ]]; then
          [[ $rel =~ ^skills/([a-z][a-z0-9-]*)/SKILL\.md$ ]] || fail "invalid skill path: $rel"
          skill=${BASH_REMATCH[1]}
          # Hub owns the parser so discovery and installation apply one rule.
          disclosure=$(bash "$PWD/packages/huhhb/bin/hub.sh" --skill-disclosure "$file" "$skill" "$origin") ||
            fail "invalid skill metadata or embedded automation: $rel"
          desc="$desc$disclosure"
        fi
        if [[ $desc == '[executable] '* ]]; then
          [[ ( $kind == script || $kind == asset ) &&
             $rel =~ ^skills/[a-z][a-z0-9-]*/[A-Za-z0-9_./-]+$ &&
             $rel != */SKILL.md && $rel != *//* ]] ||
            fail "invalid executable helper: $rel"
          [[ ${desc#'[executable] '} =~ [^[:space:]] ]] || fail "empty executable description: $rel"
        elif [[ $desc == *'[executable]'* ]]; then
          fail "invalid executable marker: $rel"
        fi
        if [[ $kind == hook ]]; then bash -n "$file"; fi
        echo "$kind|$id|$rel|$desc|$(hash "$file")${event:+|$event}" ;;
      *) fail "unknown component: $kind" ;;
    esac
  done < "$dir/manifest"
  if grep -Fqx 'licenses/LICENSE' "$tmp/declared" || [[ $origin == third-party ]]; then
    grep -q "^asset|$id|licenses/LICENSE|" "$dir/manifest" || fail "missing licenses/LICENSE: $id"
  fi
  # Host metadata is consumed at plugin install time, never copied to a project.
  (cd "$dir"
   if [[ $id == huhhb && -f .claude-plugin/plugin.json && ! -L .claude-plugin/plugin.json ]]; then
     find . ! -type d ! -path ./manifest ! -path ./.claude-plugin/plugin.json
   else
     find . ! -type d ! -path ./manifest
   fi
  ) | sed 's,^\./,,' | sort > "$tmp/files"
  sort -o "$tmp/declared" "$tmp/declared"
  diff -u "$tmp/files" "$tmp/declared" >&2 || fail "inventory mismatch in $dir"
done > "$tmp/catalog"
mkdir "$tmp/project"
mv "$tmp/catalog" "$tmp/catalog.txt"
root=$PWD
names=()
while IFS='|' read -r kind name _; do
  if [[ $kind == package ]]; then names+=("$name"); fi
done < "$tmp/catalog.txt"
(cd "$tmp/project" && HUHHB_SOURCE=$tmp bash "$root/packages/huhhb/bin/hub.sh" add "${names[@]}" >/dev/null)
cat "$tmp/catalog.txt"
