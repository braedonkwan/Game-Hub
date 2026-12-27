import React from 'react';

const GameArtwork = ({ game = 'hub', className = '' }) => (
  <span className={`game-artwork game-artwork--${game} ${className}`.trim()} aria-hidden="true">
    <svg viewBox="0 0 240 160" fill="none">
      {game === 'spotify' ? (
        <>
          <circle cx="133" cy="78" r="58" className="art-record" />
          <circle cx="133" cy="78" r="43" className="art-record-groove" />
          <circle cx="133" cy="78" r="30" className="art-record-groove" />
          <circle cx="133" cy="78" r="17" fill="currentColor" />
          <circle cx="133" cy="78" r="5" className="art-record-hole" />
          <rect x="39" y="65" width="9" height="35" rx="4.5" fill="currentColor" />
          <rect x="54" y="48" width="9" height="69" rx="4.5" fill="currentColor" />
          <rect x="69" y="36" width="9" height="93" rx="4.5" fill="currentColor" />
          <rect x="84" y="57" width="9" height="50" rx="4.5" fill="currentColor" />
          <path d="m181 25 14-8m-3 31 15 2" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        </>
      ) : game === 'trivia' ? (
        <>
          <rect x="43" y="34" width="143" height="101" rx="24" className="art-trivia-shadow" transform="rotate(-9 43 34)" />
          <path d="M63 29h113a18 18 0 0 1 18 18v65a18 18 0 0 1-18 18h-53l-26 18v-18H63a18 18 0 0 1-18-18V47a18 18 0 0 1 18-18Z" fill="currentColor" />
          <path d="M107 66c0-19 30-20 30-1 0 13-17 13-17 25" className="art-trivia-ink" strokeWidth="9" strokeLinecap="round" />
          <circle cx="120" cy="107" r="5" className="art-trivia-dot" />
          <path d="m197 19 3 8 9 3-9 3-3 9-3-9-9-3 9-3 3-8Z" fill="currentColor" />
          <circle cx="28" cy="98" r="5" fill="currentColor" />
        </>
      ) : game === 'liars_dice' ? (
        <g transform="rotate(-14 120 80)">
          <rect x="48" y="14" width="126" height="126" rx="25" fill="#ffc76b" />
          <rect x="58" y="24" width="126" height="126" rx="25" fill="#fff3cc" />
          {[[88,54],[154,54],[121,87],[88,120],[154,120]].map(([x,y]) =>
            <circle key={x + '-' + y} cx={x} cy={y} r="12" fill="#492764" />)}
        </g>
      ) : game === 'crash' ? (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 134Q122 130 174 37" stroke="#6ffad4" strokeWidth="13"/>
          <path d="M147 42L186 18L180 65Z" fill="#6ffad4" />
          <path d="M183 80L193 115L205 98L219 138" stroke="#ff7790" strokeWidth="9"/>
        </g>
      ) : game === 'rps_royale' ? (
        <g fontSize="61" fontFamily="Segoe UI Emoji, sans-serif" fill="#ffcc77" textAnchor="middle">
          <text x="57" y="105">✊</text><text x="120" y="75">✋</text><text x="183" y="105">✌️</text>
        </g>
      ) : game === 'memory_royale' ? (
        <g transform="rotate(-8 120 80)" textAnchor="middle" fontSize="46" fontWeight="900">
          {['7','A','?'].map((symbol,i) => <g key={symbol} transform={'translate(' + (14 + i*73) + ' 36)'}>
            <rect width="65" height="88" rx="14" fill={i === 2 ? '#ffc776' : '#e5dbff'} />
            <text x="32" y="60" fill="#392460">{symbol}</text>
          </g>)}
        </g>
      ) : game === 'colour_rush' ? (
        <g transform="rotate(10 120 80)">
          {['#ff717e','#65acff','#51e59e','#ffda58'].map((fill,i) =>
            <rect key={fill} x={51 + i%2*73} y={11 + Math.floor(i/2)*73} width="65" height="65" rx="17" fill={fill} />)}
          <path d="M113 68l14 62 12-18 23 22 11-12-22-21 20-9Z" fill="white" stroke="#172449" strokeWidth="5" strokeLinejoin="round"/>
        </g>
      ) : game === 'in_between' ? (
        <g textAnchor="middle" fontSize="46" fontWeight="bold">
          {['2','?','K'].map((rank, i) => <g key={rank} transform={'translate(' + (7 + i * 77) + ' ' + (i === 1 ? 15 : 37) + ')'}>
            <rect width="70" height="103" rx="10" fill={i === 1 ? '#9874fa' : '#fff8eb'} />
            <text x="35" y="67" fill={['#b53050','#fff','#25234d'][i]}>{rank}</text>
          </g>)}
        </g>
      ) : game === 'baccarat' ? (
        <g transform="rotate(-12 120 80)">
          <circle cx="120" cy="80" r="68" fill="#722047" stroke="#f8cb7f" strokeWidth="5" />
          <circle cx="120" cy="80" r="58" stroke="#ffe0a1" strokeWidth="10" strokeDasharray="13 13" />
          <circle cx="120" cy="80" r="46" fill="#481530" stroke="#ffc7d9" strokeWidth="2" />
          <text x="120" y="106" fontFamily="Georgia,serif" fontSize="84" fontWeight="bold" textAnchor="middle" fill="#ffe0a1">9</text>
        </g>
      ) : game === 'blackjack' ? (
        <>
          {['♠', '♥'].map((suit, i) => (
            <g key={suit} transform={i ? 'translate(114 14) rotate(13 40 60)' : 'translate(43 23) rotate(-14 40 60)'}>
              <rect width="84" height="114" rx="10" fill="#fff9e9" stroke="#19364b" strokeWidth="3" />
              <g fill={i ? '#c53255' : '#19364b'} fontWeight="bold">
                <text x="8" y="25" fontSize="21">{i ? 'A' : 'K'}</text>
                <text x="42" y="81" textAnchor="middle" fontSize="58">{suit}</text>
              </g>
            </g>
          ))}
        </>
      ) : game === 'mines' ? (
        <g transform="rotate(-15 120 80)">
          <path d="M120 49V35Q120 12 153 26" stroke="currentColor" strokeWidth="7" />
          <path d="M168 5l4 14 15 5-15 4-4 15-5-15-15-4 15-5Z" fill="currentColor" />
          <rect x="101" y="36" width="38" height="22" rx="6" fill="currentColor" />
          <circle cx="120" cy="95" r="50" fill="currentColor" />
          <path d="M87 89q3-17 20-23" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
          <path d="M107 116l28-28m-28 0 28 28" stroke="#131539" strokeWidth="10" strokeLinecap="round" />
        </g>
      ) : game === 'colours' ? (
        <g transform="translate(120 80) rotate(-12) translate(-120 -80)">
          {[1, .8, .6, .6, .8, 1].map((opacity, i) => (
            <rect key={i} x={53 + (i % 3) * 46} y={34 + Math.floor(i / 3) * 47} width="38" height="38" rx="11" fill="currentColor" opacity={opacity} />
          ))}
          <circle cx="180" cy="111" r="24" className="art-chip" />
          <circle cx="180" cy="111" r="16" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
          <path d="m178 103 5 8-5 8-5-8 5-8Z" fill="currentColor" />
        </g>
      ) : (
        <>
          <defs>
            <linearGradient id="pad-shell" x2=".35" y2="1">
              <stop stopColor="#fff" /><stop offset=".55" stopColor="#ddd8ff" /><stop offset="1" stopColor="#9890ff" />
            </linearGradient>
          </defs>
          <ellipse cx="119" cy="84" rx="116" ry="35" transform="rotate(13 119 84)" stroke="#bb92ff" strokeWidth="1.6" />
          <g transform="rotate(-12 120 80)">
            <path id="pad-edge" d="M51 65Q57 28 89 34Q121 40 151 34Q184 29 190 66L201 116Q203 146 179 141Q170 140 149 114H91Q72 141 60 141Q34 144 40 113Z" fill="#7255de" stroke="#26164e" strokeWidth="4" />
            <use href="#pad-edge" y="-9" style={{ filter: 'brightness(1.1)' }} />
            <path d="M51 56Q57 19 89 25Q121 31 151 25Q184 20 190 57L201 107Q203 137 179 132Q170 131 149 105H91Q72 132 60 132Q34 135 40 104Z" fill="url(#pad-shell)" stroke="#fff" strokeWidth="2" />
            <circle cx="83" cy="64" r="24" fill="#9188e4" />
            <path d="M83 50v28M69 64h28" stroke="#23194a" strokeWidth="12" strokeLinecap="round" />
            <rect x="111" y="45" width="18" height="6" rx="3" fill="#6446c2" />
            {['#9873ff','#d4c1ff','#7751eb','#b397ff'].map((fill,i) => (
              <g key={fill} transform={`translate(${[157,171,157,143][i]} ${[49,63,77,63][i]})`}>
                <circle r="9" cy="2" fill="#322565" /><circle r="8" fill={fill} /><circle r="2" cx="-2" cy="-3" fill="#fff9" />
              </g>
            ))}
            {[106,134].map(x => <g key={x}><circle cx={x} cy="91" r="12" fill="#6c5eb8" /><circle cx={x} cy="88" r="10" fill="#2d225c" /></g>)}
          </g>
          <path d="M31 19v22M20 30h22M211 121v16M203 129h16" stroke="#eee6ff" strokeWidth="5" strokeLinecap="round" />
          <path d="M197 2l4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" fill="#d2bdff" />
          <circle cx="18" cy="98" r="6" stroke="#ac88ff" strokeWidth="4" />
        </>
      )}
    </svg>
  </span>
);

export default GameArtwork;
