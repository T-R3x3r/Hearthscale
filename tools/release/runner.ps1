# Installs one self-hosted GitHub Actions runner for a leg of
# .github/workflows/release.yml, registers it with the repository under that
# leg's label, and starts it now and at every sign-in of this Windows account.
# Each leg has a root of its own, which holds its Cargo target directories.
#
#   powershell -ExecutionPolicy Bypass -File tools/release/runner.ps1 -Root E:\gh -Label release-x64
#   powershell -ExecutionPolicy Bypass -File tools/release/runner.ps1 -Root E:\gha -Label release-arm64
#   powershell -ExecutionPolicy Bypass -File tools/release/runner.ps1 -Root E:\ghl -Label release-linux -Linux
#
# It needs the GitHub CLI signed in with admin rights on the repository. A
# Windows leg needs the toolchains a release builds with: rustup, Git for
# Windows and the Visual Studio C++ build tools with their ARM64 tools and Clang
# (Microsoft.VisualStudio.Component.VC.Tools.ARM64 and
# Microsoft.VisualStudio.Component.VC.Llvm.Clang). A short root keeps the build
# paths under the Windows path limit. With -Linux the runner lives in a WSL
# system of Ubuntu 22.04 of its own, on the root's disk, which
# `runner-linux.sh` sets up. A runner stops when its console process ends;
# `config.cmd remove` in a Windows root, or `./config.sh remove` as the WSL
# system's user `runner`, unregisters it.
param(
  [string]$Root = 'E:\gh',
  [string]$Label = 'release-x64',
  [switch]$Linux,
  [string]$Repo = 'T-R3x3r/Hearthscale'
)
$ErrorActionPreference = 'Stop'

if (Test-Path (Join-Path $Root $(if ($Linux) { 'ext4.vhdx' } else { '.runner' }))) {
  throw "$Root already holds a configured runner"
}

$platform = if ($Linux) { 'linux-x64' } else { 'win-x64' }
$release = gh api repos/actions/runner/releases/latest | ConvertFrom-Json
$version = $release.tag_name.TrimStart('v')
$zip = if ($Linux) { "actions-runner-$platform-$version.tar.gz" } else { "actions-runner-$platform-$version.zip" }
if ($release.body -notmatch "<!-- BEGIN SHA $platform -->([0-9a-f]{64})<!-- END SHA $platform -->") {
  throw "the release notes of runner $version carry no SHA-256 for $zip"
}
$sha = $Matches[1]
$download = "https://github.com/actions/runner/releases/download/v$version/$zip"
$token = gh api -X POST "repos/$Repo/actions/runners/registration-token" --jq .token
$name = "$env:COMPUTERNAME-$Label"

New-Item -ItemType Directory -Force $Root | Out-Null
if ($Linux) {
  $distro = "hearthscale-$Label"
  wsl --install Ubuntu-22.04 --name $distro --location $Root --no-launch
  if ($LASTEXITCODE -ne 0) { throw "wsl --install exited with $LASTEXITCODE" }
  $script = wsl -d $distro -u root wslpath -a ($PSScriptRoot -replace '\\', '/')
  wsl -d $distro -u root bash "$script/runner-linux.sh" $download $sha "https://github.com/$Repo" $token $name $Label
  if ($LASTEXITCODE -ne 0) { throw "runner-linux.sh exited with $LASTEXITCODE" }
  wsl --terminate $distro
  $program = "wsl.exe -d $distro -u runner --cd /home/runner/runner ./run.sh"
  $folder = $env:USERPROFILE
} else {
  $archive = Join-Path $Root $zip
  Invoke-WebRequest $download -OutFile $archive -UseBasicParsing
  if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $sha) {
    throw "$zip does not match the SHA-256 of its release notes"
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($archive, $Root)
  Remove-Item $archive

  & (Join-Path $Root 'config.cmd') --unattended --url "https://github.com/$Repo" --token $token `
    --name $name --labels $Label --no-default-labels --work _w
  if ($LASTEXITCODE -ne 0) { throw "config.cmd exited with $LASTEXITCODE" }

  # The runner sets the variables of `.env` on itself at start. A `bash` step
  # runs the first bash.exe on PATH, and System32 holds WSL's, so Git's own
  # bash goes first. A toolchain of its own keeps legs that run at once from
  # writing the same rustup settings, and leaves this account's default alone.
  $git = (Get-ItemProperty 'HKLM:\SOFTWARE\GitForWindows').InstallPath
  $path = @(
    (Join-Path $git 'bin'),
    [Environment]::GetEnvironmentVariable('Path', 'Machine'),
    [Environment]::GetEnvironmentVariable('Path', 'User')
  ) -join ';'
  $rustup = Join-Path $Root '.rustup'
  [IO.File]::WriteAllText((Join-Path $Root '.env'), "PATH=$path`nRUSTUP_HOME=$rustup`n")

  $program = "`"$(Join-Path $Root 'run.cmd')`""
  $folder = $Root
}

# A headless console runs the runner without a window. Explorer launches the
# shortcut, so the runner takes the environment of the signed-in session and
# not that of the shell running this script.
$link = Join-Path ([Environment]::GetFolderPath('Startup')) "GitHub Actions runner $Label.lnk"
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless $program"
$shortcut.WorkingDirectory = $folder
$shortcut.Save()
Start-Process explorer.exe "`"$link`""

Write-Host "runner $version registered as $name in $Root, started, and starting at sign-in"
