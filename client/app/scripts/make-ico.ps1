# Build icons/icon.ico from the brand PNG set (web/brand/), which BRAND.md
# makes the regenerable source of every visual asset.
#
# Entries are classic 32-bit DIBs, not embedded PNGs: RC.EXE — which
# tauri-build runs to compile the Windows resource block — rejects PNG
# entries with "old DIB … pass it through SDKPAINT". Explorer and the taskbar
# read DIBs everywhere, so nothing is lost but bytes.
#
# Run after changing the brand icons:  powershell -File make-ico.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Brand = Join-Path $ScriptDir '..\..\..\web\brand'
$Out = Join-Path $ScriptDir '..\icons\icon.ico'

$Sources = @('icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-256.png')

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

$Entries = $Sources | ForEach-Object { Get-DibEntry (Join-Path $Brand $_) }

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
Write-Host "Wrote $Out ($((Get-Item $Out).Length) bytes, $($Entries.Count) DIB sizes)"
