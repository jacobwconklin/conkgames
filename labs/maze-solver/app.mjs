import { minimalSetup } from 'codemirror';
import { EditorView, keymap, lineNumbers, Decoration } from '@codemirror/view';
import { indentationBoxes } from './indentation.mjs';
import { StateEffect, StateField, Compartment } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { indentOnInput, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { python } from '@codemirror/lang-python';
import { generateMaze, trainingCorridor } from './maze.mjs';
import './activities.mjs';
import './frogger-ui.mjs';

const $ = id => document.getElementById(id);
const storageKey = 'conkgames-maze-solver-v1';
const starter = '# Your functions live here.\n# Start by typing commands in the box below.\n# Open the lessons for your first helper.\n\n';
let stored = null;
try { stored = JSON.parse(localStorage.getItem(storageKey)); } catch { /* Storage is optional. */ }
const highlightLine = StateEffect.define();
const editability = new Compartment();
const highlights = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes);
    for (const effect of transaction.effects) if (effect.is(highlightLine)) {
      const line = effect.value;
      value = line && line <= transaction.state.doc.lines ? Decoration.set([Decoration.line({ class: 'line-highlight' }).range(transaction.state.doc.line(line).from)]) : Decoration.none;
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field),
});
const editor = new EditorView({
  parent: $('editor'),
  doc: typeof stored?.code === 'string' ? stored.code : starter,
  extensions: [minimalSetup, lineNumbers(), indentationBoxes, python(), indentOnInput(), keymap.of([indentWithTab]), highlights, editability.of(EditorView.editable.of(true)),
    EditorView.contentAttributes.of({ 'aria-label': 'Python function notebook', spellcheck: 'false' }),
    EditorView.theme({ '&': { color: '#e2edf4', backgroundColor: '#0c1923' }, '.cm-gutters': { color: '#637d90', backgroundColor: '#0c1923', border: 'none', paddingRight: '8px' }, '.cm-cursor': { borderLeftColor: '#b5f36c' }, '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#36556b !important' } }, { dark: true }),
    syntaxHighlighting(HighlightStyle.define([{ tag: tags.keyword, color: '#d4b5ff' }, { tag: tags.comment, color: '#8ba5b7' }, { tag: tags.function(tags.variableName), color: '#9fe2ef' }, { tag: tags.string, color: '#b5f36c' }, { tag: tags.bool, color: '#ffcc8d' }, { tag: tags.number, color: '#ffcc8d' }])),
    EditorView.updateListener.of(update => { if (update.docChanged) save(); }),
  ],
});
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ code: editor.state.doc.toString() })); }
  catch { /* Storage is optional. */ }
}
function markLine(line) { editor.dispatch({ effects: highlightLine.of(line) }); }
function log(text, kind = '') {
  const entry = document.createElement('p'); entry.className = 'log-entry' + (kind ? ' log-' + kind : ''); entry.textContent = text;
  $('console').append(entry);
  while ($('console').children.length > 80) $('console').firstChild.remove();
  $('console').scrollTop = $('console').scrollHeight;
}

let maze = trainingCorridor(), state = { ...maze.start }, moves = 0;
let trail = [{ ...state }], worker, ready = false, busy = false, job = 0, timer, loadTimer, animationTimer;
let pending = null;
const ctx = $('maze').getContext('2d');

