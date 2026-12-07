import { $, notebook, logger, delayControl, ActivityRunner, errorText, grid } from './activity-ui.mjs';
import { createFreePlay, freeCommand } from './free-play.mjs';
import { createSnake, snakeDecision, advanceSnake } from './snake.mjs';

const freeStarter = `def square():
    pen_down()
    sides = 0
    while sides < 4:
        move_forward()
        move_forward()
        turn_right()
        sides = sides + 1
    pen_up()

def greet():
    set_color("purple")
    if is_robot("ahead"):
        say("Hello, friend!")
    else:
        say("Look what I made!")
    turn_left()
    turn_right()

def my_show():
    square()
    greet()
`;
const freeBook = notebook('free-editor', freeStarter, 'Free Play function notebook');
const freeLog = logger('free-console'), freeDelay = delayControl('free-speed');
let world = createFreePlay();
const robots = [0, 1].map(index => ({ busy: false, generation: 0, runner: new ActivityRunner(text => { $(`robot-${index}-status`).textContent = text; }) }));
function freeDraw() {
  const { ctx, size, center } = grid($('free-canvas'), world.width, world.height);
  for (const line of world.lines) {
    const [x1, y1] = center(line.from), [x2, y2] = center(line.to);
    ctx.strokeStyle = line.color; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  world.robots.forEach((robot, index) => {
    const [x, y] = center(robot), r = size * .3;
    ctx.save(); ctx.translate(x, y); ctx.rotate(robot.direction * Math.PI / 2);
    ctx.fillStyle = robot.color; ctx.strokeStyle = '#e7f5ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(-r, -r, r * 2, r * 2, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#11202c'; ctx.fillRect(-r * .65, -r * .55, r * 1.3, r * .7);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * .45, -r * .4, 3, 4); ctx.fillRect(r * .25, -r * .4, 3, 4);
    ctx.strokeStyle = robot.color; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r * 1.5); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#edf4f8'; ctx.font = 'bold 14px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(index ? 'B' : 'A', x, y + r + 18);
    if (robot.speech) {
      const lines = robot.speech.match(/.{1,24}/gu) || [], bx = Math.max(95, Math.min(625, x)), by = Math.max(15, y - r - lines.length * 20 - 20);
      ctx.fillStyle = '#f0f7fc'; ctx.beginPath(); ctx.roundRect(bx - 92, by, 184, lines.length * 20 + 14, 8); ctx.fill();
      ctx.fillStyle = '#142532'; ctx.font = '14px Segoe UI'; lines.forEach((line, n) => ctx.fillText(line, bx, by + 21 + n * 20));
    }
  });
  $('free-canvas').setAttribute('aria-label', world.robots.map((r, i) => `Robot ${i ? 'B' : 'A'} at column ${r.x + 1}, row ${r.y + 1}, facing ${['north','east','south','west'][r.direction]}, pen ${r.pen ? 'down' : 'up'}${r.speech ? ', says ' + r.speech : ''}`).join('. '));
}
function freeControls() {
  freeBook.lock(robots.some(robot => robot.busy));
  robots.forEach((robot, index) => {
    $(`robot-${index}-run`).disabled = robot.busy;
    $(`robot-${index}-stop`).disabled = !robot.busy;
    $(`robot-${index}-command`).disabled = robot.busy;
  });
}
function stopRobot(index) {
  const robot = robots[index]; robot.generation++; robot.busy = false; robot.runner.cancel();
  $(`robot-${index}-status`).textContent = 'Stopped at the last action.'; freeControls();
}
async function runRobot(index) {
  const robot = robots[index], command = $(`robot-${index}-command`).value.trim();
  if (robot.busy || !command) return;
  const generation = ++robot.generation; robot.busy = true; freeControls(); freeLog(`${index ? 'B' : 'A'} > ${command}`, 'command');
  try {
    const result = await robot.runner.run({ mode: 'free', definitions: freeBook.code(), command }, ({ name, args }) => {
      if (generation !== robot.generation) throw new Error('Stopped.');
      const response = freeCommand(world, index, name, args, color => CSS.supports('color', color));
      if (response.sensor) return { value: response.value };
      freeDraw(); $(`robot-${index}-status`).textContent = response.blocked ? 'Path blocked by the edge or the other robot.' : `${name}()`;
      return { value: response.value, delay: response.wait ?? freeDelay() };
    });
    if (generation !== robot.generation) return;
    if (result.output) freeLog(`${index ? 'B' : 'A'}: ${result.output.trimEnd()}`);
    if (result.error) { freeLog(`${index ? 'B' : 'A'} · ${errorText(result.error)}`, 'error'); $(`robot-${index}-status`).textContent = 'Check the activity log.'; }
    else $(`robot-${index}-status`).textContent = 'Done. What will you try next?';
  } catch (error) {
    if (generation === robot.generation) { freeLog(error.message, 'error'); $(`robot-${index}-status`).textContent = 'Stopped. Run again to retry.'; }
  } finally { if (generation === robot.generation) { robot.busy = false; freeControls(); } }
}
robots.forEach((_, index) => {
  $(`robot-${index}-run`).onclick = () => runRobot(index);
  $(`robot-${index}-stop`).onclick = () => stopRobot(index);
  $(`robot-${index}-command`).onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); runRobot(index); } };
});
$('free-reset').onclick = () => { robots.forEach((_, index) => stopRobot(index)); world = createFreePlay(); freeDraw(); };
$('free-clear-drawing').onclick = () => { world.lines = []; freeDraw(); };
$('free-clear-log').onclick = () => $('free-console').replaceChildren();
freeDraw(); freeControls();

