import React from 'react';

const INK = '#170d33';
const CREAM = '#fff4dc';
const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' };
const display = { fontFamily: "'Bowlby One', 'Arial Black', sans-serif", textAnchor: 'middle' };

const suits = {
  spade: 'M0-20C7-10 20-4 20 7C20 17 8 19 3 12L7 22H-7L-3 12C-8 19-20 17-20 7C-20-4-7-10 0-20Z',
  heart: 'M0 20C-8 11-21 3-21-8C-21-21-5-22 0-10C5-22 21-21 21-8C21 3 8 11 0 20Z',
};

const Card = ({ x, y, turn = 0, rank, suit, red, fill = CREAM }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect x="-36" y="-51" width="72" height="102" rx="11" fill={fill} {...line} />
    {suit ? (
      <>
        <text x="-20" y="-24" fontSize="23" fill={red ? '#e0314f' : INK} {...display}>{rank}</text>
        <path d={suits[suit]} transform="translate(4 14) scale(1.15)" fill={red ? '#e0314f' : INK} />
      </>
    ) : (
      <text y="17" fontSize="46" fill={red ? '#e0314f' : INK} {...display}>{rank}</text>
    )}
  </g>
);

const Die = ({ x, y, turn, pips, fill, shade }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect x="-37" y="-37" width="74" height="74" rx="17" fill={fill} {...line} />
    <path d="M-34 20V22A12 12 0 0 0-22 34H22A12 12 0 0 0 34 22V14C20 27-14 29-34 20Z" fill={shade} />
    {pips.map(([px, py]) => <circle key={`${px}${py}`} cx={px * 19} cy={py * 19} r="7.5" fill={INK} />)}
  </g>
);

