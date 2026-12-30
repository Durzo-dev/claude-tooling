// Measures a combination of dependencies (Electron, sherpa-onnx, speech model, llama.cpp, language
// model) and writes a JSON report in data/bench/, to compare the installed one with a candidate.
// The report holds transcriptions of the user's voice and dictations: it is never versioned.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { cpus, getPriority, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { benchSettings, mean, median, processorLoad, rewritingCases, similarity, storeWithout } from '../src/core/bench.mjs';
import { missingCriticalTokens } from '../src/core/guard.mjs';
import { buildMessages } from '../src/core/prompt.mjs';
import { loadStore } from '../src/core/store.mjs';
import { DATA_DIRECTORY, HISTORY_PATH, LEARNING_PATH, loadConfig, ROOT } from '../src/config.mjs';
import { createLanguageModel } from '../src/engines/llm.mjs';

const SEED = 1;
const SMOKE_TEST_LIMIT_MS = 60_000;
const BENCH_DIRECTORY = join(DATA_DIRECTORY, 'bench');

/** Runs a program to its end; returns its exit code, output and duration. */
function run(command, args, { timeout, ...options } = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    let output = '';
    const child = spawn(command, args, { windowsHide: true, ...options });
    const timer = timeout && setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    child.on('error', (error) => { output += String(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output, seconds: (performance.now() - started) / 1000 });
    });
  });
}

/** A port nothing listens on: the running app keeps its own, and its server is never the one measured. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().on('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function otherLanguageModelServers() {
  const list = execFileSync('tasklist', ['/FI', 'IMAGENAME eq llama-server.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
  return list.split('\n').filter((line) => line.startsWith('"llama-server.exe"')).length;
}

const packageVersion = (nodeModules, name) => JSON.parse(readFileSync(join(nodeModules, name, 'package.json'), 'utf8')).version;

async function versions({ nodeModules, speechModel, llamaServer, languageModel }) {
  const llama = await run(llamaServer, ['--version']);
  return {
    electron: packageVersion(nodeModules, 'electron'),
    sherpaOnnx: packageVersion(nodeModules, 'sherpa-onnx-node'),
    speechModel: { name: basename(speechModel), encoderBytes: statSync(join(speechModel, 'encoder.int8.onnx')).size },
    llama: llama.output.match(/version:\s*(.+)/)?.[1].trim() ?? null,
    languageModel: { name: basename(languageModel), bytes: statSync(languageModel).size },
  };
}

/** The tests of the app under the Electron measured, then a real start of the app with it. */
async function measureElectron(electron, { nodeModules }) {
  const asNode = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
  const tests = await run(electron, ['--test', '--test-reporter=tap'], { cwd: ROOT, env: asNode });
  const count = (name) => Number(tests.output.match(new RegExp(`^# ${name} (\\d+)`, 'm'))?.[1] ?? NaN);
  const env = { ...process.env, DICTEE_NODE_MODULES: nodeModules };
  delete env.ELECTRON_RUN_AS_NODE;
  const smoke = await run(electron, [ROOT, '--smoke-test'], { env, timeout: SMOKE_TEST_LIMIT_MS });
  const ready = /^ready\r?$/m.test(smoke.output);
  const result = {
    tests: { passed: count('pass'), failed: count('fail'), exitCode: tests.code },
    smokeTest: { ok: smoke.code === 0 && ready, exitCode: smoke.code, ready, seconds: smoke.seconds },
  };
  if (tests.code !== 0) result.tests.output = tests.output.slice(-4000);
  if (!result.smokeTest.ok) result.smokeTest.output = smoke.output.slice(-4000);
  return result;
}

