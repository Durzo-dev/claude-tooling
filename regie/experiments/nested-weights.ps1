# Experiment: one parent job with the machine budget (hard cap), two nested
# child jobs sharing it by weight, as two conversations would.
param([int]$Budget = 80)
$ErrorActionPreference = 'Stop'
Add-Type -Path "$PSScriptRoot\JobControl.cs"
$cores = [Environment]::ProcessorCount
$parent = [JobControl]::Create($null)
$a = [JobControl]::Create($null)
$b = [JobControl]::Create($null)
$burners = @()
try {
  [JobControl]::SetHardCap($parent, $Budget)
  [JobControl]::SetPriorityClass($parent, 0x40)
  foreach ($child in $a, $b) {
    $p = Start-Process node -ArgumentList "`"$PSScriptRoot\burner.js`"", 24, 22 -WindowStyle Hidden -PassThru
    $burners += $p
    [JobControl]::Assign($parent, $p.Id)
    [JobControl]::Assign($child, $p.Id)   # nests the child job under the parent
  }
  "nesting accepted"
  function Measure-Jobs([string]$label, [int]$ms) {
    Start-Sleep -Milliseconds 500
    $ta = [JobControl]::CpuTime($a); $tb = [JobControl]::CpuTime($b); $t = Get-Date
    Start-Sleep -Milliseconds $ms
    $span = ((Get-Date) - $t).TotalMilliseconds * 10000 * $cores
    "{0}: A {1,5:N1} %   B {2,5:N1} %   together {3,5:N1} %" -f $label,
      (100 * ([JobControl]::CpuTime($a) - $ta) / $span), (100 * ([JobControl]::CpuTime($b) - $tb) / $span),
      (100 * ([JobControl]::CpuTime($a) - $ta + [JobControl]::CpuTime($b) - $tb) / $span)
  }
  Measure-Jobs "no weights, budget $Budget %" 3000
  try { [JobControl]::SetWeight($a, 8); [JobControl]::SetWeight($b, 2); "weights set under a hard-capped parent" }
  catch { "weights refused: " + $_.Exception.InnerException.NativeErrorCode }
  Measure-Jobs "weights A 8, B 2" 3000
  [JobControl]::SetWeight($a, 2); [JobControl]::SetWeight($b, 8)
  Measure-Jobs "weights swapped live, A 2, B 8" 3000
  Stop-Process -Id $burners[1].Id -Force
  Measure-Jobs "B stopped, A 2 alone" 3000
} finally {
  $burners | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
}
