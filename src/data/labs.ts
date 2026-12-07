import type { Game } from './games';

// Set featured on the current lab to update the Labs hero.
export const labs: Game[] = [
  {
    slug: 'maze-solver',
    title: 'Maze Solver',
    description: 'Teach a robot to find its way with Python functions, decisions, and while loops. Build a toolkit that can solve a whole maze.',
    players: '1',
    platforms: ['Browser'],
    thumbnail: '/thumbs/maze-solver.svg',
    url: '/labs/maze-solver.html',
    featured: true,
  },
  {
    slug: 'custom-character',
    title: 'Custom Character',
    description: 'Draw your own sprites, bring a character to life, and build a platforming challenge with custom enemies.',
    players: '1',
    platforms: ['Browser'],
    thumbnail: '/thumbs/custom-character.png',
    url: '/labs/custom-character.html',
    featured: false,
  },
];
