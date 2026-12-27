# Builds bin\regie.exe and bin\tests.exe with the C# compiler of Windows
# (.NET Framework 4), then runs the unit tests. Nothing to install.
param([switch]$NoTests)
$ErrorActionPreference = 'Stop'
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$bin = Join-Path $PSScriptRoot 'bin'
New-Item -ItemType Directory -Force $bin | Out-Null
$refs = '/r:System.Web.Extensions.dll', '/r:System.Management.dll'
$src = Get-ChildItem "$PSScriptRoot\src\*.cs" | ForEach-Object FullName

& $csc /nologo /optimize /out:"$bin\regie.exe" @refs @src
if ($LASTEXITCODE -ne 0) { throw 'regie.exe did not build' }
& $csc /nologo /out:"$bin\tests.exe" @refs "$PSScriptRoot\src\Policy.cs" "$PSScriptRoot\src\SessionFile.cs" "$PSScriptRoot\tests\PolicyTests.cs"
if ($LASTEXITCODE -ne 0) { throw 'tests.exe did not build' }
if (-not $NoTests) {
  & "$bin\tests.exe"
  if ($LASTEXITCODE -ne 0) { throw 'unit tests failed' }
}
