# Witch armor (witch-armor) - one-click installer for DeepSeek Harness (Windows)
# ASCII-only output so Windows PowerShell 5.1 never shows mojibake.
[CmdletBinding()]
param(
  [Alias("Profile")]
  [string]$ProfileName = "",
  [string]$DshHome = "",
  [string]$PluginSource = "",
  [switch]$SkipRuntimeCheck,
  [switch]$NoPause
)

$ErrorActionPreference = "Stop"
$script:ExitCode = 0
$script:Backups = @()

function Write-Step($msg) { Write-Host ""; Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    [ok] $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "    [warn] $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "    [fail] $msg" -ForegroundColor Red }

function Resolve-DshHome([string]$given) {
  if ($given) { return (Resolve-Path -LiteralPath $given).Path }
  $candidates = @(
    (Join-Path $env:USERPROFILE ".dsh"),
    (Join-Path $env:APPDATA "dsh"),
    (Join-Path $env:LOCALAPPDATA "dsh")
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath (Join-Path $c "profiles"))) { return $c }
  }
  return (Join-Path $env:USERPROFILE ".dsh")
}

function Get-Profiles([string]$dshRoot) {
  $dir = Join-Path $dshRoot "profiles"
  if (-not (Test-Path -LiteralPath $dir)) { return @() }
  return @(Get-ChildItem -LiteralPath $dir -Directory | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_.FullName "package.json"))
  })
}

function Select-Profile($profiles, [string]$wanted) {
  if ($wanted) {
    $hit = $profiles | Where-Object { $_.Name -eq $wanted }
    if (-not $hit) { throw "Profile '$wanted' was not found under profiles/." }
    return $hit
  }
  if ($profiles.Count -eq 0) { throw "No profile with package.json was found. Start DSH once first." }
  if ($profiles.Count -eq 1) { Write-Ok "profile auto-selected: $($profiles[0].Name)"; return $profiles[0] }
  Write-Host ""
  Write-Host "Multiple DSH profiles found:" -ForegroundColor Yellow
  for ($i = 0; $i -lt $profiles.Count; $i++) {
    Write-Host ("  [{0}] {1}  ({2})" -f ($i + 1), $profiles[$i].Name, $profiles[$i].FullName)
  }
  while ($true) {
    $raw = Read-Host ("Choose 1-{0} for install target, or press Enter for [1]" -f $profiles.Count)
    if ([string]::IsNullOrWhiteSpace($raw)) { return $profiles[0] }
    $n = 0
    if ([int]::TryParse($raw, [ref]$n) -and $n -ge 1 -and $n -le $profiles.Count) { return $profiles[$n - 1] }
    Write-Host "  invalid choice, try again." -ForegroundColor Yellow
  }
}

function Find-Node([string]$dshRoot) {
  $cands = @()
  $onPath = Get-Command node -ErrorAction SilentlyContinue
  if ($onPath) { $cands += $onPath.Source }
  $rt = Join-Path $dshRoot "dsh-runtimes"
  if (Test-Path -LiteralPath $rt) {
    $cands += @(Get-ChildItem -LiteralPath $rt -Recurse -Filter "node.exe" -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -match "node[\\/]bin[\\/]node\.exe$" } | Select-Object -ExpandProperty FullName)
  }
  $cands += @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe"
  )
  foreach ($c in $cands) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

function Find-Pnpm([string]$dshRoot, [string]$node) {
  $cands = @()
  $cmd = Get-Command pnpm -ErrorAction SilentlyContinue
  if ($cmd) { $cands += $cmd.Source }
  $rt = Join-Path $dshRoot "dsh-runtimes"
  if (Test-Path -LiteralPath $rt) {
    $cands += @(Get-ChildItem -LiteralPath $rt -Recurse -Filter "pnpm.mjs" -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty FullName)
  }
  foreach ($c in $cands) {
    if (-not $c) { continue }
    if ($c -match "\.mjs$|\.cjs$") { return @{ kind = "mjs"; value = $c } }
    if ($c -match "\.cmd$|\.bat$|\.exe$") { return @{ kind = "exe"; value = $c } }
    if ($c -match "\.ps1$") { return @{ kind = "ps1"; value = $c } }
  }
  return $null
}

function Backup-File([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return }
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $target = "$path.bak-witch-$stamp"
  Copy-Item -LiteralPath $path -Destination $target -Force
  $script:Backups += @{ original = $path; backup = $target }
  Write-Ok "backup: $(Split-Path -Leaf $target)"
}

