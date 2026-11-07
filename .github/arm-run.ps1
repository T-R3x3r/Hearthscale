# The Arm build as a person goes through it, on GitHub's Windows on Arm runner: the bootstrapper against a local feed, the
# client, the fence's report, the Server's runtimes and what is off, and a model answering. One script, because the
# runner ends a step's processes when the step ends.
$ErrorActionPreference = 'Continue'
$shots = Join-Path $env:RUNNER_TEMP 'shots'
New-Item -ItemType Directory -Force $shots | Out-Null
$os = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
"Windows $($os.DisplayVersion) build $($os.CurrentBuild).$($os.UBR), $env:PROCESSOR_ARCHITECTURE"
reg query 'HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\arm64' /v Version

"== the feed"
$feed = Start-Process -FilePath node -ArgumentList 'source/tools/release/mock-update-server.mjs', 'arm' -PassThru -RedirectStandardOutput "$env:RUNNER_TEMP/feed.log" -RedirectStandardError "$env:RUNNER_TEMP/feed.err"
Start-Sleep -Seconds 2

"== the bootstrapper"
$env:HEARTHSCALE_MOCK_UPDATES = '1'
$policy = 'HKCU:\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
New-Item -Path $policy -Force | Out-Null
New-ItemProperty -Path $policy -Name 'Hearthscale-Setup-arm64.exe' -Value '--remote-debugging-port=9334' -Force | Out-Null
$setup = (Resolve-Path arm/Hearthscale-Setup-arm64.exe).Path
$installer = Start-Process -FilePath $setup -PassThru
Start-Sleep -Seconds 20
"installer alive: $(-not $installer.HasExited), window: $((Get-Process -Id $installer.Id -ErrorAction SilentlyContinue).MainWindowTitle)"
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq 9334 } | Format-Table LocalAddress, LocalPort, OwningProcess -AutoSize | Out-String
node source/.github/arm-drive.mjs installer $shots
"installer driver exit: $LASTEXITCODE"
Get-Content "$env:RUNNER_TEMP/feed.log" -Tail 12
Get-Process | Where-Object { $_.Name -match 'Hearthscale' } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

$root = Join-Path $env:LOCALAPPDATA 'Programs\Hearthscale'
if (Test-Path (Join-Path $root 'Hearthscale.exe')) {
  'the bootstrapper installed it'
} else {
  "== the package, silently"
  $package = (Get-ChildItem arm -Filter 'Hearthscale-*-arm64.exe' | Select-Object -First 1).FullName
  $p = Start-Process -FilePath $package -ArgumentList '/S' -Wait -PassThru
  "package exit: $($p.ExitCode)"
  for ($i = 0; $i -lt 60; $i++) {
    if ((Test-Path (Join-Path $root 'Hearthscale.exe')) -and (Test-Path (Join-Path $root 'Uninstall Hearthscale.exe'))) { break }
    Start-Sleep -Seconds 2
  }
  Start-Sleep -Seconds 5
}
"files installed: $((Get-ChildItem $root -Recurse -File -ErrorAction SilentlyContinue).Count)"
foreach ($file in 'Hearthscale.exe','resources\hearthp\hearthp.exe','resources\hearthp\hearthscale-fence.exe','resources\hearthp\hearthscale-jshost.exe','resources\hearthp\srt-win.exe','resources\inference\hearthd.exe','resources\inference\Hearthscale Server.exe','resources\helper\hearthscale-helper.exe','resources\hearthp\shell\usr\bin\bash.exe','resources\hearthp\shell\clangarm64\bin\git.exe') {
  $path = Join-Path $root $file
  if (-not (Test-Path -LiteralPath $path)) { "$file MISSING"; continue }
  $bytes = [IO.File]::ReadAllBytes($path)
  $pe = [BitConverter]::ToInt32($bytes, 0x3c)
  "{0}: 0x{1:x}" -f $file, [BitConverter]::ToUInt16($bytes, $pe + 4)
}

"== the client, with the Server it starts"
$client = Start-Process -FilePath "$root\Hearthscale.exe" -ArgumentList '--remote-debugging-port=9333' -PassThru -RedirectStandardOutput "$env:RUNNER_TEMP/client.log" -RedirectStandardError "$env:RUNNER_TEMP/client.err"
node source/.github/arm-drive.mjs client $shots
"client alive: $(-not $client.HasExited)"
Get-Process | Where-Object { $_.Path -like "$root*" } | Group-Object Name | Format-Table Name, Count -AutoSize | Out-String
Get-Content "$env:RUNNER_TEMP/feed.log" -Tail 6

"== the fence's report from the running daemon"
& "$root\bin\hearthscale.cmd" sandbox status
"sandbox status exit: $LASTEXITCODE"
& "$root\bin\hearthscale.cmd" doctor 2>&1 | Select-String -Pattern '^environment|fence'

"== the Server's runtimes and what is off"
$hearthd = "$root\resources\inference\hearthd.exe"
for ($i = 0; $i -lt 30; $i++) {
  & $hearthd status *> "$env:RUNNER_TEMP/status.txt"
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 5
}
"waited $($i * 5) s for the Server"
Get-Content "$env:RUNNER_TEMP/status.txt"
Get-Content "$env:RUNNER_TEMP/client.log" | Select-String 'server app' | Select-Object -Last 6 | ForEach-Object { $_.Line }
Start-Sleep -Seconds 30
& $hearthd runtime list
"kinds off: $((& $hearthd runtime list --json | ConvertFrom-Json).kindsOff -join ', ')"

"== a model answers on this machine"
& $hearthd models install hearthscale/qwen3-0.6b --yes
"install exit: $LASTEXITCODE"
& $hearthd models list
$took = Measure-Command { & $hearthd chat --model hearthscale/qwen3-0.6b "Answer in three words: what is the capital of France?" | Out-Host }
"chat took $($took.TotalSeconds) s, exit: $LASTEXITCODE"
& $hearthd runtime list
& $hearthd logs -n 15

"== an image model where no runtime runs it"
& $hearthd models install second-state/stable-diffusion-v1-5-GGUF --file stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf --yes 2>&1 | Select-Object -Last 4

"== the Server's window"
node source/.github/arm-drive.mjs client $shots 2>&1 | Select-Object -Last 2
Get-Process | Where-Object { $_.Path -like "$root*" } | Stop-Process -Force -ErrorAction SilentlyContinue
Stop-Process -Id $feed.Id -Force -ErrorAction SilentlyContinue
exit 0
