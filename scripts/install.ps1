# Install Konsole Glass on Windows: Herdr Glass (at the commit it was built on), then this repo.
# Copies files; edit them in Herdr's home afterwards, or re-run after a git pull.
# Run from this repo:  powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-NoSettings]
# settings\settings.json (fonts, zoom, line height) is merged over Herdr's settings.json unless
# -NoSettings; the old file is kept beside it as settings.json.bak-<time>.
# Needs git. Open Herdr once first.
param([switch]$NoSettings)
$ErrorActionPreference = "Stop"
$Rev = "ec845db"
$HerdrHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME ".config\herdr-app" }
if (-not (Test-Path $HerdrHome)) { throw "No Herdr home at $HerdrHome. Open the Herdr app once, or set HERDR_APP_HOME." }
$Repo = Split-Path -Parent $PSScriptRoot
$Tmp = Join-Path ([IO.Path]::GetTempPath()) ("herdr-glass-" + [guid]::NewGuid())
git clone -q https://github.com/noah4520/herdr-glass $Tmp
git -C $Tmp checkout -q $Rev
function Put($From, $To) {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $To) | Out-Null
  # A folder copied onto one that exists lands inside it (mods\x\x on a re-run): copy its contents.
  if (Test-Path $From -PathType Container) { New-Item -ItemType Directory -Force $To | Out-Null; $From = "$From\*" }
  Copy-Item -Recurse -Force $From $To
}
try {
  foreach ($f in "layouts\herdr-glass.json", "layouts\herdr-glass.svg", "themes\herdr-glass.json") { Put (Join-Path $Tmp $f) (Join-Path $HerdrHome $f) }
  Get-ChildItem (Join-Path $Tmp "mods") -Directory | ForEach-Object { Put $_.FullName (Join-Path $HerdrHome "mods\$($_.Name)") }
  $Pkg = $Repo
  Get-ChildItem $Pkg -Recurse -File -Include *.json,*.svg,*.png,*.js | Where-Object { $_.FullName -match "\\(layouts|themes|backgrounds|mods)\\" } | ForEach-Object {
    Put $_.FullName (Join-Path $HerdrHome $_.FullName.Substring($Pkg.Length + 1))
  }
} finally { Remove-Item -Recurse -Force $Tmp }
if (-not $NoSettings) {
  $S = Join-Path $HerdrHome "settings.json"
  $Ours = Get-Content (Join-Path $Repo "settings\settings.json") -Raw | ConvertFrom-Json
  if (Test-Path $S) {
    Copy-Item $S "$S.bak-$(Get-Date -Format yyyyMMdd-HHmmss)"
    $Theirs = Get-Content $S -Raw | ConvertFrom-Json
    foreach ($p in $Ours.PSObject.Properties) { $Theirs | Add-Member -Force -NotePropertyName $p.Name -NotePropertyValue $p.Value }
    $Ours = $Theirs
  }
  # Windows PowerShell's Set-Content -Encoding utf8 writes a BOM; write without one.
  [IO.File]::WriteAllText($S, ($Ours | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding $false))
}
# herdr-app is a window program: PowerShell neither waits for it nor shows what it prints.
function Herdr { $o = [IO.Path]::GetTempFileName()
  $p = Start-Process herdr-app -ArgumentList $args -Wait -PassThru -NoNewWindow -WorkingDirectory $HerdrHome -RedirectStandardOutput $o -RedirectStandardError "$o.err"
  Write-Host "$($args -join " "): $(Get-Content $o, "$o.err" | Select-Object -Last 1)"; Remove-Item $o, "$o.err"; $p.ExitCode }
if (Get-Command herdr-app -ErrorAction SilentlyContinue) {
  Get-ChildItem (Join-Path $HerdrHome "mods") -Directory | Where-Object { $_.Name -like "*glass*" -or $_.Name -like "kg-*" } | ForEach-Object { $null = Herdr check "mods\$($_.Name)" }
  $null = Herdr do layout.switch '{\"name\":\"konsole-glass\"}'
}
Write-Host "Konsole Glass installed in $HerdrHome. Also install FiraCode Nerd Font, Geist, gh (then gh auth login) and git."
