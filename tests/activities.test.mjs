import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPyodide } from 'pyodide';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createFreePlay, freeCommand } from '../labs/maze-solver/free-play.mjs';
import { createSnake, advanceSnake, snakeSensor, snakeDecision, placeFood } from '../labs/maze-solver/snake.mjs';
import { createFrogger, frogCommand, laneRows } from '../labs/maze-solver/frogger.mjs';

const py = await loadPyodide();
py.runPython(await readFile(new URL('../labs/maze-solver/activity-runtime.py', import.meta.url), 'utf8'));
async function run(definitions, command, mode, handle) {
  globalThis.activity_bridge = async (_id, payload) => {
    try { return JSON.stringify({ value: await handle(JSON.parse(payload)) }); }
    catch (error) { return JSON.stringify({ error: error.message }); }
  };
  const input = JSON.stringify(JSON.stringify({ id: 1, mode, definitions, command }));
  return JSON.parse(await py.runPythonAsync(`await execute_activity(${input})`));
}

test('Frogger forecasts the next tick without changing the world', () => {
  const world = createFrogger();
  world.frog = { x: 0, y: 3 };
  const before = structuredClone(world);
  assert.equal(laneRows(world, 1).includes(3), false);
  assert.equal(frogCommand(world, 'is_clear', ['right']).value, false);
  assert.equal(frogCommand(world, 'is_lilypad', ['right']).value, false);
  assert.equal(frogCommand(world, 'is_water', ['right']).value, false);
  assert.deepEqual(world, before);
  frogCommand(world, 'move_right');
  assert.equal(world.alive, false); assert.match(world.reason, /car/);
  assert.equal(world.ticks, 1);
});

test('Frogger distinguishes clear water from pads and carries waiting frogs', () => {
  const world = createFrogger(); world.frog = { x: 2, y: 4 };
  assert.equal(frogCommand(world, 'is_clear', ['right']).value, true);
  assert.equal(frogCommand(world, 'is_water', ['right']).value, true);
  assert.equal(frogCommand(world, 'is_lilypad', ['right']).value, false);
  frogCommand(world, 'wait');
  assert.equal(frogCommand(world, 'is_lilypad', ['right']).value, true);
  frogCommand(world, 'move_right');
  assert.equal(world.alive, true); assert.deepEqual(world.frog, { x: 3, y: 4 });
  assert.equal(frogCommand(world, 'is_lilypad', ['here']).value, true);
  frogCommand(world, 'wait');
  assert.deepEqual(world.frog, { x: 3, y: 3 });
  world.frog.y = 0;
  assert.equal(frogCommand(world, 'is_clear', ['here']).value, false);
  frogCommand(world, 'wait'); assert.equal(world.alive, false); assert.match(world.reason, /edge/);
  const drowned = createFrogger(); drowned.frog = { x: 2, y: 4 };
  frogCommand(drowned, 'move_right'); assert.match(drowned.reason, /water/);
});

test('Frogger forecast matches every move and wait across a full lane cycle', () => {
  for (let tick = 0; tick < 8; tick++) for (let x = 0; x < 10; x++) for (let y = 0; y < 8; y++) {
    for (const direction of ['right', 'left', 'up', 'down', 'here']) {
      const world = createFrogger(); world.ticks = tick; world.frog = { x, y };
      const sense = name => frogCommand(world, name, [direction]).value;
      const safe = sense('is_clear') && (!sense('is_water') || sense('is_lilypad'));
      frogCommand(world, direction === 'here' ? 'wait' : 'move_' + direction);
      assert.equal(world.alive, safe, `${tick}: ${x},${y} ${direction}`);
    }
  }
  assert.throws(() => frogCommand(createFrogger(), 'is_clear', ['ahead']), /right/);
  assert.throws(() => frogCommand(createFrogger(), 'is_safe', ['right']), /Unknown/);
});

test('real Python can build its own Frogger safety helper and cross from every starting row', async () => {
  const definitions = `def is_safe(direction):
    return is_clear(direction) and (not is_water(direction) or is_lilypad(direction))

def cross():
    while not at_goal():
        if is_safe("right"):
            move_right()
        else:
            wait()
`;
  for (let y = 0; y < 8; y++) {
    const world = createFrogger(); world.frog.y = y;
    const result = await run(definitions, 'cross()', 'frogger', ({ name, args }) => frogCommand(world, name, args).value);
    assert.equal(result.error, null, JSON.stringify(result.error));
    assert.equal(world.won, true); assert.equal(world.alive, true); assert.ok(world.ticks < 40);
    assert.throws(() => frogCommand(world, 'move_right'), /Already across/);
  }
  const missing = await run('', 'is_safe("right")', 'frogger', () => null);
  assert.match(missing.error.message, /NameError/);
  const invalid = await run('', 'wait(1)', 'frogger', () => null);
  assert.match(invalid.error.message, /TypeError/);
});

