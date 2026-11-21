$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
  throw 'The .NET Framework C# compiler was not found.'
}
& $csc /nologo /target:winexe /optimize+ `
  "/out:$root\build\ShellContextMenu.exe" `
  /reference:System.Windows.Forms.dll `
  /reference:System.Drawing.dll `
  "$root\build\ShellContextMenu.cs"
if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }
Write-Host "Built $root\build\ShellContextMenu.exe"
