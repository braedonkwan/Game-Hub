import React from 'react';

const TILE = 480;

// Neon line drawings that repeat across the arcade carpet.
const motifs = {
  squiggle: '<path d="M-46 0q11.5-30 23 0t23 0 23 0 23 0"/>',
  zigzag: '<path d="M-44 14l18-28 18 28 18-28 18 28 18-28"/>',
  ring: '<circle r="21"/>',
  triangle: '<path d="M0-24L24 18H-24Z"/>',
  cross: '<path d="M0-18V18M-18 0H18"/>',
  spiral: '<path d="M0 0a6 6 0 0 1 12 0a13 13 0 0 1-26 0a20 20 0 0 1 40 0"/>',
  dots: '<path d="M-22 8h.1M0-10h.1M22 8h.1" stroke-width="13"/>',
  note: '<path d="M-10 18V-22L18-28V12"/><circle cx="-17" cy="18" r="6"/><circle cx="11" cy="12" r="6"/>',
  wave: '<path d="M-36-8V8M-18-22V22M0-12V12M18-26V26M36-8V8"/>',
  question: '<path d="M-14-12C-14-32 16-32 16-12C16 2 0 0 0 14M0 29h.1"/>',
  bang: '<path d="M0-28V8M0 27h.1"/>',
  bomb: '<circle cy="8" r="19"/><path d="M8-11C10-26 20-28 28-22"/>',
  chip: '<circle r="25"/><circle r="12"/><path d="M0-25V-14M0 14V25M-25 0H-14M14 0H25"/>',
  die: '<rect x="-21" y="-21" width="42" height="42" rx="9"/><path d="M-8-8h.1M8 8h.1"/>',
  bolt: '<path d="M8-30L-14 4H12L-8 30"/>',
  spade: '<path d="M0-26C8-12 24-6 24 8C24 20 8 20 0 8C-8 20-24 20-24 8C-24-6-8-12 0-26ZM0 10V28"/>',
  heart: '<path d="M0 26C-10 14-26 4-26-10C-26-26-6-28 0-12C6-28 26-26 26-10C26 4 10 14 0 26Z"/>',
  diamond: '<path d="M0-28L20 0 0 28-20 0Z"/>',
  chomper: '<path d="M19-15A24 24 0 1 0 19 15L0 0Z"/>',
  ghost: '<path d="M-20 24V-4A20 20 0 0 1 20-4V24L10 15 0 24-10 15ZM-7-5h.1M7-5h.1"/>',
  flag: '<path d="M-12 28V-28L20-15-12-2"/>',
};

const NEON = ['#ff5fa8', '#38b6ff', '#ffc53d', '#2ee6a6', '#a874ff', '#ff8a3c'];

const carpets = {
  hub: [['squiggle', 'triangle', 'ring', 'zigzag', 'spiral', 'cross', 'dots'], NEON],
  party: [['die', 'bolt', 'squiggle', 'ring', 'zigzag', 'triangle', 'dots'], NEON],
  music: [['note', 'wave', 'squiggle', 'ring', 'note', 'wave', 'dots'], ['#2ee6a6', '#38b6ff', '#ff5fa8', '#ffc53d']],
  trivia: [['question', 'bang', 'squiggle', 'question', 'ring', 'triangle', 'cross'], ['#ffc53d', '#a874ff', '#ff5fa8', '#ff8a3c']],
  golf: [['flag', 'ring', 'squiggle', 'flag', 'dots', 'triangle', 'ring'], ['#2ee6a6', '#38b6ff', '#ff5fa8', '#ffc53d']],
  chomp: [['chomper', 'ghost', 'dots', 'chomper', 'ring', 'ghost', 'dots'], ['#ffd23f', '#ff4d6d', '#38b6ff', '#a874ff']],
  mines: [['bomb', 'ring', 'cross', 'triangle', 'bomb', 'zigzag', 'dots'], ['#38b6ff', '#7ce0ff', '#ff5d5d', '#a874ff']],
  colours: [['chip', 'squiggle', 'chip', 'triangle', 'ring', 'zigzag', 'dots'], ['#ff5d5d', '#ff8a3c', '#ffc53d', '#2ee6a6', '#38b6ff', '#a874ff']],
  blackjack: [['spade', 'heart', 'diamond', 'squiggle', 'spade', 'diamond', 'heart'], ['#2ee6a6', '#ffc53d', '#ff5d5d', '#7ce0ff']],
  baccarat: [['diamond', 'heart', 'chip', 'spade', 'squiggle', 'diamond', 'chip'], ['#ffc53d', '#ff5d5d', '#ff8a3c', '#ff5fa8']],
};

const places = [
  [66, 62, 14], [204, 48, -22], [342, 74, 38], [428, 168, -12], [128, 168, 62], [272, 176, -34], [52, 268, 8],
  [186, 286, 24], [338, 288, -58], [430, 372, 18], [96, 398, -28], [244, 404, 46], [352, 430, -8], [180, 440, 80],
];

const buildCarpet = (theme) => {
  const [shapes, colours] = carpets[theme] ?? carpets.hub;
  const marks = places.map(([x, y, turn], i) => (
    `<g transform="translate(${x} ${y}) rotate(${turn})" stroke="${colours[i % colours.length]}">${motifs[shapes[i % shapes.length]]}</g>`
  )).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}">` +
    `<g fill="none" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${marks}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

const cache = {};

const GameBackground = ({ theme = 'hub' }) => (
  <div className="game-background" aria-hidden="true">
    {/* The key replays the fade when the room walks into a different game. */}
    <div className="game-background__room" key={theme}>
      <div className="game-background__floor">
        <div style={{ backgroundImage: cache[theme] ??= buildCarpet(theme) }} />
      </div>
      <div className="game-background__haze" />
    </div>
  </div>
);

export default GameBackground;
