// CPU load for the experiments: busy threads for a fixed time.
// node burner.js <threads> <seconds> [childThreads]
// With childThreads, a child process started one second later burns too,
// to check that a process started inside a job stays in it.
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const { spawn } = require('node:child_process');

if (!isMainThread) {
  const end = Date.now() + workerData.ms;
  // The clock is read once per million steps: on Windows, threads reading it
  // in a tight loop contend on a lock and keep only about three cores busy.
  let x = 0;
  while (Date.now() < end) for (let i = 0; i < 1e6; i++) x += Math.sqrt(x + 1);
  return;
}

const [threads, seconds, childThreads] = process.argv.slice(2).map(Number);
const ms = seconds * 1000;
for (let i = 0; i < threads; i++) new Worker(__filename, { workerData: { ms } });
if (childThreads > 0) {
  setTimeout(() => {
    const child = spawn(process.execPath, [__filename, String(childThreads), String(seconds - 1)], { stdio: 'ignore' });
    console.log('child ' + child.pid);
  }, 1000);
}
