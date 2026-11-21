param(
  [switch]$SkipBuild,
  [switch]$BuildOnly,
  [switch]$NoLaunch,
  [string]$InstallerPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$normalTemp = [IO.Path]::GetTempPath()
$lowTemp = Join-Path $root '.cache\nsis-temp'

$env:npm_config_cache = Join-Path $root '.cache\npm'
$env:ELECTRON_CACHE = Join-Path $root '.cache\electron'
$env:ELECTRON_BUILDER_CACHE = Join-Path $root '.cache\electron-builder'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'

Push-Location $root
try {
  if (-not $SkipBuild) {
    if (Test-Path $lowTemp) { Remove-Item $lowTemp -Recurse -Force }
    New-Item -ItemType Directory -Force $lowTemp | Out-Null

    # The workspace is low integrity, so NSIS must use a writable low-integrity
    # temp directory while it compiles and builds the uninstaller.
    $env:TMP = $lowTemp
    $env:TEMP = $lowTemp

    Write-Host '==> Building renderer and main process'
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "build failed with exit code $LASTEXITCODE" }

    Write-Host '==> Building NSIS installer'
    & npx.cmd electron-builder --win nsis
    if ($LASTEXITCODE -ne 0) { throw "installer build failed with exit code $LASTEXITCODE" }
  }

  if ($BuildOnly) {
    Write-Host '==> Installer built'
    return
  }

  # The installer itself must run from a normal-integrity temp directory.
  $env:TMP = $normalTemp
  $env:TEMP = $normalTemp

  if (-not $InstallerPath) {
    $installer = Get-ChildItem (Join-Path $root 'dist') -Filter 'Trove-Setup-*.exe' |
      Where-Object { $_.Name -notlike '*.__uninstaller.exe' } |
      Sort-Object LastWriteTime -Descending |
      Select-Object -First 1
    if (-not $installer) { throw 'No Trove-Setup-*.exe found in dist.' }
    $InstallerPath = $installer.FullName
  }
  if (-not (Test-Path -LiteralPath $InstallerPath)) {
    throw "Installer not found: $InstallerPath"
  }

  Write-Host '==> Closing running Trove instances'
  Get-Process Trove,electron -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 1

  $desktop = [Environment]::GetFolderPath('Desktop')
  if ($desktop) {
    $desktopInstaller = Join-Path $desktop ([IO.Path]::GetFileName($InstallerPath))
    Copy-Item -LiteralPath $InstallerPath -Destination $desktopInstaller -Force
    Write-Host "==> Latest installer: $desktopInstaller"
  }

  $staged = Join-Path $normalTemp ('Trove-Setup-' + [IO.Path]::GetFileName($InstallerPath))
  Copy-Item -LiteralPath $InstallerPath -Destination $staged -Force
  Write-Host "==> Installing $staged silently"
  $process = Start-Process -FilePath $staged -ArgumentList '/S' -PassThru -Wait
  if ($process.ExitCode -ne 0) {
    throw "Installer exited with code $($process.ExitCode)"
  }

  Start-Sleep -Seconds 1
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\trove-file-browser\Trove.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Trove\Trove.exe'),
    (Join-Path $env:ProgramFiles 'Trove\Trove.exe')
  )
  if (${env:ProgramFiles(x86)}) {
    $candidates += (Join-Path ${env:ProgramFiles(x86)} 'Trove\Trove.exe')
  }
  $installed = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $installed -or -not (Test-Path -LiteralPath $installed)) {
    $registry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like 'Trove*' -and $_.InstallLocation } |
      Select-Object -First 1
    if ($registry) {
      $installed = Join-Path $registry.InstallLocation 'Trove.exe'
    }
  }
  if (-not $installed -or -not (Test-Path -LiteralPath $installed)) {
    throw 'Trove.exe was not found after installation.'
  }

  Write-Host "==> Installed: $installed"
  $versionInfo = (Get-Item -LiteralPath $installed).VersionInfo
  if ($versionInfo.ProductVersion) {
    Write-Host "==> Version: $($versionInfo.ProductVersion)"
  }

  if (-not $NoLaunch) {
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
    Write-Host '==> Launching Trove'
    Start-Sleep -Seconds 4
    Start-Process -FilePath $installed
    Start-Sleep -Seconds 5
    if (-not (Get-Process Trove -ErrorAction SilentlyContinue)) {
      Write-Host '==> First launch exited, retrying'
      Start-Process -FilePath $installed
      Start-Sleep -Seconds 3
    }
  }
  Write-Host '==> Done'
}
finally {
  $env:TMP = $normalTemp
  $env:TEMP = $normalTemp
  Pop-Location
}
