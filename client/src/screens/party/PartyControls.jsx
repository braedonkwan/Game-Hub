import React, { useState } from 'react';
import { RUSH_COLOURS } from '../../../../shared/protocol.mjs';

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

// The icon and shape carry the rule. A colour here would look like one of the answers.
const RUSH_CUES = {
  ink: ['Ink colour', <path key="ink" d="M12 2C16 8 19 11 19 15A7 7 0 0 1 5 15C5 11 8 8 12 2Z" />],
  word: ['Written word', <path key="word" d="M3 4H21V9H18V7.5H14V18.5H16.5V21H7.5V18.5H10V7.5H6V9H3Z" />],
};

export function Rush({ data, canMove, move }) {
  const [label, icon] = RUSH_CUES[data.rule];
  return <>
    <div key={data.round} className={'rush-cue rush-cue--' + data.rule}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
      <span>Pick the <strong>{label}</strong></span>
    </div>
    <div className={'rush-word rush-' + data.ink} aria-label={data.word + ' in ' + data.ink}>{data.word}</div>
    <div className="party-actions">
      {RUSH_COLOURS.map(colour => <button key={colour} className={'rush-pick rush-' + colour}
        disabled={!canMove} onClick={() => move(colour)}>{colour}</button>)}
    </div>
  </>;
}
