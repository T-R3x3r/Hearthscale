# Build the Windows icon assets from icons/icon-mark.svg — the transparent
# five-bar mark (decided 2026-07-29: the exe carries the bars alone, no tile).
#
#   icons/icon.ico          exe/installer icon: 16, 32, 48, 256
#   icons/icon-tray-win.png notification-area icon: 32, colour (the macOS
#                           template asset is alpha-only and would vanish)
#
# Entries are classic 32-bit DIBs, not embedded PNGs: RC.EXE — which
# tauri-build runs to compile the Windows resource block — rejects PNG
# entries with "old DIB … pass it through SDKPAINT". Explorer and the taskbar
# read DIBs everywhere, so nothing is lost but bytes.
#
# Needs Inkscape for the SVG renders. Run after changing the mark:
#   powershell -File make-ico.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Icons = Join-Path (Split-Path -Parent $ScriptDir) 'icons'
$Svg = Join-Path $Icons 'icon-mark.svg'
$Out = Join-Path $Icons 'icon.ico'

$Inkscape = @(
  "$env:ProgramFiles\Inkscape\bin\inkscape.exe",
  "${env:ProgramFiles(x86)}\Inkscape\bin\inkscape.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Inkscape) { throw 'Inkscape not found; it renders the SVG to PNG' }

$Work = Join-Path ([System.IO.Path]::GetTempPath()) "hearth-ico-$PID"
New-Item -ItemType Directory -Force $Work | Out-Null

try {
  $Renders = @()
  foreach ($Dim in @(16, 32, 48, 256)) {
    $Png = Join-Path $Work "mark-$Dim.png"
    # Through cmd so Inkscape's harmless stderr chatter cannot become a
    # terminating ErrorRecord under Stop preference.
    cmd /c "`"$Inkscape`" --export-type=png --export-filename=`"$Png`" -w $Dim -h $Dim `"$Svg`" 2>nul"
    if (-not (Test-Path $Png)) { throw "Inkscape did not render $Dim px" }
    $Renders += @{ Dim = $Dim; Path = $Png }
  }

  # The tray icon is the same 32 px render.
  Copy-Item $Renders[1].Path (Join-Path $Icons 'icon-tray-win.png') -Force

  function Get-DibEntry([string]$PngPath) {
    $Bitmap = [System.Drawing.Bitmap]::new($PngPath)
    try {
      $W = $Bitmap.Width
      $H = $Bitmap.Height

      $Stream = [System.IO.MemoryStream]::new()
      $Writer = [System.IO.BinaryWriter]::new($Stream)

      # BITMAPINFOHEADER; biHeight doubled for the (empty) AND mask.
      $Writer.Write([uint32]40)
      $Writer.Write([int32]$W)
      $Writer.Write([int32]($H * 2))
      $Writer.Write([uint16]1)      # planes
      $Writer.Write([uint16]32)     # bpp
      $Writer.Write([uint32]0)      # BI_RGB
      $Writer.Write([uint32]0); $Writer.Write([int32]0); $Writer.Write([int32]0)
      $Writer.Write([uint32]0); $Writer.Write([uint32]0)

      # BGRA pixel rows, bottom-up.
      for ($Y = $H - 1; $Y -ge 0; $Y--) {
        for ($X = 0; $X -lt $W; $X++) {
          $P = $Bitmap.GetPixel($X, $Y)
          $Writer.Write([byte]$P.B); $Writer.Write([byte]$P.G)
          $Writer.Write([byte]$P.R); $Writer.Write([byte]$P.A)
        }
      }

      # 1-bpp AND mask, rows padded to 32 bits. All zero: alpha rules.
      $MaskRowBytes = [math]::Ceiling($W / 32.0) * 4
      $Writer.Write([byte[]]::new($MaskRowBytes * $H))

      @{ Width = $W; Height = $H; Bytes = $Stream.ToArray() }
    } finally {
      $Bitmap.Dispose()
    }
  }

  $Entries = $Renders | ForEach-Object { Get-DibEntry $_.Path }

  $Stream = [System.IO.MemoryStream]::new()
  $Writer = [System.IO.BinaryWriter]::new($Stream)

  # ICONDIR
  $Writer.Write([uint16]0); $Writer.Write([uint16]1); $Writer.Write([uint16]$Entries.Count)

  # ICONDIRENTRYs. Dimension 0 means 256.
  $Offset = 6 + 16 * $Entries.Count
  foreach ($E in $Entries) {
    $Writer.Write([byte]($E.Width % 256))
    $Writer.Write([byte]($E.Height % 256))
    $Writer.Write([byte]0); $Writer.Write([byte]0)
    $Writer.Write([uint16]1); $Writer.Write([uint16]32)
    $Writer.Write([uint32]$E.Bytes.Length)
    $Writer.Write([uint32]$Offset)
    $Offset += $E.Bytes.Length
  }
  foreach ($E in $Entries) { $Writer.Write($E.Bytes) }

  [System.IO.File]::WriteAllBytes($Out, $Stream.ToArray())
  Write-Host "Wrote $Out ($((Get-Item $Out).Length) bytes) and icon-tray-win.png from the 5-bar mark"
} finally {
  Remove-Item -Recurse -Force $Work -ErrorAction SilentlyContinue
}
