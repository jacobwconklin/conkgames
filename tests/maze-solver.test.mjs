import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPyodide } from 'pyodide';
import { generateMaze, trainingCorridor, directions } from '../labs/maze-solver/maze.mjs';

const py = await loadPyodide();
py.runPython(await readFile(new URL('../labs/maze-solver/runtime.py', import.meta.url), 'utf8'));
function run(definitions, command, maze = trainingCorridor(), state = maze.start) {
  py.globals.set('_test_request', JSON.stringify({ definitions, command, maze, state }));
  return JSON.parse(py.runPython('execute_request(_test_request)'));
}

test('random mazes are connected trees with reciprocal walls and closed boundaries', () => {
  for (const size of [5, 8, 12]) for (let seed = 0; seed < 30; seed++) {
    const maze = generateMaze(size, size, seed), visited = new Set([0]), queue = [0]; let openings = 0;
    for (let cell = 0; cell < maze.cells.length; cell++) {
      const x = cell % size, y = Math.floor(cell / size);
      directions.forEach(([dx, dy], d) => {
        const nx = x + dx, ny = y + dy, open = !(maze.cells[cell] & (1 << d));
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) assert.equal(open, false);
        else {
          assert.equal(open, !(maze.cells[ny * size + nx] & (1 << ((d + 2) % 4))));
          if (open) openings++;
        }
      });
    }
    while (queue.length) {
      const cell = queue.pop();
      directions.forEach(([dx, dy], d) => {
        if (maze.cells[cell] & (1 << d)) return;
        const next = cell + dy * size + dx;
        if (!visited.has(next)) { visited.add(next); queue.push(next); }
      });
    }
    assert.equal(visited.size, size * size); assert.equal(openings / 2, size * size - 1);
    assert.deepEqual(maze, generateMaze(size, size, seed));
  }
});

test('typed calls, sensor output, wall collisions, and both turns', () => {
  assert.equal(run('', 'is_clear("ahead")').output, 'True\n');
  const forward = run('', 'move_forward()'); assert.equal(forward.state.x, 1); assert.equal(forward.events.length, 1);
  const left = run('', 'turn_left()'); assert.equal(left.state.direction, 0);
  const right = run('', 'turn_right()'); assert.equal(right.state.direction, 2);
  const blocked = run('', 'move_forward()', trainingCorridor(), left.state);
  assert.equal(blocked.events[0].blocked, true); assert.equal(blocked.state.x, 0);
});

test('directional sensors check all four relative directions without moving or turning', () => {
  // Center cell has only a north wall: its relative position changes as the robot turns.
  const maze = { ...generateMaze(3, 3, 0), cells: Array(9).fill(15) };
  maze.cells[4] = 1;
  const northRelative = ['ahead', 'left', 'behind', 'right'];
  for (let facing = 0; facing < 4; facing++) {
    const state = { x: 1, y: 1, direction: facing };
    for (const direction of ['ahead', 'left', 'right', 'behind']) {
      const wall = run('', `is_wall("${direction}")`, maze, state);
      const clear = run('', `is_clear("${direction}")`, maze, state);
      const expectedWall = direction === northRelative[facing];
      assert.equal(wall.error, null); assert.equal(clear.error, null);
      assert.equal(wall.output, expectedWall ? 'True\n' : 'False\n');
      assert.equal(clear.output, expectedWall ? 'False\n' : 'True\n');
      assert.deepEqual(wall.state, state); assert.deepEqual(clear.state, state);
      assert.deepEqual(wall.events, []); assert.deepEqual(clear.events, []);
    }
  }
  const turned = run('', 'turn_right(); print(is_wall("ahead")); print(is_clear("behind"))');
  assert.equal(turned.output, 'True\nFalse\n');
});

test('directional sensors explain invalid arguments and require a direction', () => {
  for (const name of ['is_wall', 'is_clear']) {
    for (const value of ['"north"', '"Ahead"', '1', 'None', '[]']) {
      const result = run('', `${name}(${value})`);
      assert.match(result.error.message, /ValueError: Direction must be "ahead", "left", "right", or "behind"/);
      assert.equal(result.error.file, 'command.py'); assert.equal(result.error.line, 1);
      assert.deepEqual(result.events, []);
    }
    assert.match(run('', `${name}()`).error.message, /TypeError/);
  }
});

test('guided while loop, composed helpers, and source line metadata run in real Python', () => {
  const definitions = 'def walk_until_wall():\n    while is_clear("ahead"):\n        move_forward()\n\ndef travel():\n    walk_until_wall()';
  const result = run(definitions, 'travel()');
  assert.equal(result.error, null); assert.equal(result.solved, true); assert.equal(result.events.length, 6);
  assert.ok(result.events.every(e => e.line === 3 && e.file === 'functions.py'));
});

