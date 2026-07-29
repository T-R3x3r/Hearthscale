# Fetch the pinned llama.cpp release and install the Windows sidecars into
# client/core/sidecar-bin/ — the PowerShell twin of fetch-llama-server.sh.
#
# Windows has no single engine build the way macOS has one Metal build, so
# this installs three, each into its own subdirectory:
#
#   sidecar-bin/win-cuda/    NVIDIA (CUDA 12.4) — llama zip MERGED with the
#                            separate cudart zip; the runtime DLLs are not in
#                            the main archive and the engine dies without them
#   sidecar-bin/win-vulkan/  NVIDIA / AMD / Intel via the Vulkan driver
#   sidecar-bin/win-cpu/     every PC, as the fallback of last resort
#
# The daemon picks one at runtime (engine::backend). DLLs must sit BESIDE each
# llama-server.exe — Windows resolves them from the exe's directory, the same
# constraint as the Mac build's @loader_path dylibs.
#
# CUDA 12.4 rather than 13.x, deliberately: CUDA 13 drops Maxwell/Pascal/Volta
# — the entire GTX 10-series — while 12.4 runs on R550+ drivers back to
# Maxwell. That installed base is exactly who a bundled CUDA is for; newer
# cards lose nothing. Flipping later is this file: one version string and four
# hashes.
#
# ~630 MB compressed all told (the CUDA runtime alone is ~370 MB). Nothing is
# committed; the root .gitignore excludes sidecar-bin/. Run once after
# cloning, and again when $LlamaVersion moves.
#
# Upgrading: change $LlamaVersion, run with $env:EXPECTED_SHA256='skip' once,
# and paste the printed digests back in. Never leave it on `skip`.

$ErrorActionPreference = 'Stop'

$LlamaVersion = 'b10107'
$BaseUrl = "https://github.com/ggml-org/llama.cpp/releases/download/$LlamaVersion"

# name → @(asset, pinned sha256, destination subdir)
$Assets = @(
  @{
    Name = "llama-$LlamaVersion-bin-win-cuda-12.4-x64.zip"
    Sha256 = '1e43bbec9691cd0bc636603c366769148fa6265fd261c5f7c67050b450bbc237'
    Dest = 'win-cuda'
  },
  @{
    Name = "cudart-llama-bin-win-cuda-12.4-x64.zip"
    Sha256 = '8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6'
    Dest = 'win-cuda'  # merged: the runtime DLLs land beside the engine
  },
  @{
    Name = "llama-$LlamaVersion-bin-win-vulkan-x64.zip"
    Sha256 = 'c5b3a5ee8319b1eccbb748a54390aa806bbf7d1aceeea452e4c57921d113e53e'
    Dest = 'win-vulkan'
  },
  @{
    Name = "llama-$LlamaVersion-bin-win-cpu-x64.zip"
    Sha256 = '52133a0a5a8f6035b1bdd2f89c3425ea8b742413d9bdb9a2dee30e3a1681b18c'
    Dest = 'win-cpu'
  }
)

