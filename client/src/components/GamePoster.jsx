import React from 'react';
import GameArtwork from './GameArtwork';

const turns = (count) => Array.from({ length: count }, (_, i) => (i * 360) / count);

// Wedges alternate around the centre like a circus poster.
const rays = (fill, count = 12, spread = 600 * Math.tan(Math.PI / count / 2)) => turns(count).map(turn => (
  <path key={turn} d={`M100 100L${100 - spread} -500H${100 + spread}Z`} transform={`rotate(${turn} 100 100)`} fill={fill} />
));

const rings = (stroke, radii, strokeWidth = 14) => radii.map(r => (
  <circle key={r} cx="100" cy="100" r={r} stroke={stroke} strokeWidth={strokeWidth} />
));

const scatter = (points, draw) => points.map(([x, y, scale = 1, turn = 0]) => (
  <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`}>{draw}</g>
));

const star = <path d="M0-9L2.5-2.5 9 0 2.5 2.5 0 9-2.5 2.5-9 0-2.5-2.5Z" />;
const diamond = <path d="M0-16L11 0 0 16-11 0Z" />;

// The first colour fills the poster. The scene covers it from edge to edge.
const scenes = {
  spotify: ['#12c99a', rings('#0aa985', [62, 92, 122, 152, 182, 212])],
  trivia: ['#ffc53d', rays('#ff9a1f')],
  colours: ['#5a34d6', <>
    {['#ff5d5d', '#ff8a3c', '#ffc53d', '#2ee6a6', '#38b6ff', '#8b5cff'].map((fill, i) => (
      <path key={fill} d="M100 100L-245 -500H445Z" transform={`rotate(${i * 60} 100 100)`} fill={fill} opacity=".8" />
    ))}
  </>],
  mines: ['#2f8dff', <>
    {rings('#1f74e6', [58, 96, 134, 172, 210], 16)}
    <path d="M100 100L330 -60V-300H100Z" fill="#7cc4ff" opacity=".45" />
  </>],
  blackjack: ['#0fae6b', <g fill="#0a9159">{
    scatter([[24, 22], [76, 22], [128, 22], [180, 22], [50, 66], [102, 66], [154, 66], [206, 66], [24, 110], [76, 110],
      [128, 110], [180, 110], [50, 154], [102, 154], [154, 154], [-2, 154], [-2, 66], [24, 198], [76, 198], [128, 198], [180, 198]], diamond)
  }</g>],
  baccarat: ['#d3223f', rays('#b3143a', 16)],
  liars_dice: ['#ff8a3c', <g fill="#f0701f">
    {[-60, 0, 60, 120, 180, 240].map(y => <path key={y} d={`M-40 ${y}L10 ${y + 34} 60 ${y} 110 ${y + 34} 160 ${y} 210 ${y + 34} 260 ${y}V${y + 26}L210 ${y + 60} 160 ${y + 26} 110 ${y + 60} 60 ${y + 26} 10 ${y + 60}-40 ${y + 26}Z`} />)}
  </g>],
  crash: ['#3b22a8', <>
    <circle cx="164" cy="26" r="46" fill="#5a3bd6" />
    <circle cx="164" cy="26" r="29" fill="#7c5cf5" />
    <g fill="#fff4dc">{scatter([[22, 24, 1], [68, 52, .6], [104, 16, .7], [34, 92, .6], [182, 116, .9], [88, 116, .5], [16, 146, .7], [150, 168, .6]], star)}</g>
  </>],
  mini_golf: ['#1b0c4b', <>
    <circle cx="156" cy="34" r="30" fill="#ff7ab8" />
    <ellipse cx="156" cy="34" rx="50" ry="11" stroke="#ffc53d" strokeWidth="5" transform="rotate(-18 156 34)" />
    <path d="M-300 118H500V500H-300Z" fill="#0f8f78" />
    <g stroke="#2ee6a6" strokeWidth="3">
      {[-7, -5, -3, -1, 1, 3, 5, 7].map(x => <path key={x} d={`M${100 + x * 14} 118L${100 + x * 90} 400`} />)}
      <path d="M-300 118H500M-300 136H500M-300 164H500M-300 206H500" />
    </g>
  </>],
  chomp: ['#12093f', <>
    <g stroke="#3a7bff" strokeWidth="9" strokeLinejoin="round">
      {[[-150, -40], [-20, -40], [110, -40], [240, -40], [-85, 40], [45, 40], [175, 40], [-150, 120], [-20, 120], [110, 120], [240, 120], [-85, 200], [45, 200], [175, 200]].map(([x, y]) => (
        <rect key={x + ',' + y} x={x} y={y} width="96" height="46" rx="14" />
      ))}
    </g>
  </>],
  rps_royale: ['#ff5fa8', <g fill="#f0428f">
    {[-160, -100, -40, 20, 80, 140, 200, 260].map(x => <path key={x} d={`M${x} -60H${x + 30}L${x - 90} 300H${x - 120}Z`} />)}
  </g>],
  memory_royale: ['#8b5cff', <g fill="#7643f0">
    {turns(35).map((_, i) => <rect key={i} x={-8 + (i % 5) * 46} y={-30 + Math.floor(i / 5) * 46} width="34" height="34" rx="8" />)}
  </g>],
  colour_rush: ['#241654', <>
    {['#ff5d5d', '#38b6ff', '#2ee6a6', '#ffc53d'].map((fill, i) => (
      <path key={fill} d="M100 100L-100 -90H-60ZM100 100L-10 -120H20ZM100 100L70 -140H88Z" transform={`rotate(${i * 90 + 40} 100 100) scale(1.8) translate(-44 -44)`} fill={fill} />
    ))}
  </>],
  in_between: ['#19b9e8', <>
    <path d="M58 -80H142V360H58Z" fill="#5fe0ff" />
    <path d="M78 -80H122V360H78Z" fill="#b9f4ff" />
  </>],
};

const GamePoster = ({ game, children }) => {
  const [colour, scene] = scenes[game] ?? ['#5a34d6', rays('#4a27bd')];
  return (
    <span className="poster" style={{ backgroundColor: colour }}>
      <svg className="poster-scene" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
        {scene}
      </svg>
      <GameArtwork game={game} className="poster-art" />
      {children}
    </span>
  );
};

export default GamePoster;
