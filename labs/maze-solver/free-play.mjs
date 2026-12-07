const vectors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function relativeDirection(facing, direction) {
  const offsets = { ahead: 0, left: -1, right: 1, behind: 2 };
  if (typeof direction !== 'string' || !Object.hasOwn(offsets, direction)) throw new Error('Use "ahead", "left", "right", or "behind" in quotes.');
  return (facing + offsets[direction] + 4) % 4;
}
export function adjacent(position, direction) {
  const [dx, dy] = vectors[direction];
  return { x: position.x + dx, y: position.y + dy };
}
export function outside(world, position) {
  return position.x < 0 || position.y < 0 || position.x >= world.width || position.y >= world.height;
}
export function createFreePlay() {
  return { width: 14, height: 10, lines: [], robots: [
    { x: 3, y: 5, direction: 1, color: '#73d9ed', pen: false, speech: '' },
    { x: 10, y: 5, direction: 3, color: '#ffa4cf', pen: false, speech: '' },
  ] };
}
export function freeCommand(world, index, name, args, validColor = () => true) {
  const robot = world.robots[index], other = world.robots[1 - index];
  const target = direction => adjacent(robot, relativeDirection(robot.direction, direction));
  const occupied = point => point.x === other.x && point.y === other.y;
  if (['is_wall', 'is_clear', 'is_robot'].includes(name)) {
    const point = target(args[0]);
    return { value: name === 'is_wall' ? outside(world, point) : name === 'is_robot' ? occupied(point) : !outside(world, point) && !occupied(point), sensor: true };
  }
  let blocked = false;
  if (name === 'move_forward') {
    const point = target('ahead');
    blocked = outside(world, point) || occupied(point);
    if (!blocked) {
      if (robot.pen) {
        if (world.lines.length >= 10000) throw new Error('The drawing is full. Clear drawing to keep creating.');
        world.lines.push({ from: { x: robot.x, y: robot.y }, to: point, color: robot.color });
      }
      Object.assign(robot, point);
    }
  } else if (name === 'turn_left') robot.direction = (robot.direction + 3) % 4;
  else if (name === 'turn_right') robot.direction = (robot.direction + 1) % 4;
  else if (name === 'pen_down') robot.pen = true;
  else if (name === 'pen_up') robot.pen = false;
  else if (name === 'set_color') {
    if (typeof args[0] !== 'string' || args[0].length > 50 || !validColor(args[0])) throw new Error('Choose a color name such as "purple" or a hex color such as "#ff8800".');
    robot.color = args[0];
  } else if (name === 'say') {
    if (typeof args[0] !== 'string' || args[0].length > 80) throw new Error('Say a message in quotes, up to 80 characters.');
    robot.speech = args[0];
  } else if (name === 'wait') {
    if (typeof args[0] !== 'number' || !Number.isFinite(args[0]) || args[0] < 0.01 || args[0] > 5) throw new Error('Wait for between 0.01 and 5 seconds.');
    return { wait: args[0] * 1000 };
  } else throw new Error(`Unknown command: ${name}`);
  return { value: null, blocked };
}
