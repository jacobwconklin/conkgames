import runtime from './runtime.py';
import activityRuntime from './activity-runtime.py';

const replies = new Map();
let callNumber = 0;
self.activity_bridge = (id, payload) => new Promise(resolve => {
  const call = ++callNumber;
  replies.set(call, resolve);
  self.postMessage({ type: 'api', id, call, payload: JSON.parse(payload) });
});

let python;
async function initialize() {
  const { loadPyodide } = await import('./runtime/pyodide.mjs');
  python = await loadPyodide({ indexURL: new URL('./runtime/', import.meta.url).href });
  python.runPython(runtime);
  python.runPython(activityRuntime);
  self.postMessage({ type: 'ready' });
}
const ready = initialize().catch(error => self.postMessage({ type: 'fatal', message: String(error) }));
self.onmessage = async ({ data }) => {
  if (data.type === 'reply') {
    replies.get(data.call)?.(JSON.stringify(data.response));
    replies.delete(data.call);
    return;
  }
  await ready;
  if (!python) return;
  try {
    if (data.type === 'activity') {
      const input = JSON.stringify(JSON.stringify({ ...data.request, id: data.id }));
      const result = JSON.parse(await python.runPythonAsync(`await execute_activity(${input})`));
      self.postMessage({ type: 'result', id: data.id, result });
      return;
    }
    python.globals.set('_request_json', JSON.stringify(data.request));
    const result = JSON.parse(python.runPython('execute_request(_request_json)'));
    self.postMessage({ type: 'result', id: data.id, result });
  } catch (error) {
    self.postMessage({ type: 'failure', id: data.id, message: String(error) });
  }
};
