# End-to-end measures of the regulator on stand-in conversations: a cmd.exe
# plays the conversation's process, its children the work it started.
# Uses its own home folder: never touches a real conversation.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$experiments = Join-Path (Split-Path $root) 'experiments'
$regie = Join-Path $root 'bin\regie.exe'
$burner = Join-Path $experiments 'burner.js'
$electron = if ($env:REGIE_ELECTRON) { $env:REGIE_ELECTRON } else { Join-Path $PSScriptRoot '..\..\..\dictee\node_modules\electron\dist\electron.exe' }
$home_ = Join-Path $env:TEMP "regie-measure-$PID"
$cores = [Environment]::ProcessorCount
$roots = @()
$failures = 0

function Regie { & $regie @args --home $home_ --linger 3 }
function Check([bool]$ok, [string]$what) {
  if ($ok) { "  ok   $what" } else { "  FAIL $what"; $script:failures++ }
}
function Start-Root([string]$command) {
  $p = Start-Process cmd -ArgumentList "/c $command" -WindowStyle Hidden -PassThru
  $script:roots += $p.Id
  $p.Id
}
# A PowerShell conversation, for commands whose quoting cmd.exe mangles.
function Start-PsRoot([string]$command) {
  $p = Start-Process powershell -ArgumentList '-NoProfile', '-Command', $command -WindowStyle Hidden -PassThru
  $script:roots += $p.Id
  $p.Id
}
function Get-Tree([int]$rootPid) {
  $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
  $ids = @(); $queue = @($rootPid)
  while ($queue.Count) {
    $parent = $queue[0]; $queue = @($queue | Select-Object -Skip 1)
    foreach ($c in $all | Where-Object { $_.ParentProcessId -eq $parent }) { $ids += [int]$c.ProcessId; $queue += [int]$c.ProcessId }
  }
  $ids
}
function Get-CpuTime([int[]]$ids) {
  $sum = 0.0
  foreach ($id in $ids) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { $sum += $p.TotalProcessorTime.TotalMilliseconds } }
  $sum
}
# CPU of a set of processes, in percent of the machine, over $ms.
function Measure-Cpu([int[]]$ids, [int]$ms = 3000) {
  $a = Get-CpuTime $ids; $t = Get-Date; Start-Sleep -Milliseconds $ms
  100 * ((Get-CpuTime $ids) - $a) / (((Get-Date) - $t).TotalMilliseconds * $cores)
}
function Get-GpuTime([int]$id) {
  [double]((Get-Counter "\GPU Engine(pid_$($id)_*)\Running Time" -ErrorAction SilentlyContinue).CounterSamples | Measure-Object RawValue -Sum).Sum
}
function Measure-Gpu([int]$id, [int]$ms = 4000) {
  $a = Get-GpuTime $id; $t = Get-Date; Start-Sleep -Milliseconds $ms
  100 * ((Get-GpuTime $id) - $a) / (((Get-Date) - $t).TotalMilliseconds * 10000)
}
function Get-Status { (Regie status | Out-String | ConvertFrom-Json) }
function Get-SuspendedThreads([int[]]$ids) {
  $n = 0
  foreach ($id in $ids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p) { $n += @($p.Threads | Where-Object { $_.ThreadState -eq 'Wait' -and $_.WaitReason -eq 'Suspended' }).Count }
  }
  $n
}

