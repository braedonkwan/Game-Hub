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
      ) : game === 'colours' ? (
        <g transform="translate(120 80) rotate(-12) translate(-120 -80)">
          {['#ff8e85', '#ffba77', '#f3df85', '#b5e48a', '#8bc9f5', '#b9a0ed'].map((color, i) => (
            <rect key={color} x={53 + (i % 3) * 46} y={34 + Math.floor(i / 3) * 47} width="38" height="38" rx="11" fill={color} />
          ))}
          <circle cx="180" cy="111" r="24" className="art-chip" />
          <circle cx="180" cy="111" r="16" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
          <path d="m178 103 5 8-5 8-5-8 5-8Z" fill="currentColor" />
        </g>
      ) : (
        <>
          <rect x="51" y="43" width="138" height="85" rx="28" stroke="currentColor" strokeWidth="5" />
          <path d="M86 67v34m-17-17h34" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
          <circle cx="148" cy="75" r="6" fill="currentColor" />
          <circle cx="164" cy="94" r="6" fill="currentColor" />
        </>
      )}
    </svg>
  </span>
);

export default GameArtwork;