test('while loop stops at a wall before the goal', () => {
  const maze = trainingCorridor(); maze.goal = { x: 0, y: 0 };
  const result = run('def walk_until_wall():\n    while is_clear("ahead"):\n        move_forward()', 'walk_until_wall()', maze, { x: 1, y: 0, direction: 1 });
  assert.equal(result.state.x, 6); assert.equal(result.events.length, 5); assert.equal(result.solved, false); assert.equal(result.error, null);
});

test('errors preserve completed actions and point to student code; edits replace old definitions', () => {
  const broken = run('def go():\n    move_forward()\n    missing()', 'go()');
  assert.equal(broken.events.length, 1); assert.equal(broken.error.line, 3); assert.equal(broken.error.file, 'functions.py');
  assert.match(broken.error.message, /NameError/);
  assert.match(run('', 'go()').error.message, /NameError/);
  const syntax = run('def broken()\n    move_forward()', 'broken()'); assert.equal(syntax.error.line, 1);
  assert.match(run('move_forward()', 'turn_left()').error.message, /Put function definitions/);
  assert.equal(run('', 'move_forward()').error, null);
});

test('non-moving loops, action loops, and output loops are bounded and allow subsequent runs', () => {
  const loop = run('def stuck():\n    while True:\n        pass', 'stuck()'); assert.match(loop.error.message, /Loop stopped/); assert.equal(loop.error.kind, 'limit');
  const actions = run('def spin():\n    while True:\n        turn_right()', 'spin()'); assert.equal(actions.events.length, 5000); assert.match(actions.error.message, /Action limit/);
  const output = run('def noisy():\n    while True:\n        print("hello")', 'noisy()'); assert.match(output.error.message, /Output limit/); assert.ok(output.output.length <= 8000);
  assert.equal(run('', 'is_clear("ahead")').output, 'True\n');
});

// Teacher-only reference. The student page intentionally does not contain this solution.
const reference = `def step():
    turn_right()
    while is_wall("ahead"):
        turn_left()
    move_forward()

def solve():
    while not at_goal():
        step()
`;
test('one composed while-loop solver reaches the goal across supported maze sizes and seeds', () => {
  for (const size of [5, 8, 12]) for (let seed = 0; seed < 20; seed++) {
    const result = run(reference, 'solve()', generateMaze(size, size, seed));
    assert.equal(result.error, null, `size ${size} seed ${seed}: ${result.error?.message}`);
    assert.equal(result.solved, true, `size ${size} seed ${seed}`);
  }
});

test('straight-first solver reproduces route repetition; a new maze gets a fresh action budget', () => {
  const straightFirst = `def solve():
    while not at_goal():
        if is_clear("ahead"):
            move_forward()
        else:
            if is_wall("left"):
                turn_right()
            else:
                turn_left()
`;
  const blockedMaze = generateMaze(5, 5, 14);
  const stuck = run(straightFirst, 'solve()', blockedMaze);
  assert.equal(stuck.solved, false);
  assert.equal(stuck.events.length, 5000);
  assert.equal(stuck.error.kind, 'limit');
  assert.match(stuck.error.message, /repeating a route/);
  // Repeated position/facing states explain this memoryless solver's failure.
  const visits = new Map();
  for (const event of stuck.events) {
    const key = `${event.x},${event.y},${event.direction}`;
    visits.set(key, (visits.get(key) || 0) + 1);
  }
  assert.ok(Math.max(...visits.values()) > 100);
  const newMaze = run(straightFirst, 'solve()', generateMaze(5, 5, 0));
  assert.equal(newMaze.error, null); assert.equal(newMaze.solved, true);
  assert.equal(newMaze.events.length, 14);
  // The failing maze itself is solvable without increasing the action budget.
  const retry = run(reference, 'solve()', blockedMaze);
  assert.equal(retry.error, null); assert.equal(retry.solved, true);
});

test('checking the left passage before going ahead solves the reported failing layouts', () => {
  const leftFirst = `def solve():
    while not at_goal():
        if is_clear("left"):
            turn_left()
            move_forward()
        elif is_clear("ahead"):
            move_forward()
        else:
            turn_right()
`;
  for (const [size, seed] of [[5,14], [5,16], [8,3], [8,6], [12,0], [12,1]]) {
    const result = run(leftFirst, 'solve()', generateMaze(size, size, seed));
    assert.equal(result.error, null); assert.equal(result.solved, true);
  }
});
