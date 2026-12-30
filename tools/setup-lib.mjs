// The decisions of the setup (tools/setup.mjs), with no input or output: which mods to load, what to
// download, how the Claude settings change, and every text it shows, in English and French.

/** The mods of the repository, as folders from its root, and which need the Dictée app on this PC. */
export const MODS = [
  { name: 'dictee-button', path: 'dictee/claude-mod/dictee-button', needsApp: true },
  { name: 'regie', path: 'regie/claude-mod/regie', needsApp: true },
  { name: 'agents', path: 'mods/agents', needsApp: false },
  { name: 'highlights', path: 'mods/highlights', needsApp: false },
  { name: 'gauge', path: 'mods/gauge', needsApp: true },
  { name: 'update', path: 'mods/update', needsApp: false },
];

/**
 * What the setup downloads for the Dictée, none of it in the repository, each with its own license and the
 * sha256 of the file downloaded: a file that does not match is refused and removed (tools/download.mjs).
 */
export const DOWNLOADS = [
  {
    id: 'speech',
    label: { en: 'Parakeet TDT 0.6B V3 (speech recognition, NVIDIA, int8 by sherpa-onnx)', fr: 'Parakeet TDT 0.6B V3 (reconnaissance vocale, NVIDIA, int8 par sherpa-onnx)' },
    license: 'CC-BY-4.0',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2',
    sha256: '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d',
    // Unpacked into this folder, which then holds sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/.
    into: 'dictee/models/stt',
    present: 'dictee/models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/encoder.int8.onnx',
    unpack: 'tar',
  },
  {
    id: 'engine',
    label: { en: 'llama.cpp b12864, Vulkan build for Windows (language model engine)', fr: 'llama.cpp b12864, version Vulkan pour Windows (moteur du modèle de langage)' },
    license: 'MIT',
    url: 'https://github.com/ggml-org/llama.cpp/releases/download/b12864/llama-b12864-bin-win-vulkan-x64.zip',
    sha256: '9d2ceff2e3c27cea02e6ccdacce21519e18487dd72c973d0737c386df7188e85',
    into: 'dictee/engines/llama',
    present: 'dictee/engines/llama/llama-server.exe',
    unpack: 'zip',
  },
  {
    id: 'language',
    label: { en: 'Gemma 4 12B QAT Q4_0 (language model, Google)', fr: 'Gemma 4 12B QAT Q4_0 (modèle de langage, Google)' },
    license: 'Apache 2.0',
    url: 'https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf/resolve/main/gemma-4-12b-it-qat-q4_0.gguf',
    sha256: '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b',
    into: 'dictee/models/llm',
    present: 'dictee/models/llm/gemma-4-12b-it-qat-q4_0.gguf',
    unpack: null,
  },
];

/** The options of the command line; an unknown one is refused rather than ignored. */
export function parseArgs(argv) {
  const known = { '--light': 'light', '--yes': 'yes', '--remove': 'remove', '--no-autostart': 'noAutostart', '--dry-run': 'dryRun' };
  const options = { light: false, yes: false, remove: false, noAutostart: false, dryRun: false };
  for (const arg of argv) {
    if (!(arg in known)) throw new Error(`unknown option ${arg}`);
    options[known[arg]] = true;
  }
  if (options.remove && options.light) throw new Error('--remove and --light do not go together');
  return options;
}

/** The mods this setup loads: all of them, or with --light only those that need nothing on the PC. */
export const modsFor = (options) => MODS.filter((mod) => !options.light || !mod.needsApp);

/** The downloads still to make, from the files already there (`exists(path)`). None with --light. */
export const downloadsToMake = (options, exists) => (options.light ? [] : DOWNLOADS.filter((download) => !exists(download.present)));

/** A folder name as Windows writes it, to compare two spellings of one folder. */
const same = (a, b) => a.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase() === b.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const join = (root, path) => `${root.replace(/[\\/]+$/, '')}\\${path.replace(/\//g, '\\')}`;
// A folder of one of these mods, from this clone or from another one (an older clone, a moved folder).
const isOurs = (dir) => MODS.some((mod) => dir.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase().endsWith(`\\${mod.path.replace(/\//g, '\\').toLowerCase()}`));

/**
 * The Claude settings once the setup has passed: `CLAUDE_CODE_PLUGIN_DIRS` keeps every folder of other
 * mods, in its order, drops those of these mods (this clone's or an older one's), then names this
 * clone's `mods`; with `remove`, names none of them. Every other setting is kept as it is.
 * Returns the new settings and whether anything changed.
 */
