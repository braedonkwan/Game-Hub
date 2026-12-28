import React from 'react';

// Half of each row, mirrored. X is body and o is an eye.
const TOPS = [
  ['.X...', '..X..'], ['X....', 'XX...'], ['.XX..', '.XXX.'], ['....X', '...XX'], ['X.X.X', 'XXXXX'], ['.....', '...XX'],
];
const BODIES = [
  ['..XXX', '.XXXX', 'XXooX', 'XXooX', 'XXXXX'],
  ['.XXXX', 'XXXXX', 'XooXX', 'XooXX', '.XXXX'],
  ['XXXXX', 'XXXXX', 'XXoXX', 'XXoXX', 'XXXXX'],
  ['...XX', '..XXX', '.XooX', 'XXooX', 'XXXXX'],
];
const FEET = [
  ['X.X..', 'X.X..'], ['.X..X', 'X..X.'], ['XX.XX', 'X..X.'], ['..X..', '.XX..'], ['X.X.X', '.....'],
];
const COLOURS = ['#ff6b6b', '#ff9a4d', '#ffd04f', '#3fe8ae', '#52c0ff', '#a886ff', '#ff7ab8', '#c6ec52'];

const hashName = (name) => {
  let hash = 2166136261;
  for (const character of name.trim().toLowerCase()) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  // The final mix spreads short names that differ by one letter.
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return (hash ^ (hash >>> 13)) >>> 0;
};

export const buildCritter = (name) => {
  const hash = hashName(String(name ?? ''));
  const pick = (list, shift) => list[(hash >>> shift) % list.length];
  const rows = [...pick(TOPS, 3), ...pick(BODIES, 8), ...pick(FEET, 13)];
  return {
    colour: pick(COLOURS, 18),
    rows: rows.map(row => row + [...row].reverse().join('')),
  };
};

const PlayerCritter = ({ name, className = '' }) => {
  const { colour, rows } = buildCritter(name);
  const draw = (mark) => rows.flatMap((row, y) => [...row].map((cell, x) => (
    cell === mark ? `M${x} ${y}h1v1h-1z` : ''
  ))).join('');
  return (
    <span className={`critter ${className}`.trim()} style={{ '--critter': colour }} aria-hidden="true">
      <svg viewBox="-1 -1 12 11" shapeRendering="crispEdges">
        <path d={draw('X')} fill="currentColor" />
        <path d={draw('o')} fill="#fff" />
      </svg>
    </span>
  );
};

export default PlayerCritter;