async function measureSpeech(electron, combination, { voiceDirectory, runs }, threads) {
  const names = existsSync(voiceDirectory)
    ? readdirSync(voiceDirectory).filter((file) => file.endsWith('.wav')).map((file) => file.slice(0, -4)).sort()
    : [];
  if (!names.length) {
    return { skipped: `no recording in ${voiceDirectory}: record the voice bench from the menu of the Dictée icon` };
  }
  const scratch = mkdtempSync(join(tmpdir(), 'dictee-bench-'));
  try {
    const [jobPath, resultPath] = [join(scratch, 'job.json'), join(scratch, 'result.json')];
    writeFileSync(jobPath, JSON.stringify({ modelDirectory: combination.speechModel, nodeModules: combination.nodeModules, threads, voiceDirectory, runs, names }));
    const worker = await run(electron, [join(ROOT, 'tools', 'speech-worker.mjs'), jobPath, resultPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    if (worker.code !== 0) throw new Error(worker.output.slice(-4000));
    return JSON.parse(readFileSync(resultPath, 'utf8'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function measureRewriting(combination, { runs }, llm, onProgress) {
  const samplesDirectory = join(DATA_DIRECTORY, 'samples');
  const samples = existsSync(samplesDirectory)
    ? readdirSync(samplesDirectory).filter((name) => name.endsWith('.txt')).sort().map((name) => ({ name, text: readFileSync(join(samplesDirectory, name), 'utf8') }))
    : [];
  const cases = rewritingCases(samples, existsSync(HISTORY_PATH) ? readFileSync(HISTORY_PATH, 'utf8') : '');
  if (!cases.length) return { skipped: 'no sample in data/samples and no validated dictation in the history' };

  const store = loadStore(LEARNING_PATH);
  let log = '';
  const model = createLanguageModel({
    ...llm,
    serverPath: combination.llamaServer,
    modelPath: combination.languageModel,
    port: await freePort(),
    onLog: (data) => { log = (log + data).slice(-4000); },
  });
  try {
    let started = performance.now();
    await model.start();
    const loadSeconds = (performance.now() - started) / 1000;
    const texts = cases.map(({ name, raw, final }) => ({ name, raw, final, durations: [] }));
    const passes = [];
    for (let pass = 0; pass < runs; pass++) {
      let tokens = 0;
      let generationMs = 0;
      started = performance.now();
      for (const entry of texts) {
        const before = performance.now();
        const answer = await model.measure(buildMessages(entry.raw, storeWithout(store, entry.raw)), SEED);
        entry.durations.push((performance.now() - before) / 1000);
        entry.rewritten ??= answer.text;
        // A different answer on a later pass: the measures of this combination are not repeatable.
        entry.stable = (entry.stable ?? true) && answer.text === entry.rewritten;
        tokens += answer.tokens;
        generationMs += answer.generationMs;
      }
      passes.push({ tokensPerSecond: (tokens * 1000) / generationMs, seconds: (performance.now() - started) / 1000 });
      onProgress(`rewriting pass ${pass + 1}/${runs} done in ${Math.round(passes[pass].seconds)} s`);
    }
    const results = texts.map(({ name, raw, final, rewritten, stable, durations }) => ({
      name,
      missing: missingCriticalTokens(raw, rewritten),
      similarity: final === null ? null : similarity(rewritten, final),
      seconds: median(durations),
      stable,
      raw,
      final,
      rewritten,
    }));
    const compared = results.filter((result) => result.similarity !== null);
    return {
      missingTokens: results.reduce((total, result) => total + result.missing.length, 0),
      similarity: mean(compared.map((result) => result.similarity)),
      compared: compared.length,
      tokensPerSecond: median(passes.map((pass) => pass.tokensPerSecond)),
      seconds: median(passes.map((pass) => pass.seconds)),
      loadSeconds,
      unstableTexts: results.filter((result) => !result.stable).length,
      texts: results,
    };
  } catch (error) {
    throw new Error(`${error.message}\n${log}`);
  } finally {
    model.stop();
  }
}

const percent = (value) => (value === null ? 'n/a' : `${(value * 100).toFixed(1)} %`);

function summary(report) {
  const { speech, rewriting, electron, host } = report;
  const lines = [
    `Electron ${report.versions.electron}, sherpa-onnx ${report.versions.sherpaOnnx}, ${report.versions.speechModel.name}`,
    `llama.cpp ${report.versions.llama}, ${report.versions.languageModel.name}`,
  ];
  if (electron.error) lines.push(`Electron: FAILED, ${electron.error}`);
  else if (electron.skipped) lines.push(`Electron: skipped, ${electron.skipped}`);
  else lines.push(`Electron: tests ${electron.tests.passed} passed, ${electron.tests.failed} failed; smoke test ${electron.smokeTest.ok ? 'ready' : 'FAILED'} in ${electron.smokeTest.seconds.toFixed(1)} s`);
  if (speech.error) lines.push(`Speech: FAILED, ${speech.error}`);
  else if (speech.skipped) lines.push(`Speech: skipped, ${speech.skipped}`);
  else lines.push(`Speech: word error rate ${percent(speech.wer)} (${speech.errors}/${speech.words} words, ${speech.texts.length} texts), real time factor ${speech.realTimeFactor.toFixed(3)}, loaded in ${speech.loadSeconds.toFixed(1)} s`);
  if (rewriting.error) lines.push(`Rewriting: FAILED, ${rewriting.error}`);
  else if (rewriting.skipped) lines.push(`Rewriting: skipped, ${rewriting.skipped}`);
  else {
    lines.push(`Rewriting: ${rewriting.missingTokens} technical details lost, similarity ${percent(rewriting.similarity)} over ${rewriting.compared} validated texts (${rewriting.texts.length} texts)`);
    lines.push(`           ${rewriting.tokensPerSecond.toFixed(1)} tokens/s, ${rewriting.seconds.toFixed(1)} s for the set, model loaded in ${rewriting.loadSeconds.toFixed(1)} s, ${rewriting.unstableTexts} unstable`);
  }
  lines.push(`Processor load ${percent(host.processorLoad)}, ${host.otherLanguageModelServers} other language model server(s), ${Math.round(report.durationSeconds)} s in all`);
  return lines.join('\n');
}

/** Runs the whole bench; returns false when a part failed. */
export async function benchDependencies(argv) {
  const config = loadConfig();
  const settings = benchSettings(argv, {
    directory: process.cwd(),
    readJson: (path) => JSON.parse(readFileSync(path, 'utf8')),
    defaults: {
      speechModel: config.stt.modelDirectory,
      llamaServer: config.llm.serverPath,
      languageModel: config.llm.modelPath,
      nodeModules: join(ROOT, 'node_modules'),
      voiceDirectory: join(BENCH_DIRECTORY, 'voice'),
    },
  });
  const { combination } = settings;
  for (const path of Object.values(combination)) {
    if (!existsSync(path)) throw new Error(`${path} does not exist`);
  }
  const electron = createRequire(join(combination.nodeModules, 'load.js'))('electron');
  const started = performance.now();
  const before = cpus();
  const report = {
    date: new Date().toISOString(),
    combination,
    versions: await versions(combination),
    runs: settings.runs,
    seed: SEED,
    host: { otherLanguageModelServers: otherLanguageModelServers(), priority: getPriority(), processors: before.length },
  };
  // A part that fails is written in the report; the others are still measured.
  const measure = async (name, work) => {
    if (!settings.parts.includes(name)) {
      report[name] = { skipped: 'not asked (--parts)' };
      return;
    }
    console.log(`measuring ${name}…`);
    try {
      report[name] = await work();
    } catch (error) {
      report[name] = { error: error.message };
    }
  };
  await measure('electron', () => measureElectron(electron, combination));
  await measure('speech', () => measureSpeech(electron, combination, settings, config.stt.threads));
  await measure('rewriting', () => measureRewriting(combination, settings, config.llm, console.log));
  report.host.processorLoad = processorLoad(before, cpus());
  report.durationSeconds = (performance.now() - started) / 1000;

  const path = settings.output ?? join(BENCH_DIRECTORY, `report-${report.date.replace(/[:.]/g, '-')}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\n${summary(report)}\nreport: ${path}`);
  const { electron: app, speech, rewriting } = report;
  return !(app.error || speech.error || rewriting.error) && (app.skipped !== undefined || (app.tests.exitCode === 0 && app.smokeTest.ok));
}
