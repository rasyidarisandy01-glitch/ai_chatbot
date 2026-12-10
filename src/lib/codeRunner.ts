export type RunnableLanguage = 'js' | 'python';

export interface CodeOutputLine {
  id: string;
  kind: 'stdout' | 'stderr' | 'result' | 'error' | 'info';
  text: string;
}

export interface CodeRunCallbacks {
  onLine: (line: CodeOutputLine) => void;
  onStatus: (status: string | null) => void;
  onFinish: () => void;
}

export interface CodeRunHandle {
  stop: () => void;
}

const EXECUTION_TIMEOUT_MS = 10_000;
const PYODIDE_BASE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

let sharedPythonWorker: Worker | null = null;
let sharedPythonBlobUrl: string | null = null;

export function isRunnableLanguage(language: string | undefined): RunnableLanguage | null {
  const normalized = (language ?? '').trim().toLowerCase();
  if (normalized === 'js' || normalized === 'javascript') return 'js';
  if (normalized === 'py' || normalized === 'python') return 'python';
  return null;
}

function makeLine(kind: CodeOutputLine['kind'], text: string): CodeOutputLine {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind,
    text,
  };
}

function createJsWorkerBlobUrl(): string {
  const workerSource = `
    function formatArg(val) {
      if (typeof val === 'string') return val;
      if (val instanceof Error) return val.stack || val.message;
      try {
        return JSON.stringify(val, null, 2);
      } catch {
        return String(val);
      }
    }

    const consoleProxy = {
      log: (...args) => self.postMessage({ type: 'stdout', text: args.map(formatArg).join(' ') }),
      info: (...args) => self.postMessage({ type: 'stdout', text: args.map(formatArg).join(' ') }),
      warn: (...args) => self.postMessage({ type: 'stderr', text: args.map(formatArg).join(' ') }),
      error: (...args) => self.postMessage({ type: 'stderr', text: args.map(formatArg).join(' ') }),
    };

    self.addEventListener('message', async (event) => {
      const code = event.data && event.data.code ? String(event.data.code) : '';
      try {
        const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
        const fn = new AsyncFunction('console', code);
        const result = await fn(consoleProxy);
        if (result !== undefined) {
          self.postMessage({ type: 'result', text: formatArg(result) });
        }
      } catch (err) {
        self.postMessage({
          type: 'error',
          text: err instanceof Error ? (err.stack || err.message) : String(err),
        });
      } finally {
        self.postMessage({ type: 'done' });
      }
    });
  `;
  const blob = new Blob([workerSource], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}

function createPythonWorkerBlobUrl(): string {
  const workerSource = `
    const PYODIDE_BASE_URL = ${JSON.stringify(PYODIDE_BASE_URL)};
    let pyodideInstance = null;
    let pyodideInitPromise = null;

    async function ensurePyodide(runId) {
      if (pyodideInstance) return pyodideInstance;
      if (!pyodideInitPromise) {
        self.postMessage({
          id: runId,
          type: 'status',
          message: 'Loading Python runtime (first time only)...',
        });
        pyodideInitPromise = (async () => {
          importScripts(PYODIDE_BASE_URL + 'pyodide.js');
          const instance = await loadPyodide({ indexURL: PYODIDE_BASE_URL });
          pyodideInstance = instance;
          return instance;
        })().catch((err) => {
          pyodideInitPromise = null;
          pyodideInstance = null;
          throw err;
        });
      } else {
        self.postMessage({
          id: runId,
          type: 'status',
          message: 'Loading Python runtime (first time only)...',
        });
      }
      return pyodideInitPromise;
    }

    self.addEventListener('message', async (event) => {
      const data = event.data || {};
      const id = data.id;
      const code = typeof data.code === 'string' ? data.code : '';
      try {
        const pyodide = await ensurePyodide(id);

        pyodide.setStdout({
          batched: (msg) => {
            self.postMessage({ id, type: 'stdout', text: msg });
          },
        });
        pyodide.setStderr({
          batched: (msg) => {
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
      } catch (err) {
        const text =
          err instanceof Error ? (err.stack || err.message) : String(err || 'Python execution failed.');
        self.postMessage({ id, type: 'error', text });
        self.postMessage({ id, type: 'done' });
      }
    });
  `;
  const blob = new Blob([workerSource], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}

function getSharedPythonWorker(): Worker {
  if (!sharedPythonWorker) {
    if (sharedPythonBlobUrl) {
      URL.revokeObjectURL(sharedPythonBlobUrl);
    }
    sharedPythonBlobUrl = createPythonWorkerBlobUrl();
    // Classic worker (no type: 'module') so importScripts works reliably
    sharedPythonWorker = new Worker(sharedPythonBlobUrl);
  }
  return sharedPythonWorker;
}

export function runCodeInWorker(
  language: RunnableLanguage,
  code: string,
  callbacks: CodeRunCallbacks
): CodeRunHandle {
  let finished = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let jsWorker: Worker | null = null;
  let jsBlobUrl: string | null = null;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  function startExecutionTimeout() {
    if (timeoutId !== null || finished) return;
    timeoutId = setTimeout(() => {
      if (finished) return;
      callbacks.onLine(
        makeLine('error', 'Execution timed out after 10 seconds and was terminated.')
      );
      finish(language === 'python');
    }, EXECUTION_TIMEOUT_MS);
  }

  function cleanup(terminateSharedPython: boolean) {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (jsWorker) {
      jsWorker.terminate();
      jsWorker = null;
    }
    if (jsBlobUrl) {
      URL.revokeObjectURL(jsBlobUrl);
      jsBlobUrl = null;
    }
    if (terminateSharedPython) {
      if (sharedPythonWorker) {
        sharedPythonWorker.terminate();
        sharedPythonWorker = null;
      }
      if (sharedPythonBlobUrl) {
        URL.revokeObjectURL(sharedPythonBlobUrl);
        sharedPythonBlobUrl = null;
      }
    }
  }

  function finish(terminateSharedPython = false) {
    if (finished) return;
    finished = true;
    cleanup(terminateSharedPython);
    callbacks.onStatus(null);
    callbacks.onFinish();
  }

  if (language === 'js') {
    callbacks.onStatus('Running JavaScript...');
    startExecutionTimeout();
    jsBlobUrl = createJsWorkerBlobUrl();
    jsWorker = new Worker(jsBlobUrl);
    jsWorker.onmessage = (event: MessageEvent<{ type: string; text?: string }>) => {
      if (finished) return;
      const { type, text = '' } = event.data;
      if (type === 'stdout' || type === 'stderr' || type === 'result' || type === 'error') {
        callbacks.onLine(makeLine(type, text));
      } else if (type === 'done') {
        finish(false);
      }
    };
    jsWorker.onerror = (event) => {
      if (finished) return;
      callbacks.onLine(makeLine('error', event.message || 'JavaScript Worker error.'));
      finish(false);
    };
    jsWorker.postMessage({ code });
  } else {
    callbacks.onStatus('Loading Python runtime (first time only)...');
    const worker = getSharedPythonWorker();
    const handleMessage = (
      event: MessageEvent<{ id?: string; type: string; text?: string; message?: string }>
    ) => {
      if (finished || event.data.id !== runId) return;
      const { type, text = '', message = '' } = event.data;
      if (type === 'status') {
        callbacks.onStatus(message || text || 'Loading Python runtime (first time only)...');
      } else if (type === 'exec_start') {
        callbacks.onStatus(message || 'Running Python...');
        startExecutionTimeout();
      } else if (
        type === 'stdout' ||
        type === 'stderr' ||
        type === 'result' ||
        type === 'error'
      ) {
        callbacks.onLine(makeLine(type, text));
      } else if (type === 'done') {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        finish(false);
      }
    };
    const handleError = (event: ErrorEvent) => {
      if (finished) return;
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      callbacks.onLine(
        makeLine('error', event.message || 'Failed to initialize Python Worker.')
      );
      finish(true);
    };
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);
    worker.postMessage({ id: runId, code });
  }

  return {
    stop: () => {
      if (finished) return;
      callbacks.onLine(makeLine('info', 'Execution stopped by user.'));
      finish(language === 'python');
    },
  };
}
