# Goes through the Arm bootstrapper on GitHub's Windows on Arm runner against a local feed, through Windows UI Automation:
# presses Install, then Skip at the models, and reads what it installed. Windows PowerShell, for its automation assemblies.
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
foreach ($name in 'msvcp140.dll','msvcp140_1.dll','msvcp140_2.dll','msvcp140_atomic_wait.dll','msvcp140_codecvt_ids.dll','vcruntime140.dll','vcruntime140_1.dll','vcomp140.dll','concrt140.dll') {
  $path = Join-Path $env:SystemRoot "System32\$name"
  if (-not (Test-Path $path)) { "$name missing"; continue }
  $bytes = [IO.File]::ReadAllBytes($path)
  $pe = [BitConverter]::ToInt32($bytes, 0x3c)
  "{0}: 0x{1:x}" -f $name, [BitConverter]::ToUInt16($bytes, $pe + 4)
}
$feed = Start-Process -FilePath node -ArgumentList 'source/tools/release/mock-update-server.mjs', 'arm' -PassThru -RedirectStandardOutput "$env:RUNNER_TEMP/feed.log" -RedirectStandardError "$env:RUNNER_TEMP/feed.err"
Start-Sleep -Seconds 2
$env:HEARTHSCALE_MOCK_UPDATES = '1'
$setup = (Resolve-Path arm/Hearthscale-Setup-arm64.exe).Path
$app = Start-Process -FilePath $setup -PassThru
Start-Sleep -Seconds 15
$auto = [System.Windows.Automation.AutomationElement]
$tree = [System.Windows.Automation.TreeScope]
$root = $auto::RootElement
function Get-Win {
  $named = New-Object System.Windows.Automation.PropertyCondition($auto::NameProperty, 'Install Hearthscale')
  $root.FindFirst($tree::Children, $named)
}
function Get-Names($window) {
  $all = $window.FindAll($tree::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $names = @()
  foreach ($one in $all) {
    $name = $one.Current.Name
    if ($name -and $names -notcontains $name) { $names += $name }
  }
  ($names -join ' | ')
}
function Press($window, $label) {
  $named = New-Object System.Windows.Automation.PropertyCondition($auto::NameProperty, $label)
  $found = $window.FindAll($tree::Descendants, $named)
  foreach ($one in $found) {
    if ($one.Current.ControlType.ProgrammaticName -ne 'ControlType.Button' -or -not $one.Current.IsEnabled) { continue }
    $one.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    "pressed $label"
    return $true
  }
  $false
}
$last = ''
$end = (Get-Date).AddMinutes(12)
while ((Get-Date) -lt $end) {
  $window = Get-Win
  if (-not $window) { "no window"; break }
  $text = Get-Names $window
  if ($text -ne $last) {
    "[$((Get-Date).ToString('HH:mm:ss'))] $($text.Substring(0, [Math]::Min(420, $text.Length)))"
    $last = $text
  }
  foreach ($label in 'Install', 'Skip', 'Finish', 'Done', 'Open Hearthscale') {
    if ((Press $window $label) -eq $true) { break }
  }
  Start-Sleep -Seconds 3
}
"installer ended: $($app.HasExited)"
Get-Content "$env:RUNNER_TEMP/feed.log" -Tail 8
$root2 = Join-Path $env:LOCALAPPDATA 'Programs\Hearthscale'
"installed: $(Test-Path (Join-Path $root2 'Hearthscale.exe')), files: $((Get-ChildItem $root2 -Recurse -File -ErrorAction SilentlyContinue).Count)"
Get-Process | Where-Object { $_.Path -like "$root2*" } | Group-Object Name | Format-Table Name, Count -AutoSize | Out-String
if (Test-Path (Join-Path $root2 'resources\hearthp\hearthp.exe')) { & (Join-Path $root2 'resources\hearthp\hearthp.exe') sandbox status }
exit 0
