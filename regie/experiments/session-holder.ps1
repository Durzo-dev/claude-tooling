# Experiment: put a conversation's claude.exe in a job with no limit at all,
# hold the job for a while, and log which processes it holds each second.
# A process never leaves a job: membership alone changes nothing for it.
param([int]$SessionPid, [int]$Seconds = 60, [string]$Log)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$job = [JobControl]::Create("Local\Regie-exp-session-$SessionPid")
[JobControl]::Assign($job, $SessionPid)
$end = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $end) {
  $ids = [JobControl]::ProcessIds($job)
  $names = $ids | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p) { "$_ $($p.Name)" } }
  "{0:HH:mm:ss} {1}" -f (Get-Date), ($names -join ', ') | Add-Content $Log
  Start-Sleep 1
}
