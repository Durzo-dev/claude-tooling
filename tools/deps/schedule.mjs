// npm run deps-schedule: installs the Windows scheduled task that runs npm run deps-check once a month while the
// computer is idle; `-- --remove` takes it away, `-- --show` reads its conditions back. For the maintainer only:
// the setup never installs it. --name gives the task another name (tests and trials use one of their own).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const TASK_NAME = 'claude-tooling deps-check';
const ROOT = resolve(import.meta.dirname, '..', '..');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The options of the command line; an unknown one is refused. */
export function parseArgs(argv) {
  const options = { remove: false, show: false, dryRun: false, name: TASK_NAME };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--remove') options.remove = true;
    else if (arg === '--show') options.show = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--name') {
      options.name = argv[++index];
      if (!options.name || !/^[\w .-]{1,100}$/.test(options.name)) throw new Error('--name takes a task name: letters, digits, spaces, dots and dashes');
    } else throw new Error(`unknown option ${arg}`);
  }
  if (options.remove && options.show) throw new Error('--remove and --show do not go together');
  return options;
}

/** The next first of a month at 03:00, local time, after `now`: a start in the past would count as a run missed. */
export function nextStart(now) {
  const start = new Date(now.getFullYear(), now.getMonth() + 1, 1, 3, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T03:00:00`;
}

const xml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

/**
 * The task, in the XML of the Task Scheduler (its cmdlets have no monthly trigger): the 1st of each month at
 * 03:00; it starts only once the computer has been idle for 10 minutes, waits up to 7 days for that, stops
 * when the computer is no longer idle and starts again at the next idle time (the check takes up where it
 * was); a run missed (computer off) is made as soon as possible. Below normal priority, at most 12 hours,
 * with no window: conhost.exe --headless.
 */
export function taskXml({ node, root, userId, start }) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>${xml('claude-tooling: the monthly check of the dependencies (npm run deps-check), while the computer is idle. It never pushes.')}</Description>
  </RegistrationInfo>
  <Triggers>
    <CalendarTrigger>
      <StartBoundary>${xml(start)}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByMonth>
        <DaysOfMonth>
          <Day>1</Day>
        </DaysOfMonth>
        <Months>
${MONTHS.map((month) => `          <${month} />`).join('\n')}
        </Months>
      </ScheduleByMonth>
    </CalendarTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${xml(userId)}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>true</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>true</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <Duration>PT10M</Duration>
      <WaitTimeout>P7D</WaitTimeout>
      <StopOnIdleEnd>true</StopOnIdleEnd>
      <RestartOnIdle>true</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>true</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT12H</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>conhost.exe</Command>
      <Arguments>${xml(`--headless "${node}" "${join(root, 'tools', 'deps', 'check.mjs')}"`)}</Arguments>
      <WorkingDirectory>${xml(root)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
}

/** Runs a PowerShell script; its output, or an error with what it said (an error caught inside is no failure). */
function powershell(script) {
  const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}; exit 0`], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim());
  return result.stdout.trim();
}

const quoted = (text) => `'${String(text).replace(/'/g, "''")}'`;

/** Registers the task (replacing one of the same name). */
export function install(name, taskText) {
  const folder = mkdtempSync(join(tmpdir(), 'claude-tooling-task-'));
  try {
    const file = join(folder, 'task.xml');
    // The Task Scheduler reads its XML in UTF-16, as declared.
    writeFileSync(file, `\uFEFF${taskText}`, 'utf16le');
    powershell(`Register-ScheduledTask -TaskName ${quoted(name)} -Xml (Get-Content -Raw -Encoding Unicode -LiteralPath ${quoted(file)}) -Force | Out-Null`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Removes the task; one that is not there is no error. */
export function remove(name) {
  powershell(`$task = $null; try { $task = Get-ScheduledTask -TaskName ${quoted(name)} -ErrorAction Stop } catch {}; if ($task) { Unregister-ScheduledTask -TaskName ${quoted(name)} -Confirm:$false }`);
}

/** The task as the Task Scheduler holds it (null when there is none): its trigger, conditions and action. */
export function read(name) {
  const output = powershell(`$t = $null; try { $t = Get-ScheduledTask -TaskName ${quoted(name)} -ErrorAction Stop } catch {}; if ($t) { $s = $t.Settings; @{
    state = [string]$t.State; runOnlyIfIdle = $s.RunOnlyIfIdle; idleDuration = $s.IdleSettings.IdleDuration; waitTimeout = $s.IdleSettings.WaitTimeout;
    stopOnIdleEnd = $s.IdleSettings.StopOnIdleEnd; restartOnIdle = $s.IdleSettings.RestartOnIdle; startWhenAvailable = $s.StartWhenAvailable;
    priority = $s.Priority; executionTimeLimit = $s.ExecutionTimeLimit; start = $t.Triggers[0].StartBoundary; trigger = $t.Triggers[0].CimClass.CimClassName;
    execute = $t.Actions[0].Execute; arguments = $t.Actions[0].Arguments } | ConvertTo-Json -Compress }`);
  return output ? JSON.parse(output) : null;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (process.platform !== 'win32') throw new Error('the scheduled task is a Windows one');
  if (options.remove) {
    remove(options.name);
    return console.log(`Scheduled task "${options.name}" removed.`);
  }
  if (options.show) {
    const task = read(options.name);
    return console.log(task ? JSON.stringify(task, null, 2) : `No scheduled task "${options.name}".`);
  }
  const text = taskXml({ node: process.execPath, root: ROOT, userId: `${process.env.USERDOMAIN}\\${process.env.USERNAME}`, start: nextStart(new Date()) });
  if (options.dryRun) return console.log(text);
  install(options.name, text);
  console.log(`Scheduled task "${options.name}" installed: the 1st of each month at 03:00, once the computer is idle.`);
  console.log(JSON.stringify(read(options.name), null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
