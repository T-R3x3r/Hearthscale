# Hearthscale Server on a computer with no screen.
#
#   irm https://hearthscale.com/install-hearthd.ps1 | iex
#
# It installs for the person who runs it and asks for no administrator:
# the Server reads that person's models, keychain and data root, and
# starts with their session. Running it again installs the current
# release over the one that is there.
$ErrorActionPreference = 'Stop'

$feed = 'https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download'

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
  throw "hearthd: $env:PROCESSOR_ARCHITECTURE is not one of the architectures Hearthscale Server runs on"
}
$archive = 'hearthd-windows-x64.zip'
$bin = Join-Path $env:LOCALAPPDATA 'Hearthscale\bin'

$work = Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
New-Item -ItemType Directory -Path $work | Out-Null
try {
  Write-Host "Downloading $archive"
  Invoke-WebRequest "$feed/$archive" -OutFile (Join-Path $work $archive) -UseBasicParsing
  Invoke-WebRequest "$feed/SHA256SUMS" -OutFile (Join-Path $work 'SHA256SUMS') -UseBasicParsing

  # The release states what each archive should weigh out to; anything
  # else is not the release, and nothing of it is unpacked.
  $line = Select-String -Path (Join-Path $work 'SHA256SUMS') -Pattern " $archive$" | Select-Object -First 1
  if (-not $line) { throw "hearthd: the checksums name no $archive" }
  $published = ($line.Line -split ' ')[0]
  $found = (Get-FileHash (Join-Path $work $archive) -Algorithm SHA256).Hash
  if ($published -ne $found.ToLower()) {
    throw 'hearthd: the download does not match its published checksum'
  }

  Write-Host "Installing into $bin"
  # Every hearthd running from $bin holds the binary being replaced. The
  # one that serves on port 7283 is asked to stop, so its runtimes stop
  # with it; the rest end. A Server of another install on the port is
  # left running.
  $exe = Join-Path $bin 'hearthd.exe'
  $running = @(Get-Process -Name hearthd -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })
  if ($running) {
    $listener = Get-NetTCPConnection -LocalPort 7283 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    $server = $running | Where-Object { $listener -and $_.Id -eq $listener.OwningProcess }
    if ($server) {
      & $exe stop | Out-Null
      $server | Wait-Process -Timeout 15 -ErrorAction SilentlyContinue
    }
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  New-Item -ItemType Directory -Path $bin -Force | Out-Null
  # The setup page's files carry their build in their names, so the old
  # page goes before the new one arrives.
  Remove-Item (Join-Path $bin 'setup') -Recurse -Force -ErrorAction SilentlyContinue
  Expand-Archive -Path (Join-Path $work $archive) -DestinationPath $bin -Force
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}

$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($path -notlike "*$bin*") {
  [Environment]::SetEnvironmentVariable('Path', "$path;$bin", 'User')
  Write-Host "$bin is on your PATH in every terminal you open from now on."
}
$env:Path = "$env:Path;$bin"

Write-Host ''
Write-Host 'Hearthscale Server is installed.'
Write-Host ''
Write-Host '  hearthd                             the dashboard, with the arrow keys'
Write-Host '  hearthd run                         serve, in this terminal'
Write-Host '  hearthd service install             serve from now on, when you sign in'
Write-Host '  hearthd models install <owner/repo> install a model'
Write-Host '  hearthd status                      what it is doing'