test('Free Play draws only with the pen down, in each robot’s own color', () => {
  const world = createFreePlay(), b = { ...world.robots[1] };
  freeCommand(world, 0, 'move_forward', []); assert.equal(world.lines.length, 0);
  freeCommand(world, 0, 'set_color', ['purple']); freeCommand(world, 0, 'pen_down', []);
  freeCommand(world, 0, 'move_forward', []); assert.equal(world.lines.length, 1); assert.equal(world.lines[0].color, 'purple');
  freeCommand(world, 0, 'pen_up', []); freeCommand(world, 0, 'move_forward', []); assert.equal(world.lines.length, 1);
  assert.deepEqual(world.robots[1], b);
  freeCommand(world, 1, 'say', ['Hello!']); assert.equal(world.robots[1].speech, 'Hello!');
  assert.throws(() => freeCommand(world, 0, 'wait', [-1]), /between/);
  assert.throws(() => freeCommand(world, 0, 'set_color', ['bad'], () => false), /color name/);
});

test('Free Play sensors see the live other robot and both robots respect collisions', () => {
  const world = createFreePlay(); world.robots[1].x = 4;
  assert.equal(freeCommand(world, 0, 'is_robot', ['ahead']).value, true);
  assert.equal(freeCommand(world, 0, 'is_clear', ['ahead']).value, false);
  assert.equal(freeCommand(world, 0, 'move_forward', []).blocked, true);
  assert.equal(freeCommand(world, 1, 'move_forward', []).blocked, true);
  freeCommand(world, 1, 'turn_right', []); freeCommand(world, 1, 'move_forward', []);
  assert.equal(freeCommand(world, 0, 'is_robot', ['ahead']).value, false);
  assert.equal(freeCommand(world, 0, 'is_clear', ['ahead']).value, true);
  assert.equal(freeCommand(world, 0, 'move_forward', []).blocked, false);
  world.robots[0] = { ...world.robots[0], x: 0, direction: 3 };
  assert.equal(freeCommand(world, 0, 'is_wall', ['ahead']).value, true);
  assert.equal(freeCommand(world, 0, 'move_forward', []).blocked, true);
});

test('real Python composes functions, preserves variables across awaited actions, and senses fresh state', async () => {
  const world = createFreePlay(); let count = 0;
  const result = await run(`def draw_line(length):
    pen_down()
    steps = 0
    while steps < length:
        move_forward()
        steps = steps + 1
    pen_up()

def show():
    draw_line(2)
    if is_robot("ahead"):
        say("Hello!")
    print("done")
`, 'show()', 'free', ({ name, args }) => {
    const response = freeCommand(world, 0, name, args);
    if (name === 'move_forward' && ++count === 2) world.robots[1].x = world.robots[0].x + 1;
    return response.value;
  });
  assert.equal(result.error, null, JSON.stringify(result.error)); assert.equal(result.output, 'done\n');
  assert.equal(world.lines.length, 2); assert.equal(world.robots[0].speech, 'Hello!');
});

test('cooperative Python reports source errors, invalid arguments, and non-action runaway loops', async () => {
  const broken = await run('def broken():\n    missing()', 'broken()', 'free', () => null);
  assert.match(broken.error.message, /NameError/); assert.equal(broken.error.line, 2);
  const invalid = await run('', 'say()', 'free', () => null); assert.match(invalid.error.message, /TypeError/);
  const stuck = await run('def stuck():\n    while True:\n        pass', 'stuck()', 'free', () => null);
  assert.match(stuck.error.message, /Loop stopped/);
  const recovery = await run('', 'is_clear("ahead")', 'free', () => true); assert.equal(recovery.output, 'True\n');
});

test('Snake grows on food, places new food outside its body, and ends on walls or body', () => {
  const state = createSnake(() => 0); state.food = { x: 6, y: 6 };
  advanceSnake(state, () => 0);
  assert.equal(state.score, 1); assert.equal(state.body.length, 4); assert.equal(state.ticks, 1);
  assert.ok(!state.body.some(p => p.x === state.food.x && p.y === state.food.y));
  state.body[0] = { x: 15, y: 6 }; state.direction = 1; advanceSnake(state); assert.equal(state.alive, false);
  const bodyHit = createSnake(); bodyHit.direction = 3; advanceSnake(bodyHit); assert.equal(bodyHit.alive, false);
});