export function nextSettings(settings, root, mods, remove) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('the Claude settings are not a JSON object');
  const env = settings.env ?? {};
  if (typeof env !== 'object' || Array.isArray(env)) throw new Error('"env" in the Claude settings is not an object');
  const current = typeof env.CLAUDE_CODE_PLUGIN_DIRS === 'string' ? env.CLAUDE_CODE_PLUGIN_DIRS : ''
  const others = current.split(';').map((dir) => dir.trim()).filter((dir) => dir !== '' && !isOurs(dir));
  const ours = remove ? [] : mods.map((mod) => join(root, mod.path));
  const dirs = [...others, ...ours.filter((dir) => !others.some((other) => same(other, dir)))];
  const nextEnv = { ...env };
  if (dirs.length > 0) nextEnv.CLAUDE_CODE_PLUGIN_DIRS = dirs.join(';');
  else delete nextEnv.CLAUDE_CODE_PLUGIN_DIRS;
  const next = { ...settings };
  if (Object.keys(nextEnv).length > 0) next.env = nextEnv;
  else delete next.env;
  return { settings: next, changed: JSON.stringify(next) !== JSON.stringify(settings) };
}

/**
 * The steps of an install, in order, named after the keys of `TEXTS[language].steps`: what the setup announces
 * and the update mod follows. `missing` are the downloads to make; `restart` says the Dictée must be started
 * again at the end (the logon start, or it was running).
 */
export function stepsFor(options, missing, restart) {
  if (options.light) return ['mods'];
  return ['stop', 'deps', ...(missing.length > 0 ? ['download'] : []), 'build', 'mods', ...(restart ? ['start'] : [])];
}

/** A step as the setup prints it and mods/update reads it: "[3/5] Régie: …". */
export const stepLine = (n, total, label) => `[${n}/${total}] ${label}`;

/**
 * The processes of this clone to close before an install replaces their files, from the list of the system's
 * (`{ pid, path, commandLine }`): every one run from the Dictée's folder (the app and its engine), and the
 * regulator itself. Its guard is left: it releases what the regulator held, then ends.
 */