const snakeStarter = `def danger_ahead():
    return is_wall("ahead") or is_body("ahead")

def snake_control():
    if danger_ahead():
        if is_clear("left"):
            turn_left()
        elif is_clear("right"):
            turn_right()

# The game calls snake_control() once per step.
# Can you use is_food("left") to find a snack?
`;
const snakeBook = notebook('snake-editor', snakeStarter, 'Snake function notebook');
const snakeLog = logger('snake-console'), snakeDelay = delayControl('snake-speed');
let snake = createSnake(), snakeRunning = false, snakeGeneration = 0, snakeTimer;
const snakeRunner = new ActivityRunner(text => { $('snake-status').textContent = text; });
function snakeDraw() {
  const { ctx, size, center } = grid($('snake-canvas'), snake.width, snake.height);
  if (snake.food) {
    const [x, y] = center(snake.food); ctx.fillStyle = '#ff9d83'; ctx.beginPath(); ctx.arc(x, y, size * .26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b5f36c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y - size * .2); ctx.lineTo(x + 4, y - size * .4); ctx.stroke();
  }
  snake.body.forEach((part, index) => {
    const [x, y] = center(part); ctx.fillStyle = index ? '#609b48' : '#b5f36c'; ctx.beginPath(); ctx.roundRect(x - size * .43, y - size * .43, size * .86, size * .86, index ? 5 : 8); ctx.fill();
    if (!index) { ctx.save(); ctx.translate(x, y); ctx.rotate(snake.direction * Math.PI / 2); ctx.fillStyle = '#11202c'; ctx.fillRect(-7, -9, 4, 5); ctx.fillRect(3, -9, 4, 5); ctx.restore(); }
  });
  $('snake-score').textContent = `${snake.score} food · ${snake.ticks} steps`;
  $('snake-canvas').setAttribute('aria-label', `Snake head at column ${snake.body[0].x + 1}, row ${snake.body[0].y + 1}. Length ${snake.body.length}. Score ${snake.score}.${!snake.alive ? ' Game over.' : ''}`);
}
function snakeControls() {
  $('snake-run').disabled = snakeRunning || !snake.alive || snake.won;
  $('snake-stop').disabled = !snakeRunning; snakeBook.lock(snakeRunning);
}
function stopSnake() {
  snakeGeneration++; snakeRunning = false; clearTimeout(snakeTimer); snakeRunner.cancel(); snakeControls();
  $('snake-status').textContent = 'Paused. Edit your function or Run to continue.';
}
async function snakeTick(generation) {
  if (!snakeRunning || generation !== snakeGeneration) return;
  const decision = snakeDecision(snake);
  try {
    const result = await snakeRunner.run({ mode: 'snake', definitions: snakeBook.code(), command: 'snake_control()' }, ({ name, args }) => {
      if (generation !== snakeGeneration) throw new Error('Stopped.');
      return { value: decision.command(name, args) };
    });
    if (generation !== snakeGeneration) return;
    if (result.output) snakeLog(result.output.trimEnd());
    if (result.error) { snakeLog(errorText(result.error), 'error'); stopSnake(); $('snake-status').textContent = 'Check your function, then Run to retry this step.'; return; }
    snake.direction = decision.direction; advanceSnake(snake); snakeDraw();
    if (!snake.alive || snake.won) {
      snakeRunning = false; snakeControls();
      $('snake-status').textContent = snake.won ? 'You filled the board!' : 'Bump! Change your code and reset to try again.';
      snakeLog(snake.won ? 'Board complete!' : `Game over · ${snake.score} food, ${snake.ticks} steps.`, snake.won ? 'success' : 'error'); return;
    }
    $('snake-status').textContent = 'Running snake_control() once per step.';
    snakeTimer = setTimeout(() => snakeTick(generation), snakeDelay());
  } catch (error) {
    if (generation !== snakeGeneration) return;
    snakeLog(error.message, 'error'); stopSnake(); $('snake-status').textContent = 'Stopped. Check your code and Run again.';
  }
}
$('snake-run').onclick = () => {
  if (snakeRunning || !snake.alive || snake.won) return;
  snakeRunning = true; snakeControls(); snakeLog('> snake_control() · called once per step', 'command'); snakeTick(++snakeGeneration);
};
$('snake-stop').onclick = stopSnake;
$('snake-reset').onclick = () => { stopSnake(); snake = createSnake(); snakeDraw(); snakeControls(); $('snake-status').textContent = 'New game. Your code is ready to reuse.'; };
$('snake-clear-log').onclick = () => $('snake-console').replaceChildren();
snakeDraw(); snakeControls();
