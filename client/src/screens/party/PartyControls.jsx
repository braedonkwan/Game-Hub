import React, { useState } from 'react';
import { crashRisk, MAX_FLIGHT_MS } from '../../../../shared/crash.mjs';
import { RUSH_COLOURS } from '../../../../shared/protocol.mjs';
import { PARTY_GAMES } from './partyGames';

const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

export function Dice({ dice }) {
  return <span className="party-dice">{dice.map((face, i) =>
    <svg key={i} viewBox="-20 -20 40 40" role="img" aria-label={'Die ' + face} style={{ '--order': i }}>
      {PIPS[face]?.map(([x, y]) => <circle key={x + ',' + y} cx={x * 10} cy={y * 10} r="4.3" />)}
    </svg>)}</span>;
}

export function BidControls({ data, actions }) {
  const { bid, players, roundId } = data;
  const count = players.reduce((sum, p) => sum + p.score, 0);
  const min = bid ? bid.quantity + Number(bid.face === 6) : 1;
  const [quantity, setQuantity] = useState(min);
  const [face, setFace] = useState(bid && min === bid.quantity ? bid.face + 1 : 1);
  return <div className="party-bid">
    {min <= count && <>
      <label>Quantity
        <select value={quantity} onChange={e => {
          const n = Number(e.target.value);
          setQuantity(n);
          if (n === bid?.quantity && face <= bid.face) setFace(bid.face + 1);
        }}>
          {Array.from({ length: count - min + 1 }, (_, i) => <option key={i}>{min + i}</option>)}
        </select>
      </label>
      <label>Face
        <select value={face} onChange={e => setFace(Number(e.target.value))}>
          {[1,2,3,4,5,6].map(n => <option key={n} disabled={quantity === bid?.quantity && n <= bid.face}>{n}</option>)}
        </select>
      </label>
      <button className="button" onClick={() => actions.diceBid(quantity, face, roundId)}>{bid ? 'Raise' : 'Bid'}</button>
    </>}
    {bid && <button className="button button-small" onClick={() => actions.partyMove('challenge', roundId)}>Challenge</button>}
  </div>;
}

export function Flight({ elapsed, canMove, move }) {
  const progress = Math.max(0, Math.min(1, elapsed / MAX_FLIGHT_MS));
  const x = 10 + progress * 280;
  const y = 92 - 80 * progress ** 2;
  return <>
    <div className="party-flight">
      <svg viewBox="0 0 300 100" aria-hidden="true">
        <path d={'M10 92 Q' + (x + 10) / 2 + ' 92 ' + x + ' ' + y + 'V100H10Z'} fill="currentColor" opacity=".16" />
        <path d={'M10 92 Q' + (x + 10) / 2 + ' 92 ' + x + ' ' + y} stroke="currentColor" strokeWidth="4" strokeLinecap="round" fill="none" />
        <g transform={'translate(' + x + ' ' + y + ') rotate(' + (90 - 60 * progress) + ')'} stroke="#170d33" strokeWidth="1.5" strokeLinejoin="round">
          <path className="art-flame" d="M-3 7Q-4 13 0 18Q4 13 3 7Z" fill="#ff8a3c" />
          <path d="M-4 1L-9 6V10L-3 7ZM4 1L9 6V10L3 7Z" fill="#ff5d5d" />
          <path d="M0-12C5-8 6-1 4 8H-4C-6-1-5-8 0-12Z" fill="#fff4dc" />
          <circle cy="-1" r="2.5" fill="#38b6ff" />
        </g>
      </svg>
      <strong>{elapsed < 0 ? 'Launch in ' + Math.ceil(-elapsed / 1000) : <>
        {(crashRisk(elapsed) * 100).toFixed(1)}%
        <small>Cumulative crash chance</small>
      </>}</strong>
    </div>
    {canMove && <button className="button" disabled={elapsed < 0} onClick={() => move('cash_out')}>Cash out</button>}
  </>;
}

export function Recall({ data, move }) {
  const [answer, setAnswer] = useState('');
  const numeric = data.partyMode === 'numbers';
  const length = data.round + 2;
  return <form className="party-recall" onSubmit={event => {
    event.preventDefault();
    if (answer.length === length) move(answer);
  }}>
    <label>Recall {length} {numeric ? 'digits' : 'characters'}
      <input autoFocus onPaste={event => event.preventDefault()} onDrop={event => event.preventDefault()} autoComplete="off" spellCheck={false} inputMode={numeric ? 'numeric' : 'text'}
        value={answer} onChange={event => setAnswer(event.target.value.toUpperCase()
          .replace(numeric ? /[^0-9]/g : /[^A-Z0-9]/g, '').slice(0, length))} />
    </label>
    <button className="button" disabled={answer.length !== length}>Lock in</button>
  </form>;
}

export function Rush({ data, canMove, move }) {
  return <>
    <strong>{PARTY_GAMES.colour_rush.modes[data.partyMode]}</strong>
    <div className={'rush-word rush-' + data.ink} aria-label={data.word + ' in ' + data.ink}>{data.word}</div>
    <div className="party-actions">
      {RUSH_COLOURS.map(colour => <button key={colour} className={'rush-pick rush-' + colour}
        disabled={!canMove} onClick={() => move(colour)}>{colour}</button>)}
    </div>
  </>;
}
