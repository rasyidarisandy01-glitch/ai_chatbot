/// <reference lib="webworker" />

interface PyodideInstance {
  setStdout: (options: { batched: (msg: string) => void }) => void;
  setStderr: (options: { batched: (msg: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

declare function importScripts(...urls: string[]): void;
declare function loadPyodide(options: { indexURL: string }): Promise<PyodideInstance>;

const PYODIDE_BASE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

let pyodideInstance: PyodideInstance | null = null;
let pyodidePromise: Promise<PyodideInstance> | null = null;

async function ensurePyodide(runId: string): Promise<PyodideInstance> {
  if (pyodideInstance) return pyodideInstance;
  self.postMessage({
    id: runId,
    type: 'status',
    message: 'Loading Python runtime (first time only)...',
  });
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      importScripts(`${PYODIDE_BASE_URL}pyodide.js`);
      const instance = await loadPyodide({ indexURL: PYODIDE_BASE_URL });
      pyodideInstance = instance;
      return instance;
    })().catch((err) => {
      pyodidePromise = null;
      pyodideInstance = null;
      throw err;
    });
  }
  return pyodidePromise;
}

self.addEventListener('message', async (event: MessageEvent<{ id: string; code: string }>) => {
  const { id, code } = event.data;
  try {
    const pyodide = await ensurePyodide(id);

    pyodide.setStdout({
      batched: (msg: string) => {
        self.postMessage({ id, type: 'stdout', text: msg });
      },
    });
    pyodide.setStderr({
      batched: (msg: string) => {
        self.postMessage({ id, type: 'stderr', text: msg });
      },
    });

    self.postMessage({ id, type: 'exec_start', message: 'Running Python...' });
    const result = await pyodide.runPythonAsync(code);
    try {
      await pyodide.runPythonAsync('import sys; sys.stdout.flush(); sys.stderr.flush()');
    } catch {
      // Ignore flush errors
    }
    if (result !== undefined && result !== null) {
      self.postMessage({ id, type: 'result', text: String(result) });
    }
    self.postMessage({ id, type: 'done' });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error ?? 'Python execution failed.');
    self.postMessage({ id, type: 'error', text: message });
    self.postMessage({ id, type: 'done' });
  }
});
