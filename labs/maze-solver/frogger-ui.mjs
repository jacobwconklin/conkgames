import { $, notebook, logger, delayControl, ActivityRunner, errorText, grid } from './activity-ui.mjs';
import { createFrogger, frogCommand, laneRows } from './frogger.mjs';

const book = notebook('frog-editor', `def cross():
    move_right()

# Build your own is_safe(direction) helper.
# Combine the sensors with and, or, and not.
# Check before each move; wait() advances one step.
# Keep crossing until at_goal().
`, 'Frogger function notebook');
const log = logger('frog-console'), delay = delayControl('frog-speed');
let world = createFrogger(), busy = false, generation = 0;
const runner = new ActivityRunner(text => { $('frog-status').textContent = text; });

function draw() {
  const { ctx, size, center } = grid($('frog-canvas'), world.width, world.height);
  world.lanes.forEach((lane, x) => {
    const [cx, top] = center({ x, y: 0 });
    ctx.fillStyle = lane.type === 'water' ? '#153f58' : lane.type === 'road' ? '#26313c' : '#29462c';
    ctx.fillRect(cx - size / 2 + 1, top - size / 2, size - 2, size * world.height);
    if (lane.type === 'bank') {
      ctx.fillStyle = '#b5f36c'; ctx.font = 'bold 14px Segoe UI'; ctx.textAlign = 'center';
      if (x === 0 || x === world.width - 1) ctx.fillText(x === 0 ? 'START' : 'FINISH', cx, top - size / 2 - 8);
      return;
    }
    ctx.fillStyle = '#b9d1df'; ctx.font = 'bold 20px Segoe UI'; ctx.textAlign = 'center';
    ctx.fillText(lane.speed > 0 ? '↓' : '↑', cx, top - size / 2 - 8);
    laneRows(world, x).forEach(y => {
      const [, cy] = center({ x, y });
      if (lane.type === 'water') {
        ctx.fillStyle = '#76b85c'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, size * .39, .3, Math.PI * 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#b5f36c'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        ctx.fillStyle = '#ff9d83'; ctx.beginPath(); ctx.roundRect(cx - size * .3, cy - size * .43, size * .6, size * .86, 6); ctx.fill();
        ctx.fillStyle = '#203547'; ctx.fillRect(cx - size * .22, cy - size * .2, size * .44, size * .22);
        ctx.fillRect(cx - size * .22, cy + size * .13, size * .44, size * .15);
      }
    });
  });
  const [x, y] = center(world.frog);
  ctx.fillStyle = world.alive ? '#d5fa6c' : '#ff6474'; ctx.strokeStyle = '#10212e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(x, y, size * .28, size * .22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const dy of [-.19, .19]) {
    ctx.beginPath(); ctx.arc(x + size * .15, y + size * dy, size * .11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#10212e'; ctx.beginPath(); ctx.arc(x + size * .18, y + size * dy, size * .035, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = world.alive ? '#d5fa6c' : '#ff6474';
  }
  $('frog-score').textContent = `${world.frog.x}/${world.width - 1} across · ${world.ticks} steps`;
  $('frog-canvas').setAttribute('aria-label', `Frog at column ${world.frog.x + 1}, row ${world.frog.y + 1}. ${world.won ? 'Crossing complete.' : world.reason || 'Cross from left to right.'}`);
}
function controls() {
  book.lock(busy);
  $('frog-run').disabled = busy || !world.alive || world.won;
  $('frog-stop').disabled = !busy;
  $('frog-command').disabled = busy;
}
function stop() {
  generation++; busy = false; runner.cancel(); controls();
  $('frog-status').textContent = world.reason || (world.won ? 'Across!' : 'Paused.');
}
async function run() {
  const command = $('frog-command').value.trim();
  if (busy || !world.alive || world.won || !command) return;
  const current = ++generation; busy = true; controls(); log('> ' + command, 'command');
  try {
    const result = await runner.run({ mode: 'frogger', definitions: book.code(), command }, ({ name, args }) => {
      if (current !== generation) throw new Error('Stopped.');
      const response = frogCommand(world, name, args);
      if (response.sensor) return { value: response.value };
      draw();
      $('frog-status').textContent = world.reason || (world.won ? 'Across!' : `${name}() · step ${world.ticks}`);
      if (!world.alive) return { error: world.reason + ' Reset to try again.' };
      return { value: null, delay: delay() };
    });
    if (current !== generation) return;
    if (result.output) log(result.output.trimEnd());
    if (result.error) { log(errorText(result.error), 'error'); $('frog-status').textContent = world.reason || 'Check the activity log.'; }
    else if (world.won) { log('Crossing complete!', 'success'); $('frog-status').textContent = 'Across!'; }
    else $('frog-status').textContent = '';
  } catch (error) {
    if (current === generation) { log(error.message, 'error'); $('frog-status').textContent = 'Stopped. Check your code and run again.'; }
  } finally {
    if (current === generation) { busy = false; controls(); }
  }
}
$('frog-run').onclick = run;
$('frog-stop').onclick = stop;
$('frog-reset').onclick = () => { stop(); world = createFrogger(); draw(); controls(); $('frog-status').textContent = ''; };
$('frog-command').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); run(); } };
$('frog-clear-log').onclick = () => $('frog-console').replaceChildren();
draw(); controls();
