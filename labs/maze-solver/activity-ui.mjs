import { minimalSetup } from 'codemirror';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { indentationBoxes } from './indentation.mjs';
import { Compartment } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { indentOnInput, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { python } from '@codemirror/lang-python';

export const $ = id => document.getElementById(id);
export function notebook(id, starter, label) {
  const key = `conkgames-${id}-v1`, editable = new Compartment();
  let code = starter;
  try { code = localStorage.getItem(key) ?? starter; } catch { /* Optional storage. */ }
  const editor = new EditorView({ parent: $(id), doc: code, extensions: [minimalSetup, lineNumbers(), indentationBoxes, python(), indentOnInput(), keymap.of([indentWithTab]), editable.of(EditorView.editable.of(true)),
    EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
    EditorView.theme({ '&': { color: '#e2edf4', backgroundColor: '#0c1923' }, '.cm-gutters': { color: '#8ba5b7', backgroundColor: '#0c1923', border: 'none' }, '.cm-cursor': { borderLeftColor: '#b5f36c' } }, { dark: true }),
    syntaxHighlighting(HighlightStyle.define([{ tag: tags.keyword, color: '#d4b5ff' }, { tag: tags.comment, color: '#8ba5b7' }, { tag: tags.function(tags.variableName), color: '#9fe2ef' }, { tag: tags.string, color: '#b5f36c' }, { tag: tags.bool, color: '#ffcc8d' }, { tag: tags.number, color: '#ffcc8d' }])),
    EditorView.updateListener.of(update => {
      if (!update.docChanged) return;
      try { localStorage.setItem(key, update.state.doc.toString()); }
      catch { /* Optional storage. */ }
    }),
  ] });
  return {
    code: () => editor.state.doc.toString(),
    lock: value => editor.dispatch({ effects: editable.reconfigure(EditorView.editable.of(!value)) }),
  };
}
export function logger(id) {
  return (message, kind = '') => {
    const row = document.createElement('p'); row.className = `log-entry log-${kind}`; row.textContent = message;
    $(id).append(row); while ($(id).children.length > 60) $(id).firstChild.remove(); $(id).scrollTop = $(id).scrollHeight;
  };
}
export function delayControl(id) {
  const update = () => { $(id + '-value').textContent = Number($(id).value).toFixed(2) + 's'; };
  $(id).oninput = update; update();
  return () => Math.max(.01, Number($(id).value) || .01) * 1000;
}

// Each actor owns its worker: stopping one robot cannot interrupt the other.
// Runtimes load on first Run and are reused until Stop, timeout, or reset.
export class ActivityRunner {
  constructor(status) { this.status = status; this.sequence = 0; }
  async boot() {
    if (this.loading) return this.loading;
    this.status('Loading Python…');
    this.worker = new Worker(new URL('./maze-solver/worker.mjs', location.href), { type: 'module' });
    const worker = this.worker;
    this.loading = new Promise((resolve, reject) => {
      this.rejectLoad = reject;
      this.loadTimer = setTimeout(() => this.cancel('Python took too long to load. Run again to retry.'), 90000);
      worker.onerror = event => this.cancel(event.message || 'Python could not load. Run again to retry.');
      worker.onmessage = ({ data }) => {
        if (worker !== this.worker) return;
        if (data.type === 'ready') { clearTimeout(this.loadTimer); this.rejectLoad = null; this.status('Python ready'); resolve(); return; }
        if (data.type === 'fatal') { this.cancel(data.message); return; }
        if (data.id !== this.active?.id) return;
        clearTimeout(this.watchdog);
        if (data.type === 'api') {
          const active = this.active;
          Promise.resolve().then(() => active.api(data.payload)).then(response => {
            if (this.active !== active || worker !== this.worker) return;
            const reply = () => {
              if (this.active !== active) return;
              this.arm(); worker.postMessage({ type: 'reply', call: data.call, response });
            };
            if (response.delay) this.pause = setTimeout(reply, response.delay); else reply();
          }).catch(error => {
            if (this.active !== active) return;
            this.arm(); worker.postMessage({ type: 'reply', call: data.call, response: { error: error.message } });
          });
        } else {
          const active = this.active; this.active = null;
          if (data.type === 'failure') active.reject(new Error(data.message));
          else active.resolve(data.result);
        }
      };
    });
    return this.loading;
  }
  arm() { clearTimeout(this.watchdog); this.watchdog = setTimeout(() => this.cancel('Execution timed out. Check your loop and Run again.'), 5000); }
  async run(request, api) {
    await this.boot();
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      this.active = { id, api, resolve, reject }; this.arm();
      this.worker.postMessage({ type: 'activity', id, request });
    });
  }
  cancel(message = 'Stopped.') {
    clearTimeout(this.watchdog); clearTimeout(this.loadTimer); clearTimeout(this.pause);
    this.worker?.terminate(); this.worker = null; this.loading = null;
    this.rejectLoad?.(new Error(message)); this.rejectLoad = null;
    this.active?.reject(new Error(message)); this.active = null;
  }
}

export function errorText(error) {
  return `${error.file || 'Python'}${error.line ? `, line ${error.line}` : ''}: ${error.message}`;
}
export function grid(canvas, width, height) {
  const ctx = canvas.getContext('2d'), size = Math.min((720 - 50) / width, (560 - 50) / height);
  const ox = (720 - width * size) / 2, oy = (560 - height * size) / 2;
  ctx.clearRect(0, 0, 720, 560); ctx.fillStyle = '#10212e'; ctx.fillRect(ox, oy, width * size, height * size);
  ctx.strokeStyle = '#253d4c'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x++) { ctx.moveTo(ox + x * size, oy); ctx.lineTo(ox + x * size, oy + height * size); }
  for (let y = 0; y <= height; y++) { ctx.moveTo(ox, oy + y * size); ctx.lineTo(ox + width * size, oy + y * size); }
  ctx.stroke(); return { ctx, size, center: p => [ox + (p.x + .5) * size, oy + (p.y + .5) * size] };
}
