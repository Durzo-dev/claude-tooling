// The decisions of the monthly dependency check (tools/deps/check.mjs), with no network, file or process:
// what is installed, which versions and models are candidates, which of them were seen before, what each
// one must be measured on, whether it passes the threshold, and how a retained one changes the files.

import { normalSha256 } from '../download.mjs';

/** The threshold of a candidate (WER and similarity in points, i.e. hundredths; speeds as a share of the current one). */
export const THRESHOLD = {
  // A version (Electron, sherpa-onnx-node, llama.cpp, an archive published again): no worse.
  version: { werPointsAbove: 0.5, speed: 0.9 },
  // A new speech model: better.
  speechModel: { werPointsBelow: 1, speed: 0.8 },
  // A new language model: these, then the maintainer decides on the side-by-side page.
  languageModel: { similarityPointsBelow: 2, speed: 0.8 },
};

/** The most a language model may weigh: it must fit in 16 GB of video memory with its context. */
export const LANGUAGE_MODEL_MAX_BYTES = 20e9;

// Rounding of the float sums (0.105 − 0.1 is 0.00499…): a bound is a bound.
const EPSILON = 1e-9;

/** The numbers of a version ("45.8.3", "b12864"), and whether it is a prerelease. */
function parts(version) {
  const match = String(version).match(/^v?b?(\d+(?:\.\d+)*)(-.+)?$/);
  if (!match) throw new Error(`not a version: ${version}`);
  return { numbers: match[1].split('.').map(Number), prerelease: match[2] ?? null };
}

