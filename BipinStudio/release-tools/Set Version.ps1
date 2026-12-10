param(
  [Parameter(Mandatory=$true)]
  [ValidatePattern('^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$')]
  [string]$Version
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
function Replace-Text([string]$File,[string]$Pattern,[string]$Replacement) {
  $Path = Join-Path $Root $File
  $Text = Get-Content -LiteralPath $Path -Raw
  $New = [regex]::Replace($Text,$Pattern,$Replacement)
  if ($New -eq $Text) { Write-Warning "No version text changed in $File" }
  [IO.File]::WriteAllText($Path,$New,(New-Object Text.UTF8Encoding($false)))
}
Replace-Text 'CSXS\manifest.xml' 'ExtensionBundleVersion="[^"]+"' ("ExtensionBundleVersion=\"{0}\"" -f $Version)
Replace-Text 'CSXS\manifest.xml' 'Extension Id="com\.bipinstudio\.panel" Version="[^"]+"' ("Extension Id=\"com.bipinstudio.panel\" Version=\"{0}\"" -f $Version)
Replace-Text 'client\index.html' 'Bipin Studio Beta [0-9A-Za-z.+-]+' ("Bipin Studio Beta {0}" -f $Version)
Replace-Text 'client\index.html' 'id="installedVersion">[^<]+' ("id=\"installedVersion\">{0}" -f $Version)
Replace-Text 'client\js\app.js' "CURRENT_VERSION='[^']+'" ("CURRENT_VERSION='{0}'" -f $Version)
Replace-Text 'host\BipinStudioHost.jsx' 'version:"[^"]+"' ("version:\"{0}\"" -f $Version)
Write-Host "Bipin Studio version set to $Version" -ForegroundColor Green
Write-Host "Now run Build GitHub Release.ps1"
