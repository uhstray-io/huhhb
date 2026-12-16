#!/usr/bin/env bash
# Run from the consuming project. Keep this file standalone for bootstrap.
set -euo pipefail
export LC_ALL=C
unset CDPATH
die() { printf 'huhhb: %s\n' "$*" >&2; exit 1; }
# Reject accidental invocation through Windows shell emulation.
case $(uname -s) in
  Darwin|Linux) ;;
  MINGW*|MSYS*|CYGWIN*|Windows*) die 'Windows support uses bin/hub.ps1 with Windows PowerShell 5.1.' ;;
  *) die 'unsupported host, expected macOS or Linux' ;;
esac
hash() {
  if command -v sha256sum >/dev/null; then sha256sum < "$1"
  else shasum -a 256 < "$1"; fi | cut -d ' ' -f1
}

action=${1:-help}
case $action in
  help|-h|--help)
    echo 'hub.sh list | search TEXT | info NAME | status | doctor | outdated [NAME...]'
    echo 'hub.sh init | add NAME... | update NAME... | remove NAME...'
    echo 'Changes preview by default. Use --prompt to confirm or --approve with the reviewed digest.'
    echo 'Options: --ref FULL_COMMIT, --agents codex,claude, --approve PLAN_SHA256, --prompt'
    exit ;;
  init|list|search|info|status|doctor|outdated|add|update|remove) shift ;;
  *) die "unknown action: $action" ;;
esac
names="" query="" ref="" approval="" agents="" prompt=""
while (( $# )); do
  case $1 in
    --ref) ref=${2:?missing revision}; shift ;;
    --approve) approval=${2:?missing approval}; shift ;;
    --prompt) prompt=1 ;;
    --agents) agents=${2:?missing agents}; shift ;;
    --*) die "unknown option: $1" ;;
    *) if [[ $action == search ]]; then
         query="${query:+$query }$1"
         shift
         continue
       fi
       [[ $1 =~ ^[a-z][a-z0-9-]*$ ]] || die "invalid package: $1"
       names="${names:+$names,}$1" ;;
  esac
  shift
done
if [[ $action == init ]]; then
  [[ -z $names ]] || die 'init takes no packages'
  action=add names=huhhb
fi
case $action in
  list|status|doctor) [[ -z $names ]] || die "$action takes no packages" ;;
  search) [[ $query =~ [^[:space:]] ]] || die 'provide search text' ;;
  info) [[ -n $names && $names != *,* ]] || die 'name one package' ;;
  outdated) ;;
  *) [[ -n $names ]] || die 'name at least one package' ;;
esac
case $action in
  list|search|info|outdated|status|doctor)
    [[ -z $prompt$approval$agents ]] || die "$action is read-only" ;;
esac
[[ -z $ref || $ref =~ ^[0-9a-f]{40}$ ]] || die 'provide a full commit hash'
[[ -z $ref || ( $action != remove && $action != status && $action != doctor ) ]] || die 'unexpected --ref'
case $agents in
  '') [[ ! -d .codex && ! -d .agents && ! -f AGENTS.md && ! -f AGENTS.override.md ]] || agents=codex
      [[ ! -d .claude && ! -f CLAUDE.md ]] || agents="${agents:+$agents,}claude"
      agents=${agents:-codex,claude} ;;
  claude,codex) agents=codex,claude ;;
  codex|claude|codex,claude) ;;
  *) die 'choose codex, claude or codex,claude' ;;
esac