/** −1, 0 or 1 as `a` is older than, the same as, or newer than `b`; a prerelease comes before its release. */
export function compareVersions(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(x.numbers.length, y.numbers.length); index++) {
    const difference = (x.numbers[index] ?? 0) - (y.numbers[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  if (x.prerelease === y.prerelease) return 0;
  if (x.prerelease === null) return 1;
  if (y.prerelease === null) return -1;
  return x.prerelease < y.prerelease ? -1 : 1;
}

const isStable = (version) => /^\d+\.\d+\.\d+$/.test(String(version));
const major = (version) => parts(version).numbers[0];
const fileOf = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop());

/**
 * What is installed, from the setup's DOWNLOADS and the Dictée's package.json: the versions of the two npm
 * packages, the llama.cpp build, the speech archive and the language model, each with its sha256.
 */
export function installed(downloads, dicteePackage) {
  const entry = (id) => {
    const found = downloads.find((download) => download.id === id);
    if (!found) throw new Error(`no download "${id}" in the setup`);
    return found;
  };
  const engine = entry('engine');
  const speech = entry('speech');
  const language = entry('language');
  const repo = new URL(language.url).pathname.match(/^\/([^/]+\/[^/]+)\/resolve\//)?.[1];
  const build = engine.url.match(/\/download\/(b\d+)\//)?.[1];
  if (!repo || !build) throw new Error('the setup\'s addresses are not in the form the check reads');
  return {
    electron: dicteePackage.devDependencies?.electron ?? dicteePackage.dependencies?.electron,
    sherpa: dicteePackage.dependencies?.['sherpa-onnx-node'],
    llama: { tag: build, sha256: engine.sha256 },
    speech: { name: fileOf(speech.url), sha256: speech.sha256 },
    language: { repo, file: fileOf(language.url), sha256: language.sha256 },
  };
}

/**
 * Electron: the last release of the installed major line and the last stable major, apart (npm's `dist-tags`:
 * `latest`, and `<major>-x-y` for each line). Older or equal versions are none.
 */
export function electronCandidates(current, distTags) {
  const found = [];
  const line = distTags[`${major(current)}-x-y`];
  if (line && isStable(line) && compareVersions(line, current) > 0) found.push({ track: 'line', version: line });
  const latest = distTags.latest;
  if (latest && isStable(latest) && major(latest) > major(current) && latest !== line) found.push({ track: 'major', version: latest });
  return found.map(({ track, version }) => ({
    key: `electron|${version}`, component: 'electron', kind: 'version', track, from: current, version, name: `Electron ${version}`,
  }));
}

/** sherpa-onnx-node: npm's `latest`, when newer and stable. */
export function sherpaCandidates(current, distTags) {
  const latest = distTags.latest;
  if (!latest || !isStable(latest) || compareVersions(latest, current) <= 0) return [];
  return [{ key: `sherpa-onnx-node|${latest}`, component: 'sherpa-onnx-node', kind: 'version', from: current, version: latest, name: `sherpa-onnx-node ${latest}` }];
}

/** The archive of a llama.cpp build that the Dictée uses. */
export const llamaAsset = (tag) => `llama-${tag}-bin-win-vulkan-x64.zip`;

/**
 * llama.cpp: the newest build (`bNNNNN`) of the releases given, newest first, that has the Vulkan archive for
 * Windows; only that one, never the builds between. GitHub marks these builds as prereleases, so its "latest"
 * release is a version release without that archive: the list is read instead.
 */
export function llamaCandidates(current, releases) {
  for (const release of releases) {
    if (!/^b\d+$/.test(release.tag_name ?? '')) continue;
    const asset = (release.assets ?? []).find((item) => item.name === llamaAsset(release.tag_name));
    if (!asset) continue;
    if (compareVersions(release.tag_name, current.tag) <= 0) return [];
    return [{
      key: `llama|${release.tag_name}:${normalSha256(asset.digest) ?? asset.updated_at}`,
      component: 'llama', kind: 'version', from: current.tag, version: release.tag_name, name: `llama.cpp ${release.tag_name}`,
      url: asset.browser_download_url, sha256: normalSha256(asset.digest), bytes: asset.size, unpack: 'zip',
    }];
  }
  return [];
}

// A single language in the name of an archive ("-en-", "_ja_"); French alone would still do for the Dictée.
const ONE_LANGUAGE = /(?:^|[-_])(en|ja|zh|ko|ru|de|es|it|pt|nl|pl|uk|ar|hi|vi|th|id|tr|cs|sv)(?:[-_]|$)/;

/**
 * Why a Parakeet archive of sherpa-onnx is not of the family of the installed one (a reason, see reasons.mjs),
 * or null when it is:
 * a TDT (or TDT-CTC) 0.6B model, not of one language only, not of an older version, and in int8, the files
 * the voice engine loads (`encoder.int8.onnx`…; int4, int2, fp16 and fp32 archives would need an adaptation).
 */
export function speechOutOfFamily(name, currentName) {
  const stem = name.replace(/\.tar\.bz2$/, '');
  if (!/parakeet[-_]tdt(?:_ctc)?[-_]0\.6b(?:[-_]|$)/.test(stem)) return { code: 'notTdt06b' };
  if (ONE_LANGUAGE.test(stem.replace(/^.*?0\.6b/, ''))) return { code: 'oneLanguage' };
  const version = (text) => Number(text.match(/[-_]v(\d+)(?:[-_]|$)/)?.[1] ?? NaN);
  if (version(stem) < version(currentName)) return { code: 'olderVersion' };
  if (!/[-_]int8(?:[-_]|$)/.test(stem)) return { code: 'notInt8' };
  return null;
}

/**
 * Parakeet, from the `asr-models` release of sherpa-onnx: the installed archive when its sha256 changed (it
 * was published again under the same name), and the other archives of its family as new models. Those out
 * of the family are given apart with the reason, never downloaded. An asset without a digest is a candidate
 * by its date, its sha256 computed once downloaded.
 */
export function speechCandidates(current, release) {
  const candidates = [];
  const excluded = [];
  for (const asset of (release.assets ?? []).filter((item) => /parakeet/i.test(item.name))) {
    const sha256 = normalSha256(asset.digest);
    const common = { url: asset.browser_download_url, sha256, bytes: asset.size, unpack: 'tar', name: asset.name, version: sha256 ?? asset.updated_at };
    if (asset.name === current.name) {
      if (sha256 !== normalSha256(current.sha256)) {
        candidates.push({ key: `speech|${asset.name}:${sha256 ?? asset.updated_at}`, component: 'speech', kind: 'version', from: current.sha256, ...common });
      }
      continue;
    }
    const why = speechOutOfFamily(asset.name, current.name);
    if (why) excluded.push({ key: `speech|${asset.name}`, component: 'speech', name: asset.name, reason: why });
    else candidates.push({ key: `speech|${asset.name}:${sha256 ?? asset.updated_at}`, component: 'speech', kind: 'model', from: current.name, ...common });
  }
  return { candidates, excluded };
}

/**
 * The Gemma repositories whose files are to be read: Google's QAT GGUF, instruction-tuned, published after the
 * installed one (all of them when the installed one is not in the list). `models` is Hugging Face's list,
 * newest first.
 */
export function languageRepositories(current, models) {
  const own = models.find((model) => model.id.toLowerCase() === current.repo.toLowerCase());
  return models
    .filter((model) => /^google\//i.test(model.id) && /-qat-.*-gguf$/i.test(model.id) && /-it-/i.test(model.id))
    .filter((model) => model.id.toLowerCase() !== current.repo.toLowerCase())
    .filter((model) => !own || Date.parse(model.createdAt) > Date.parse(own.createdAt))
    .map((model) => model.id);
}

/**
 * The language model candidates, from the files of each repository (`trees`: id → Hugging Face's tree): the
 * `*q4_0*.gguf` files (not the vision projector), with the sha256 of their LFS object. Heavier than
 * LANGUAGE_MODEL_MAX_BYTES: given apart, never downloaded.
 */
export function languageCandidates(current, trees) {
  const candidates = [];
  const excluded = [];
  for (const [repo, tree] of Object.entries(trees)) {
    for (const file of tree.filter((item) => item.type === 'file' && /q4_0.*\.gguf$/i.test(item.path) && !/^mmproj/i.test(item.path))) {
      const bytes = file.lfs?.size ?? file.size;
      const key = `language|${repo}/${file.path}:${normalSha256(file.lfs?.oid) ?? ''}`;
      if (bytes > LANGUAGE_MODEL_MAX_BYTES) {
        excluded.push({ key, component: 'language', name: `${repo}/${file.path}`, reason: { code: 'tooHeavy', gb: Math.round(bytes / 1e9) } });
        continue;
      }
      candidates.push({
        key, component: 'language', kind: 'model', from: `${current.repo}/${current.file}`, name: `${repo}/${file.path}`, version: file.path, repo, file: file.path,
        url: `https://huggingface.co/${repo}/resolve/main/${file.path}`, sha256: normalSha256(file.lfs?.oid), bytes, unpack: null,
      });
    }
  }
  return { candidates, excluded };
}

/** The candidates not measured before: `seen` holds the keys of those already measured (same version, same sha256). */
export const unseen = (candidates, seen) => candidates.filter((candidate) => !seen.includes(candidate.key));

/**
 * The order of the measures: npm packages first (they are installed in the worktree), then llama.cpp alone,
 * then the speech models, then the language models on the best llama.cpp kept.
 */
const ORDER = ['electron', 'sherpa-onnx-node', 'llama', 'speech', 'language'];
export const inOrder = (candidates) => [...candidates].sort((a, b) => ORDER.indexOf(a.component) - ORDER.indexOf(b.component));

/** Whether a candidate needs the recorded voice corpus: without it, it is "not measured", never kept. */
export const needsVoice = (candidate) => candidate.component === 'speech' || candidate.component === 'sherpa-onnx-node';

/** Whether a candidate needs the video memory (a language model server). */
export const needsVideoMemory = (candidate) => candidate.component === 'llama' || candidate.component === 'language';

/**
 * The parts of the bench a candidate is measured on, and the current combination with it: always the app's
 * tests and its start (`electron`); the voice where the candidate acts on it (Electron runs the speech
 * worker), when the corpus is there; the rewriting for llama.cpp and the language model.
 */
export function partsFor(candidate, hasVoice) {
  const voice = hasVoice && (candidate.component === 'electron' || needsVoice(candidate)) ? ['speech'] : [];
  return ['electron', ...voice, ...(needsVideoMemory(candidate) ? ['rewriting'] : [])];
}

/**
 * Whether the video memory leaves room for a model of `modelBytes` (with 1.5 GB of context and buffers):
 * a full card makes the bench spill into shared memory, and its speeds would be compared with nothing.
 * Unknown figures are no room.
 */
export function videoMemoryRoom(memory, modelBytes) {
  if (!memory || !Number.isFinite(memory.totalBytes) || !Number.isFinite(memory.usedBytes)) return false;
  return memory.totalBytes - memory.usedBytes >= modelBytes + 1.5e9;
}

const lastLine = (text) => String(text).trim().split(/\r?\n/).filter((line) => line.trim()).pop() ?? '';
const points = (value) => Math.round(value * 10000) / 100;

/**
 * The decision for one candidate, from the bench reports of the current combination and of the candidate:
 * `failed` (a part could not be measured: its last error line), `rejected` (the reasons, see reasons.mjs), `not-measured`
 * (a part needed was skipped), `retained`, or `to-decide` for a language model that passes the automatic
 * criteria (the maintainer decides on the side-by-side page). `figures` holds what the report shows.
 */
export function decide(candidate, current, measured, hasVoice) {
  const needed = partsFor(candidate, hasVoice);
  const figures = {};
  for (const part of needed) {
    for (const [who, report] of [['current', current], ['candidate', measured]]) {
      if (report?.[part]?.error) return { status: 'failed', reasons: [{ code: 'error', who, part, line: lastLine(report[part].error) }], figures };
    }
  }
  const app = measured.electron;
  if (app?.tests) {
    figures.tests = { passed: app.tests.passed, failed: app.tests.failed };
    if (app.tests.exitCode !== 0 || app.tests.failed > 0) return { status: 'rejected', reasons: [{ code: 'testsFailed', failed: app.tests.failed }], figures };
    figures.smokeTest = app.smokeTest.ok;
    if (!app.smokeTest.ok) return { status: 'rejected', reasons: [{ code: 'smokeFailed' }], figures };
  } else return { status: 'not-measured', reasons: [{ code: 'testsNotRun' }], figures };

  if (needsVoice(candidate) && !hasVoice) return { status: 'not-measured', reasons: [{ code: 'noVoice' }], figures };
  const reasons = [];
  const bound = candidate.kind === 'version' ? THRESHOLD.version : null;

  if (needed.includes('speech')) {
    const [before, after] = [current.speech, measured.speech];
    if (!before || before.skipped || !after || after.skipped) return { status: 'not-measured', reasons: [{ code: 'skipped', part: 'speech', why: after?.skipped ?? before?.skipped ?? 'not measured' }], figures };
    const speed = before.realTimeFactor / after.realTimeFactor;
    figures.speech = { werBefore: before.wer, werAfter: after.wer, speed };
    if (candidate.kind === 'version') {
      if (after.wer - before.wer > bound.werPointsAbove / 100 + EPSILON) reasons.push({ code: 'werHigher', points: points(after.wer - before.wer), most: bound.werPointsAbove });
      if (speed < bound.speed - EPSILON) reasons.push({ code: 'slower', part: 'speech', percent: Math.round(speed * 100), least: bound.speed * 100 });
    } else {
      const model = THRESHOLD.speechModel;
      if (before.wer - after.wer < model.werPointsBelow / 100 - EPSILON) reasons.push({ code: 'werNotLower', points: points(before.wer - after.wer), least: model.werPointsBelow });
      if (speed < model.speed - EPSILON) reasons.push({ code: 'slower', part: 'speech', percent: Math.round(speed * 100), least: model.speed * 100 });
    }
  }

  if (needed.includes('rewriting')) {
    const [before, after] = [current.rewriting, measured.rewriting];
    if (!before || before.skipped || !after || after.skipped) return { status: 'not-measured', reasons: [{ code: 'skipped', part: 'rewriting', why: after?.skipped ?? before?.skipped ?? 'not measured' }], figures };
    const speed = after.tokensPerSecond / before.tokensPerSecond;
    figures.rewriting = { missingTokens: after.missingTokens, similarityBefore: before.similarity, similarityAfter: after.similarity, speed };
    if (after.missingTokens > 0) reasons.push({ code: 'detailsLost', count: after.missingTokens });
    if (candidate.kind === 'version') {
      if (speed < bound.speed - EPSILON) reasons.push({ code: 'slower', part: 'rewriting', percent: Math.round(speed * 100), least: bound.speed * 100 });
    } else {
      const model = THRESHOLD.languageModel;
      if (before.similarity !== null && after.similarity !== null && before.similarity - after.similarity > model.similarityPointsBelow / 100 + EPSILON) {
        reasons.push({ code: 'similarityLower', points: points(before.similarity - after.similarity), most: model.similarityPointsBelow });
      }
      if (speed < model.speed - EPSILON) reasons.push({ code: 'slower', part: 'rewriting', percent: Math.round(speed * 100), least: model.speed * 100 });
    }
  }

  if (reasons.length) return { status: 'rejected', reasons, figures };
  return { status: candidate.component === 'language' ? 'to-decide' : 'retained', reasons: [], figures };
}

/** The entry of DOWNLOADS with this id, as text of setup-lib.mjs: its start and end. */
function entryBounds(text, id) {
  const start = text.indexOf(`id: '${id}'`);
  if (start < 0) throw new Error(`no entry "${id}" in setup-lib.mjs`);
  const end = text.indexOf('\n  },', start);
  return [start, end];
}

/** Changes the fields of one entry of DOWNLOADS in the text of setup-lib.mjs; a field not found is an error. */
export function editEntry(text, id, fields) {
  const [start, end] = entryBounds(text, id);
  let block = text.slice(start, end);
  for (const [field, value] of Object.entries(fields)) {
    const pattern = field === 'label' ? /label: \{[^\n]*\},/ : new RegExp(`${field}: '[^'\\n]*',`);
    if (!pattern.test(block)) throw new Error(`no field "${field}" in the entry "${id}"`);
    block = block.replace(pattern, () => (field === 'label' ? `label: { en: ${quote(value.en)}, fr: ${quote(value.fr)} },` : `${field}: ${quote(value)},`));
  }
  return text.slice(0, start) + block + text.slice(end);
}

const quote = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * How a retained candidate changes the files of the worktree, as `{ path: text }` from the texts given
 * (`files`: path → text). npm packages: their version in the Dictée's package.json (the lock follows from
 * `npm install`). The others: their entry in setup-lib.mjs with its sha256, the default path of the
 * Dictée's settings for a new model, and the build in the README tables for llama.cpp.
 */
export function retainedEdits(candidate, files) {
  const edits = {};
  if (candidate.component === 'electron' || candidate.component === 'sherpa-onnx-node') {
    const pkg = JSON.parse(files['dictee/package.json']);
    const group = pkg.devDependencies?.[candidate.component] !== undefined ? 'devDependencies' : 'dependencies';
    pkg[group][candidate.component] = candidate.version;
    edits['dictee/package.json'] = `${JSON.stringify(pkg, null, 2)}\n`;
    return edits;
  }
  const setup = files['tools/setup-lib.mjs'];
  if (!candidate.sha256) throw new Error(`${candidate.name}: no sha256 to write`);
  if (candidate.component === 'llama') {
    const [start, end] = entryBounds(setup, 'engine');
    const old = setup.slice(start, end).match(/\/download\/(b\d+)\//)[1];
    const block = setup.slice(start, end).split(old).join(candidate.version);
    edits['tools/setup-lib.mjs'] = editEntry(setup.slice(0, start) + block + setup.slice(end), 'engine', { sha256: candidate.sha256 });
    for (const readme of ['README.md', 'README.fr.md']) {
      if (files[readme] !== undefined) edits[readme] = files[readme].split(`llama.cpp) ${old},`).join(`llama.cpp) ${candidate.version},`);
    }
    return edits;
  }
  if (candidate.component === 'speech') {
    if (candidate.kind === 'version') {
      edits['tools/setup-lib.mjs'] = editEntry(setup, 'speech', { sha256: candidate.sha256 });
      return edits;
    }
    const [start, end] = entryBounds(setup, 'speech');
    const old = setup.slice(start, end).match(/\/asr-models\/([^']+)\.tar\.bz2'/)[1];
    const stem = candidate.name.replace(/\.tar\.bz2$/, '');
    const block = setup.slice(start, end).split(old).join(stem);
    edits['tools/setup-lib.mjs'] = editEntry(setup.slice(0, start) + block + setup.slice(end), 'speech', {
      sha256: candidate.sha256,
      label: { en: `${stem} (speech recognition, NVIDIA, by sherpa-onnx)`, fr: `${stem} (reconnaissance vocale, NVIDIA, par sherpa-onnx)` },
    });
    edits['dictee/src/config.mjs'] = files['dictee/src/config.mjs'].split(`models/stt/${old}'`).join(`models/stt/${stem}'`);
    return edits;
  }
  if (candidate.component === 'language') {
    const [start, end] = entryBounds(setup, 'language');
    const oldFile = setup.slice(start, end).match(/present: 'dictee\/models\/llm\/([^']+)'/)[1];
    edits['tools/setup-lib.mjs'] = editEntry(setup, 'language', {
      url: candidate.url,
      sha256: candidate.sha256,
      present: `dictee/models/llm/${candidate.file}`,
      label: { en: `${candidate.repo.split('/')[1]} (language model, Google)`, fr: `${candidate.repo.split('/')[1]} (modèle de langage, Google)` },
    });
    edits['dictee/src/config.mjs'] = files['dictee/src/config.mjs'].split(`models/llm/${oldFile}'`).join(`models/llm/${candidate.file}'`);
    return edits;
  }
  throw new Error(`unknown component ${candidate.component}`);
}

/**
 * The commit message of a retained candidate: what changed and its figures, never a transcribed text.
 */
export function commitMessage(candidate, decision) {
  const subject = {
    electron: `Dependencies: Electron ${candidate.from} to ${candidate.version}`,
    'sherpa-onnx-node': `Dependencies: sherpa-onnx-node ${candidate.from} to ${candidate.version}`,
    llama: `Dependencies: llama.cpp ${candidate.from} to ${candidate.version}`,
    speech: candidate.kind === 'version' ? `Dependencies: ${candidate.name}, published again` : `Dependencies: speech model ${candidate.name.replace(/\.tar\.bz2$/, '')}`,
    language: `Dependencies: language model ${candidate.name} (to decide)`,
  }[candidate.component];
  const { figures } = decision;
  const lines = [];
  if (figures.tests) lines.push(`- App tests: ${figures.tests.passed} passed, ${figures.tests.failed} failed; --smoke-test ${figures.smokeTest ? 'ready' : 'failed'}.`);
  if (figures.speech) {
    lines.push(`- Voice: word error rate ${(figures.speech.werBefore * 100).toFixed(1)} % to ${(figures.speech.werAfter * 100).toFixed(1)} %, speed ${Math.round(figures.speech.speed * 100)} % of the current.`);
  } else if (['electron', 'sherpa-onnx-node', 'speech'].includes(candidate.component)) lines.push('- Voice: not measured (no recorded voice corpus).');
  if (figures.rewriting) {
    const r = figures.rewriting;
    const similarity = (value) => (value === null ? 'n/a' : `${(value * 100).toFixed(1)} %`);
    lines.push(`- Rewriting: ${r.missingTokens} technical details lost, similarity ${similarity(r.similarityBefore)} to ${similarity(r.similarityAfter)}, speed ${Math.round(r.speed * 100)} % of the current.`);
  }
  if (candidate.sha256) lines.push(`- sha256 ${candidate.sha256}.`);
  const why = candidate.component === 'language'
    ? 'Passes the automatic criteria; to keep only after reading the side-by-side page of the report.'
    : 'Measured by npm run deps-check against the installed combination: no worse than it.';
  return `${subject}\n\n${why}\n\n${lines.join('\n')}\n`;
}
