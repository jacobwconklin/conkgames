const vectors = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1], here: [0, 0] };
const wrap = (value, size) => (value % size + size) % size;

export function createFrogger() {
  const bank = () => ({ type: 'bank', speed: 0, rows: [] });
  return { width: 11, height: 8, frog: { x: 0, y: 4 }, ticks: 0, alive: true, won: false, reason: '', lanes: [
    bank(), { type: 'road', speed: 1, rows: [0, 2] }, bank(),
    { type: 'water', speed: -1, rows: [0, 2, 4, 6] }, bank(),
    { type: 'road', speed: -1, rows: [1, 2, 5] }, bank(),
    { type: 'water', speed: 1, rows: [0, 1, 4, 5] }, bank(),
    { type: 'road', speed: 1, rows: [0, 3, 6] }, bank(),
  ] };
}

export function laneRows(world, x, tick = world.ticks) {
  const lane = world.lanes[x];
  return lane.rows.map(y => wrap(y + lane.speed * tick, world.height));
}

function forecast(world, direction) {
  if (!Object.hasOwn(vectors, direction)) throw new Error('Use "right", "left", "up", "down", or "here" in quotes.');
  const [dx, dy] = vectors[direction];
  const point = { x: world.frog.x + dx, y: world.frog.y + dy };
  // Waiting on a pad carries the frog. Hopping lands after the lanes advance.
  if (direction === 'here' && world.lanes[world.frog.x].type === 'water') point.y += world.lanes[world.frog.x].speed;
  const outside = point.x < 0 || point.x >= world.width || point.y < 0 || point.y >= world.height;
  const lane = world.lanes[point.x];
  const occupied = !outside && laneRows(world, point.x, world.ticks + 1).includes(point.y);
  return { point, outside, water: lane?.type === 'water', car: lane?.type === 'road' && occupied, pad: lane?.type === 'water' && occupied };
}

export function frogCommand(world, name, args = []) {
  if (name === 'at_goal') return { sensor: true, value: world.won };
  if (['is_clear', 'is_lilypad', 'is_water'].includes(name)) {
    const next = forecast(world, args[0]);
    return { sensor: true, value: name === 'is_clear' ? !next.outside && !next.car : name === 'is_lilypad' ? next.pad : !next.outside && next.water };
  }
  const direction = name === 'wait' ? 'here' : name.startsWith('move_') ? name.slice(5) : null;
  if (!direction || direction === 'here' && name !== 'wait' || !Object.hasOwn(vectors, direction)) throw new Error(`Unknown command: ${name}`);
  if (!world.alive || world.won) throw new Error(world.won ? 'Already across! Reset to play again.' : 'Reset the crossing to try again.');
  const next = forecast(world, direction);
  world.ticks++;
  if (!next.outside) world.frog = next.point;
  world.reason = next.outside ? 'Fell off the edge.' : next.car ? 'Hit a car.' : next.water && !next.pad ? 'Landed in water without a lily pad.' : '';
  world.alive = !world.reason;
  world.won = world.alive && world.frog.x === world.width - 1;
  return { value: null };
}
