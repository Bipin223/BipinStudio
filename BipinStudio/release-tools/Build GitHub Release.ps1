$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Manifest = Join-Path $Root 'CSXS\manifest.xml'
[xml]$Xml = Get-Content -LiteralPath $Manifest
$Version = $Xml.ExtensionManifest.ExtensionBundleVersion
$OutDir = Join-Path (Split-Path $Root -Parent) 'BipinStudio-Releases'
$Zip = Join-Path $OutDir ("BipinStudio-{0}.zip" -f $Version)
$Checksum = "$Zip.sha256"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
if (Test-Path $Zip) { Remove-Item $Zip -Force }
Compress-Archive -LiteralPath $Root -DestinationPath $Zip -CompressionLevel Optimal
$Hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Zip).Hash.ToLowerInvariant()
"$Hash  $(Split-Path $Zip -Leaf)" | Set-Content -LiteralPath $Checksum -Encoding ascii
Write-Host "Created:" -ForegroundColor Green
Write-Host "  $Zip"
Write-Host "  $Checksum"
Write-Host "Upload both files to the same GitHub Release."
