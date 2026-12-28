#!/usr/bin/env bash
# Run from the consuming project. Keep this file standalone for bootstrap.
set -euo pipefail
export LC_ALL=C
unset CDPATH
die() { printf 'huhhb: %s\n' "$*" >&2; exit 1; }
skill_disclosure() {
  local file=$1 name=$2 origin=${3:-third-party}
  awk -v name="$name" -v origin="$origin" '
    function fail() { invalid=1; exit 1 }
    BEGIN { quote=sprintf("%c",39) }
    NR==1 { if ($0!="---") fail(); next }
    $0=="---" { closed=1; exit }
    {
      trim=$0; sub(/^[[:space:]]*/,"",trim)
      if (trim=="" || trim ~ /^#/) next
      if (trim ~ /^<</ ||
          (trim !~ /^description[[:space:]]*:/ && index(trim,"{") && index(trim,"hooks"))) fail()
      if (trim ~ /^[?!]/ || substr(trim,1,1)=="!" || substr(trim,1,1)=="*" ||
          substr(trim,1,1)==quote || substr(trim,1,1)=="\"") fail()
      if ($0 !~ /^[[:space:]]/ && $0 !~ /^[a-zA-Z][a-zA-Z0-9_-]*:/) fail()
      if ($0 ~ /^[[:space:]]+hooks[[:space:]]*:/) fail()
    }
    /^name: / { if ($0=="name: " name) found++; else fail() }
    /^description: .+/ {
      if (origin=="first-party" && ($0 !~ /^description: Use when / || /: .*: | #/)) fail()
      desc++
    }
    /^hooks[[:space:]]*:/ { if ($0!="hooks:" || hooks++) fail(); in_hooks=1; next }
    in_hooks {
      if (state==0 && $0=="  Stop:") { state=1; next }
      if (state==1 && $0=="    - hooks:") { state=2; next }
      if (state==2 && $0=="        - type: command") { state=3; next }
      prefix="          command: " quote
      if (state==3 && index($0,prefix)==1 && substr($0,length($0))==quote) {
        raw=substr($0,length(prefix)+1); raw=substr(raw,1,length(raw)-1)
        check=raw; gsub(quote quote,"",check)
        if (index(check,quote) || raw ~ /[[:cntrl:]]/) fail()
        gsub(quote quote,quote,raw)
        if (!length(raw)) fail()
        command=raw; state=4; next
      }
      prefix="          timeout: "
      if (state==4 && index($0,prefix)==1 && substr($0,length(prefix)+1) ~ /^[1-9][0-9]*$/) {
        timeout=substr($0,length(prefix)+1)+0
        if (timeout>2147483647) fail()
        state=5; next
      }
      if (state==5 && $0 ~ /^[a-z][a-z0-9_-]*:/) { in_hooks=0; next }
      fail()
    }
    END {
      if (invalid || !closed || found!=1 || desc!=1 || (hooks && state!=5)) exit 1
      if (hooks) {
        gsub(/%/,"%25",command); gsub(/[|]/,"%7C",command)
        printf " [embedded Stop hook: timeout=%d; command=%s]", timeout, command
      }
    }
  ' "$file"
}
# Internal interface for catalog.sh; it keeps the parser shared without making
# the consumer depend on a separate helper file.
if [[ ${1:-} == --skill-disclosure ]]; then
  [[ $# == 4 ]] || die 'invalid skill parser request'
  skill_disclosure "$2" "$3" "$4"
  exit
fi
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
mode_ok() {
  local mode=$1 path=$2 bits permissions
  [[ $mode == executable || $mode == helper || $mode == ordinary ]] || return 1
  case $(uname -s) in
    Darwin) bits=$(stat -f '%Mp%03Lp' "$path") || return 1 ;;
    Linux) bits=$(stat -c '%a' "$path") || return 1 ;;
    *) return 1 ;;
  esac
  [[ $bits =~ ^[0-7]{3,4}$ ]] || return 1
  permissions=$((8#$bits & 07777))
  # Older local copies retained the source execute bits on hooks and templates.
  # These paths are outside the executable skill declaration format.
  if [[ $path =~ ^\.huhhb/packages/[a-z][a-z0-9-]*/(hooks|templates)/ ]]; then
    (( (permissions & 07002) == 0 )); return
  fi
  if [[ $mode == executable ]]; then (( (permissions & 0100) == 0100 )) || return 1
  else (( (permissions & 0111) == 0 )) || return 1; fi
  [[ $mode == helper || $mode == executable ]] || return 0
  # Git may restore group write under umask 002. Staging still strips go-w.
  (( (permissions & 07002) == 0 ))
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
# Both managers persist write|path|digest. Recover POSIX modes from pinned
# declarations, even when the source is offline or the lock was reordered.
awk -F'|' '
  NR==FNR {
    if ($1=="script" || $1=="asset") {
      rel=$3; sub(/^@/,"",rel)
      key=(rel ~ /^skills\// ? rel : ".huhhb/packages/" $2 "/" rel)
      modes[key]=(index($4,"[executable] ")==1 ? "executable" : "helper")
    }
    next
  }
  $1=="write" {
    key=$2; sub(/^\.(agents|claude)\/skills\//,"skills/",key)
    mode=(key in modes ? modes[key] : "ordinary")
    if (NF!=3 && !(NF==4 && $4==mode)) exit 1
    print $2 "|" $3 "|" mode
  }
' "$tmp/old" "$tmp/old" > "$tmp/verify" || die 'inconsistent lockfile write mode'
verify() {
  local path digest mode changed=0
  while IFS='|' read -r path digest mode; do
    check_path "$path"
    if [[ ! -f $path || $(hash "$path") != "$digest" ]] || ! mode_ok "$mode" "$path"; then
      printf 'Local change or missing file: %s\n' "$path" >&2
      changed=1
    fi
  done < "$tmp/verify"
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

# Build the backslash in Bash so Windows argument parsing cannot collapse it.
# Keep this launcher identical to hub.ps1. The validated hook path is Bash's $0.
# Resolve only from the session anchor, before opening any managed files.
claude_launcher=$(cat <<'LAUNCHER'
bash -c 'unset CDPATH GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE;
p="$CLAUDE_PROJECT_DIR";
printf -v backslash "\134";
case "$p" in /*) ;; [A-Za-z]:/*|[A-Za-z]:"$backslash"*) [[ $OSTYPE == msys* || $OSTYPE == cygwin* ]] || exit 0;; *) exit 0;; esac;
root=$(git -C "$p" rev-parse --show-toplevel 2>/dev/null) || exit 0;
[[ -n $root ]] && cd -P -- "$root" 2>/dev/null && [[ . -ef "$(git rev-parse --show-toplevel 2>/dev/null)" ]] || exit 0;
lock=.huhhb/manifest.lock;
[[ -f $lock && ! -L $lock && -f $0 ]] || exit 0;
part=$0;
while [[ $part == */* ]]; do [[ ! -L $part ]] || exit 0; part=${part%/*}; done;
[[ ! -L $part ]] || exit 0;
if command -v sha256sum >/dev/null; then sum=$(sha256sum < "$0") || exit 0;
else sum=$(shasum -a 256 < "$0") || exit 0; fi;
[[ $(grep -F "write|$0|" "$lock") == "write|$0|${sum%% *}" ]] || exit 0;
exec bash "$PWD/$0"'
LAUNCHER
)
claude_launcher=${claude_launcher//$'\n'/ }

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
show_declarations() {
  awk -F'|' '
    $1=="skill" {
      marker=" [embedded Stop hook: "; at=index($4,marker)
      if (at) {
        disclosure=substr($4,at); gsub(/%7C/,"|",disclosure); gsub(/%25/,"%",disclosure)
        print "Stop disclosure " $2 " " $3 " -" disclosure
      }
    }
    ($1=="script" || $1=="asset") && substr($4,1,13)=="[executable] " {
      print "Executable mode " $2 " " $3
    }
  ' "$tmp/resolved"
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
      NR==FNR {
        if ($1=="skill") {
          split($3,path,"/")
          skills[$2]=skills[$2] " " path[2]
        }
        next
      }
      $1=="package" {
        text=tolower($2 " " $5 skills[$2])
        for (i=1;i<=n;i++) if (!index(text, terms[i])) next
        if (!count) {
          print "| # | Package | Version | Purpose | Requires |"
          print "|---|---|---|---|---|"
        }
        printf "| %d | %s | %s | %s | %s |\n", ++count,$2,$3,$5,($4=="-" ? "none" : $4)
      }
      END { print ""; print count+0 " package(s)" }' "$tmp/catalog" "$tmp/catalog"
    exit ;;
  info)
    LAUNCHER="$claude_launcher" awk -F'|' -v name="$names" '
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
      $1=="hook" {
        sub(/^@/,"",$3); path=".huhhb/packages/" $2 "/" $3
        line="Automatic " $6 " | codex: bash " path " | " $4 "\n  Automatic " $6 " | claude: " ENVIRON["LAUNCHER"] " " path " | " $4
      }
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
declarations=$(show_declarations)

mkdir "$tmp/stage"
: > "$tmp/hooks"
: > "$tmp/jobs"
: > "$tmp/paths"
: > "$tmp/modes"
: > "$tmp/shared"
managed() {
  awk -F'|' -v path="$1" -v digest="$2" \
    '$1=="write" && $2==path && $3==digest { found=1 } END { exit !found }' "$tmp/old" "$tmp/shared"
}
register() {
  local dest=$1 digest=$2 mode=$3
  check_path "$dest"
  if grep -Fiqx "$dest" "$tmp/paths"; then die "duplicate target: $dest"; fi
  [[ ! -e $dest || -f $dest ]] || die "expected a regular file: $dest"
  if [[ -e $dest ]] && ! managed "$dest" "$(hash "$dest")"; then
    die "unmanaged file already exists: $dest"
  fi
  echo "$dest" >> "$tmp/paths"
  echo "$dest|$mode" >> "$tmp/modes"
  echo "write|$dest|$digest" >> "$tmp/new"
}
schedule() {
  local mode=ordinary
  if [[ $_description == '[executable] '* ]]; then mode=executable
  elif [[ $kind == script || $kind == asset ]]; then mode=helper; fi
  register "$1" "$digest" "$mode"
  if [[ ! -f $1 || $(hash "$1") != "$digest" ]] || ! mode_ok "$mode" "$1" || [[ $kind == skill ]]; then
    echo "$1|$id|$source_rel|$digest|$mode|$kind|$_description" >> "$tmp/jobs"
  fi
}
while IFS='|' read -r kind id source_rel _description digest event; do
  rel=${source_rel#@}
  if [[ $_description == '[executable] '* ]]; then
    [[ ${_description#'[executable] '} =~ [^[:space:]] ]] || die "empty executable description: $rel"
    [[ ( $kind == script || $kind == asset ) &&
       $source_rel != @* && $rel =~ ^skills/[a-z][a-z0-9-]*/[A-Za-z0-9_./-]+$ &&
       $rel != */SKILL.md && $rel != *//* ]] || die "invalid executable helper: $rel"
  elif [[ $_description == *'[executable]'* ]]; then
    die "invalid executable marker: $rel"
  fi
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

# Keep project JSON byte-for-byte. Record only the installed byte ranges that
# belong to Hub so updates can start from the verified original each time.
settings_json() {
  local file=$1 ranges=$2
  awk -v bytes="$(wc -c < "$file")" -v ranges="$ranges" -v record="$tmp/ranges" '
    function fail() { exit 1 }
    function next_token(    s) {
      s=substr(text,pos)
      match(s,/^[ \t\r\n]*/)
      pos+=RLENGTH
      s=substr(text,pos)
      if (!length(s)) { token=""; return }
      # Escaped Unicode is deliberately unsupported, including escaped keys.
      if (!match(s,/^("([^"\\[:cntrl:]]|\\["\\\/bfnrt])*"|true|false|null|-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?|[][{}:,])/)) fail()
      token=substr(s,1,RLENGTH)
      start=pos
      pos+=RLENGTH
    }
    function insert_at(at,addition,    offset) {
      offset=at-1+added
      result=result substr(text,cursor,at-cursor) addition
      cursor=at
      added+=length(addition)
      edits=edits (edits ? "," : "") offset ":" length(addition)
    }
    function value(role,depth,event,    key,kind,child,seen,n,closeToken,hasHooks,cmd,type,i,extra) {
      if (depth>64) fail()
      kind=token
      if (role ~ /^(root|events|group|action)$/ && kind!="{") fail()
      if (role ~ /^(groups|actions)$/ && kind!="[") fail()
      if (kind!="{" && kind!="[") {
        if (!length(kind) || kind ~ /^[][,:}]/) fail()
        next_token()
        return
      }
      closeToken=(kind=="{" ? "}" : "]")
      next_token()
      if (token!=closeToken) while (1) {
        child=""
        if (kind=="{") {
          if (substr(token,1,1)!="\"" || index(token,"\\")) fail()
          key=substr(token,2,length(token)-2)
          if (key in seen) fail()
          seen[key]=1
          next_token()
          if (token!=":") fail()
          next_token()
          if (role=="root" && key=="hooks") { child="events"; hasHooks=1 }
          if (role=="events") child="groups"
          if (role=="group" && key=="hooks") { child="actions"; hasHooks=1 }
          if (role=="group" && key=="matcher" && substr(token,1,1)!="\"") fail()
          if (role=="action" && key=="type") type=token
          if (role=="action" && key=="command") cmd=token
        } else if (role=="groups") child="group"
        else if (role=="actions") child="action"
        value(child,depth+1,key)
        n++
        if (token!=",") break
        next_token()
      }
      if (token!=closeToken) fail()
      if (role=="action") {
        gsub(/\\\//,"/",cmd)
        if (type!="\"command\"" || substr(cmd,1,1)!="\"" || length(cmd)<=2 || index(cmd,".huhhb/packages/")) fail()
      }
      if ((role=="group" && !hasHooks) || (role=="actions" && !n)) fail()
      if (role=="groups" && event in groups)
        insert_at(start,(n ? "," : "") groups[event])
      if (role=="events" || (role=="root" && !hasHooks)) {
        for (i=1;i<=count;i++) {
          key=names[i]
          if (role=="events" && key in seen) continue
          extra=extra (extra ? "," : "") "\"" key "\":[" groups[key] "]"
        }
        if (role=="events" && extra) insert_at(start,(n ? "," : "") extra)
        if (role=="root") {
          insert_at(2,"\"hooks\":{" extra "}" (n ? "," : ""))
          edits=added+2
        }
      }
      next_token()
    }
    FILENAME==ARGV[1] {
      if (!ranges) {
        key=substr($0,1,index($0,"|")-1)
        if (!(key in groups)) names[++count]=key
        groups[key]=groups[key] (groups[key] ? "," : "") substr($0,length(key)+2)
      }
      next
    }
    { text=text $0 "\n" }
    END {
      if (length(text)==bytes+1) text=substr(text,1,bytes)
      if (length(text)!=bytes || substr(text,1,1)!="{") fail()
      # LC_ALL=C gives byte offsets. Reject bytes outside valid UTF-8 sequences.
      check=text
      gsub(/[\302-\337][\200-\277]|(\340[\240-\277]|[\341-\354\356-\357][\200-\277]|\355[\200-\237])[\200-\277]|(\360[\220-\277]|[\361-\363][\200-\277]|\364[\200-\217])[\200-\277][\200-\277]/,"",check)
      if (check ~ /[\200-\377]/) fail()
      cursor=1
      if (ranges) {
        count=split(ranges,parts,",")
        for (i=1;i<=count;i++) {
          split(parts[i],pair,":")
          at=pair[1]+1
          if (at<cursor || at+pair[2]>bytes) fail()
          result=result substr(text,cursor,at-cursor)
          cursor=at+pair[2]
        }
      } else {
        pos=1
        next_token()
        value("root",0)
        if (token!="") fail()
        print edits > record
      }
      printf "%s%s",result,substr(text,cursor)
    }
  ' "$tmp/groups" "$file"
}

escaped_launcher=$(printf '%s' "$claude_launcher" | sed 's/["\\]/\\&/g')
prepare_groups() {
  sort "$1" | LAUNCHER="$escaped_launcher" awk -F'|' -v agent="$2" '
    {
      split($1,parts,":")
      command=$2
      if (agent=="claude") {
        command=ENVIRON["LAUNCHER"] substr(command,5)
      }
      printf "%s|{",parts[1]
      if(parts[2]) {
        gsub(/,/, "|", parts[2])
        printf "\"matcher\":\"%s\",",parts[2]
      }
      print "\"hooks\":[{\"type\":\"command\",\"command\":\"" command "\"}]}"
    }
  ' > "$tmp/groups"
}
echo '{}' > "$tmp/empty"
# Without a base row only a wholly generated settings file may be removed.
if grep -Eq '^write\|\.(claude/settings|codex/hooks)\.json\|' "$tmp/old"; then
  awk -F'|' '$1=="hook" { sub(/^@/,"",$3); print $6 "|bash .huhhb/packages/" $2 "/" $3 }' "$tmp/old" > "$tmp/previous"
  [[ -s $tmp/previous ]] || die "untracked hook settings"
  for agent in codex claude; do
    prepare_groups "$tmp/previous" "$agent"
    settings_json "$tmp/empty" "" > "$tmp/generated.$agent" || die "cannot verify installed settings"
  done
fi
for agent in codex claude; do
  dest=.codex/hooks.json
  if [[ $agent == claude ]]; then dest=.claude/settings.json; fi
  check_path "$dest"
  staged="$tmp/stage/$dest"
  mkdir -p "${staged%/*}"
  base="$tmp/$agent.original"
  if row=$(awk -F'|' -v path="$dest" '$1=="base" && $2==path {print}' "$tmp/old") && [[ -n $row ]]; then
    [[ $row != *$'\n'* ]] && managed "$dest" "$(hash "$dest")" || die "invalid settings base: $dest"
    IFS='|' read -r _ _ start original <<< "$row"
    if [[ $start =~ ^[1-9][0-9]*$ ]]; then
      { printf '{'; tail -c "+$start" "$dest"; } > "$base"
    else
      [[ $start =~ ^[1-9][0-9]*:[1-9][0-9]*(,[1-9][0-9]*:[1-9][0-9]*)*$ ]] || die "invalid settings ranges: $dest"
      settings_json "$dest" "$start" > "$base" || die "invalid settings ranges: $dest"
    fi
    [[ $(hash "$base") == "$original" ]] || die "cannot restore $dest"
  elif grep -Fq "write|$dest|" "$tmp/old"; then
    # The original Claude renderer produced the same bytes as Codex.
    cmp -s "$dest" "$tmp/generated.$agent" || cmp -s "$dest" "$tmp/generated.codex" || die "missing settings base: $dest"
  elif [[ -f $dest && -s $tmp/hooks && $agents == *"$agent"* ]]; then
    cp "$dest" "$base"
    echo "write|$dest|$(hash "$base")" >> "$tmp/shared"
  fi
  if [[ -s $tmp/hooks && $agents == *"$agent"* ]]; then
    prepare_groups "$tmp/hooks" "$agent"
    if [[ -f $base ]]; then
      settings_json "$base" "" > "$staged" || die "cannot safely combine existing hook settings in $dest"
      echo "base|$dest|$(cat "$tmp/ranges")|$(hash "$base")" >> "$tmp/new"
    else
      settings_json "$tmp/empty" "" > "$staged" || die "cannot build $dest"
    fi
    register "$dest" "$(hash "$staged")" ordinary
  elif [[ -f $base ]]; then
    cp "$base" "$staged"
    echo "Restore original $dest"
  fi
done
sort -o "$tmp/new" "$tmp/new"
if cmp -s "$tmp/new" "$tmp/old"; then
  echo 'Already up to date.'
  if [[ -n $declarations ]]; then echo 'Embedded automation and executable helpers:'; printf '%s\n' "$declarations"; fi
  exit
fi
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
      {
        marker=" [embedded Stop hook: "; at=index($4,marker)
        if (at) {
          disclosure=substr($4,at)
          gsub(/%7C/, "|", disclosure); gsub(/%25/, "%", disclosure)
          if (sign=="+") $4=substr($4,1,at-1) " [Stop disclosure listed below]"
          else $4=substr($4,1,at-1) disclosure
        }
        if (substr($4,1,13)=="[executable] ") {
          sub(/^\[executable\] /,"",$4)
          rowkind=$1; sub(/^[+-] /,"",rowkind)
          print sign, "executable", rowkind, $2, $3, "-", $4
        } else print sign, $2, $3, "-", $4
      }
    ' <<< "$changes"
  fi
done
if [[ -n $declarations ]]; then echo 'Embedded automation and executable helpers:'; printf '%s\n' "$declarations"; fi
if [[ -s $tmp/hooks ]]; then
  echo 'Automatic commands after this change (trigger|command):'
  for agent in codex claude; do
    [[ $agents == *"$agent"* ]] || continue
    echo "$agent:"
    if [[ $agent == codex ]]; then cat "$tmp/hooks"
    else LAUNCHER="$claude_launcher" awk -F'|' '{ print $1 "|" ENVIRON["LAUNCHER"] substr($2,5) }' "$tmp/hooks"; fi
  done
fi
stage_files() {
  local path id rel rel_name digest mode kind description automation prefix cache origin from
  while IFS='|' read -r path id origin digest mode kind description; do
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
    if [[ $kind == skill ]]; then
      rel_name=${rel#skills/}; rel_name=${rel_name%%/*}
      automation=$(skill_disclosure "$cache" "$rel_name") || die "unreviewable skill automation: $rel"
      if [[ -n $automation ]]; then
        [[ ${description: -${#automation}} == "$automation" ]] || die "missing or mismatched automation disclosure: $rel"
        prefix=${description%"$automation"}
        [[ $prefix != *'[embedded Stop hook:'* ]] || die "ambiguous automation disclosure: $rel"
      else
        [[ $description != *'[embedded Stop hook:'* ]] || die "unverified automation disclosure: $rel"
      fi
    fi
    mkdir -p "$tmp/stage/${path%/*}"
    cp "$cache" "$tmp/stage/$path"
    if [[ $mode == executable ]]; then chmod a+x "$tmp/stage/$path"
    else chmod a-x "$tmp/stage/$path"; fi
    if [[ $mode == executable || $mode == helper ]]; then chmod a-st,go-w "$tmp/stage/$path"; fi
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
  # Older previews with the same portable lock did not approve execute bits.
  hash "$tmp/modes"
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
while IFS='|' read -r _ path digest mode; do
  [[ -f $path && $(hash "$path") == "$digest" ]] || die "settings changed: $path"
done < "$tmp/shared"
awk -F'|' '$1=="write" {print $2}' "$tmp/old" "$tmp/new" | sort -u > "$tmp/work"
echo "$lock" >> "$tmp/work"
mkdir -p "$tmp/stage/.huhhb"
cp "$tmp/new" "$tmp/stage/$lock"
: > "$tmp/journal"
rollback=1
while IFS= read -r path; do
  mode=$(awk -F'|' -v path="$path" '$1==path { print $2 }' "$tmp/modes")
  check_path "$path"
  if [[ -e $path ]]; then
    if [[ $path != "$lock" ]]; then
      managed "$path" "$(hash "$path")" || die "project changed: $path"
    fi
    if cmp -s "$path" "$tmp/stage/$path" && mode_ok "$mode" "$path"; then continue; fi
    if [[ ! -f $tmp/stage/$path ]] && grep -Fqx "$path" "$tmp/paths"; then continue; fi
    mkdir -p "$tmp/backup/${path%/*}"
    cp -p "$path" "$tmp/backup/$path"
  fi
  if [[ -f $tmp/stage/$path ]]; then
    mkdir -p "${path%/*}"
    cp "$tmp/stage/$path" .huhhb-installing/next
    # The final copy can mask the approved owner execute bit again.
    if [[ $mode == executable ]]; then chmod u+x .huhhb-installing/next; fi
    echo "$path" >> "$tmp/journal"
    mv -f .huhhb-installing/next "$path"
  else
    echo "$path" >> "$tmp/journal"
    rm -f "$path"
  fi
done < "$tmp/work"
rollback=
echo "Applied. Review and commit the files listed in $lock."