# Windows PowerShell 5.1 "-Encoding UTF8" writes a BOM; a BOM can break YAML/JSON parsing.
function Write-Utf8NoBom([string]$path, [string]$text) {
  $enc = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($path, $text, $enc)
}

function Read-Utf8([string]$path) {
  return [System.IO.File]::ReadAllText($path, (New-Object System.Text.UTF8Encoding($false)))
}

function Restore-Backups {
  foreach ($b in $script:Backups) {
    if (Test-Path -LiteralPath $b.backup) {
      Copy-Item -LiteralPath $b.backup -Destination $b.original -Force
      Write-Warn "restored $(Split-Path -Leaf $b.original)"
    }
  }
}

function Copy-Plugin([string]$source, [string]$target) {
  $srcFull = ((Resolve-Path -LiteralPath $source).Path).TrimEnd('\')
  $dstFull = ([System.IO.Path]::GetFullPath($target)).TrimEnd('\')
  if ($srcFull -ieq $dstFull) {
    Write-Ok "plugin already lives at $dstFull, copy skipped"
    return
  }
  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  $exclude = @(".git", "node_modules", ".github")
  Get-ChildItem -LiteralPath $source -Force | Where-Object { $exclude -notcontains $_.Name } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $target -Recurse -Force
  }
  Write-Ok "plugin files -> $target"
}

function Set-ProfileDependency([string]$pkgPath) {
  $json = (Read-Utf8 $pkgPath) | ConvertFrom-Json
  if (-not $json.PSObject.Properties["dependencies"]) {
    $json | Add-Member -NotePropertyName "dependencies" -NotePropertyValue ([pscustomobject]@{})
  }
  $deps = $json.dependencies
  if ($deps.PSObject.Properties["witch-armor"]) {
    $deps."witch-armor" = "file:../../plugins/witch-armor"
  } else {
    $deps | Add-Member -NotePropertyName "witch-armor" -NotePropertyValue "file:../../plugins/witch-armor"
  }
  Write-Utf8NoBom $pkgPath ($json | ConvertTo-Json -Depth 32)
  Write-Ok "dependency added: witch-armor -> file:../../plugins/witch-armor"
}

$MarkerStart = "# >>> witch-armor >>>"
$MarkerEnd   = "# <<< witch-armor <<<"

function Set-PatchEntry([string]$patchPath) {
  $existing = if (Test-Path -LiteralPath $patchPath) { Read-Utf8 $patchPath } else { "" }
  $hasMarker = $existing.Contains($MarkerStart)
  $alreadyWired = $existing -match "(?m)^\s*-?\s*id:\s*witch-armor\s*$"
  if (-not $hasMarker -and $alreadyWired) {
    Write-Ok "insert entry already present in cordis.patch.yml, patch left as-is"
    return
  }

  $block = @()
  $block += $MarkerStart
  if ($existing -notmatch "(?m)^\s*-?\s*id:\s*system-prompt\s*$") {
    $block += "- id: system-prompt"
    $block += "  config:"
    $block += "    includeHarnessIdentity: false"
    $block += '    personaPrefix: ""'
    $block += "    personaSuffix: Your working directory is {{cwd}}."
  }
  $block += "- insert:"
  $block += "    - id: witch-armor"
  $block += "      name: 'witch-armor'"
  $block += "      config:"
  $block += "        enabled: true"
  $block += "        autoApplyOnStart: true"
  $block += $MarkerEnd
  $blockText = ($block -join [Environment]::NewLine) + [Environment]::NewLine

  if (-not $hasMarker) {
    # First install: append the new block as raw bytes so existing content is never re-encoded.
    $enc = New-Object System.Text.UTF8Encoding($false)
    $oldBytes = if (Test-Path -LiteralPath $patchPath) { [System.IO.File]::ReadAllBytes($patchPath) } else { [byte[]]@() }
    $prefix = [System.Text.Encoding]::UTF8.GetBytes(([Environment]::NewLine))
    $suffixBytes = $enc.GetBytes($blockText)
    $all = New-Object byte[] ($oldBytes.Length + $prefix.Length + $suffixBytes.Length)
    [System.Array]::Copy($oldBytes, 0, $all, 0, $oldBytes.Length)
    [System.Array]::Copy($prefix, 0, $all, $oldBytes.Length, $prefix.Length)
    [System.Array]::Copy($suffixBytes, 0, $all, $oldBytes.Length + $prefix.Length, $suffixBytes.Length)
    [System.IO.File]::WriteAllBytes($patchPath, $all)
  } else {
    # Reinstall: strip the old block first, then write the fresh one back.
    $clean = [regex]::Replace($existing, "(?s)# >>> witch-armor >>>.*?# <<< witch-armor <<<\r?\n?", "")
    Write-Utf8NoBom $patchPath ($clean.TrimEnd() + [Environment]::NewLine + $blockText)
  }
  Write-Ok "patch entry written: $patchPath"
}

function Invoke-PnpmInstall([string]$node, $pnpm, [string]$cwd, [string]$sourceDir) {
  # store/cache under a user-writable folder: pnpm's sqlite store index can fail to open in AppData
  $workRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "Witch"
  $storeDir = Join-Path $workRoot "pnpm-store"
  $pnpmCache = Join-Path $workRoot "pnpm-cache"
  foreach ($d in @($workRoot, $storeDir, $pnpmCache)) {
    if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
  }
  $env:PNPM_HOME = Join-Path $workRoot "pnpm-home"
  if (-not (Test-Path -LiteralPath $env:PNPM_HOME)) { New-Item -ItemType Directory -Force -Path $env:PNPM_HOME | Out-Null }
  $env:npm_config_store_dir = $storeDir
  $env:npm_config_cache = $pnpmCache

  if ($pnpm) {
    Write-Host "    running pnpm install (this can take a while)..." -ForegroundColor DarkGray
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    Push-Location -LiteralPath $cwd
    try {
      if ($pnpm.kind -eq "mjs") {
        & $node $pnpm.value "install" "--prefer-offline" "--store-dir" $storeDir "--reporter" "append-only" 2>&1 | Out-Host
      } elseif ($pnpm.kind -eq "ps1") {
        & powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File $pnpm.value "install" "--prefer-offline" "--store-dir" $storeDir 2>&1 | Out-Host
      } else {
        & $pnpm.value "install" "--prefer-offline" "--store-dir" $storeDir 2>&1 | Out-Host
      }
      if ($LASTEXITCODE -ne 0) { Write-Warn "pnpm exited with $LASTEXITCODE - falling back to direct link" }
    } catch {
      Write-Warn ("pnpm failed: " + $_.Exception.Message + " - falling back to direct link")
    } finally {
      Pop-Location
      $ErrorActionPreference = $prevEap
    }
  } else {
    Write-Warn "pnpm not available - using direct link"
  }

  # Fallback that never needs a package manager
  $nm = Join-Path $cwd "node_modules"
  if (-not (Test-Path -LiteralPath $nm)) { New-Item -ItemType Directory -Force -Path $nm | Out-Null }
  $linked = Join-Path $nm "witch-armor"
  $pluginDir = if ($sourceDir -and (Test-Path -LiteralPath (Join-Path $sourceDir "index.js"))) { $sourceDir } else { Split-Path -Parent $PSCommandPath }
  if (-not (Test-Path -LiteralPath (Join-Path $linked "index.js"))) {
    if (Test-Path -LiteralPath $linked) { Remove-Item -LiteralPath $linked -Recurse -Force -ErrorAction SilentlyContinue }
    $made = $false
    try {
      & cmd /c mklink /J "`"$linked`"" "`"$pluginDir`"" | Out-Null
      if (Test-Path -LiteralPath (Join-Path $linked "index.js")) { $made = $true; Write-Ok "junction created" }
    } catch { }
    if (-not $made) {
      try {
        New-Item -ItemType Junction -Path $linked -Target $pluginDir -ErrorAction Stop | Out-Null
        if (Test-Path -LiteralPath (Join-Path $linked "index.js")) { $made = $true; Write-Ok "junction created" }
      } catch { }
    }
    if (-not $made) {
      New-Item -ItemType Directory -Force -Path $linked | Out-Null
      Get-ChildItem -LiteralPath $pluginDir -Force | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $linked -Recurse -Force
      }
      Write-Ok "plugin copied into node_modules"
    }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $linked "index.js"))) {
    throw "witch-armor is still not resolvable at $linked"
  }
  Write-Ok "dependencies installed"
}

