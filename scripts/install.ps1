# Install Konsole Glass on Windows: Herdr Glass (at the commit it was built on), then this repo.
# Copies files; edit them in Herdr's home afterwards, or re-run after a git pull.
# Run from this repo:  powershell -ExecutionPolicy Bypass -File scripts\install.ps1
# Needs git. Open Herdr once first.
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
if (Get-Command herdr-app -ErrorAction SilentlyContinue) {
  Get-ChildItem (Join-Path $HerdrHome "mods") -Directory -Filter "*glass*" | ForEach-Object { herdr-app check $_.FullName | Select-Object -Last 1 }
  Get-ChildItem (Join-Path $HerdrHome "mods") -Directory -Filter "kg-*" | ForEach-Object { herdr-app check $_.FullName | Select-Object -Last 1 }
  herdr-app do layout.switch '{"name":"konsole-glass"}'
}
Write-Host "Konsole Glass installed in $HerdrHome. Also install FiraCode Nerd Font, gh (then gh auth login) and git."