function draw() {
  const width = 720, height = 560;
  ctx.clearRect(0, 0, width, height);
  const size = Math.min(72, (width - 90) / maze.width, (height - 90) / maze.height);
  const ox = (width - size * maze.width) / 2, oy = (height - size * maze.height) / 2;
  const center = p => [ox + (p.x + .5) * size, oy + (p.y + .5) * size];
  ctx.fillStyle = '#142532'; ctx.fillRect(ox, oy, size * maze.width, size * maze.height);
  ctx.fillStyle = '#253c48'; ctx.fillRect(ox + 4, oy + 4, size - 8, size - 8);
  const [gx, gy] = center(maze.goal);
  ctx.fillStyle = '#b5f36c22'; ctx.fillRect(gx - size / 2 + 4, gy - size / 2 + 4, size - 8, size - 8);
  ctx.strokeStyle = '#b5f36c'; ctx.lineWidth = 2; ctx.strokeRect(gx - size * .21, gy - size * .21, size * .42, size * .42);
  ctx.fillStyle = '#b5f36c'; ctx.font = `bold ${Math.max(12, size * .25)}px Consolas`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('G', gx, gy);
  ctx.beginPath(); trail.forEach((p, i) => { const [x, y] = center(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.lineWidth = Math.max(3, size * .08); ctx.strokeStyle = '#73d9ed38'; ctx.stroke();
  ctx.strokeStyle = '#6a8799'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
  for (let y = 0; y < maze.height; y++) for (let x = 0; x < maze.width; x++) {
    const walls = maze.cells[y * maze.width + x], left = ox + x * size, top = oy + y * size;
    if (walls & 1) { ctx.moveTo(left, top); ctx.lineTo(left + size, top); }
    if (walls & 8) { ctx.moveTo(left, top); ctx.lineTo(left, top + size); }
    if (x === maze.width - 1 && walls & 2) { ctx.moveTo(left + size, top); ctx.lineTo(left + size, top + size); }
    if (y === maze.height - 1 && walls & 4) { ctx.moveTo(left, top + size); ctx.lineTo(left + size, top + size); }
  }
  ctx.stroke();
  const [px, py] = center(state), r = size * .27;
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.direction * Math.PI / 2);
  ctx.shadowColor = '#73d9ed66'; ctx.shadowBlur = 14; ctx.fillStyle = '#73d9ed';
  ctx.beginPath(); ctx.roundRect(-r, -r, r * 2, r * 2, r * .25); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#12303e'; ctx.fillRect(-r * .62, -r * .48, r * 1.24, r * .65);
  ctx.fillStyle = '#e8ffff'; ctx.fillRect(-r * .43, -r * .33, r * .2, r * .22); ctx.fillRect(r * .23, -r * .33, r * .2, r * .22);
  ctx.strokeStyle = '#b5f36c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r * 1.35); ctx.stroke(); ctx.restore();
  const facing = ['north', 'east', 'south', 'west'][state.direction];
  $('position').textContent = `Facing ${facing}`; $('steps').textContent = `${moves} move${moves === 1 ? '' : 's'}`;
  $('maze').setAttribute('aria-label', `${maze.width} by ${maze.height} maze. Robot at column ${state.x + 1}, row ${state.y + 1}, facing ${facing}. Goal at column ${maze.goal.x + 1}, row ${maze.goal.y + 1}.`);
}
function controls() {
  editor.dispatch({ effects: editability.reconfigure(EditorView.editable.of(!busy)) });
  $('run').disabled = !ready || busy; $('run').textContent = busy ? 'Running…' : ready ? 'Run' : 'Loading…';
  $('stop').disabled = !busy; $('command').disabled = busy;
  $('new-maze').disabled = busy; $('challenge').disabled = busy;
}
function boot() {
  worker?.terminate(); clearTimeout(loadTimer); ready = false; controls(); $('retry').hidden = true;
  $('runtime-status').textContent = 'Loading Python…';
  const instance = new Worker(new URL('./maze-solver/worker.mjs', location.href), { type: 'module' }); worker = instance;
  const failed = message => {
    if (worker !== instance) return;
    clearTimeout(loadTimer); clearTimeout(timer); instance.terminate(); ready = false; busy = false; controls();
    $('runtime-status').textContent = 'Python could not start. Try reloading it.'; $('retry').hidden = false;
    log(message, 'error');
  };
  loadTimer = setTimeout(() => failed('Python took too long to load. Check your connection, then select Retry.'), 90000);
  instance.onerror = event => failed(event.message || 'Worker could not load. Serve this page over HTTP or HTTPS with its runtime folder.');
  instance.onmessage = ({ data }) => {
    if (worker !== instance) return;
    if (data.type === 'ready') { clearTimeout(loadTimer); ready = true; $('runtime-status').textContent = ''; controls(); return; }
    if (data.type === 'fatal') { failed(data.message); return; }
    if (data.id !== job || !busy) return;
    clearTimeout(timer);
    if (data.type === 'failure') { busy = false; controls(); log(data.message, 'error'); return; }
    if (data.type === 'result') play(data.result, data.id);
  };
}
function stop(message = 'Stopped. Your robot stays at the last displayed step.') {
  const wasExecuting = busy && !pending;
  job++; clearTimeout(timer); clearTimeout(animationTimer); pending = null; busy = false; markLine(null);
  if (wasExecuting) boot();
  controls(); $('maze-status').textContent = message;
}
function play(result, id) {
  const limited = result.error?.kind === 'limit';
  const errorText = result.error && `${result.error.file || 'Python'}${result.error.line ? `, line ${result.error.line}` : ''}: ${result.error.message}`;
  // Report the problem before playback, but show enough actions to debug it.
  // Turns and blocked moves count too, so every preview has a fixed bound.
  if (limited) {
    result.events = result.events.slice(0, 500);
    result.solved = false;
    log(`Possible infinite loop detected. ${errorText}`, 'error');
    if (result.events.length) log(`Previewing the first ${result.events.length} actions. Use Stop to end the preview early.`);
  }
  pending = result; let index = 0;
  function advance() {
    if (id !== job) return;
    const delay = Math.max(0.01, Number($('speed').value) || 0.01) * 1000, batch = 1;
    for (let count = 0; count < batch && index < result.events.length; count++) {
      const event = result.events[index++]; state = { x: event.x, y: event.y, direction: event.direction };
      if (event.action === 'move_forward' && !event.blocked) { moves++; trail.push({ ...state }); }
      markLine(event.file === 'functions.py' ? event.line : null);
      $('maze-status').textContent = limited
        ? `Possible infinite loop · preview ${index}/${result.events.length}. Fix the loop before running again.`
        : event.blocked ? 'A wall is in the way. Try checking is_clear("ahead") before moving.' : `${event.action}() · step ${index} of ${result.events.length}`;
    }
    draw();
    if (index < result.events.length) { animationTimer = setTimeout(advance, delay); return; }
    pending = null; busy = false; controls();
    if (result.output) log(result.output.trimEnd());
    if (result.error) {
      const { file, line } = result.error;
      if (!limited) log(errorText, 'error');
      if (file === 'functions.py') markLine(line);
      $('maze-status').textContent = limited
        ? `Possible infinite loop · stopped after ${result.events.length} preview actions. Fix the loop and try again.`
        : 'Check the activity log, adjust your code, and try again.';
    } else if (result.solved) {
      $('win').hidden = false; log('Goal reached! Try your functions on a new maze.', 'success'); $('maze-status').textContent = 'Goal reached. Reset to retry, or choose another challenge.';
    } else if (!result.events.length) {
      $('maze-status').textContent = 'Command complete. Sensor answers appear in the activity log.';
    } else {
      log(`${result.events.length} action${result.events.length === 1 ? '' : 's'} completed.`);
    }
    $('command').focus();
  }
  advance();
}
function run() {
  if (!ready || busy) return;
  const command = $('command').value.trim();
  if (!command) { $('command').focus(); return; }
  if (state.x === maze.goal.x && state.y === maze.goal.y) { log('You reached the goal. Reset position or choose a new maze to continue.'); return; }
  save(); busy = true; pending = null; job++; controls(); markLine(null); $('win').hidden = true;
  log('> ' + command, 'command'); $('maze-status').textContent = 'Thinking through your commands…';
  timer = setTimeout(() => { stop('Program stopped after taking too long. Check your loop condition.'); log('Execution timed out. Your code is saved; Python is restarting.', 'error'); }, 5000);
  worker.postMessage({ id: job, request: { maze, state, definitions: editor.state.doc.toString(), command } });
}
function reset() {
  stop(''); state = { ...maze.start }; moves = 0; trail = [{ ...state }]; $('win').hidden = true; draw();
}
function newMaze() {
  const value = $('challenge').value;
  maze = value === 'corridor' ? trainingCorridor() : generateMaze(Number(value), Number(value), crypto.getRandomValues(new Uint32Array(1))[0]);
  reset(); $('maze-tag').textContent = value === 'corridor' ? 'Practice corridor' : `${value} × ${value} · no loops`;
  $('maze-status').textContent = '';
}
$('run').onclick = run;
$('command').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); run(); } });
$('stop').onclick = () => { stop(); log('Stopped by you.'); };
$('reset').onclick = reset; $('new-maze').onclick = newMaze; $('challenge').onchange = newMaze;
$('clear-log').onclick = () => { $('console').replaceChildren(); };
$('retry').onclick = boot;
const updateSpeed = () => { $('speed-value').textContent = Number($('speed').value).toFixed(2) + 's'; };
$('speed').addEventListener('input', updateSpeed); updateSpeed();

draw(); boot();

for (const button of document.querySelectorAll('.copy-example')) {
  const example = button.previousElementSibling;
  button.setAttribute('aria-label', 'Copy ' + button.closest('details').querySelector('summary').textContent);
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(example.textContent);
      button.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(example);
      const selection = window.getSelection();
      selection.removeAllRanges(); selection.addRange(range);
      button.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 2000);
  };
}
