# Witch armor (witch-armor) - one-click uninstaller for DeepSeek Harness (Windows)
[CmdletBinding()]
param(
  [Alias("Profile")]
  [string]$ProfileName = "",
  [string]$DshHome = "",
  [switch]$KeepFiles,
  [switch]$KeepDependency,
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
  if ($profiles.Count -eq 0) { throw "No profile with package.json was found." }
  if ($profiles.Count -eq 1) { Write-Ok "profile auto-selected: $($profiles[0].Name)"; return $profiles[0] }
  Write-Host ""
  Write-Host "Multiple DSH profiles found:" -ForegroundColor Yellow
  for ($i = 0; $i -lt $profiles.Count; $i++) {
    Write-Host ("  [{0}] {1}  ({2})" -f ($i + 1), $profiles[$i].Name, $profiles[$i].FullName)
  }
  while ($true) {
    $raw = Read-Host ("Choose 1-{0} to uninstall from, or press Enter for [1]" -f $profiles.Count)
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
      Select-Object -ExpandProperty FullName)
  }
  $cands += @("$env:ProgramFiles\nodejs\node.exe")
  foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c)) { return $c } }
  return $null
}

function Find-Pnpm([string]$dshRoot) {
  $cmd = Get-Command pnpm -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $rt = Join-Path $dshRoot "dsh-runtimes"
  if (Test-Path -LiteralPath $rt) {
    $hit = Get-ChildItem -LiteralPath $rt -Recurse -Filter "pnpm.mjs" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  return $null
}

function Backup-File([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return }
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $target = "$path.bak-unwitch-$stamp"
  Copy-Item -LiteralPath $path -Destination $target -Force
  $script:Backups += @{ original = $path; backup = $target }
  Write-Ok "backup: $(Split-Path -Leaf $target)"
}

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

function Remove-PatchEntry([string]$patchPath) {
  if (-not (Test-Path -LiteralPath $patchPath)) { Write-Warn "cordis.patch.yml not found, nothing to strip"; return }
  $raw = Read-Utf8 $patchPath
  $clean = [regex]::Replace($raw, "(?s)\r?\n?# >>> witch-armor >>>.*?# <<< witch-armor <<<\r?\n?", [Environment]::NewLine)
  Write-Utf8NoBom $patchPath ($clean.TrimEnd() + [Environment]::NewLine)
  if ((Read-Utf8 $patchPath) -match "witch-armor") {
    Write-Warn "cordis.patch.yml still mentions witch-armor, check it by hand"
  } else {
    Write-Ok "patch entry removed"
  }
}

function Remove-ProfileDependency([string]$pkgPath) {
  if (-not (Test-Path -LiteralPath $pkgPath)) { Write-Warn "package.json not found"; return }
  $json = (Read-Utf8 $pkgPath) | ConvertFrom-Json
  if ($json.PSObject.Properties["dependencies"] -and $json.dependencies.PSObject.Properties["witch-armor"]) {
    $json.dependencies.PSObject.Properties.Remove("witch-armor")
    Write-Utf8NoBom $pkgPath ($json | ConvertTo-Json -Depth 32)
    Write-Ok "dependency removed"
  } else {
    Write-Warn "dependency was not present"
  }
}

function Invoke-PnpmInstall([string]$node, [string]$pnpm, [string]$cwd) {
  if (-not $pnpm) { Write-Warn "pnpm not found, skipping dependency sync"; return }
  Push-Location -LiteralPath $cwd
  try {
    if ($pnpm -match "\.mjs$|\.cjs$") { & $node $pnpm "install" "--prefer-offline" }
    elseif ($pnpm -match "\.ps1$") { & powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File $pnpm "install" "--prefer-offline" }
    else { & $pnpm "install" "--prefer-offline" }
    if ($LASTEXITCODE -ne 0) { Write-Warn "pnpm install exited with code $LASTEXITCODE" }
  } finally { Pop-Location }
  Write-Ok "dependencies synced"
}

try {
  Write-Host ""
  Write-Host "==============================================" -ForegroundColor Magenta
  Write-Host "  Witch armor - one-click uninstaller (DSH)" -ForegroundColor Magenta
  Write-Host "==============================================" -ForegroundColor Magenta

  Write-Step "1/4 locate DeepSeek Harness home"
  $dshRoot = Resolve-DshHome $DshHome
  Write-Ok "DSH home: $dshRoot"

  Write-Step "2/4 select target profile"
  $profiles = Get-Profiles $dshRoot
  $target = Select-Profile $profiles $ProfileName
  $profileDir = $target.FullName
  Write-Ok "target profile: $profileDir"

  Write-Step "3/4 unwire the profile (backup first)"
  $pkg = Join-Path $profileDir "package.json"
  $patch = Join-Path $profileDir "cordis.patch.yml"
  Backup-File $pkg
  Backup-File $patch
  Remove-PatchEntry $patch
  if ($KeepDependency) { Write-Warn "keeping dependency because -KeepDependency" } else { Remove-ProfileDependency $pkg }

  $node = Find-Node $dshRoot
  $pnpm = Find-Pnpm $dshRoot
  Invoke-PnpmInstall $node $pnpm $profileDir

  Write-Step "4/4 remove plugin files"
  $pluginDir = Join-Path $dshRoot "plugins\witch-armor"
  if ($KeepFiles) {
    Write-Warn "kept plugin files at $pluginDir (-KeepFiles)"
  } elseif (Test-Path -LiteralPath $pluginDir) {
    Remove-Item -LiteralPath $pluginDir -Recurse -Force
    Write-Ok "plugin files removed: $pluginDir"
  } else {
    Write-Ok "plugin directory already absent"
  }

  Write-Host ""
  Write-Host "Done. Fully quit DSH and start it again." -ForegroundColor Green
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
