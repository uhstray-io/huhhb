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
  : > "$tmp/declared"
  while IFS= read -r line || [[ -n $line ]]; do
    IFS='|' read -r kind name rel desc event extra <<< "$line"
    [[ $id == "$name" ]] || fail "wrong package in $line"
    case $kind in
      package) echo "$line" ;;
      source)
        [[ $rel == first-party || $rel == third-party ]] || fail "unknown origin: $rel"
        awk -F'|' 'NF!=9 || $4 !~ /^https:\/\// {exit 1}
          {for(i=1;i<=9;i++) if (!$i) exit 1}
          $3=="third-party" && (length($6)!=40 || $6 !~ /^[0-9a-f]+$/) {exit 1}' <<< "$line" ||
          fail "incomplete provenance: $name"
        echo "$line" ;;
      skill|hook|script|command|config|asset|agent)
        # @ references the existing repository source, avoiding a second copy.
        file="$dir/$rel"
        if [[ $rel == @* ]]; then
          file=${rel#@}
        else
          echo "$rel" >> "$tmp/declared"
        fi
        [[ $rel =~ ^@?[a-z][a-z0-9-]*/[a-zA-Z0-9_./-]+$ && $rel != */.* &&
           -f $file && ! -L $file && -z $extra ]] || fail "invalid file: $rel"
        if [[ $kind == skill ]]; then
          skill=${rel%/*}
          if ! grep -Fqx "name: ${skill##*/}" "$file" || ! grep -Eq '^description: .+' "$file"; then
            fail "missing skill metadata: $rel"
          fi
        fi
        if [[ $kind == hook ]]; then bash -n "$file"; fi
        echo "$kind|$id|$rel|$desc|$(hash "$file")${event:+|$event}" ;;
      *) fail "unknown component: $kind" ;;
    esac
  done < "$dir/manifest"
  if grep -Fqx 'licenses/LICENSE' "$tmp/declared" || grep -q "^source|$id|third-party|" "$dir/manifest"; then
    grep -q "^asset|$id|licenses/LICENSE|" "$dir/manifest" || fail "missing licenses/LICENSE: $id"
  fi
  (cd "$dir" && find . ! -type d ! -path ./manifest | sed 's,^\./,,' | sort) > "$tmp/files"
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
