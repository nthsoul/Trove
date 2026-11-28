param(
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tokenFile = Join-Path $root '.cache\gh-token.dpapi'
$normalTemp = [IO.Path]::GetTempPath()
$lowTemp = Join-Path $root '.cache\nsis-temp'

if (-not $env:GH_TOKEN) {
  if (-not (Test-Path -LiteralPath $tokenFile)) {
    throw "GH_TOKEN is not set and $tokenFile does not exist."
  }
  $secure = Get-Content -LiteralPath $tokenFile | ConvertTo-SecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $env:GH_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

Push-Location $root
try {
  if (-not $SkipBuild) {
    New-Item -ItemType Directory -Force $lowTemp | Out-Null
    $env:TMP = $lowTemp
    $env:TEMP = $lowTemp
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "build failed with exit code $LASTEXITCODE" }
  }
  $env:TMP = $lowTemp
  $env:TEMP = $lowTemp
  & npx.cmd electron-builder --win nsis --publish always
  if ($LASTEXITCODE -ne 0) { throw "publish failed with exit code $LASTEXITCODE" }
} finally {
  $env:TMP = $normalTemp
  $env:TEMP = $normalTemp
  Pop-Location
}