export function runningTools(root, processes) {
  const under = (path, folder) => (path ?? '').replace(/\//g, '\\').toLowerCase().startsWith(`${join(root, folder)}\\`.toLowerCase());
  const dictee = processes.filter((p) => under(p.path, 'dictee'));
  return {
    dictee: dictee.map((p) => p.pid),
    isDicteeRunning: dictee.some((p) => under(p.path, 'dictee/node_modules/electron/dist')),
    regie: processes.filter((p) => under(p.path, 'regie/regulator/bin') && /\.exe"?\s+run(\s|$)/i.test(p.commandLine ?? '')).map((p) => p.pid),
  };
}

/** The conversations the regulator follows, from its session files (`[name, text]`): asking again for one starts it. */
export function sessionsOf(files) {
  return files.flatMap(([name, text]) => {
    try {
      const { pid, score } = JSON.parse(text);
      const id = name.match(/^([A-Za-z0-9_-]{1,64})\.json$/)?.[1];
      return id && Number.isInteger(pid) && Number.isInteger(score) ? [{ id, pid, score }] : [];
    } catch {
      return [];
    }
  });
}

/** The file at the root of the clone that keeps how it was installed, read by mods/update; ignored by git. */
export const INSTALL_FILE = '.install.json';

/** Its content: how it was chosen, and the version of the last setup that went through (null before one). */
export const installText = (options, version) => `${JSON.stringify({ light: options.light, autostart: !options.noAutostart, version })}\n`;

/** Bytes as a person reads them. */
export function size(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '?';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** The language of the setup's texts: French when the system speaks it, else English. */
export const languageOf = (locale) => (/^fr\b/i.test(locale ?? '') ? 'fr' : 'en');

export const TEXTS = {
  en: {
    title: 'claude-tooling setup',
    windowsOnly: 'These tools run on Windows only.',
    nodeTooOld: (v) => `Node.js ${v} is too old: install Node.js 22 or later (https://nodejs.org).`,
    plan: 'This will:',
    planDeps: 'install the Dictée app\'s dependencies (npm)',
    planDownload: (label, license, bytes) => `download ${label} — ${license}, ${bytes}`,
    planBuild: 'build the Régie regulator (C# compiler of Windows)',
    planMods: (n, file) => `load ${n} mods in Claude (${file}, a copy of it kept)`,
    planAutostart: 'start the Dictée now and at each logon',
    planRemove: 'unload the mods from Claude and stop starting the Dictée at logon (files stay)',
    planRemoveMods: 'unload the mods from Claude (files stay)',
    licenses: 'Each download comes under its own license, shown above; check it before you use or share it.',
    ask: 'Go on? [Y/n] ',
    stopped: 'Nothing done.',
    steps: {
      stop: 'Closing the Dictée and the Régie',
      deps: 'Dictée: dependencies',
      download: 'Dictée: downloads',
      build: 'Régie: building the regulator',
      mods: 'Loading the mods in Claude',
      start: 'Starting the Dictée again',
    },
    downloading: (label) => `Downloading ${label}`,
    unpacking: (label) => `Unpacking ${label}`,
    badChecksum: (label, expected, actual) => `${label}: the file downloaded does not match its checksum (sha256 ${actual}, expected ${expected}). It was removed and nothing was installed. Run the setup again; if this comes back, the file was changed at its source.`,
    present: (label) => `${label}: already there`,
    settingsInvalid: (file, why) => `${file} cannot be read as JSON (${why}): nothing written. Fix it, then run the setup again.`,
    settingsSaved: (file, backup) => `Mods named in ${file} (previous file kept as ${backup}).`,
    settingsCleared: (file, backup) => `Mods taken out of ${file} (previous file kept as ${backup}).`,
    settingsSame: (file) => `${file} already names the mods.`,
    done: 'Done. Open a new conversation in the Code tab of Claude: the mods load there.',
    removed: 'Done. The mods load no more in new conversations.',
    dry: 'Dry run: nothing was changed.',
  },
  fr: {
    title: 'Installation de claude-tooling',
    windowsOnly: 'Ces outils ne tournent que sous Windows.',
    nodeTooOld: (v) => `Node.js ${v} est trop ancien : installe Node.js 22 ou plus récent (https://nodejs.org).`,
    plan: 'Voici ce qui va être fait :',
    planDeps: 'installer les dépendances de l\'application Dictée (npm)',
    planDownload: (label, license, bytes) => `télécharger ${label} — ${license}, ${bytes}`,
    planBuild: 'compiler le régulateur de la Régie (compilateur C# de Windows)',
    planMods: (n, file) => `charger ${n} mods dans Claude (${file}, dont une copie est gardée)`,
    planAutostart: 'lancer la Dictée maintenant et à chaque ouverture de session',
    planRemove: 'retirer les mods de Claude et ne plus lancer la Dictée à l\'ouverture de session (les fichiers restent)',
    planRemoveMods: 'retirer les mods de Claude (les fichiers restent)',
    licenses: 'Chaque téléchargement a sa propre licence, indiquée ci-dessus ; vérifie-la avant de l\'utiliser ou de le partager.',
    ask: 'Continuer ? [O/n] ',
    stopped: 'Rien n\'a été fait.',
    steps: {
      stop: 'Arrêt de la Dictée et de la Régie',
      deps: 'Dictée : dépendances',
      download: 'Dictée : téléchargements',
      build: 'Régie : compilation du régulateur',
      mods: 'Chargement des mods dans Claude',
      start: 'Relance de la Dictée',
    },
    downloading: (label) => `Téléchargement : ${label}`,
    unpacking: (label) => `Décompression : ${label}`,
    badChecksum: (label, expected, actual) => `${label} : le fichier téléchargé ne correspond pas à sa somme de contrôle (sha256 ${actual}, attendu ${expected}). Il a été retiré et rien n'a été installé. Relance l'installation ; si cela revient, le fichier a changé à sa source.`,
    present: (label) => `${label} : déjà là`,
    settingsInvalid: (file, why) => `${file} n'est pas un JSON lisible (${why}) : rien n'a été écrit. Corrige-le, puis relance l'installation.`,
    settingsSaved: (file, backup) => `Mods nommés dans ${file} (ancien fichier gardé en ${backup}).`,
    settingsCleared: (file, backup) => `Mods retirés de ${file} (ancien fichier gardé en ${backup}).`,
    settingsSame: (file) => `${file} nomme déjà les mods.`,
    done: 'C\'est fait. Ouvre une nouvelle conversation dans l\'onglet Code de Claude : les mods s\'y chargent.',
    removed: 'C\'est fait. Les mods ne se chargent plus dans les nouvelles conversations.',
    dry: 'Essai à blanc : rien n\'a été changé.',
  },
};

/** Whether an answer to the confirmation means yes (an empty answer does). */
export const isYes = (answer) => /^\s*(|y|yes|o|oui)\s*$/i.test(answer);