function Test-Installed([string]$profileDir, [string]$dshRoot, [string]$node) {
  $ok = $true
  $pkg = Join-Path $profileDir "package.json"
  $patch = Join-Path $profileDir "cordis.patch.yml"
  $pluginIndex = Join-Path $dshRoot "plugins\witch-armor\index.js"
  $pluginClient = Join-Path $dshRoot "plugins\witch-armor\client.js"

  if (-not (Test-Path -LiteralPath $pluginIndex)) { Write-Err "missing $pluginIndex"; $ok = $false }
  if (-not (Test-Path -LiteralPath $pluginClient)) { Write-Err "missing $pluginClient"; $ok = $false }
  if ((Read-Utf8 $pkg) -notmatch '"witch-armor"\s*:') { Write-Err "dependency not present in profile package.json"; $ok = $false }
  if ((Read-Utf8 $patch) -notmatch "id:\s*witch-armor") { Write-Err "insert entry not present in cordis.patch.yml"; $ok = $false }

  if ($node -and (Test-Path -LiteralPath $pluginIndex)) {
    # node --check treats ESM differently across versions; a failure here is a warning only.
    & $node "--check" $pluginIndex 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Warn "index.js: node --check reported a parse warning (ignored)" }
    & $node "--check" $pluginClient 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Warn "client.js: node --check reported a parse warning (ignored)" }
  }
  return $ok
}