if (-not ($env:OS -eq 'Windows_NT')) {
  Write-Error "error: this fetches the Windows x64 builds; use fetch-llama-server.sh on macOS"
  exit 1
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SidecarRoot = Join-Path (Split-Path -Parent $ScriptDir) 'sidecar-bin'

$Work = Join-Path ([System.IO.Path]::GetTempPath()) "hearth-llama-fetch-$PID"
New-Item -ItemType Directory -Force $Work | Out-Null

try {
  # Only the win-* subdirs are managed here; a mac payload fetched into the
  # same tree by the .sh (impossible on one machine, but cheap to respect) is
  # left alone. The removal is retried: sync clients (Dropbox, OneDrive) hold
  # transient locks on freshly written files, and one such lock must not fail
  # a 600 MB fetch.
  foreach ($Dir in @('win-cuda', 'win-vulkan', 'win-cpu')) {
    $Target = Join-Path $SidecarRoot $Dir
    for ($Attempt = 1; (Test-Path $Target); $Attempt++) {
      try {
        Remove-Item -Recurse -Force $Target -ErrorAction Stop
      } catch {
        if ($Attempt -ge 5) { throw }
        Write-Host "  $Dir is locked (attempt $Attempt); retrying..."
        Start-Sleep -Seconds 3
      }
    }
    New-Item -ItemType Directory -Force $Target | Out-Null
  }

  foreach ($Asset in $Assets) {
    $Zip = Join-Path $Work $Asset.Name
    Write-Host "Fetching $($Asset.Name)..."
    # curl.exe ships with Windows 10+; Invoke-WebRequest's progress rendering
    # makes multi-hundred-MB downloads crawl.
    curl.exe -fL --progress-bar -o $Zip "$BaseUrl/$($Asset.Name)"
    if ($LASTEXITCODE -ne 0) { throw "download failed: $($Asset.Name)" }

    $Actual = (Get-FileHash -Algorithm SHA256 $Zip).Hash.ToLowerInvariant()
    if ($env:EXPECTED_SHA256 -eq 'skip') {
      Write-Host "sha256 of $($Asset.Name): $Actual"
      Write-Host "Paste that into this script before committing."
    } elseif ($Actual -ne $Asset.Sha256) {
      throw "checksum mismatch for $($Asset.Name)`n  expected $($Asset.Sha256)`n  actual   $Actual"
    }

    $Extract = Join-Path $Work ([System.IO.Path]::GetFileNameWithoutExtension($Asset.Name))
    Expand-Archive -Path $Zip -DestinationPath $Extract -Force

    # Release zips have varied between flat and nested layouts; find the files
    # rather than assuming. Only the server and the DLLs it loads: the zips
    # also carry the whole llama.cpp tool suite (llama-quantize, llama-tts, …),
    # which would ride into the installer as dead weight. The cudart zip has
    # no exe at all, only runtime DLLs.
    $Target = Join-Path $SidecarRoot $Asset.Dest
    Get-ChildItem -Recurse -File $Extract | Where-Object {
      $_.Extension -eq '.dll' -or $_.Name -eq 'llama-server.exe' -or $_.Name -eq 'LICENSE'
    } | ForEach-Object {
      $Name = if ($_.Name -eq 'LICENSE') { 'LICENSE.llama.cpp' } else { $_.Name }
      Copy-Item $_.FullName (Join-Path $Target $Name) -Force
    }
  }

  foreach ($Dir in @('win-cuda', 'win-vulkan', 'win-cpu')) {
    $Exe = Join-Path (Join-Path $SidecarRoot $Dir) 'llama-server.exe'
    if (-not (Test-Path $Exe)) {
      throw "error: the release layout changed - no llama-server.exe in $Dir"
    }
  }

  # Prove the one build guaranteed to run on any machine actually does, rather
  # than discovering a missing-DLL dialog at the first inference request. The
  # CUDA and Vulkan builds are deliberately NOT run: on a GPU-less CI runner
  # they fail by design, and their DLL completeness is asserted above.
  $CpuExe = Join-Path (Join-Path $SidecarRoot 'win-cpu') 'llama-server.exe'
  # Through cmd so the stderr redirect happens outside PowerShell: llama-server
  # prints its version to stderr, and PS 5.1 turns native stderr into
  # ErrorRecords that read as failure. Captured fully before slicing — piping
  # into `Select-Object -First 1` would stop the pipeline and kill cmd before
  # its exit code exists.
  $VersionLines = @(cmd /c "`"$CpuExe`" --version 2>&1")
  if ($LASTEXITCODE -ne 0) {
    throw "error: the installed CPU sidecar does not run - check the DLLs alongside it"
  }
  $Version = $VersionLines | Select-Object -First 1

  Write-Host ""
  Write-Host "Installed $Version to $SidecarRoot (win-cuda, win-vulkan, win-cpu)"
  Write-Host "The daemon selects a backend automatically; force one with:"
  Write-Host "  `$env:HEARTH_ENGINE_BACKEND = 'cuda' | 'vulkan' | 'cpu'"
} finally {
  Remove-Item -Recurse -Force $Work -ErrorAction SilentlyContinue
}
