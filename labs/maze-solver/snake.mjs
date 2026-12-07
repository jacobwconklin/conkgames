import { adjacent, outside, relativeDirection } from './free-play.mjs';
const same = (a, b) => a.x === b.x && a.y === b.y;
export function placeFood(state, random = Math.random) {
  const empty = [];
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) if (!state.body.some(part => same(part, { x, y }))) empty.push({ x, y });
  state.food = empty.length ? empty[Math.floor(random() * empty.length)] : null;
}
export function createSnake(random = Math.random) {
  const state = { width: 16, height: 12, body: [{ x: 5, y: 6 }, { x: 4, y: 6 }, { x: 3, y: 6 }], direction: 1, food: null, score: 0, ticks: 0, alive: true, won: false };
  placeFood(state, random); return state;
}
export function snakeSensor(state, direction, name) {
  const facing = relativeDirection(state.direction, direction), next = adjacent(state.body[0], facing);
  const wall = outside(state, next);
  const grows = state.food && same(state.food, next);
  const body = (grows ? state.body : state.body.slice(0, -1)).some(part => same(part, next));
  if (name === 'is_wall') return wall;
  if (name === 'is_body') return body;
  if (name === 'is_clear') return !wall && !body;
  if (name === 'is_food') {
    if (!state.food) return false;
    const head = state.body[0], food = state.food;
    return facing === 0 ? food.x === head.x && food.y < head.y : facing === 1 ? food.y === head.y && food.x > head.x : facing === 2 ? food.x === head.x && food.y > head.y : food.y === head.y && food.x < head.x;
  }
  throw new Error(`Unknown sensor: ${name}`);
}
export function advanceSnake(state, random = Math.random) {
  if (!state.alive || state.won) return;
  if (!snakeSensor(state, 'ahead', 'is_clear')) { state.alive = false; return; }
  const next = adjacent(state.body[0], state.direction), eats = state.food && same(next, state.food);
  state.body.unshift(next); state.ticks++;
  if (eats) { state.score++; placeFood(state, random); state.won = !state.food; }
  else state.body.pop();
}
export function snakeDecision(state) {
  let direction = state.direction, turns = 0;
  return {
    get direction() { return direction; },
    command(name, args) {
      if (name === 'turn_left' || name === 'turn_right') {
        if (turns++) throw new Error('Choose at most one turn per step. The game moves the snake forward for you.');
        direction = (direction + (name === 'turn_left' ? 3 : 1)) % 4;
        return null;
      }
      return snakeSensor({ ...state, direction }, args[0], name);
    },
  };
}
