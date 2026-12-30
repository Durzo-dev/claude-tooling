// What the monthly dependency check reads on the network: npm, GitHub and Hugging Face, without a token and
// without any personal data, under its own User-Agent. A source that does not answer is noted, and the
// others are still read. The decisions on what is read are in candidates.mjs.
import {
  electronCandidates, languageCandidates, languageRepositories, llamaCandidates, sherpaCandidates, speechCandidates,
} from './candidates.mjs';

export const USER_AGENT = 'claude-tooling-deps';

/**
 * The addresses read. npm's `dist-tags` alone (a few hundred bytes, against megabytes for the whole document
 * of Electron). llama.cpp: the newest releases, as its builds are prereleases and "latest" is not one of them;
 * ten, never the whole list (60 requests an hour without a token).
 */
export const SOURCES = {
  electron: 'https://registry.npmjs.org/-/package/electron/dist-tags',
  sherpa: 'https://registry.npmjs.org/-/package/sherpa-onnx-node/dist-tags',
  llama: 'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10',
  speech: 'https://api.github.com/repos/k2-fsa/sherpa-onnx/releases/tags/asr-models',
  language: 'https://huggingface.co/api/models?author=google&search=gemma&sort=createdAt&direction=-1',
  tree: (repo) => `https://huggingface.co/api/models/${repo}/tree/main`,
};

/** Reads a JSON document; an answer that is not 2xx is an error with its status. */
export async function fetchJson(url, fetch = globalThis.fetch) {
  const accept = url.startsWith('https://api.github.com/') ? 'application/vnd.github+json' : 'application/json';
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/**
 * The candidates of today against what is installed (`current`, from candidates.installed), the ones set
 * apart with their reason, and the sources that could not be read. `read(url)` gives a JSON document.
 */
export async function readCandidates(current, read) {
  const candidates = [];
  const excluded = [];
  const errors = [];
  const source = async (name, work) => {
    try {
      await work();
    } catch (error) {
      errors.push({ source: name, error: error.message });
    }
  };
  await source('electron', async () => candidates.push(...electronCandidates(current.electron, await read(SOURCES.electron))));
  await source('sherpa-onnx-node', async () => candidates.push(...sherpaCandidates(current.sherpa, await read(SOURCES.sherpa))));
  await source('llama', async () => candidates.push(...llamaCandidates(current.llama, await read(SOURCES.llama))));
  await source('speech', async () => {
    const found = speechCandidates(current.speech, await read(SOURCES.speech));
    candidates.push(...found.candidates);
    excluded.push(...found.excluded);
  });
  await source('language', async () => {
    const trees = {};
    for (const repo of languageRepositories(current.language, await read(SOURCES.language))) trees[repo] = await read(SOURCES.tree(repo));
    const found = languageCandidates(current.language, trees);
    candidates.push(...found.candidates);
    excluded.push(...found.excluded);
  });
  return { candidates, excluded, errors };
}
