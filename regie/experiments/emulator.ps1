# Experiment: an Android emulator inside a job, then GPU priority and cyclic
# pauses (the only live GPU cap), checking that adb keeps the device.
param([string]$Avd = 'Pixel_10_Pro_XL', [int]$Port = 5580, [int]$PhaseSeconds = 12, [int]$SliceMs = 100)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$cores = [Environment]::ProcessorCount
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$adb = "$sdk\platform-tools\adb.exe"
$serial = "emulator-$Port"
# adb writes to stderr when the device is not up yet: not an error here.
function Invoke-Adb { $ErrorActionPreference = 'Continue'; & $adb -s $serial @args 2>$null }
$name = "Local\Regie-exp-emulator-$PID"
$job = [JobControl]::Create($name)
[JobControl]::SetPriorityClass($job, 0x4000)

function Get-GpuTime([int[]]$ids) {
  $paths = $ids | ForEach-Object { "\GPU Engine(pid_$($_)_*)\Running Time" }
  $samples = (Get-Counter $paths -ErrorAction SilentlyContinue).CounterSamples
  [double](($samples | Measure-Object RawValue -Sum).Sum)
}
function Test-Adb {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $r = Invoke-Adb shell echo ok
  [pscustomobject]@{ ok = ($r -eq 'ok'); ms = $sw.ElapsedMilliseconds }
}
function Measure-Phase([string]$label) {
  $ids = [JobControl]::ProcessIds($job)
  $cpu0 = [JobControl]::CpuTime($job); $gpu0 = Get-GpuTime $ids; $t0 = Get-Date
  $checks = @()
  while (((Get-Date) - $t0).TotalSeconds -lt $PhaseSeconds) { $checks += Test-Adb; Start-Sleep -Milliseconds 700 }
  $wall = ((Get-Date) - $t0).TotalMilliseconds * 10000
  $gpu1 = Get-GpuTime $ids
  $okCount = ($checks | Where-Object ok).Count
  $lat = ($checks | Where-Object ok | Measure-Object ms -Average -Maximum)
  "{0}: CPU {1,5:N1} % of the machine, GPU busy {2,5:N1} % of one engine-time, adb {3}/{4} ok, latency avg {5:N0} ms max {6:N0} ms" -f $label,
    (100 * ([JobControl]::CpuTime($job) - $cpu0) / ($wall * $cores)), (100 * ($gpu1 - $gpu0) / $wall),
    $okCount, $checks.Count, $lat.Average, $lat.Maximum
}
# Pauses every process of the job for $PausedMs percent of each slice, in a separate process.
function Start-DutyCycle([int]$PausedMs) {
  Start-Job -ArgumentList "$PSScriptRoot\JobControl.cs", ([int[]][JobControl]::ProcessIds($job)), $PausedMs, $SliceMs -ScriptBlock {
    param($cs, $ids, $paused, $slice)
    Add-Type -Path $cs
    while ($true) {
      foreach ($id in $ids) { [void][JobControl]::Suspend($id) }
      Start-Sleep -Milliseconds ($slice * $paused / 100)
      foreach ($id in $ids) { [void][JobControl]::Resume($id) }
      Start-Sleep -Milliseconds ($slice * (100 - $paused) / 100)
    }
  }
}
function Stop-DutyCycle($cycle) {
  Stop-Job $cycle; Remove-Job $cycle -Force
  foreach ($id in [JobControl]::ProcessIds($job)) { [void][JobControl]::Resume($id) }   # never leave one paused
}

$emulator = Start-Process "$sdk\emulator\emulator.exe" -ArgumentList "-avd $Avd -port $Port -no-window -gpu host -no-snapshot-save -no-boot-anim -no-audio" -WindowStyle Hidden -PassThru
try {
  [JobControl]::Assign($job, $emulator.Id)
  $boot = [Diagnostics.Stopwatch]::StartNew()
  while ($boot.Elapsed.TotalSeconds -lt 240) {
    $done = Invoke-Adb shell getprop sys.boot_completed
    if ($done -eq '1') { break }
    Start-Sleep 3
  }
  "booted: {0} after {1:N0} s; processes in the job: {2}" -f ($done -eq '1'), $boot.Elapsed.TotalSeconds,
    (([JobControl]::ProcessIds($job) | ForEach-Object { (Get-Process -Id $_).Name }) -join ', ')
  if ($done -ne '1') { return }
  # A steady GPU load: the settings list scrolled up and down.
  Invoke-Adb shell am start -a android.settings.SETTINGS | Out-Null
  $scroll = Start-Job -ArgumentList $adb, $serial -ScriptBlock {
    param($adb, $serial)
    while ($true) { & $adb -s $serial shell 'input swipe 500 1800 500 400 150; input swipe 500 400 500 1800 150' 2>$null | Out-Null }
  }
  Start-Sleep 3
  Measure-Phase "baseline (below normal, no cap)"
  $ids = [JobControl]::ProcessIds($job)
  $set = $ids | ForEach-Object { "$_ -> status $([JobControl]::SetGpuPriority($_, 0)), now $([JobControl]::GetGpuPriority($_))" }
  "GPU priority set to idle: " + ($set -join '; ')
  Measure-Phase "GPU priority idle"
  $cycle = Start-DutyCycle 50; Start-Sleep 1
  Measure-Phase "paused 50 % of each $SliceMs ms"
  Stop-DutyCycle $cycle
  $cycle = Start-DutyCycle 70; Start-Sleep 1
  Measure-Phase "paused 70 % of each $SliceMs ms"
  Stop-DutyCycle $cycle
  [JobControl]::SetHardCap($job, 10)
  Measure-Phase "CPU hard cap 10 %"
  [JobControl]::SetHardCap($job, 0)
  Measure-Phase "after: no cap, no pause"
  "device still booted: " + (Invoke-Adb shell getprop sys.boot_completed) + "; adb state: " + (Invoke-Adb get-state)
} finally {
  if ($scroll) { Stop-Job $scroll; Remove-Job $scroll -Force }
  Invoke-Adb emu kill | Out-Null
  Start-Sleep 3
  [JobControl]::ProcessIds($job) | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}


