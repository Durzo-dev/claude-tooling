# Experiment: one 3D load alone on the GPU, paused half the time, with slices
# of several lengths: a GPU process keeps frames queued, which run on while
# it is frozen, so short slices brake less than their share.
param([int[]]$SlicesMs = @(100, 250, 500, 1000), [int]$PhaseSeconds = 5)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$electron = if ($env:REGIE_ELECTRON) { $env:REGIE_ELECTRON } else { Join-Path $PSScriptRoot '..\..\dictee\node_modules\electron\dist\electron.exe' }
$dir = Join-Path $env:TEMP "regie-slices-$PID"
function Get-GpuTime([int]$id) {
  [double]((Get-Counter "\GPU Engine(pid_$($id)_*)\Running Time" -ErrorAction SilentlyContinue).CounterSamples | Measure-Object RawValue -Sum).Sum
}
function Measure-Gpu([int]$id) {
  $a = Get-GpuTime $id; $t = Get-Date; Start-Sleep $PhaseSeconds
  100 * ((Get-GpuTime $id) - $a) / (((Get-Date) - $t).TotalMilliseconds * 10000)
}
try {
  Start-Process $electron -ArgumentList "`"$PSScriptRoot\gpu-load-main.js`" --user-data-dir=`"$dir`"" -WindowStyle Hidden | Out-Null
  $gpu = $null
  while (-not $gpu) { Start-Sleep -Milliseconds 500; $gpu = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match 'gpu-process' -and $_.CommandLine -match [regex]::Escape($dir) } }
  $id = [int]$gpu[0].ProcessId
  Start-Sleep 3
  $free = Measure-Gpu $id
  "free: {0:N1} %" -f $free
  foreach ($slice in $SlicesMs) {
    $cycle = Start-Job -ArgumentList "$PSScriptRoot\JobControl.cs", $id, $slice -ScriptBlock {
      param($cs, $id, $slice); Add-Type -Path $cs
      while ($true) { Start-Sleep -Milliseconds ($slice / 2); [void][JobControl]::Suspend($id); Start-Sleep -Milliseconds ($slice / 2); [void][JobControl]::Resume($id) }
    }
    Start-Sleep 1
    $m = Measure-Gpu $id
    Stop-Job $cycle; Remove-Job $cycle -Force; [void][JobControl]::Resume($id)
    "slice {0,4} ms, paused half: {1,5:N1} % (ratio {2:N2})" -f $slice, $m, ($m / $free)
    Start-Sleep 1
  }
} finally {
  Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($dir) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
}
