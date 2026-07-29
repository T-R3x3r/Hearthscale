# The Windows signing hook. Tauri's bundler calls this once per binary and
# once for the finished installer (bundle.windows.signCommand in
# tauri.windows.conf.json), so when signing is switched on, everything —
# Hearth.exe, each llama-server.exe, the setup exe — gets signed with no
# restructuring.
#
# Signing is DELIBERATELY off by default (decided 2026-07-29): shipping
# unsigned first, SmartScreen warning and all, rather than blocking the
# Windows client on a certificate purchase. To enable, set WINDOWS_SIGNING=1
# and provide whichever backend the certificate uses:
#
#   Azure Trusted Signing:  Invoke-TrustedSigning with the ACS env vars
#   Classic Authenticode:   SIGNTOOL_ARGS, e.g.
#     /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /f cert.pfx /p pw
#
# The unsigned path must exit 0 — a hook that fails would break every build.

param(
  [Parameter(Mandatory = $true)]
  [string]$Path
)

$ErrorActionPreference = 'Stop'

if ($env:WINDOWS_SIGNING -ne '1') {
  Write-Host "sign-windows: unsigned build (signing not configured) - $Path"
  exit 0
}

if ($env:SIGNTOOL_ARGS) {
  $Args = "sign $($env:SIGNTOOL_ARGS) `"$Path`""
  Start-Process -FilePath 'signtool.exe' -ArgumentList $Args -Wait -NoNewWindow
  if ($LASTEXITCODE -ne 0) { throw "signtool failed for $Path" }
  exit 0
}

throw 'WINDOWS_SIGNING=1 but no signing backend is configured (set SIGNTOOL_ARGS)'