// Each object sits on a 240 by 160 stage so it can fill a poster or a setup header.
const artwork = {
  spotify: (
    <>
      <circle cx="120" cy="80" r="73" fill="#2a1a5e" {...line} />
      {[60, 49, 38].map(r => <circle key={r} cx="120" cy="80" r={r} stroke="#5b3fb8" strokeWidth="3" />)}
      <path d="M77 37A61 61 0 0 1 106 20L111 42A39 39 0 0 0 93 53ZM163 123A61 61 0 0 1 134 140L129 118A39 39 0 0 0 147 107Z" fill="#a992ff" opacity=".75" />
      <circle cx="120" cy="80" r="27" fill="#ff5fa8" {...line} />
      <path d="M97 87A24 24 0 0 0 143 87Z" fill="#ffc53d" />
      <circle cx="120" cy="80" r="6" fill={INK} />
      <g className="art-arm">
        <path d="M204 18V67L163 101" stroke={INK} strokeWidth="15" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M204 18V67L163 101" stroke={CREAM} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="204" cy="18" r="11" fill="#ffc53d" {...line} />
        <rect x="149" y="92" width="25" height="17" rx="5" transform="rotate(-40 161 100)" fill="#ffc53d" {...line} />
      </g>
    </>
  ),
  trivia: (
    <g transform="rotate(-7 120 80)">
      {[['#ff5fa8', 9], ['#8b5cff', 0]].map(([fill, shift]) => (
        <g key={fill} transform={`translate(${shift} ${shift})`} fill={fill} {...line} strokeWidth="6">
          <path d="M72 58C69 18 96 3 125 4C157 5 176 23 174 50C172 74 155 82 142 90V104H100V82C100 66 134 66 134 50C134 37 109 37 109 58Z" />
          <circle cx="121" cy="134" r="20" />
        </g>
      ))}
      <path d="M87 45C88 26 102 17 120 16" stroke="#d9c7ff" strokeWidth="8" strokeLinecap="round" />
      <path d="M111 129A11 11 0 0 1 119 122" stroke="#d9c7ff" strokeWidth="6" strokeLinecap="round" />
    </g>
  ),
  colours: (
    <g transform="rotate(-10 120 80)">
      <circle cx="120" cy="87" r="70" fill={INK} />
      <circle cx="120" cy="80" r="70" fill={CREAM} {...line} />
      {['#ff5d5d', '#ff8a3c', '#ffc53d', '#2ee6a6', '#38b6ff', '#8b5cff'].map((fill, i) => (
        <path key={fill} d="M120 80L87.5 23.7A65 65 0 0 1 152.5 23.7Z" transform={`rotate(${i * 60} 120 80)`} fill={fill} />
      ))}
      {[0, 60, 120, 180, 240, 300].map(turn => (
        <rect key={turn} x="113" y="12" width="14" height="19" rx="3" transform={`rotate(${turn + 30} 120 80)`} fill={CREAM} />
      ))}
      <circle cx="120" cy="80" r="31" fill={CREAM} {...line} />
      <path d="M120 58l6.5 14.5 15.5 1.6-11.7 10.3 3.4 15.3-13.7-8-13.7 8 3.4-15.3L98 74.1l15.5-1.6Z" fill={INK} />
    </g>
  ),
  mines: (
    <>
      {[0, 45, 90, 135].map(turn => (
        <path key={turn} d="M120 17V159" transform={`rotate(${turn + 12} 120 88)`} stroke={INK} strokeWidth="19" strokeLinecap="round" />
      ))}
      <path d="M139 40C145 18 160 14 176 23" stroke={INK} strokeWidth="13" strokeLinecap="round" />
      <path d="M139 40C145 18 160 14 176 23" stroke={CREAM} strokeWidth="5" strokeLinecap="round" />
      <circle cx="120" cy="88" r="54" fill="#3b2a80" {...line} />
      <path d="M71 102A51 51 0 0 0 169 102C151 125 96 128 71 102Z" fill="#241654" />
      <path d="M83 77C86 63 95 55 106 52" stroke="#a992ff" strokeWidth="9" strokeLinecap="round" />
      <path d="M103 81l14 14m0-14-14 14M130 81l14 14m0-14-14 14" stroke="#ff5d5d" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M107 114Q123 104 139 114" stroke="#ff5d5d" strokeWidth="6" strokeLinecap="round" />
      <g className="art-spark">
        <path d="M182 2l6 13 14-5-5 14 13 6-13 6 5 14-14-5-6 13-6-13-14 5 5-14-13-6 13-6-5-14 14 5Z" fill="#ffc53d" {...line} strokeWidth="4" />
        <circle cx="182" cy="30" r="8" fill="#fff" />
      </g>
    </>
  ),
  blackjack: (
    <>
      <Card x={86} y={84} turn={-15} rank="A" suit="spade" />
      <Card x={150} y={80} turn={11} rank="J" suit="heart" red />
    </>
  ),
  baccarat: (
    <>
      <ellipse cx="120" cy="138" rx="66" ry="15" fill={INK} opacity=".35" />
      <g transform="rotate(-9 120 78)">
        <circle cx="120" cy="86" r="66" fill="#a86407" {...line} />
        <circle cx="120" cy="77" r="66" fill="#ffc53d" {...line} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map(turn => (
          <rect key={turn} x="111" y="14" width="18" height="15" rx="2" transform={`rotate(${turn} 120 77)`} fill="#d3223f" />
        ))}
        <circle cx="120" cy="77" r="46" fill={CREAM} {...line} />
        <text x="120" y="102" fontSize="70" fill="#d3223f" {...display}>9</text>
      </g>
    </>
  ),
  liars_dice: (
    <>
      <Die x={78} y={91} turn={-15} fill={CREAM} shade="#ecc9a1" pips={[[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]} />
      <Die x={162} y={74} turn={13} fill="#ff5d5d" shade="#c92f55" pips={[[-1, -1], [0, 0], [1, 1]]} />
    </>
  ),
  crash: (
    <>
      <path d="M14 142C70 143 112 122 138 88" stroke={INK} strokeWidth="20" strokeLinecap="round" />
      <path d="M14 142C70 143 112 122 138 88" stroke="#ffc53d" strokeWidth="10" strokeLinecap="round" />
      <g transform="translate(163 61) rotate(43)">
        <path className="art-flame" d="M-17 39Q-19 64 0 82Q19 64 17 39Z" fill="#ff8a3c" {...line} />
        <path d="M-8 40Q-8 54 0 62Q8 54 8 40Z" fill="#fff0a8" />
        <path d="M-23 10L-43 32V48L-20 38ZM23 10L43 32V48L20 38Z" fill="#ff5d5d" {...line} />
        <path d="M0-57C23-37 29-9 22 40H-22C-29-9-23-37 0-57Z" fill={CREAM} {...line} />
        <path d="M0-57C12-47 19-35 23-20H-23C-19-35-12-47 0-57Z" fill="#ff5d5d" {...line} />
        <circle cy="3" r="12" fill="#38b6ff" {...line} />
      </g>
    </>
  ),
  mini_golf: (
    <>
      <ellipse cx="150" cy="132" rx="44" ry="13" fill={INK} />
      <path d="M150 132V14" stroke={INK} strokeWidth="15" strokeLinecap="round" />
      <path d="M150 132V14" stroke={CREAM} strokeWidth="6" strokeLinecap="round" />
      <path d="M153 14L214 36L153 60Z" fill="#ff5fa8" {...line} />
      <path d="M14 78C34 92 40 104 48 112" stroke="#ffc53d" strokeWidth="9" strokeLinecap="round" strokeDasharray="2 17" />
      <circle cx="78" cy="116" r="31" fill={CREAM} {...line} />
      <path d="M52 130A31 31 0 0 0 106 128C94 138 66 140 52 130Z" fill="#d9c7ff" />
      <g fill="#a992ff"><circle cx="68" cy="106" r="4" /><circle cx="84" cy="101" r="4" /><circle cx="79" cy="116" r="4" /><circle cx="95" cy="114" r="4" /></g>
    </>
  ),
  chomp: (
    <>
      <path d="M112 38A46 46 0 1 0 112 112L72 75Z" fill="#ffd23f" {...line} />
      <circle cx="74" cy="47" r="6.5" fill={INK} />
      <g fill={CREAM} stroke={INK} strokeWidth="4"><circle cx="112" cy="75" r="8" /><circle cx="137" cy="75" r="8" /></g>
      <path d="M158 124V66A32 32 0 0 1 222 66V124L211 113 200.5 124 190 113 179.5 124 169 113Z" fill="#ff4d6d" {...line} />
      <circle cx="177" cy="68" r="10" fill="#fff" /><circle cx="202" cy="68" r="10" fill="#fff" />
      <circle cx="173" cy="70" r="5" fill={INK} /><circle cx="198" cy="70" r="5" fill={INK} />
    </>
  ),
  rps_royale: (
    <>
      <path d="M22 106L31 72L61 56L93 69L101 101L83 128L43 131Z" fill="#a992ff" {...line} />
      <path d="M31 72L61 56L93 69L65 84Z" fill="#d9c7ff" />
      <path d="M65 84L83 128L43 131L24 107Z" fill="#7f62e0" />
      <g transform="rotate(9 128 52)">
        <path d="M96 10H143L163 30V97H96Z" fill={CREAM} {...line} />
        <path d="M143 10V30H163Z" fill="#ffc53d" {...line} />
        <path d="M109 46H149M109 61H149M109 76H134" stroke="#38b6ff" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g transform="translate(183 95) rotate(24)">
        <path d="M-8 12L15-60L4-64L-15 6ZM8 12L-15-60L-4-64L15 6Z" fill="#eef4ff" {...line} />
        <circle cx="-16" cy="27" r="14" fill="none" stroke={INK} strokeWidth="18" />
        <circle cx="16" cy="27" r="14" fill="none" stroke={INK} strokeWidth="18" />
        <circle cx="-16" cy="27" r="14" fill="none" stroke="#ff5d5d" strokeWidth="9" />
        <circle cx="16" cy="27" r="14" fill="none" stroke="#ff5d5d" strokeWidth="9" />
        <circle r="5" fill={INK} />
      </g>
    </>
  ),
  memory_royale: (
    <>
      <Card x={62} y={98} turn={-13} rank="7" fill="#ffc53d" />
      <Card x={178} y={98} turn={13} rank="K" fill="#2ee6a6" />
      <Card x={120} y={92} rank="?" />
      <path d="M82 45L77 8L100 25L120 1L140 25L163 8L158 45Z" fill="#ffc53d" {...line} />
      <path d="M85 37H155" stroke="#ff5fa8" strokeWidth="7" />
    </>
  ),
  colour_rush: (
    <>
      <g transform="rotate(-8 120 80)">
        {['#ff5d5d', '#38b6ff', '#2ee6a6', '#ffc53d'].map((fill, i) => (
          <rect key={fill} x={49 + (i % 2) * 74} y={9 + Math.floor(i / 2) * 74} width="68" height="68" rx="16" fill={fill} {...line} />
        ))}
      </g>
      <path d="M137 5L79 90H112L98 157L165 65H128Z" fill={CREAM} {...line} strokeWidth="6" />
    </>
  ),
  in_between: (
    <>
      <Card x={49} y={88} turn={-7} rank="2" red />
      <Card x={191} y={88} turn={7} rank="K" />
      <g transform="translate(120 72)">
        <rect x="-41" y="-59" width="82" height="118" rx="13" fill="#8b5cff" {...line} />
        <rect x="-30" y="-48" width="60" height="96" rx="7" stroke="#d9c7ff" strokeWidth="4" strokeDasharray="7 7" />
        <text y="22" fontSize="58" fill="#ffc53d" {...display}>?</text>
      </g>
    </>
  ),
};

const GameArtwork = ({ game, className = '' }) => (
  <span className={`game-artwork game-artwork--${game} ${className}`.trim()} aria-hidden="true">
    <svg viewBox="0 0 240 160" fill="none">{artwork[game]}</svg>
  </span>
);

export default GameArtwork;