test('Snake allows the departing tail cell, wins a full board, and reads relative food directions', () => {
  const state = { width: 2, height: 2, body: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], direction: 2, food: null, score: 0, ticks: 0, alive: true, won: false };
  assert.equal(snakeSensor(state, 'ahead', 'is_body'), false); advanceSnake(state); assert.equal(state.alive, true);
  placeFood(state); assert.equal(state.food, null);
  const final = { ...state, body: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], food: { x: 0, y: 1 }, won: false };
  advanceSnake(final); assert.equal(final.won, true); assert.equal(final.score, 1);
  const food = createSnake(); food.food = { x: 5, y: 1 };
  assert.equal(snakeSensor(food, 'left', 'is_food'), true); assert.equal(snakeSensor(food, 'ahead', 'is_food'), false);
});

test('Snake controller chooses one turn per tick without moving during Python execution', async () => {
  const state = createSnake(); state.body = [{ x: 15, y: 6 }, { x: 14, y: 6 }, { x: 13, y: 6 }];
  const decision = snakeDecision(state);
  const result = await run(`def danger():
    return is_wall("ahead") or is_body("ahead")
def snake_control():
    if danger():
        turn_left()
`, 'snake_control()', 'snake', ({ name, args }) => decision.command(name, args));
  assert.equal(result.error, null, JSON.stringify(result.error)); assert.equal(decision.direction, 0);
  assert.equal(state.direction, 1); assert.equal(state.ticks, 0);
  state.direction = decision.direction; advanceSnake(state); assert.deepEqual(state.body[0], { x: 15, y: 5 });
  const tooMany = snakeDecision(state); tooMany.command('turn_right', []);
  assert.throws(() => tooMany.command('turn_right', []), /at most one turn/);
});

test('built workers run two live robots independently, and stopping one does not cancel the other', { timeout: 20000 }, async () => {
  const workerFile = new URL('../public/labs/maze-solver/worker.mjs', import.meta.url);
  // Node's Pyodide loader needs a filesystem indexURL; browsers use HTTP URLs.
  // Adapt only asset locations while exercising the actual built worker protocol.
  const source = (await readFile(workerFile, 'utf8'))
    .replace('import("./runtime/pyodide.mjs")', `import(${JSON.stringify(new URL('./runtime/pyodide.mjs', workerFile).href)})`)
    .replace('new URL("./runtime/", import.meta.url).href', JSON.stringify(fileURLToPath(new URL('./runtime/', workerFile))));
  const workerURL = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const world = createFreePlay();
  const workers = [];
  function start(index) {
    const worker = new Worker(`
      const { parentPort } = require('node:worker_threads');
      globalThis.self = globalThis;
      globalThis.postMessage = value => parentPort.postMessage(value);
      parentPort.on('message', data => globalThis.onmessage({ data }));
      import(${JSON.stringify(workerURL)}).catch(error => { throw error; });
    `, { eval: true });
    workers.push(worker);
    let actions = 0;
    const result = new Promise((resolve, reject) => {
      worker.on('error', reject);
      worker.on('message', async data => {
        try {
          if (data.type === 'ready') {
            worker.postMessage({ type: 'activity', id: 1, request: {
              mode: 'free', definitions: index === 0 ? 'def go():\n    pen_down()\n    move_forward()\n    move_forward()' : 'def go():\n    pen_down()\n    move_forward()\n    turn_left()\n    move_forward()\n    say("Finished")', command: 'go()',
            } });
          } else if (data.type === 'api') {
            const response = freeCommand(world, index, data.payload.name, data.payload.args);
            if (index === 0 && ++actions === 2) {
              await worker.terminate(); resolve({ stopped: true }); return;
            }
            worker.postMessage({ type: 'reply', call: data.call, response: { value: response.value } });
          } else if (data.type === 'result') resolve(data.result);
          else if (data.type === 'fatal' || data.type === 'failure') reject(new Error(data.message));
        } catch (error) { reject(error); }
      });
    });
    return result;
  }
  try {
    const [a, b] = await Promise.all([start(0), start(1)]);
    assert.equal(a.stopped, true); assert.equal(b.error, null, JSON.stringify(b.error));
    assert.equal(world.robots[0].x, 4); // Its second movement was cancelled.
    assert.equal(world.robots[1].speech, 'Finished');
    assert.equal(world.lines.length, 3);
  } finally { await Promise.all(workers.map(worker => worker.terminate())); }
});
