# Installs the self-hosted GitHub Actions runner that builds the Windows leg
# of .github/workflows/release.yml, registers it with the repository, and
# starts it now and at every sign-in of this Windows account.
#
#   powershell -ExecutionPolicy Bypass -File tools/release/runner.ps1 [-Root E:\gh]
#
# It needs the GitHub CLI signed in with admin rights on the repository, and
# the toolchains a release builds with: rustup, Git for Windows and the
# Visual Studio C++ build tools with their ARM64 tools and Clang
# (Microsoft.VisualStudio.Component.VC.Tools.ARM64 and
# Microsoft.VisualStudio.Component.VC.Llvm.Clang). A short root keeps the build paths under
# the Windows path limit. The runner stops when its Runner.Listener process
# ends; `config.cmd remove` in the root unregisters it.
param(
  [string]$Root = 'E:\gh',
  [string]$Repo = 'T-R3x3r/Hearthscale'
)
$ErrorActionPreference = 'Stop'

if (Test-Path (Join-Path $Root '.runner')) {
  throw "$Root already holds a configured runner"
}

$release = gh api repos/actions/runner/releases/latest | ConvertFrom-Json
$version = $release.tag_name.TrimStart('v')
$zip = "actions-runner-win-x64-$version.zip"
if ($release.body -notmatch '<!-- BEGIN SHA win-x64 -->([0-9a-f]{64})<!-- END SHA win-x64 -->') {
  throw "the release notes of runner $version carry no SHA-256 for $zip"
}
$sha = $Matches[1]

New-Item -ItemType Directory -Force $Root | Out-Null
$archive = Join-Path $Root $zip
Invoke-WebRequest "https://github.com/actions/runner/releases/download/v$version/$zip" -OutFile $archive -UseBasicParsing
if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $sha) {
  throw "$zip does not match the SHA-256 of its release notes"
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($archive, $Root)
Remove-Item $archive

$token = gh api -X POST "repos/$Repo/actions/runners/registration-token" --jq .token
& (Join-Path $Root 'config.cmd') --unattended --url "https://github.com/$Repo" --token $token `
  --name $env:COMPUTERNAME --work _w
if ($LASTEXITCODE -ne 0) { throw "config.cmd exited with $LASTEXITCODE" }

# The runner sets the variables of `.env` on itself at start. A `bash` step
# runs the first bash.exe on PATH, and System32 holds WSL's, so Git's own
# bash goes first.
$git = (Get-ItemProperty 'HKLM:\SOFTWARE\GitForWindows').InstallPath
$path = @(
  (Join-Path $git 'bin'),
  [Environment]::GetEnvironmentVariable('Path', 'Machine'),
  [Environment]::GetEnvironmentVariable('Path', 'User')
) -join ';'
[IO.File]::WriteAllText((Join-Path $Root '.env'), "PATH=$path`n")

# A headless console runs the runner without a window. Explorer launches the
# shortcut, so the runner takes the environment of the signed-in session and
# not that of the shell running this script.
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'GitHub Actions runner.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$(Join-Path $Root 'run.cmd')`""
$shortcut.WorkingDirectory = $Root
$shortcut.Save()
Start-Process explorer.exe "`"$link`""

Write-Host "runner $version registered as $env:COMPUTERNAME in $Root, started, and starting at sign-in"