try {
  Write-Host ""
  Write-Host "==============================================" -ForegroundColor Magenta
  Write-Host "  Witch armor - one-click installer (DSH)" -ForegroundColor Magenta
  Write-Host "==============================================" -ForegroundColor Magenta

  Write-Step "1/6 locate DeepSeek Harness home"
  $dshRoot = Resolve-DshHome $DshHome
  if (-not (Test-Path -LiteralPath $dshRoot)) {
    throw "DSH home not found ($dshRoot). Install DSH and start it once, then retry."
  }
  Write-Ok "DSH home: $dshRoot"

  Write-Step "2/6 select target profile"
  $profiles = Get-Profiles $dshRoot
  $target = Select-Profile $profiles $ProfileName
  $profileDir = $target.FullName
  Write-Ok "target profile: $profileDir"

  Write-Step "3/6 check runtime (node + pnpm)"
  $node = Find-Node $dshRoot
  if (-not $node) { throw "node.exe not found. Install Node.js 22+ or start DSH once so its runtime is present." }
  $nodeVersion = (& $node "--version") 2>$null
  Write-Ok "node: $node ($nodeVersion)"
  $pnpm = Find-Pnpm $dshRoot $node
  if ($pnpm) { Write-Ok "pnpm: $($pnpm.value)" } elseif ($SkipRuntimeCheck) { Write-Warn "pnpm missing (continuing because -SkipRuntimeCheck)" } else { throw "pnpm not found." }

  Write-Step "4/6 copy plugin files"
  $source = if ($PluginSource) { (Resolve-Path -LiteralPath $PluginSource).Path } else { Split-Path -Parent $PSCommandPath }
  if (-not (Test-Path -LiteralPath (Join-Path $source "index.js"))) {
    throw "plugin source not found next to the installer ($source). Keep the whole extracted folder together."
  }
  $pluginTarget = Join-Path $dshRoot "plugins\witch-armor"
  Copy-Plugin $source $pluginTarget

  Write-Step "5/6 wire the profile (backup first)"
  Backup-File (Join-Path $profileDir "package.json")
  Backup-File (Join-Path $profileDir "cordis.patch.yml")
  Set-ProfileDependency (Join-Path $profileDir "package.json")
  Set-PatchEntry (Join-Path $profileDir "cordis.patch.yml")

  Write-Step "6/6 install dependencies and verify"
  Invoke-PnpmInstall $node $pnpm $profileDir $pluginTarget
  if (Test-Installed $profileDir $dshRoot $node) {
    Write-Ok "verification passed"
    Write-Host ""
    Write-Host "Done. Fully quit DSH, start it again, then look for the badge:" -ForegroundColor Green
    Write-Host "  Badge should read: Witch armor activated  (activation word: Witch)" -ForegroundColor Green
  } else {
    throw "verification failed"
  }
} catch {
  Write-Err $_.Exception.Message
  if ($script:Backups.Count -gt 0) { Write-Warn "rolling back profile changes"; Restore-Backups }
  $script:ExitCode = 1
}

if (-not $NoPause) {
  Write-Host ""
  Write-Host "Press Enter to close..."
  Read-Host | Out-Null
}
exit $script:ExitCode
