// Local language model (llama.cpp server). The only module that knows llama.cpp.

import { spawn } from 'node:child_process';

const READY_TIMEOUT_MS = 120_000;

export function createLanguageModel({ serverPath, modelPath, port, gpuLayers, contextSize, onLog = () => {} }) {
  const baseUrl = `http://127.0.0.1:${port}`;
  let child = null;
  let ready = null;

  async function waitUntilReady() {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!child || child.exitCode !== null) throw new Error('The language model server stopped while starting');
      try {
        const response = await fetch(`${baseUrl}/health`);
        if (response.ok) return;
      } catch {
        // Not listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw new Error('The language model server did not start in time');
  }

  /** Starts the server once; later calls return the same promise. */
  function start() {
    if (ready) return ready;
    child = spawn(serverPath, [
      '--model', modelPath,
      '--host', '127.0.0.1',
      '--port', String(port),
      '--n-gpu-layers', String(gpuLayers),
      '--ctx-size', String(contextSize),
      '--parallel', '1',
      '--reasoning-budget', '0',
      '--no-webui',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (data) => onLog(String(data)));
    child.stderr.on('data', (data) => onLog(String(data)));
    child.on('exit', () => { ready = null; });
    ready = waitUntilReady();
    return ready;
  }

  function stop() {
    if (child && child.exitCode === null) child.kill();
    child = null;
    ready = null;
  }

  /** Sends chat messages and returns the answer text. */
  async function complete(messages, { maxTokens = 2048 } = {}) {
    await start();
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages, temperature: 0.2, top_p: 0.9, max_tokens: maxTokens, cache_prompt: true }),
    });
    if (!response.ok) throw new Error(`Language model error ${response.status}: ${await response.text()}`);
    const body = await response.json();
    return (body.choices?.[0]?.message?.content ?? '').trim();
  }

  return { start, stop, complete };
}
