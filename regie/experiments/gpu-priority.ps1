# Experiment: two identical 3D loads (hidden Electron windows, each with its own GPU
# process) competing for the GPU; GPU priority, then cyclic pauses, on load A.
param([int]$PhaseSeconds = 6)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$electron = if ($env:REGIE_ELECTRON) { $env:REGIE_ELECTRON } else { Join-Path $PSScriptRoot '..\..\dictee\node_modules\electron\dist\electron.exe' }
$profiles = @()

function Start-Load([string]$tag) {
  $dir = Join-Path $env:TEMP "regie-gpu-$tag-$PID"
  $script:profiles += $dir
  Start-Process $electron -ArgumentList "`"$PSScriptRoot\gpu-load-main.js`" --user-data-dir=`"$dir`"" -WindowStyle Hidden | Out-Null
  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    $gpu = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match 'gpu-process' -and $_.CommandLine -match [regex]::Escape("regie-gpu-$tag-$PID") }
    if ($gpu) { return [int]$gpu[0].ProcessId }
    Start-Sleep -Milliseconds 500
  }
  throw "no GPU process for $tag"
}
function Get-GpuTime([int]$id) {
  [double]((Get-Counter "\GPU Engine(pid_$($id)_*)\Running Time" -ErrorAction SilentlyContinue).CounterSamples | Measure-Object RawValue -Sum).Sum
}
function Measure-Pair([string]$label, [int]$a, [int]$b) {
  Start-Sleep 1
  $a0 = Get-GpuTime $a; $b0 = Get-GpuTime $b; $t0 = Get-Date
  Start-Sleep $PhaseSeconds
  $wall = ((Get-Date) - $t0).TotalMilliseconds * 10000
  "{0}: A {1,5:N1} %   B {2,5:N1} %  (GPU engine time)" -f $label, (100 * ((Get-GpuTime $a) - $a0) / $wall), (100 * ((Get-GpuTime $b) - $b0) / $wall)
}

try {
  $a = Start-Load 'a'; $b = Start-Load 'b'
  Start-Sleep 3
  Measure-Pair "both normal" $a $b
  "A set to idle: status " + [JobControl]::SetGpuPriority($a, 0) + ", now " + [JobControl]::GetGpuPriority($a)
  Measure-Pair "A GPU priority idle" $a $b
  [void][JobControl]::SetGpuPriority($a, 2)
  Measure-Pair "A back to normal" $a $b
  $cycle = Start-Job -ArgumentList "$PSScriptRoot\JobControl.cs", $a -ScriptBlock {
    param($cs, $id); Add-Type -Path $cs
    while ($true) { [void][JobControl]::Suspend($id); Start-Sleep -Milliseconds 50; [void][JobControl]::Resume($id); Start-Sleep -Milliseconds 50 }
  }
  Measure-Pair "A paused 50 % of each 100 ms" $a $b
  Stop-Job $cycle; Remove-Job $cycle -Force; [void][JobControl]::Resume($a)
  Measure-Pair "A resumed" $a $b
} finally {
  Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match "regie-gpu-.-$PID" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  $profiles | ForEach-Object { Remove-Item $_ -Recurse -Force -ErrorAction SilentlyContinue }
}

