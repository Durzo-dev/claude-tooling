// The scheduled task of the dependency check (tools/deps/schedule.mjs): its trigger and idle conditions as
// written, its options, and, only when DEPS_SCHEDULE_TRIAL=1, a real task of its own name created, read back
// from the Task Scheduler and removed (never the real one, never in a plain npm test).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextStart, parseArgs, TASK_NAME, taskXml } from '../tools/deps/schedule.mjs';

const TASK = taskXml({ node: 'C:\\Tools\\node.exe', root: 'D:\\code\\R&D\\claude-tooling', userId: 'PC\\someone', start: '2027-02-01T03:00:00' });
const element = (name) => TASK.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

test('the task: the 1st of each month at 03:00, every month', () => {
  assert.match(TASK, /<CalendarTrigger>[\s\S]*<ScheduleByMonth>[\s\S]*<Day>1<\/Day>/);
  assert.equal((TASK.match(/<(January|February|March|April|May|June|July|August|September|October|November|December) \/>/g) ?? []).length, 12);
  assert.equal(element('StartBoundary'), '2027-02-01T03:00:00');
});

test('the task: only when idle for 10 min, waits 7 days, stops when no longer idle and starts again, a missed run made', () => {
  assert.equal(element('RunOnlyIfIdle'), 'true');
  assert.equal(element('Duration'), 'PT10M');
  assert.equal(element('WaitTimeout'), 'P7D');
  assert.equal(element('StopOnIdleEnd'), 'true');
  assert.equal(element('RestartOnIdle'), 'true');
  assert.equal(element('StartWhenAvailable'), 'true');
  assert.equal(element('Priority'), '7', 'below normal');
  assert.equal(element('LogonType'), 'InteractiveToken');
});

test('the task runs the check with no window, every path escaped', () => {
  assert.equal(element('Command'), 'conhost.exe');
  assert.equal(element('Arguments'), '--headless &quot;C:\\Tools\\node.exe&quot; &quot;D:\\code\\R&amp;D\\claude-tooling\\tools\\deps\\check.mjs&quot;');
  assert.equal(element('WorkingDirectory'), 'D:\\code\\R&amp;D\\claude-tooling');
  assert.doesNotMatch(TASK.replace(/&(amp|quot|apos|lt|gt);/g, ''), /&/);
});

test('the first start is the next 1st of a month, never one in the past (it would count as missed)', () => {
  assert.equal(nextStart(new Date(2026, 11, 30, 12)), '2027-01-01T03:00:00');
  assert.equal(nextStart(new Date(2027, 0, 1, 2)), '2027-02-01T03:00:00');
  assert.equal(nextStart(new Date(2027, 10, 15)), '2027-12-01T03:00:00');
});

test('options: install, --remove, --show, --dry-run, --name; anything else refused', () => {
  assert.deepEqual(parseArgs([]), { remove: false, show: false, dryRun: false, name: TASK_NAME });
  assert.deepEqual(parseArgs(['--remove', '--name', 'trial 1']), { remove: true, show: false, dryRun: false, name: 'trial 1' });
  assert.throws(() => parseArgs(['--name']), /--name/);
  assert.throws(() => parseArgs(['--name', 'a\\b']), /--name/);
  assert.throws(() => parseArgs(['--remove', '--show']), /do not go together/);
  assert.throws(() => parseArgs(['--install']), /unknown option/);
});

test('a real task, of its own name, created, read back and removed', { skip: process.env.DEPS_SCHEDULE_TRIAL !== '1' && 'set DEPS_SCHEDULE_TRIAL=1 to create a trial task' }, async () => {
  const { install, read, remove } = await import('../tools/deps/schedule.mjs');
  const name = `claude-tooling deps-check trial ${process.pid}`;
  assert.notEqual(name, TASK_NAME);
  try {
    install(name, taskXml({ node: process.execPath, root: process.cwd(), userId: `${process.env.USERDOMAIN}\\${process.env.USERNAME}`, start: nextStart(new Date()) }));
    const task = read(name);
    console.log(JSON.stringify(task));
    assert.equal(task.runOnlyIfIdle, true);
    assert.equal(task.idleDuration, 'PT10M');
    assert.equal(task.waitTimeout, 'P7D');
    assert.equal(task.stopOnIdleEnd, true);
    assert.equal(task.restartOnIdle, true);
    assert.equal(task.startWhenAvailable, true);
    assert.equal(task.priority, 7);
    assert.equal(task.execute, 'conhost.exe');
  } finally {
    remove(name);
  }
  assert.equal(read(name), null, 'removed');
});
