# AI Handoff - one-line installer for Windows (EXPERIMENTAL, not yet tested on a real Windows machine)
#
#   irm https://raw.githubusercontent.com/jaydenxig/ai-handoff/main/install.ps1 | iex
#
# What it does:
#   1. Uses Node.js 18+ if installed, otherwise downloads a portable copy into %USERPROFILE%\.ai-handoff\node
#   2. Puts the program in %USERPROFILE%\.ai-handoff\app and the "handoff" command in %USERPROFILE%\.ai-handoff\bin
#   3. Runs "handoff setup": start at login, connect installed AI apps (configs are backed up first), open the Handoff page
# Your files live in %USERPROFILE%\AI-Handoff and are kept when you uninstall ("handoff uninstall").
# (This file is ASCII on purpose so it runs the same in every PowerShell version and code page.)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$Repo = if ($env:HANDOFF_REPO) { $env:HANDOFF_REPO } else { 'jaydenxig/ai-handoff' }
$Branch = if ($env:HANDOFF_BRANCH) { $env:HANDOFF_BRANCH } else { 'main' }
$AppHome = if ($env:HANDOFF_APP_HOME) { $env:HANDOFF_APP_HOME } else { Join-Path $env:USERPROFILE '.ai-handoff' }
$NodeLine = if ($env:HANDOFF_NODE_LINE) { $env:HANDOFF_NODE_LINE } else { '24' }
$SetupArgs = @($args)

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ai-handoff-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Get-Url([string]$url, [string]$out) {
  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $out -TimeoutSec 120
}

try {
  Write-Host ''
  Write-Host 'AI Handoff - installing...'

  # ---------- 1. Node.js ----------
  $node = $null
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) {
    try {
      $major = [int](& $cmd.Source -p "process.versions.node.split('.')[0]")
      if ($major -ge 18) { $node = $cmd.Source }
    } catch {}
  }
  if (-not $node -and (Test-Path (Join-Path $AppHome 'node\node.exe'))) { $node = Join-Path $AppHome 'node\node.exe' }
  if (-not $node) {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
    Write-Host "- Node.js 18+ not found, downloading a portable copy (only into $AppHome\node)"
    $ok = $false
    foreach ($base in @('https://nodejs.org/dist', 'https://npmmirror.com/mirrors/node')) {
      try {
        Get-Url "$base/latest-v$NodeLine.x/SHASUMS256.txt" "$tmp\sums.txt"
        $line = Get-Content "$tmp\sums.txt" | Where-Object { $_ -match " node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1
        if (-not $line) { continue }
        $parts = $line -split '\s+'
        $want = $parts[0].ToLower()
        $file = $parts[1]
        Get-Url "$base/latest-v$NodeLine.x/$file" "$tmp\node.zip"
        if ((Get-FileHash "$tmp\node.zip" -Algorithm SHA256).Hash.ToLower() -eq $want) { $ok = $true; break }
        Write-Host '  checksum mismatch, trying the next mirror'
      } catch {}
    }
    if (-not $ok) { throw 'Could not download Node.js. Install it from https://nodejs.org (or https://npmmirror.com/mirrors/node) and run this again.' }
    Expand-Archive -Path "$tmp\node.zip" -DestinationPath "$tmp\node" -Force
    $inner = Get-ChildItem "$tmp\node" -Directory | Select-Object -First 1
    New-Item -ItemType Directory -Force -Path $AppHome | Out-Null
    if (Test-Path "$AppHome\node") { Remove-Item -Recurse -Force "$AppHome\node" }
    Move-Item $inner.FullName "$AppHome\node"
    $node = Join-Path $AppHome 'node\node.exe'
  }
  Write-Host "- Node.js: $node ($(& $node -v))"

  # ---------- 2. The program ----------
  $src = $null
  if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot 'core\cli.mjs'))) { $src = $PSScriptRoot }
  if (-not $src) {
    Write-Host "- Downloading github.com/$Repo"
    try { Get-Url "https://codeload.github.com/$Repo/zip/refs/heads/$Branch" "$tmp\app.zip" }
    catch { Get-Url "https://github.com/$Repo/archive/refs/heads/$Branch.zip" "$tmp\app.zip" }
    Expand-Archive -Path "$tmp\app.zip" -DestinationPath "$tmp\src" -Force
    $src = (Get-ChildItem "$tmp\src" -Directory | Select-Object -First 1).FullName
  }
  if (-not (Test-Path (Join-Path $src 'core\cli.mjs'))) { throw 'The download looks incomplete (core\cli.mjs is missing).' }

  $app = Join-Path $AppHome 'app'
  $new = Join-Path $AppHome 'app.new'
  if (Test-Path $new) { Remove-Item -Recurse -Force $new }
  New-Item -ItemType Directory -Force -Path $new, (Join-Path $AppHome 'bin') | Out-Null
  foreach ($item in @('core', 'extension', 'install.sh', 'install.ps1', 'package.json', 'README.md', 'README.en.md', 'LICENSE', 'INSTALL_FOR_AI.md', 'PRIVACY.md', 'docs')) {
    $p = Join-Path $src $item
    if (Test-Path $p) { Copy-Item -Recurse -Force $p $new }
  }
  if (Test-Path "$new\core\test") { Remove-Item -Recurse -Force "$new\core\test" }
  if ((Resolve-Path $src).Path -ne $app) {
    if (Test-Path $app) { Remove-Item -Recurse -Force $app }
    Move-Item $new $app
  } else { Remove-Item -Recurse -Force $new }

  # The .cmd launcher must be written in the console (OEM) code page so non-English user folders work
  $launcher = Join-Path $AppHome 'bin\handoff.cmd'
  $enc = [Text.Encoding]::GetEncoding([Globalization.CultureInfo]::CurrentCulture.TextInfo.OEMCodePage)
  [IO.File]::WriteAllText($launcher, "@echo off`r`n`"$node`" `"$app\core\cli.mjs`" %*`r`n", $enc)

  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $bin = Join-Path $AppHome 'bin'
  if (-not (($userPath -split ';') -contains $bin)) {
    [Environment]::SetEnvironmentVariable('Path', ((@($userPath, $bin) | Where-Object { $_ }) -join ';'), 'User')
    Write-Host "- Added $bin to your PATH (open a new terminal to use the 'handoff' command)"
  }
  Write-Host "- Program: $app"

  # ---------- 3. Finish ----------
  $env:HANDOFF_NODE = $node
  & $node (Join-Path $app 'core\cli.mjs') setup @SetupArgs
}
catch {
  Write-Host ''
  Write-Host ('Install failed: ' + $_.Exception.Message) -ForegroundColor Red
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
