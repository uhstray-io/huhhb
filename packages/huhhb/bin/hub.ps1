#requires -Version 5.1
# Run in the consuming project. Keep the catalog, lock and payloads byte-compatible
# with hub.sh. Windows PowerShell's default text redirection is UTF-16.
Set-StrictMode -Version 3
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
[Console]::OutputEncoding = $utf8
# With -File, powershell.exe interprets brackets in the launch directory
# as wildcards and can silently fall back to PSHOME. Use the literal path.
$root = $PWD.ProviderPath
if ([Environment]::GetCommandLineArgs() -contains '-File') { $root = [Environment]::CurrentDirectory }
$lockPath = '.huhhb/manifest.lock'
$settings = [ordered]@{codex = '.codex/hooks.json'; claude = '.claude/settings.json'}
$repo = 'uhstray-io/huhhb'
$idPattern = '[a-z][a-z0-9-]*'
$shaPattern = '^[a-f0-9]{64}$'

# Build the backslash in Bash so Windows argument parsing cannot collapse it.
# Keep this launcher identical to hub.sh, including when this file uses CRLF.
$claudeLauncher = @'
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
'@
$claudeLauncher = $claudeLauncher.Replace("`r", '').Replace("`n", ' ')

function Get-Digest([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
}

function Get-SortedText([string[]]$Rows) {
    [array]::Sort($Rows, [StringComparer]::Ordinal)
    ($Rows -join "`n") + "`n"
}

function Get-ProjectPath($Path) {
    [IO.Path]::Combine($root, $Path)
}

# Check each ancestor before descending, including junctions and dangling links.
function Assert-ProjectPath($Path) {
    if ($Path -cnotmatch '^(\.(agents|claude)/skills/|\.huhhb/packages/)[a-z0-9-]+/[a-zA-Z0-9_./-]+$' -and
        $Path -cnotmatch '^(\.claude/agents/[a-z0-9-]+\.md|\.codex/agents/[a-z0-9-]+\.toml)$' -and
        $Path -cne $lockPath -and $Path -cnotin $settings.Values) { throw "unexpected path: $Path" }
    Assert-ValidName $Path
    $full = $root
    foreach ($part in $Path.Split('/')) {
        $full = [IO.Path]::Combine($full, $part)
        $attributes = [IO.FileInfo]::new($full).Attributes
        if ($attributes -eq -1) { break }
        if ($attributes -band [IO.FileAttributes]::ReparsePoint) { throw "linked path: $Path" }
    }
    if ([IO.Directory]::Exists((Get-ProjectPath $Path))) {
        throw "expected a regular file: $Path"
    }
}

function Assert-ValidName($Path) {
    # Windows aliases reserved device names and ignores trailing periods.
    if ($Path -match '/\.|//|/$|\.(?:/|$)|(?:^|/)(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:[./]|$)') {
        throw "invalid path: $Path"
    }
}

function Get-FileDigest($Path) {
    $full = Get-ProjectPath $Path
    if ([IO.File]::Exists($full)) { Get-Digest ([IO.File]::ReadAllBytes($full)) }
}

function Get-RemoteBytes($Url, $Accept = '*/*') {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $client = [Net.WebClient]::new()
    try {
        $client.Headers['User-Agent'] = 'huhhb'
        $client.Headers['Accept'] = $Accept
        return ,$client.DownloadData($Url)
    } finally { $client.Dispose() }
}

function Get-SnapshotBytes($Path, $Revision) {
    if (!$source) {
        if ($Revision.StartsWith('local-')) { throw "local snapshot required for $Path" }
        return ,(Get-RemoteBytes "https://raw.githubusercontent.com/$repo/$Revision/$Path")
    }
    if (!$Revision -or $Revision.StartsWith('local-')) {
        return ,[IO.File]::ReadAllBytes([IO.Path]::Combine($source, $Path))
    }
    # Only local historical reads need Git. Read stdout as bytes, including binary assets.
    $git = [Diagnostics.Process]::new()
    $git.StartInfo.FileName = (Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
    $git.StartInfo.WorkingDirectory = $source
    $git.StartInfo.Arguments = "cat-file blob $($Revision):$Path"
    $git.StartInfo.UseShellExecute = $false
    $git.StartInfo.RedirectStandardOutput = $true
    $buffer = [IO.MemoryStream]::new()
    try {
        [void]$git.Start()
        $git.StandardOutput.BaseStream.CopyTo($buffer)
        $git.WaitForExit()
        if ($git.ExitCode) { throw "cannot read $Path at $Revision" }
        return ,$buffer.ToArray()
    } finally {
        $buffer.Dispose()
        $git.Dispose()
    }
}

function Assert-Component($Fields) {
    $kind, $id, $path, $description, $digest, $trigger = $Fields
    if ($path.StartsWith('@')) {
        if ($path -cnotmatch '^@(skills|scripts|hooks)/') { throw 'invalid shared source' }
        $path = $path.Substring(1)
    }
    if ($path -cnotmatch "^$idPattern/[A-Za-z0-9_./-]+$" -or !$description -or $digest -cnotmatch $shaPattern) {
        throw "invalid file: $path"
    }
    Assert-ValidName $path
    if ($kind -eq 'hook') {
        if ($Fields.Count -ne 6 -or $path -cnotmatch '^hooks/.+\.sh$' -or
            $trigger -cnotmatch '^(SessionStart|Stop|UserPromptSubmit|(PreToolUse|PostToolUse)(:Bash|:Write,Edit)?)$') {
            throw "invalid hook: $path"
        }
    } elseif ($Fields.Count -ne 5) { throw "invalid component: $path" }
    if ($kind -eq 'agent' -and $path -cnotmatch "^agents/$idPattern\.(md|toml)$") { throw "invalid agent: $path" }
    if (($path -cmatch '^skills/' -and $path -cnotmatch "^skills/$idPattern/") -or
        ($kind -eq 'skill' -and $path -cnotmatch "^skills/$idPattern/SKILL\.md$") -or
        ($kind -ne 'skill' -and $path -cmatch '^skills/.+/SKILL\.md$')) { throw "invalid skill: $path" }
}

# Keep original rows for pinning and whole-package comparisons. Generated records
# are legal only in a lock, never in a downloaded catalog.
function Read-Records([byte[]]$Bytes, [bool]$IsLock) {
    $data = @{ Packages = [ordered]@{}; Pins = @{}; Writes = @{}; Bases = @{}; Agents = '' }
    if (!$Bytes.Length) { throw 'empty catalog or lockfile' }
    foreach ($line in ($utf8.GetString($Bytes) -replace '\r?\n\z','') -split '\r?\n') {
        $f = $line.Split('|')
        if ($line -match '[\x00-\x1f\x7f]' -or $f.Count -lt 2 -or $f -contains '') { throw "invalid record: $line" }
        $kind, $id = $f[0], $f[1]
        if ($IsLock) {
            switch -CaseSensitive ($kind) {
                agents {
                    if ($data.Agents -or $f.Count -ne 2 -or $id -cnotin 'codex','claude','codex,claude') { throw 'invalid agents' }
                    $data.Agents = $id
                }
                pin {
                    if ($f.Count -ne 4 -or $f[2] -cnotin 'direct','auto' -or $f[3] -cnotmatch '^([0-9a-f]{40}|local-[0-9a-f]{64})$') {
                        throw "invalid pin: $id"
                    }
                    $data.Pins.Add($id, $f)
                }
                write {
                    if ($f.Count -ne 3 -or $f[2] -cnotmatch $shaPattern -or $id -ceq $lockPath) { throw "invalid write: $id" }
                    Assert-ProjectPath $id
                    $data.Writes.Add($id, $f[2])
                }
                base {
                    if ($f.Count -ne 4 -or $id -cnotin $settings.Values -or $f[2] -notmatch '^[1-9][0-9]*(:[1-9][0-9]*(,[1-9][0-9]*:[1-9][0-9]*)*)?$' -or
                        $f[3] -cnotmatch $shaPattern) { throw "invalid settings base: $id" }
                    $data.Bases.Add($id, $f)
                }
            }
            if ($kind -cin 'agents','pin','write','base') { continue }
        }
        if ($id -cnotmatch "^$idPattern$") { throw "invalid package name: $id" }
        if (!$data.Packages.Contains($id)) {
            $data.Packages[$id] = @{ Rows = [Collections.Generic.List[string]]::new(); Meta = $null; Source = $null; Deps = @() }
        }
        $pkg = $data.Packages[$id]
        if ($kind -ceq 'package') {
            if ($pkg.Meta -or $f.Count -ne 5 -or $f[2] -cnotmatch '^[0-9]+\.[0-9]+\.[0-9]+$' -or
                $f[3] -cnotmatch "^(-|$idPattern(,$idPattern)*)$") { throw "invalid package: $id" }
            $pkg.Meta = $f
            if ($f[3] -ne '-') { $pkg.Deps = $f[3].Split(',') }
        } elseif ($kind -ceq 'source') {
            if ($pkg.Source -or $f.Count -ne 9 -or $f[2] -cnotin 'first-party','third-party' -or
                $f[3] -cnotmatch '^https://' -or ($f[2] -eq 'third-party' -and $f[5] -cnotmatch '^[0-9a-f]{40}$')) {
                throw "invalid source: $id"
            }
            $pkg.Source = $f
        } elseif ($kind -cin 'skill','hook','script','command','config','asset','agent') {
            Assert-Component $f
        } else { throw "unknown record: $kind" }
        $pkg.Rows.Add($line)
    }
    foreach ($id in $data.Packages.Keys) {
        $pkg = $data.Packages[$id]
        if (!$pkg.Meta -or !$pkg.Source) { throw "incomplete package: $id" }
        if ($IsLock -and (!$data.Pins[$id] -or $data.Pins[$id][1] -cne $id)) { throw "inconsistent lockfile: $id" }
        foreach ($dep in $pkg.Deps) {
            if (!$data.Packages.Contains($dep)) { throw "missing dependency: $dep" }
        }
    }
    if ($IsLock) {
        if (!$data.Agents -or $data.Pins.Count -ne $data.Packages.Count) { throw 'inconsistent lockfile' }
        Assert-LockLayout $data
    }
    return $data
}

function Assert-InstalledFiles {
    $changed = $false
    foreach ($path in $old.Writes.Keys) {
        Assert-ProjectPath $path
        if ((Get-FileDigest $path) -cne $old.Writes[$path]) {
            [Console]::Error.WriteLine("Local change or missing file: $path")
            $changed = $true
        }
    }
    if ($changed) { throw 'resolve the reported differences before proceeding' }
}

function Show-Packages {
    $count = 0
    $terms = ($names -join ' ').Trim() -split '\s+'
    :package foreach ($pkg in $catalog.Packages.Values) {
        $kind, $id, $version, $deps, $summary = $pkg.Meta
        $text = "$id $summary"
        foreach ($row in $pkg.Rows) {
            if ($row.StartsWith('skill|')) { $text += ' ' + $row.Split('|')[2].Split('/')[1] }
        }
        foreach ($term in $terms) {
            if ($text.IndexOf($term, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue package }
        }
        if (!$count) {
            '| # | Package | Version | Purpose | Requires |'
            '|---|---|---|---|---|'
        }
        if ($deps -eq '-') { $deps = 'none' }
        $count++
        "| $count | $id | $version | $summary | $deps |"
    }
    "`n$count package(s)"
}

function Show-PackageInfo($Id) {
    if ($seen[$Id]) { return }
    $seen[$Id] = $true
    $pkg = $catalog.Packages[$Id]
    if (!$pkg) { throw "package unavailable: $Id" }
    "$Id $($pkg.Meta[2]) - $($pkg.Meta[4])"
    foreach ($row in $pkg.Rows) {
        $f = $row.Split('|')
        switch ($f[0]) {
            package { }
            source { '  {0} | {1} | {2} | {3} {4} @ {5}' -f $f[2],$f[6],$f[7],$f[3],$f[4],$f[5] }
            hook {
                $hookPath = ".huhhb/packages/$Id/$($f[2].TrimStart('@'))"
                "  Automatic $($f[5]) | codex: bash $hookPath | $($f[3])"
                "  Automatic $($f[5]) | claude: $claudeLauncher $hookPath | $($f[3])"
            }
            default { "  $($f[0]) $($f[2]) | $($f[3])" }
        }
    }
    if ($pkg.Deps.Count) {
        "  Requires: $($pkg.Meta[3])"
        foreach ($dep in $pkg.Deps) { Show-PackageInfo $dep }
    }
}

function Show-Outdated {
    foreach ($id in $names) {
        if (!$old.Pins[$id]) { throw "not installed: $id" }
    }
    foreach ($id in $old.Packages.Keys) {
        if ($names.Count -and $id -notin $names) { continue }
        $installed = $old.Packages[$id]
        $available = $catalog.Packages[$id]
        $version = '-'
        $state = 'unavailable'
        if ($available) {
            $version = $available.Meta[2]
            $state = 'unchanged'
            if ((Get-SortedText $installed.Rows) -cne (Get-SortedText $available.Rows)) { $state = 'changed' }
        }
        "$id $($installed.Meta[2]) -> $version ($state)"
    }
    if (!$old.Pins.Count) { 'No installed packages.' }
}

# Only a named update can move an installed pin. Resolve all roots together
# so a shared dependency stays installed until its last consumer goes away.
function Resolve-Package($Id) {
    if ($visiting[$Id]) { throw "dependency cycle at $Id" }
    if ($selected.Contains($Id)) { return }
    if ($action -eq 'remove' -and $Id -in $names) { throw "still required: $Id" }
    $visiting[$Id] = $true
    if ($old.Pins[$Id] -and !($action -eq 'update' -and $Id -in $names)) {
        $pkg = $old.Packages[$Id]
        $revision = $old.Pins[$Id][3]
    } else {
        $pkg = $catalog.Packages[$Id]
        $revision = $ref
    }
    if (!$pkg) { throw "package unavailable: $Id" }
    $mode = if ($roots[$Id]) { 'direct' } else { 'auto' }
    $rows.Add("pin|$Id|$mode|$revision")
    $rows.AddRange($pkg.Rows)
    $pkg.Revision = $revision
    $selected[$Id] = $pkg
    foreach ($dep in $pkg.Deps) { Resolve-Package $dep }
    $visiting.Remove($Id)
}

function Add-Target($Path, $Digest) {
    Assert-ProjectPath $Path
    if ($targets.ContainsKey($Path)) { throw "duplicate target: $Path" }
    if ($old.Writes.ContainsKey($Path) -and $Path -cnotin $old.Writes.Keys) { throw "case conflict: $Path" }
    if ([IO.File]::Exists((Get-ProjectPath $Path)) -and !$old.Writes[$Path] -and !$shared[$Path]) {
        throw "unmanaged file already exists: $Path"
    }
    $targets[$Path] = $Digest
    $rows.Add("write|$Path|$Digest")
}

function Get-PackageFiles($Packages, $Agents, $Hooks) {
    $files = [ordered]@{}
    foreach ($pkg in $Packages.Values) {
        foreach ($line in $pkg.Rows) {
            $kind, $id, $origin, $description, $digest, $trigger = $line.Split('|')
            if ($kind -in 'source','package') { continue }
            $rel = $origin.TrimStart('@')
            $from = if ($origin.StartsWith('@')) { $rel } else { "packages/$id/$rel" }
            $paths = @()
            if ($kind -eq 'agent') {
                if ($rel.EndsWith('.md') -and $agents.Contains('claude')) { $paths += ".claude/$rel" }
                if ($rel.EndsWith('.toml') -and $agents.Contains('codex')) { $paths += ".codex/$rel" }
            } elseif ($rel.StartsWith('skills/')) {
                if ($agents.Contains('codex')) { $paths += ".agents/$rel" }
                if ($agents.Contains('claude')) { $paths += ".claude/$rel" }
            } else {
                $paths += ".huhhb/packages/$id/$rel"
                if ($kind -eq 'hook') { $hooks.Add("$trigger|bash $($paths[0])") }
            }
            foreach ($path in $paths) {
                if ($files.Contains($path)) { throw "duplicate target: $path" }
                $files[$path] = @{ Digest = $digest; From = $from; Package = $id }
            }
        }
    }
    return $files
}

function Assert-LockLayout($Data) {
    # A missing write row must not hide drift. An extra one must never
    # authorize deletion of an unrelated file on the next operation.
    $triggers = [Collections.Generic.List[string]]::new()
    $files = Get-PackageFiles $Data.Packages $Data.Agents $triggers
    foreach ($path in $files.Keys) {
        if ($Data.Writes[$path] -cne $files[$path].Digest) { throw "inconsistent lockfile: $path" }
    }
    $count = $files.Count
    if ($triggers.Count) {
        # Older Claude settings without a base must match the exact Codex form.
        $legacy = Get-Digest $utf8.GetBytes((Get-HookJson $triggers) + "`n")
        foreach ($agent in $Data.Agents.Split(',')) {
            $path = $settings[$agent]
            if (!$Data.Writes[$path]) { throw "inconsistent lockfile: $path" }
            if (!$Data.Bases[$path] -and $Data.Writes[$path] -cne $legacy -and
                ($agent -ne 'claude' -or $Data.Writes[$path] -cne (Get-Digest $utf8.GetBytes((Get-HookJson $triggers $agent) + "`n")))) {
                throw "inconsistent lockfile: $path"
            }
            $count++
        }
    }
    foreach ($path in $Data.Bases.Keys) {
        if (!$Data.Writes[$path]) { throw "untracked settings: $path" }
    }
    if ($Data.Writes.Count -ne $count) { throw 'inconsistent lockfile: unexpected write' }
}

function Get-HookGroups($Hooks, $Agent = 'codex') {
    # Match hub.sh event order, JSON escaping and compact byte layout.
    $events = [Collections.Specialized.OrderedDictionary]::new([StringComparer]::Ordinal)
    $hooks.Sort([StringComparer]::Ordinal)
    foreach ($row in $hooks) {
        $trigger, $command = $row.Split('|')
        $event, $matcher = $trigger.Split(':')
        if (!$events.Contains($event)) { $events[$event] = @() }
        if ($Agent -eq 'claude') { $command = $claudeLauncher + $command.Substring(4) }
        $prefix = if ($matcher) { '"matcher":"' + $matcher.Replace(',','|') + '",' } else { '' }
        $events[$event] += '{' + $prefix + '"hooks":[{"type":"command","command":"' + $command.Replace('\','\\').Replace('"','\"') + '"}]}'
    }
    $events
}

function Get-HookJson($Hooks, $Agent = 'codex') {
    $events = Get-HookGroups $Hooks $Agent
    $groups = foreach ($event in $events.Keys) {
        '"' + $event + '":[' + ($events[$event] -join ',') + ']'
    }
    '{"hooks":{' + ($groups -join ',') + '}}'
}

# Validate without reserializing project settings. The scanner uses character
# positions, but the shared lock always describes ranges of installed UTF-8 bytes.
function Merge-Settings($Text, $Pending) {
    $lex = [regex]::new('\G[ \t\r\n]*("([^"\\\x00-\x1f\x7f]|\\["\\/bfnrt])*"|true|false|null|-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?|[][{}:,]|\z)')
    $scan = @{ Pos = 0; Cursor = 0; Added = 0; Body = ''; Ranges = @() }
    function Fail-Settings { throw "cannot safely combine existing hook settings in $path" }
    function Next-Token {
        $match = $lex.Match($Text, $scan.Pos)
        if (!$match.Success) { Fail-Settings }
        $scan.Token = $match.Groups[1].Value
        $scan.Start = $match.Groups[1].Index
        $scan.Pos = $match.Index + $match.Length
    }
    function Insert-Text($At, $Addition) {
        $offset = $utf8.GetByteCount($Text.Substring(0, $At)) + $scan.Added
        $length = $utf8.GetByteCount($Addition)
        $scan.Body += $Text.Substring($scan.Cursor, $At - $scan.Cursor) + $Addition
        $scan.Cursor = $At
        $scan.Added += $length
        $scan.Ranges += "${offset}:$length"
    }
    function Read-Value($Role, $Depth, $EventName) {
        if ($Depth -gt 64) { Fail-Settings }
        $kind = $scan.Token
        if ($Role -in 'root','events','group','action' -and $kind -ne '{') { Fail-Settings }
        if ($Role -in 'groups','actions' -and $kind -ne '[') { Fail-Settings }
        if ($kind -notin '{','[') {
            if (!$kind -or $kind -in ',',':','}',']') { Fail-Settings }
            Next-Token
            return
        }
        $close = if ($kind -eq '{') { '}' } else { ']' }
        $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        $n = 0
        $cmd = $type = $key = ''
        Next-Token
        if ($scan.Token -ne $close) {
            while ($true) {
                $child = ''
                if ($kind -eq '{') {
                    if (!$scan.Token.StartsWith('"') -or $scan.Token.Contains('\')) { Fail-Settings }
                    $key = $scan.Token.Substring(1, $scan.Token.Length - 2)
                    if (!$seen.Add($key)) { Fail-Settings }
                    Next-Token
                    if ($scan.Token -ne ':') { Fail-Settings }
                    Next-Token
                    if ($Role -eq 'root' -and $key -ceq 'hooks') { $child = 'events' }
                    if ($Role -eq 'events') { $child = 'groups' }
                    if ($Role -eq 'group' -and $key -ceq 'hooks') { $child = 'actions' }
                    if ($Role -eq 'group' -and $key -ceq 'matcher' -and !$scan.Token.StartsWith('"')) { Fail-Settings }
                    if ($Role -eq 'action' -and $key -ceq 'type') { $type = $scan.Token }
                    if ($Role -eq 'action' -and $key -ceq 'command') { $cmd = $scan.Token }
                } elseif ($Role -eq 'groups') { $child = 'group' }
                elseif ($Role -eq 'actions') { $child = 'action' }
                Read-Value $child ($Depth + 1) $key
                $n++
                if ($scan.Token -ne ',') { break }
                Next-Token
            }
        }
        if ($scan.Token -ne $close) { Fail-Settings }
        if ($Role -eq 'action' -and ($type -cne '"command"' -or !$cmd.StartsWith('"') -or
            $cmd.Length -le 2 -or $cmd.Replace('\/','/').Contains('.huhhb/packages/'))) { Fail-Settings }
        if (($Role -eq 'group' -and !$seen.Contains('hooks')) -or ($Role -eq 'actions' -and !$n)) { Fail-Settings }
        $comma = if ($n) { ',' } else { '' }
        if ($Role -eq 'groups' -and $Pending.Contains($EventName)) {
            Insert-Text $scan.Start ($comma + ($Pending[$EventName] -join ','))
        }
        if ($Role -eq 'events' -or ($Role -eq 'root' -and !$seen.Contains('hooks'))) {
            $extra = foreach ($name in $Pending.Keys) {
                if ($Role -eq 'events' -and $seen.Contains($name)) { continue }
                '"' + $name + '":[' + ($Pending[$name] -join ',') + ']'
            }
            if ($Role -eq 'events' -and $extra) { Insert-Text $scan.Start ($comma + ($extra -join ',')) }
            if ($Role -eq 'root') {
                Insert-Text 1 ('"hooks":{' + ($extra -join ',') + '}' + $comma)
                $scan.Ranges = @($scan.Added + 2)
            }
        }
        Next-Token
    }
    if (!$Text.StartsWith('{')) { Fail-Settings }
    Next-Token
    Read-Value 'root' 0 ''
    if ($scan.Token.Length) { Fail-Settings }
    @{ Body = $scan.Body + $Text.Substring($scan.Cursor); Ranges = $scan.Ranges -join ',' }
}

function Restore-Settings([byte[]]$Current, $Ranges) {
    if (!$Ranges.Contains(':')) {
        $offset = [int]$Ranges - 1
        if ($offset -ge $Current.Length) { throw "invalid settings offset: $path" }
        return '{' + $utf8.GetString($Current, $offset, $Current.Length - $offset)
    }
    $cursor = 0
    $body = ''
    foreach ($range in $Ranges.Split(',')) {
        $at, $length = $range.Split(':')
        $at = [int]$at
        if ($at -lt $cursor -or $at + [int]$length -ge $Current.Length) { throw "invalid settings ranges: $path" }
        $body += $utf8.GetString($Current, $cursor, $at - $cursor)
        $cursor = $at + [int]$length
    }
    $body + $utf8.GetString($Current, $cursor, $Current.Length - $cursor)
}

function Add-Settings {
    foreach ($agent in $settings.Keys) {
        $path = $settings[$agent]
        $useHooks = $hooks.Count -and $agents.Contains($agent)
        if (!$useHooks -and !$old.Bases[$path]) { continue }
        Assert-ProjectPath $path
        $full = Get-ProjectPath $path
        $base = $null
        if ($old.Bases[$path]) {
            $record = $old.Bases[$path]
            $current = [IO.File]::ReadAllBytes($full)
            $base = Restore-Settings $current $record[2]
            if ((Get-Digest $utf8.GetBytes($base)) -cne $record[3]) { throw "cannot restore $path" }
        } elseif (!$old.Writes[$path] -and [IO.File]::Exists($full)) {
            $original = [IO.File]::ReadAllBytes($full)
            $shared[$path] = Get-Digest $original
            $base = $utf8.GetString($original)
        }
        if ($useHooks) {
            if ($null -ne $base) {
                $merged = Merge-Settings $base (Get-HookGroups $hooks $agent)
                $body = $merged.Body
                $rows.Add("base|$path|$($merged.Ranges)|$(Get-Digest $utf8.GetBytes($base))")
            } else { $body = (Get-HookJson $hooks $agent) + "`n" }
            $stage[$path] = $utf8.GetBytes($body)
            Add-Target $path (Get-Digest $stage[$path])
        } else {
            "Restore original $path"
            $stage[$path] = $utf8.GetBytes($base)
        }
    }
}

function Show-StopDisclosures($Plan) {
    $disclosures = [Collections.Generic.List[string]]::new()
    foreach ($line in $Plan.Split("`n")) {
        $f = $line.Split('|')
        if ($f[0] -cne 'skill' -or $f.Count -lt 4) { continue }
        $marker = ' [embedded Stop hook: '
        $at = $f[3].IndexOf($marker, [StringComparison]::Ordinal)
        if ($at -lt 0) { continue }
        $disclosure = $f[3].Substring($at).Replace('%7C', '|').Replace('%25', '%')
        $disclosures.Add("Stop disclosure $($f[1]) $($f[2]) -$disclosure")
    }
    if ($disclosures.Count) {
        $disclosures.Sort([StringComparer]::Ordinal)
        'Embedded Stop hooks'
        $disclosures
    }
}

function Show-Plan($Before, $After) {
    "Target agents: $agents"
    'Changes (- old, + new). Direct packages were requested. Auto packages are dependencies.'
    $removed = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($line in $Before.Split("`n")) { if ($line) { [void]$removed.Add($line) } }
    $changes = [Collections.Generic.List[string]]::new()
    foreach ($line in $After.Split("`n")) {
        if ($line -and !$removed.Remove($line)) { $changes.Add("+ $line") }
    }
    foreach ($line in $removed) { $changes.Add("- $line") }
    $changes.Sort([StringComparer]::Ordinal)
    foreach ($kind in 'pin','package','skill','hook','agent','command','script','config','asset','source','write') {
        $group = @($changes | Where-Object { $_.Substring(2).StartsWith("$kind|") })
        if (!$group.Count) { continue }
        switch ($kind) {
            pin { 'Package pins'; if ($group -match '\|auto\|') { 'Warning: includes dependent packages.' } }
            hook { 'Automatic hooks' }
            write { 'Project files' }
            default { "Changes to $kind" }
        }
        foreach ($line in $group) {
            $sign = $line[0]
            $f = $line.Split('|')
            switch ($kind) {
                pin { "$sign $($f[1]) ($($f[2])) $($f[3])" }
                package {
                    "$sign $($f[1]) $($f[2]) - $($f[4])"
                    if ($f[3] -ne '-') { "  Requires: $($f[3])" }
                }
                source { "$sign $($f[1]) $($f[2]) $($f[6]) $($f[7]) $($f[3]) $($f[4]) @ $($f[5])" }
                write { "$sign $($f[1])" }
                hook { "$sign $($f[1]) $($f[5]) $($f[2]) - $($f[3])" }
                skill {
                    $description = $f[3]
                    $marker = ' [embedded Stop hook: '
                    $at = $description.IndexOf($marker, [StringComparison]::Ordinal)
                    if ($at -ge 0) {
                        if ($sign -eq '-') {
                            $disclosure = $description.Substring($at).Replace('%7C', '|').Replace('%25', '%')
                            "Stop disclosure - $($f[1]) $($f[2]) -$disclosure"
                        }
                        $description = $description.Substring(0, $at)
                    }
                    "$sign $($f[1]) $($f[2]) - $description"
                }
                default { "$sign $($f[1]) $($f[2]) - $($f[3])" }
            }
        }
    }
    if ($hooks.Count) {
        'Automatic commands after this change (trigger|command). These hooks require Bash on PATH.'
        foreach ($agent in $settings.Keys) {
            if (!$agents.Contains($agent)) { continue }
            "${agent}:"
            foreach ($row in $hooks) {
                if ($agent -eq 'codex') { $row }
                else {
                    $trigger, $command = $row.Split('|')
                    "$trigger|$claudeLauncher$($command.Substring(4))"
                }
            }
        }
    }
    Show-StopDisclosures $After
}

function Show-FileDiff($Path, [byte[]]$Before, [byte[]]$After) {
    "--- $Path"
    "+++ $Path"
    try {
        $a = $utf8.GetString($Before).Split("`n")
        $b = $utf8.GetString($After).Split("`n")
    } catch [Text.DecoderFallbackException] {
        'Binary files differ'
        return
    }
    # Show the complete changed span without depending on an external diff program.
    $first = 0
    $endA = $a.Length
    $endB = $b.Length
    while ($first -lt $endA -and $first -lt $endB -and $a[$first] -ceq $b[$first]) { $first++ }
    while ($endA -gt $first -and $endB -gt $first -and $a[$endA-1] -ceq $b[$endB-1]) { $endA--; $endB-- }
    "@@ line $($first + 1) @@"
    for ($i = $first; $i -lt $endA; $i++) { "-$($a[$i])" }
    for ($i = $first; $i -lt $endB; $i++) { "+$($b[$i])" }
}

function Get-StagedFiles {
    $cache = @{}
    # Reuse a verified copy when a new agent joins a project with historical pins.
    foreach ($path in $old.Writes.Keys) {
        if ($path -cmatch '^\.(agents|claude)/skills/') { $cache[$old.Writes[$path]] = $path }
    }
    foreach ($path in $jobs.Keys) {
        $digest = $targets[$path]
        if (!$cache[$digest]) {
            $job = $jobs[$path]
            $bytes = Get-SnapshotBytes $job.From $selected[$job.Package].Revision
        } elseif ($cache[$digest] -is [string]) {
            $bytes = [IO.File]::ReadAllBytes((Get-ProjectPath $cache[$digest]))
        } else { $bytes = $cache[$digest] }
        if ((Get-Digest $bytes) -cne $digest) { throw "hash mismatch: $path" }
        $cache[$digest] = $bytes
        $stage[$path] = $bytes
        if ($action -eq 'update' -and $old.Writes[$path]) {
            Show-FileDiff $path ([IO.File]::ReadAllBytes((Get-ProjectPath $path))) $bytes
        }
    }
}

# Revalidate under an exclusive marker. Replace files on the same volume,
# journal the originals and write the lock last. Leave evidence on failed recovery.
function Install-Plan {
    $marker = Get-ProjectPath '.huhhb-installing'
    $journal = [Collections.Generic.Stack[object]]::new()
    $work = @{}
    foreach ($path in $old.Writes.Keys) { $work[$path] = $old.Writes[$path] }
    foreach ($path in $targets.Keys) { if (!$work[$path]) { $work[$path] = $shared[$path] } }
    [string[]]$paths = @($work.Keys)
    [array]::Sort($paths, [StringComparer]::Ordinal)
    $work[$lockPath] = $oldHash
    $stage[$lockPath] = $newBytes
    $complete = $false
    $recovered = $false
    try { $guard = [IO.File]::Open($marker, 'CreateNew', 'Write', 'None') }
    catch { throw "cannot create .huhhb-installing, check for another installation: $_" }
    try {
        Assert-ProjectPath $lockPath
        if ((Get-FileDigest $lockPath) -cne $oldHash) { throw 'project changed' }
        Assert-InstalledFiles
        foreach ($path in ($paths + $lockPath)) {
            Assert-ProjectPath $path
            $full = Get-ProjectPath $path
            $expected = $work[$path]
            if ((Get-FileDigest $path) -cne $expected) { throw "project changed: $path" }
            if ($expected -and $expected -ceq $targets[$path]) { continue }
            $backup = $null
            if ($expected) { $backup = Get-ProjectPath ([IO.Path]::GetRandomFileName()) }
            $entry = @{ File = $full; Backup = $backup }
            if ($stage.ContainsKey($path)) {
                [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($full))
                $next = Get-ProjectPath ([IO.Path]::GetRandomFileName())
                $stream = [IO.File]::Open($next, 'CreateNew', 'Write', 'None')
                try {
                    try { $stream.Write($stage[$path], 0, $stage[$path].Length) }
                    finally { $stream.Dispose() }
                    if ($expected) { [IO.File]::Replace($next, $full, $backup) }
                    else { [IO.File]::Move($next, $full) }
                } finally { [IO.File]::Delete($next) }
            } else {
                [IO.File]::Move($full, $backup)
            }
            $journal.Push($entry)
        }
        $complete = $true
    } finally {
        try {
            foreach ($entry in $journal) {
                if ($complete) {
                    if ($entry.Backup) { [IO.File]::Delete($entry.Backup) }
                } else {
                    [IO.File]::Delete($entry.File)
                    if ($entry.Backup) { [IO.File]::Move($entry.Backup, $entry.File) }
                }
            }
            $recovered = $true
        } finally {
            $guard.Dispose()
            if ($recovered) { [IO.File]::Delete($marker) }
        }
    }
    "Applied. Review and commit the files listed in $lockPath."
}

function Invoke-Hub {
    if (!$args.Count -or $args[0] -cin 'help','-h','--help') {
        'hub.ps1 list | search TEXT | info NAME | status | doctor | outdated [NAME...]'
        'hub.ps1 init | add NAME... | update NAME... | remove NAME...'
        'Changes preview by default. Options: --ref FULL_COMMIT, --agents codex,claude, --approve PLAN_SHA256, --prompt'
        return
    }
    $action = $args[0]
    $readOnly = $action -cin 'list','search','info','status','doctor','outdated'
    if (!$readOnly -and $action -cnotin 'init','add','update','remove') { throw "unknown action: $action" }
    $names = @()
    $options = @{}
    for ($i = 1; $i -lt $args.Count; $i++) {
        $arg = $args[$i]
        if ($arg -ceq '--prompt') { $options.Add($arg, $true) }
        elseif ($arg -cin '--ref','--approve','--agents') {
            $i++
            if ($i -ge $args.Count -or !$args[$i]) { throw "missing value for $arg" }
            $options.Add($arg, $args[$i])
        } elseif ($arg.StartsWith('--')) { throw "unknown option: $arg" }
        elseif ($action -ne 'search' -and $arg -cnotmatch "^$idPattern\z") { throw "invalid package: $arg" }
        else { $names += $arg }
    }
    $ref = $options['--ref']
    $approval = $options['--approve']
    $agents = $options['--agents']
    $promptUser = $options['--prompt']
    if ($readOnly -and ($promptUser -or $approval -or $agents)) { throw "$action is read-only" }
    if ($ref -and ($ref -cnotmatch '^[0-9a-f]{40}\z' -or $action -in 'remove','status','doctor')) { throw 'unexpected or invalid --ref' }
    if ($action -in 'list','status','doctor','init' -and $names.Count) { throw "$action takes no packages" }
    if ($action -eq 'init') { $action = 'add'; $names = @('huhhb') }
    if ($action -eq 'search' -and !($names -join '').Trim()) { throw 'provide search text' }
    if ($action -eq 'info' -and $names.Count -ne 1) { throw 'name one package' }
    if (!$readOnly -and !$names.Count) { throw 'name at least one package' }
    if (!$agents) {
        $detected = @()
        if ([IO.Directory]::Exists((Get-ProjectPath '.codex')) -or [IO.Directory]::Exists((Get-ProjectPath '.agents')) -or
            [IO.File]::Exists((Get-ProjectPath 'AGENTS.md')) -or [IO.File]::Exists((Get-ProjectPath 'AGENTS.override.md'))) {
            $detected += 'codex'
        }
        if ([IO.Directory]::Exists((Get-ProjectPath '.claude')) -or [IO.File]::Exists((Get-ProjectPath 'CLAUDE.md'))) {
            $detected += 'claude'
        }
        $agents = if ($detected.Count) { $detected -join ',' } else { 'codex,claude' }
    }
    if ($agents -ceq 'claude,codex') { $agents = 'codex,claude' }
    if ($agents -cnotin 'codex','claude','codex,claude') { throw 'choose codex, claude or codex,claude' }

    Assert-ProjectPath $lockPath
    if ($action -eq 'doctor') {
        "Detected agents: $agents"
        if (Test-Path -LiteralPath (Get-ProjectPath '.huhhb-installing')) { throw 'installation marker present. Check for an active or interrupted operation.' }
    }
    $oldHash = $null
    $before = ''
    if ([IO.File]::Exists((Get-ProjectPath $lockPath))) {
        $oldBytes = [IO.File]::ReadAllBytes((Get-ProjectPath $lockPath))
        $oldHash = Get-Digest $oldBytes
        $before = $utf8.GetString($oldBytes).Replace("`r`n","`n")
        $old = Read-Records $oldBytes $true
    } else {
        $old = @{ Packages = @{}; Pins = @{}; Writes = @{}; Bases = @{}; Agents = '' }
    }
    if ($action -eq 'doctor') {
        if (!$oldHash) {
            if ([IO.Directory]::Exists((Get-ProjectPath '.huhhb/packages'))) { throw 'missing lockfile. Review project history before making changes.' }
            'No project packages yet. Verify the project root if you expected an installation.'
            return
        }
        "Installed agents: $($old.Agents)"
        "Tracked files: $($old.Writes.Count)"
        Assert-InstalledFiles
        'Managed file hashes match. Reload the agents and check project trust if skills are missing.'
        return
    }
    if ($action -eq 'status') {
        if ($old.Agents) { "Agents: $($old.Agents)" }
        foreach ($id in $old.Packages.Keys) {
            "$id $($old.Packages[$id].Meta[2]) ($($old.Pins[$id][2])) $($old.Pins[$id][3])"
        }
        if (!$old.Pins.Count) { 'No installed packages.' }
        Assert-InstalledFiles
        return
    }
    $source = $env:HUHHB_SOURCE
    if ($action -ne 'remove') {
        if (!$source -and !$ref) {
            $ref = $utf8.GetString((Get-RemoteBytes "https://api.github.com/repos/$repo/commits/main" 'application/vnd.github.sha')).Trim()
            if ($ref -cnotmatch '^[0-9a-f]{40}$') { throw 'cannot resolve main, supply --ref' }
        }
        $bytes = Get-SnapshotBytes 'catalog.txt' $ref
        if (!$ref) { $ref = 'local-' + (Get-Digest $bytes) }
        $catalog = Read-Records $bytes $false
    }
    if ($action -in 'list','search') { Show-Packages; return }
    if ($action -eq 'info') { $seen = @{}; Show-PackageInfo $names[0]; return }
    if ($action -eq 'outdated') { Show-Outdated; return }

    Assert-InstalledFiles
    $roots = @{}
    foreach ($id in $old.Pins.Keys) {
        if ($old.Pins[$id][2] -eq 'direct') { $roots[$id] = $true }
    }
    foreach ($id in $names) {
        if ($action -ne 'add' -and !$old.Pins[$id]) { throw "not installed: $id" }
        if ($action -eq 'add') { $roots[$id] = $true }
        if ($action -eq 'remove') { $roots.Remove($id) }
    }
    $rows = [Collections.Generic.List[string]]::new()
    $rows.Add("agents|$agents")
    $selected = [ordered]@{}
    $visiting = @{}
    foreach ($id in $roots.Keys) { Resolve-Package $id }

    $targets = @{}
    $shared = @{}
    $stage = @{}
    $jobs = [ordered]@{}
    $hooks = [Collections.Generic.List[string]]::new()
    $files = Get-PackageFiles $selected $agents $hooks
    foreach ($path in $files.Keys) {
        $file = $files[$path]
        Add-Target $path $file.Digest
        if ($old.Writes[$path] -cne $file.Digest) { $jobs[$path] = $file }
    }
    Add-Settings
    $after = Get-SortedText $rows
    if ($before -ceq $after) { 'Already up to date.'; Show-StopDisclosures $after; return }
    Show-Plan $before $after
    if ($action -eq 'update') { Get-StagedFiles }

    $newBytes = $utf8.GetBytes($after)
    $plan = @($root, $action, ($names -join ','), $source, $oldHash, (Get-Digest $newBytes))
    foreach ($path in $settings.Values) {
        if ($shared[$path]) { $plan += "write|$path|$($shared[$path])" }
    }
    $token = Get-Digest $utf8.GetBytes(($plan -join "`n") + "`n")
    if ($promptUser -and !$approval) {
        [Console]::Write('Apply this entire plan? [y/N] ')
        if ([Console]::ReadLine() -ne 'y') { throw 'cancelled' }
        $approval = $token
    }
    if (!$approval) {
        "Preview only. To apply this plan repeat with --approve $token"
        return
    }
    if ($approval -cne $token) { throw 'plan changed, review again' }
    if ($action -ne 'update') { Get-StagedFiles }
    Install-Plan
}

try { Invoke-Hub @args }
catch {
    [Console]::Error.WriteLine("huhhb: $($_.Exception.Message)")
    exit 1
}