try {
  "1. CPU cap of one conversation, changed live"
  $a = Start-Root "start /b node `"$burner`" 12 150 & ping -n 4 127.0.0.1 >nul & node `"$burner`" 12 146"
  Start-Sleep -Milliseconds 800
  Check ((Regie set conv-a $a 5) -eq 'ok') "score 5 accepted"
  foreach ($bad in '0', '11', '5.5', 'x') {
    $ErrorActionPreference = 'Continue'; $out = Regie set conv-z $a $bad 2>&1; $code = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
    Check ($code -eq 2 -and -not (Test-Path "$home_\sessions\conv-z.json")) "score '$bad' refused before any write (exit $code)"
  }
  Start-Sleep 4
  $treeA = Get-Tree $a
  $nodeA = @($treeA | Where-Object { (Get-Process -Id $_ -ErrorAction SilentlyContinue).Name -eq 'node' })
  Check ($nodeA.Count -eq 2) "both workloads found ($($nodeA.Count)): one started before the attach, one after"
  $load = Measure-Cpu $nodeA
  Check ([math]::Abs($load - 50) -le 5) ("alone at 5: {0:N1} % of the machine (cap 50)" -f $load)
  Check ((Get-Process -Id $nodeA[0]).PriorityClass -eq 'BelowNormal') "priority below normal at 5"

  [void](Regie set conv-a $a 2)
  $t = Get-Date; $reached = $null
  while (((Get-Date) - $t).TotalSeconds -lt 5) {
    $l = Measure-Cpu $nodeA 250
    if ($l -le 25 -and -not $reached) { $reached = ((Get-Date) - $t).TotalSeconds }
  }
  Check ($reached -and $reached -lt 2) ("5 -> 2 followed in {0:N2} s" -f $reached)
  $load = Measure-Cpu $nodeA
  Check ([math]::Abs($load - 20) -le 4) ("at 2: {0:N1} %" -f $load)
  Check ((Get-Process -Id $nodeA[0]).PriorityClass -eq 'Idle') "priority idle at 2"

  [void](Regie set conv-a $a 9)
  $t = Get-Date; $reached = $null
  while (((Get-Date) - $t).TotalSeconds -lt 5) {
    $l = Measure-Cpu $nodeA 250
    if ($l -ge 80 -and -not $reached) { $reached = ((Get-Date) - $t).TotalSeconds }
  }
  Check ($reached -and $reached -lt 2) ("2 -> 9 followed in {0:N2} s" -f $reached)

  "2. Two conversations share the budget"
  [void](Regie set conv-a $a 8)
  $b = Start-Root "node `"$burner`" 24 40"
  Start-Sleep -Milliseconds 800
  [void](Regie set conv-b $b 2)
  Start-Sleep 4
  $nodeB = @(Get-Tree $b | Where-Object { (Get-Process -Id $_ -ErrorAction SilentlyContinue).Name -eq 'node' })
  $both = @($nodeA + $nodeB)
  $aT = Get-CpuTime $nodeA; $bT = Get-CpuTime $nodeB; $t = Get-Date; Start-Sleep 3
  $span = ((Get-Date) - $t).TotalMilliseconds * $cores
  $la = 100 * ((Get-CpuTime $nodeA) - $aT) / $span; $lb = 100 * ((Get-CpuTime $nodeB) - $bT) / $span
  Check ([math]::Abs($la - 64) -le 5 -and [math]::Abs($lb - 16) -le 4) ("8 and 2: {0:N1} % and {1:N1} % (64 and 16)" -f $la, $lb)
  Check (-not ((Get-Content "$home_\regie.log" -Raw) -match 'conv-a detached')) "score changes never let the conversation go"
  $s = Get-Status
  Check ($s.sessions.'conv-a'.cap -eq 64 -and $s.sessions.'conv-b'.cap -eq 16) "status gives the shares: $($s.sessions.'conv-a'.cap) and $($s.sessions.'conv-b'.cap)"

  "3. End of a conversation: nothing left on its processes"
  Stop-Process -Id $b -Force
  Start-Sleep 2
  $s = Get-Status
  Check (-not $s.sessions.'conv-b') "conversation b let go"
  Check (-not (Test-Path "$home_\sessions\conv-b.json")) "its session file removed"
  Check ((Get-Process -Id $nodeB[0]).PriorityClass -eq 'Normal') "its work back to normal priority"
  $lb = Measure-Cpu $nodeB 2000
  Check ($lb -gt 30) ("its work no longer capped: {0:N1} %" -f $lb)
  $nodeB | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  Start-Sleep 4
  $la = Measure-Cpu $nodeA 2000
  Check ([math]::Abs($la - 80) -le 5) ("a alone again at 8: {0:N1} % (cap 80)" -f $la)

  "4. GPU-heavy work paused at 5"
  [void](Regie set conv-a $a 10)
  $profile = Join-Path $env:TEMP "regie-measure-gpu-$PID"
  $c = Start-PsRoot "& '$electron' '$experiments\gpu-load-main.js' '--user-data-dir=$profile'; Start-Sleep 600"
  $gpuPid = $null; $deadline = (Get-Date).AddSeconds(20)
  while (-not $gpuPid -and (Get-Date) -lt $deadline) {
    $g = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match 'gpu-process' -and $_.CommandLine -match [regex]::Escape($profile) }
    if ($g) { $gpuPid = [int]$g[0].ProcessId } else { Start-Sleep -Milliseconds 500 }
  }
  Start-Sleep 3
  $free = Measure-Gpu $gpuPid
  [void](Regie set conv-c $c 5)
  Start-Sleep 5
  $paused = Measure-Gpu $gpuPid
  $s = Get-Status
  Check ($s.sessions.'conv-c'.gpuPaused -ge 1) "GPU-heavy process found and paused ($($s.sessions.'conv-c'.gpuPaused))"
  Check ($paused / $free -ge 0.35 -and $paused / $free -le 0.65) ("GPU time {0:N1} % free, {1:N1} % at 5 (ratio {2:N2})" -f $free, $paused, ($paused / $free))
  Check ($s.sessions.'conv-a'.gpuPaused -eq 0) "nothing paused at 10"

  "5. Brutal stop of the regulator"
  $regulatorPid = $s.regulator
  Stop-Process -Id $regulatorPid -Force
  Start-Sleep 2
  $treeC = @(Get-Tree $c)
  Check ((Get-SuspendedThreads $treeC) -eq 0) "no frozen thread left in the GPU work"
  $after = Measure-Gpu $gpuPid 3000
  Check ($after / $free -ge 0.8) ("GPU time back to {0:N1} % (free {1:N1} %)" -f $after, $free)
  Check ((Get-Process -Id $nodeA[0]).PriorityClass -eq 'Normal') "priority back to normal"
  Check ((Get-Content "$home_\regie.log" -Raw) -match 'guard: regulator \d+ gone') "the guard told it in the log"

  "6. The regulator leaves when no conversation is left"
  $roots | ForEach-Object { Get-Tree $_ | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  $d = Start-Root "ping -n 3 127.0.0.1 >nul"
  [void](Regie set conv-d $d 5)
  Start-Sleep 9
  $left = Get-CimInstance Win32_Process -Filter "Name='regie.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($home_) }
  Check (-not $left) "no regulator or guard left ($(@($left).Count))"
  Check ((Get-Content "$home_\regie.log" -Raw) -match 'session conv-d detached: conversation ended') "conversation d let go when its process ended"
} finally {
  $roots | ForEach-Object { Get-Tree $_ | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='regie.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($home_) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep 1
  "--- log"
  Get-Content "$home_\regie.log" -ErrorAction SilentlyContinue
  Remove-Item $home_, $profile -Recurse -Force -ErrorAction SilentlyContinue
}
"$failures failed"
if ($failures) { exit 1 }