tmp=$(mktemp -d)
lock=.huhhb/manifest.lock
busy="" rollback=""
cleanup() {
  if [[ -n $rollback ]]; then
    while IFS= read -r path; do
      if [[ -f $tmp/backup/$path ]]; then
        cp -p "$tmp/backup/$path" "$path" || return 1
      else
        rm -f "$path"
      fi
    done < "$tmp/journal"
  fi
  if [[ -n $busy ]]; then
    rm -f .huhhb-installing/next
    rmdir .huhhb-installing
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

# Only touch paths reserved by the package layout. Never follow project links.
check_path() {
  local part=$1
  [[ $part =~ ^(\.(agents|claude)/skills/|\.huhhb/packages/)[a-z0-9-]+/[A-Za-z0-9_./-]+$ ||
     $part =~ ^\.claude/agents/[a-z0-9-]+\.md$ || $part =~ ^\.codex/agents/[a-z0-9-]+\.toml$ ||
     $part == .claude/settings.json || $part == .codex/hooks.json ||
     $part == .huhhb/manifest.lock ]] || die "unexpected path: $part"
  [[ $part != */.* && $part != *//* ]] || die "invalid path: $part"
  while :; do
    [[ ! -L $part ]] || die "linked path: $part"
    [[ $part == */* ]] || break
    part=${part%/*}
  done
}
check_path "$lock"
: > "$tmp/old"
if [[ -f $lock ]]; then cp "$lock" "$tmp/old"; fi
verify() {
  local kind path digest changed=0
  while IFS='|' read -r kind path digest; do
    [[ $kind == write ]] || continue
    check_path "$path"
    if [[ ! -f $path || $(hash "$path") != "$digest" ]]; then
      printf 'Local change or missing file: %s\n' "$path" >&2
      changed=1
    fi
  done < "$tmp/old"
  [[ $changed == 0 ]] || die 'resolve the reported differences before proceeding'
}
if [[ $action == status || $action == doctor ]]; then
  if [[ $action == doctor ]]; then
    echo "Detected agents: $agents"
    [[ ! -e .huhhb-installing ]] || die 'installation marker present. Check for an active or interrupted operation.'
    if [[ ! -e $lock && ! -d .huhhb/packages ]]; then
      echo 'No project packages yet. Verify the project root if you expected an installation.'
      exit
    fi
    [[ -s $tmp/old ]] || die 'missing or empty lockfile. Review project history before making changes.'
    awk -F'|' '
      $1=="agents" { hosts=$2 }
      $1=="package" { pkg[$2]++; deps[$2]=$4 }
      $1=="pin" { pin[$2]++ }
      $1=="write" { files++ }
      END {
        if (!hosts) exit 1
        for (id in pkg) {
          if (pkg[id]!=1 || pin[id]!=1) exit 1
          if (deps[id]=="-") continue
          n=split(deps[id],needed,",")
          for (i=1;i<=n;i++) if (!(needed[i] in pkg)) exit 1
        }
        for (id in pin) if (!(id in pkg)) exit 1
        print "Installed agents: " hosts
        print "Tracked files: " files+0
      }' "$tmp/old" || die 'inconsistent lockfile. Review the committed copy before restoring it.'
    verify
    echo 'Managed file hashes match. Reload the agents and check project trust if skills are missing.'
  else
    awk -F'|' '
      $1=="agents" {print "Agents: " $2}
      $1=="package" {version[$2]=$3}
      $1=="pin" {print $2 " " version[$2] " (" $3 ") " $4; count++}
      END { if (!count) print "No installed packages." }' "$tmp/old"
    verify
  fi
  exit
fi

src=${HUHHB_SOURCE:-}
repo=uhstray-io/huhhb
fetch() {
  local path=$1 out=$2
  if [[ -z $src ]]; then
    curl -fsSL --proto '=https' "https://raw.githubusercontent.com/$repo/$ref/$path" -o "$out"
  elif [[ $ref == local-* || -z $ref ]]; then
    cp "$src/$path" "$out"
  else
    git -C "$src" show "$ref:$path" > "$out"
  fi
}
: > "$tmp/catalog"
if [[ $action != remove ]]; then
  if [[ -z $src && -z $ref ]]; then
    ref=$(curl -fsSL --proto '=https' -H 'Accept: application/vnd.github.sha' \
      "https://api.github.com/repos/$repo/commits/main")
    [[ $ref =~ ^[0-9a-f]{40}$ ]] || die 'cannot resolve main, supply --ref'
  fi
  fetch catalog.txt "$tmp/catalog"
  ref=${ref:-local-$(hash "$tmp/catalog")}
fi
case $action in
  list|search)
    QUERY="$query" awk -F'|' '
      BEGIN { n=split(tolower(ENVIRON["QUERY"]),terms," ") }
      $1=="package" {
        text=tolower($2 " " $5)
        for (i=1;i<=n;i++) if (!index(text, terms[i])) next
        if (!count) {
          print "| # | Package | Version | Purpose | Requires |"
          print "|---|---|---|---|---|"
        }
        printf "| %d | %s | %s | %s | %s |\n", ++count,$2,$3,$5,($4=="-" ? "none" : $4)
      }
      END { print ""; print count+0 " package(s)" }' "$tmp/catalog"
    exit ;;
  info)
    awk -F'|' -v name="$names" '
      function show(id,    n,i,child) {
        if (seen[id]++) return
        if (!(id in title)) { print "Package unavailable: " id > "/dev/stderr"; exit 1 }
        print title[id]
        printf "%s", details[id]
        if (deps[id]=="-") return
        print "  Requires: " deps[id]
        n=split(deps[id],child,",")
        for(i=1;i<=n;i++) show(child[i])
      }
      $1=="package" { title[$2]=$2 " " $3 " - " $5; deps[$2]=$4; next }
      $1=="source" { line=$3 " | " $7 " | " $8 " | " $4 " " $5 " @ " $6 }
      $1=="hook" { sub(/^@/,"",$3); line="Automatic " $6 " | bash .huhhb/packages/" $2 "/" $3 " | " $4 }
      $1!="source" && $1!="hook" { line=$1 " " $3 " | " $4 }
      { details[$2]=details[$2] "  " line ORS }
      END { show(name) }' "$tmp/catalog"
    exit ;;
  outdated)
    # Compare entire package declarations including hashes. Unrelated changes
    # to the hub commit alone do not make an installed package outdated.
    awk -F'|' -v names="$names" '
      BEGIN { n=split(names,wanted,","); for(i=1;i<=n;i++) selected[wanted[i]]=1 }
      $1 ~ /^(write|base|agents|pin)$/ { next }
      names && !($2 in selected) { next }
      FILENAME==ARGV[1] {
        if ($1=="package") { ids[++count]=$2; installed[$2]=$3 }
        old[$0]=1; next
      }
      $1=="package" { available[$2]=$3 }
      $0 in old { delete old[$0]; next }
      { changed[$2]=1 }
      END {
        for (id in selected) if (!(id in installed)) { print "Not installed: " id > "/dev/stderr"; exit 1 }
        for (row in old) { split(row,part,"|"); changed[part[2]]=1 }
        for (i=1;i<=count;i++) {
          id=ids[i]
          state=(!(id in available) ? "unavailable" : (changed[id] ? "changed" : "unchanged"))
          print id " " installed[id] " -> " (available[id] ? available[id] : "-") " (" state ")"
        }
        if (!count) print "No installed packages."
      }' "$tmp/old" "$tmp/catalog"
    exit ;;
esac
verify

# Walk the installed graph from explicit roots. Retain each pin unless the
# user named that package in an update. New dependencies use this snapshot.
awk -F'|' -v action="$action" -v names="$names" -v ref="$ref" '
function fail(msg) { print msg > "/dev/stderr"; failed=1; exit 1 }
function visit(id,    key,n,a,i,mode) {
  if (visiting[id]) fail("dependency cycle at " id)
  if (done[id]) return
  visiting[id]=1
  key=(pinned[id] && !(action=="update" && requested[id]) ? "old" : "new") SUBSEP id
  if (!pkg[key]) fail("package unavailable: " id)
  if (action=="remove" && requested[id]) fail("still required: " id)
  mode=(root[id] ? "direct" : "auto")
  print "pin|" id "|" mode "|" (key==("old" SUBSEP id) ? pinned[id] : ref)
  printf "%s", rows[key]
  if (deps[key]!="-") {
    n=split(deps[key],a,",")
    for(i=1;i<=n;i++) visit(a[i])
  }
  visiting[id]=0
  done[id]=1
}
{
  old=FILENAME==ARGV[1]
  if (old && ($1=="write" || $1=="agents" || $1=="base")) next
  id=$2
  if (id !~ /^[a-z][a-z0-9-]*$/ || /[[:cntrl:]]/) fail("invalid record")
  if (old && $1=="pin") {
    pinned[id]=$4
    if ($3=="direct") root[id]=1
    next
  }
  k=(old ? "old" : "new") SUBSEP id
  if ($1=="package") {
    if (pkg[k]++ || NF!=5 || $3 !~ /^[0-9]+\.[0-9]+\.[0-9]+$/ || !$5 ||
        $4 !~ /^(-|[a-z][a-z0-9-]*(,[a-z][a-z0-9-]*)*)$/) fail("invalid package: " id)
    deps[k]=$4
  } else if ($1=="source") {
    if (NF!=9 || source[k]++ || $3 !~ /^(first-party|third-party)$/ ||
        $4 !~ /^https:\/\// || ($3=="third-party" && (length($6)!=40 || $6 !~ /^[0-9a-f]+$/))) fail("invalid source: " id)
    for(i=3;i<=9;i++) if(!length($i)) fail("missing source field: " id)
  } else if ($1 ~ /^(skill|hook|script|command|config|asset|agent)$/) {
    original=$0
    if ($3 ~ /^@/) {
      if ($3 !~ /^@(skills|scripts|hooks)\//) fail("invalid shared source")
      sub(/^@/,"",$3)
    }
    if ($3 !~ /^[a-z][a-z0-9-]*\/[A-Za-z0-9_.\/-]+$/ || $3 ~ /\/[.]|\/\/|\/$/ ||
        !$4 || length($5)!=64 || $5 !~ /^[a-f0-9]+$/) fail("invalid file: " $3)
    if ($1=="hook" ? (NF!=6 || $6 !~ /^(SessionStart|Stop|UserPromptSubmit|(PreToolUse|PostToolUse)(:Bash|:Write,Edit)?)$/ || $3 !~ /^hooks\/.*\.sh$/) : NF!=5) fail("invalid component: " $3)
    if ($1=="agent" && $3 !~ /^agents\/[a-z][a-z0-9-]*\.(md|toml)$/) fail("invalid agent")
    if ($3 ~ /^skills\// && $3 !~ /^skills\/[a-z][a-z0-9-]*\//) fail("invalid skill path")
    if ($1=="skill" && $3 !~ /^skills\/[a-z][a-z0-9-]*\/SKILL.md$/) fail("invalid skill")
    if ($3 ~ /^skills\/.*\/SKILL.md$/ && $1!="skill") fail("undeclared skill: " $3)
    $0=original
  } else fail("unknown record: " $1)
  rows[k]=rows[k] $0 ORS
}
END {
  if (failed) exit 1
  for(k in rows) if (!source[k] || !pkg[k]) fail("incomplete package")
  n=split(names,list,",")
  for(i=1;i<=n;i++) {
    id=list[i]
    requested[id]=1
    if (action!="add" && !pinned[id]) fail("not installed: " id)
    if (action=="remove") delete root[id]
    else if (action=="add") root[id]=1
  }
  for(id in root) visit(id)
}' "$tmp/old" "$tmp/catalog" > "$tmp/resolved"
sort "$tmp/resolved" > "$tmp/new"
echo "agents|$agents" >> "$tmp/new"

mkdir "$tmp/stage"
: > "$tmp/hooks"
: > "$tmp/jobs"
: > "$tmp/paths"
: > "$tmp/shared"
register() {
  local dest=$1 digest=$2
  check_path "$dest"
  if grep -Fiqx "$dest" "$tmp/paths"; then die "duplicate target: $dest"; fi
  [[ ! -e $dest || -f $dest ]] || die "expected a regular file: $dest"
  if [[ -e $dest ]] && ! grep -Fqx "write|$dest|$(hash "$dest")" "$tmp/old" &&
     ! grep -Fqx "write|$dest|$(hash "$dest")" "$tmp/shared"; then
    die "unmanaged file already exists: $dest"
  fi
  echo "$dest" >> "$tmp/paths"
  echo "write|$dest|$digest" >> "$tmp/new"
}
schedule() {
  register "$1" "$digest"
  if [[ ! -f $1 || $(hash "$1") != "$digest" ]]; then
    echo "$1|$id|$source_rel|$digest" >> "$tmp/jobs"
  fi
}
while IFS='|' read -r kind id source_rel _description digest event; do
  rel=${source_rel#@}
  case $kind in
    package|source|pin) continue ;;
    agent)
      if [[ $rel == *.md && $agents == *claude* ]]; then schedule ".claude/$rel"; fi
      if [[ $rel == *.toml && $agents == *codex* ]]; then schedule ".codex/$rel"; fi
      continue ;;
    hook) echo "$event|bash .huhhb/packages/$id/$rel" >> "$tmp/hooks" ;;
  esac
  if [[ $rel == skills/* ]]; then
    if [[ $agents == *codex* ]]; then schedule ".agents/$rel"; fi
    if [[ $agents == *claude* ]]; then schedule ".claude/$rel"; fi
  else
    schedule ".huhhb/packages/$id/$rel"
  fi
done < "$tmp/resolved"

# Insert a single top-level field into an existing settings object. Record
# the prefix length and original hash so removal restores the exact bytes.
if [[ -s $tmp/hooks ]]; then
  sort "$tmp/hooks" | awk -F'|' '
    BEGIN { printf "{\"hooks\":{" }
    {
      split($1,parts,":")
      if (parts[1]!=event) {
        if(event) printf "],"
        event=parts[1]
        printf "\"%s\":[",event
        comma=""
      }
      printf "%s{",comma
      if(parts[2]) {
        gsub(/,/, "|", parts[2])
        printf "\"matcher\":\"%s\",",parts[2]
      }
      printf "\"hooks\":[{\"type\":\"command\",\"command\":\"%s\"}]}",$2
      comma=","
    }
    END { print "]}}" }
  ' > "$tmp/config"
fi
for agent in codex claude; do
  dest=.codex/hooks.json
  if [[ $agent == claude ]]; then dest=.claude/settings.json; fi
  check_path "$dest"
  staged="$tmp/stage/$dest"
  mkdir -p "${staged%/*}"
  base="$tmp/$agent.original"
  if grep -Fq "base|$dest|" "$tmp/old"; then
    IFS='|' read -r _ _ start original < <(grep -F "base|$dest|" "$tmp/old")
    [[ $start =~ ^[0-9]+$ ]] || die "invalid settings offset"
    { printf '{'; tail -c "+$start" "$dest"; } > "$base"
    [[ $(hash "$base") == "$original" ]] || die "cannot restore $dest"
  elif [[ -f $dest && -s $tmp/hooks && $agents == *"$agent"* ]] &&
       ! grep -Fq "write|$dest|" "$tmp/old"; then
    cp "$dest" "$base"
    echo "write|$dest|$(hash "$base")" >> "$tmp/shared"
  fi
  if [[ -s $tmp/hooks && $agents == *"$agent"* ]]; then
    if [[ -f $base ]]; then
      if [[ $(head -c 1 "$base") != '{' ]] || grep -Eq '"hooks"|\\u' "$base"; then
        die "cannot safely combine existing hook settings in $dest"
      fi
      prefix=$(cat "$tmp/config")
      prefix=${prefix%?}
      if [[ $(tr -d '[:space:]' < "$base") != '{}' ]]; then prefix="$prefix,"; fi
      { printf '%s' "$prefix"; tail -c +2 "$base"; } > "$staged"
      echo "base|$dest|$((${#prefix}+1))|$(hash "$base")" >> "$tmp/new"
    else
      cp "$tmp/config" "$staged"
    fi
    register "$dest" "$(hash "$staged")"
  elif [[ -f $base ]]; then
    cp "$base" "$staged"
    echo "Restore original $dest"
  fi
done
sort -o "$tmp/new" "$tmp/new"
if cmp -s "$tmp/new" "$tmp/old"; then echo 'Already up to date.'; exit; fi
echo "Target agents: $agents"
echo 'Changes (- old, + new). Direct packages were requested. Auto packages are dependencies.'
for kind in pin package skill hook agent command script config asset source write; do
  changes=$(awk -F'|' -v kind="$kind" '
    $1!=kind {next}
    FILENAME==ARGV[1] { old[$0]=1; next }
    $0 in old { delete old[$0]; next }
    { print "+ " $0 }
    END { for (line in old) print "- " line }
  ' "$tmp/old" "$tmp/new" | sort)
  if [[ -n $changes ]]; then
    case $kind in
      hook) echo 'Automatic hooks' ;;
      skill|command) echo "On demand: $kind" ;;
      pin) echo 'Package pins'
           if [[ $changes == *'|auto|'* ]]; then echo 'Warning: includes dependent packages.'; fi ;;
      write) echo 'Project files' ;;
      *) echo "Changes to $kind" ;;
    esac
    awk -F'|' -v kind="$kind" '
      { sign=substr($1,1,1) }
      kind=="pin"     { print sign, $2, "(" $3 ")", $4; next }
      kind=="package" { print sign, $2, $3, "-", $5; if ($4!="-") print "  Requires: " $4; next }
      kind=="source"  { print sign, $2, $3, $7, $8, $4, $5, "@", $6; next }
      kind=="write"   { print sign, $2; next }
      kind=="hook"    { print sign, $2, $6, $3, "-", $4; next }
      { print sign, $2, $3, "-", $4 }
    ' <<< "$changes"
  fi
done
if [[ -s $tmp/hooks ]]; then
  echo 'Automatic commands after this change (trigger|command):'
  cat "$tmp/hooks"
fi
stage_files() {
  local path id rel digest cache origin from
  while IFS='|' read -r path id origin digest; do
    rel=${origin#@}
    from=packages/$id/$rel
    if [[ $origin == @* ]]; then from=$rel; fi
    cache="$tmp/$digest"
    if [[ ! -f $cache ]]; then
      # A second agent may be joining a project with historical pins.
      if [[ $rel == skills/* && -f .agents/$rel && $(hash ".agents/$rel") == "$digest" ]]; then
        cp ".agents/$rel" "$cache"
      elif [[ $rel == skills/* && -f .claude/$rel && $(hash ".claude/$rel") == "$digest" ]]; then
        cp ".claude/$rel" "$cache"
      else
        fetch "$from" "$cache"
      fi
      [[ $(hash "$cache") == "$digest" ]] || die "hash mismatch: $rel"
    fi
    mkdir -p "$tmp/stage/${path%/*}"
    cp "$cache" "$tmp/stage/$path"
    if [[ $action == update && -f $path ]]; then
      diff -u "$path" "$cache" || [[ $? == 1 ]]
    fi
  done < "$tmp/jobs"
}
if [[ $action == update ]]; then stage_files; fi
{
  printf '%s\n' "$PWD" "$action" "$names" "$src"
  hash "$tmp/old"
  hash "$tmp/new"
  hash "$tmp/shared"
} > "$tmp/plan"
token=$(hash "$tmp/plan")
if [[ -n $prompt && -z $approval ]]; then
  read -r -p 'Apply this entire plan? [y/N] ' answer || exit 1
  [[ $answer == y || $answer == Y ]] || exit 1
  approval=$token
fi
if [[ -z $approval ]]; then
  echo "Preview only. To apply this plan repeat with --approve $token"
  exit
fi
[[ $approval == "$token" ]] || die 'plan changed, review again'
if [[ $action != update ]]; then stage_files; fi

mkdir .huhhb-installing || die 'another installation is in progress'
busy=1
if [[ -e $lock ]]; then
  cmp -s "$lock" "$tmp/old" || die 'project changed'
else
  [[ ! -s $tmp/old ]] || die 'missing lockfile'
fi
verify
while IFS='|' read -r _ path digest; do
  [[ -f $path && $(hash "$path") == "$digest" ]] || die "settings changed: $path"
done < "$tmp/shared"
awk -F'|' '$1=="write" {print $2}' "$tmp/old" "$tmp/new" | sort -u > "$tmp/work"
echo "$lock" >> "$tmp/work"
mkdir -p "$tmp/stage/.huhhb"
cp "$tmp/new" "$tmp/stage/$lock"
: > "$tmp/journal"
rollback=1
while IFS= read -r path; do
  check_path "$path"
  if [[ -e $path ]]; then
    if [[ $path != "$lock" ]]; then
      grep -Fqx "write|$path|$(hash "$path")" "$tmp/old" "$tmp/shared" || die "project changed: $path"
    fi
    if cmp -s "$path" "$tmp/stage/$path"; then continue; fi
    if [[ ! -f $tmp/stage/$path ]] && grep -Fqx "$path" "$tmp/paths"; then continue; fi
    mkdir -p "$tmp/backup/${path%/*}"
    cp -p "$path" "$tmp/backup/$path"
  fi
  if [[ -f $tmp/stage/$path ]]; then
    mkdir -p "${path%/*}"
    cp "$tmp/stage/$path" .huhhb-installing/next
    echo "$path" >> "$tmp/journal"
    mv -f .huhhb-installing/next "$path"
  else
    echo "$path" >> "$tmp/journal"
    rm -f "$path"
  fi
done < "$tmp/work"
rollback=
echo "Applied. Review and commit the files listed in $lock."
