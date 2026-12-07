export const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function generateMaze(width, height, seed = Date.now()) {
  let randomState = seed >>> 0;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  // Bit flags mark walls: north, east, south, west.
  const cells = Array(width * height).fill(15);
  const visited = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const cell = stack.at(-1), x = cell % width, y = Math.floor(cell / width);
    const choices = directions.flatMap(([dx, dy], direction) => {
      const nx = x + dx, ny = y + dy, next = ny * width + nx;
      return nx >= 0 && nx < width && ny >= 0 && ny < height && !visited.has(next) ? [{ next, direction }] : [];
    });
    if (!choices.length) { stack.pop(); continue; }
    const { next, direction } = choices[Math.floor(random() * choices.length)];
    cells[cell] &= ~(1 << direction);
    cells[next] &= ~(1 << ((direction + 2) % 4));
    visited.add(next); stack.push(next);
  }
  // Start facing the first open passage, not an outer wall.
  const direction = directions.findIndex((_, index) => !(cells[0] & (1 << index)));
  return { width, height, cells, start: { x: 0, y: 0, direction }, goal: { x: width - 1, y: height - 1 }, seed: seed >>> 0 };
}

export function trainingCorridor() {
  const width = 7, height = 1;
  return { width, height, cells: [13, 5, 5, 5, 5, 5, 7], start: { x: 0, y: 0, direction: 1 }, goal: { x: 6, y: 0 }, seed: 0 };
}
