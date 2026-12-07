# Experiment: hard CPU cap of a job, changed live, children included.
# Prints the job's CPU load (share of the whole machine) every 250 ms.
param([int]$Seconds = 24)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$cores = [Environment]::ProcessorCount
$name = "Local\Regie-exp-cap-$PID"
$job = [JobControl]::Create($name)
[JobControl]::SetPriorityClass($job, 0x40)

$out = Join-Path $env:TEMP "regie-burner-$PID.txt"
$burner = Start-Process node -ArgumentList "`"$PSScriptRoot\burner.js`"", 12, $Seconds, 12 -WindowStyle Hidden -PassThru -RedirectStandardOutput $out
[JobControl]::Assign($job, $burner.Id)

# Each step: time (s) it starts, the cap, and who sets it.
$steps = @(
  @{ at = 0;  cap = 0;  by = 'here' },
  @{ at = 4;  cap = 30; by = 'here' },
  @{ at = 9;  cap = 70; by = 'other process, job opened by name' },
  @{ at = 14; cap = 10; by = 'here' },
  @{ at = 19; cap = 0;  by = 'here' }
)
$start = Get-Date
$last = [JobControl]::CpuTime($job); $lastT = $start
$next = 0; $rows = @()
try {
while (((Get-Date) - $start).TotalSeconds -lt ($Seconds - 2)) {
  $t = ((Get-Date) - $start).TotalSeconds
  if ($next -lt $steps.Count -and $t -ge $steps[$next].at) {
    $s = $steps[$next]
    # Lifting a cap never set fails with ERROR_INVALID_PARAMETER (87): skip it.
    if ($next -eq 0) { }
    elseif ($s.by -eq 'here') { [JobControl]::SetHardCap($job, $s.cap) }
    else {
      $cmd = "Add-Type -Path '$PSScriptRoot\JobControl.cs'; [JobControl]::SetHardCap([JobControl]::Open('$name'), $($s.cap))"
      powershell -NoProfile -Command $cmd
    }
    $rows += "--- t={0:N1}s cap {1} % ({2})" -f $t, $s.cap, $s.by
    $next++
  }
  Start-Sleep -Milliseconds 250
  $now = Get-Date; $cpu = [JobControl]::CpuTime($job)
  $load = 100.0 * ($cpu - $last) / (($now - $lastT).TotalMilliseconds * 10000 * $cores)
  $rows += "t={0,5:N2}s  load {1,5:N1} %  processes {2}" -f ($now - $start).TotalSeconds, $load, [JobControl]::ActiveProcesses($job)
  $last = $cpu; $lastT = $now
}
$rows
"child line: " + (Get-Content $out -ErrorAction SilentlyContinue)
"job process ids: " + ([JobControl]::ProcessIds($job) -join ', ') + "  (burner $($burner.Id))"
} finally {
  [JobControl]::ProcessIds($job) | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  Remove-Item $out -ErrorAction SilentlyContinue
}
