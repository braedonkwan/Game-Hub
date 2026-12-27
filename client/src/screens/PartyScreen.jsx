import React, { useState } from 'react';
import Screen from '../components/Screen';
import BuyIn, { useBuyIn } from '../components/BuyIn';
import GameArtwork from '../components/GameArtwork';
import useServerClock from '../hooks/useServerClock';
import { formatCurrency } from '../utils/colours';
import { DEFAULT_GAP_ROUNDS, MAX_GAP_ROUNDS, RUSH_COLOURS } from '../../../shared/protocol.mjs';
import { crashRisk, exitTime, MAX_FLIGHT_MS } from '../../../shared/crash.mjs';
import { Cards } from './CardTableScreen';
import './Party.css';

const games = {
  memory_royale: {
    title: 'Memory Royale',
    modes: { numbers: 'Numbers only', alphanumeric: 'Alphanumeric' },
    rules: ['Memorize a fresh sequence starting at three characters. Each round adds one character.',
      'Once it disappears, type it within 12 seconds. Uppercase and lowercase both work.',
      'Miss or run out of time and you are out. Last player wins. The remaining players tie if all miss or survive 20 rounds.'],
  },
  colour_rush: {
    title: 'Colour Rush',
    modes: { ink: 'Match the ink colour', word: 'Match the written word' },
    rules: ['If BLUE appears in red, choose red in ink mode or blue in word mode.',
      'Make one pick within five seconds. Faster correct picks earn up to 1,000 points. Misses score zero.',
      'Highest total wins the pot. Ties split it.'],
  },
  liars_dice: {
    title: "Liar's Dice",
    rules: ['Start with five private dice. Bid how many dice across the table show a face. Ones count as ones.',
      'Raise the quantity or keep it and raise the face. Challenge if you think there are fewer matches.',
      'A false bid costs the bidder one die. Otherwise the challenger loses one. Last player with dice wins.',
      'After 20 seconds you challenge automatically or open with one 1.'],
  },
  crash: {
    title: 'Crash',
    rules: ['Everyone shares one random crash time between 2 and 15 seconds after launch. The percentage shows how many flights would have crashed by now.',
      'Cash out once. The last exit received by the server before the crash wins the pot. Exits stay private until the crash.',
      'Exits in the same tenth of a second tie and split the pot. If nobody cashes out, buy-ins are refunded.'],
  },
  rps_royale: {
    title: 'Rock Paper Scissors Royale',
    rules: ['Choose secretly within 12 seconds. A timeout picks a random throw.',
      'Rock beats scissors, scissors beat paper, paper beats rock. If one or all three throws appear, everyone still in plays again.',
      'Losing throws are eliminated. Last player wins. Survivors split the pot after 20 rounds.'],
  },
  in_between: {
    title: 'In Between',
    rules: ['Bet 1–3 points that the third card lands strictly between the two shown. Ace is low and king is high.',
      'Inside wins your bet. Outside loses it. Matching either end loses double. Pass for zero. A timeout passes after 12 seconds.',
      'Highest total after the final round wins the pot. Ties split it. Points never change your buy-in.'],
  },
};

export function PartySetup({ data, players, survival, actions }) {
  const bet = useBuyIn(players, survival);
  const game = games[data.gameId];
  const adjustable = ['in_between', 'colour_rush'].includes(data.gameId);
  const [partyMode, setPartyMode] = useState(Object.keys(game.modes ?? {})[0]);
  const [maxRounds, setMaxRounds] = useState(DEFAULT_GAP_ROUNDS);
  return <Screen contentClassName={'vertical fade-in party party-setup ' + data.gameId}>
    <GameArtwork game={data.gameId} />
    <h1 className="title">{game.title}</h1>
    <ol>{game.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
    {game.modes && <label className="party-rounds party-mode">Mode
      <select value={partyMode} onChange={e => setPartyMode(e.target.value)}>
        {Object.entries(game.modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>}
    {adjustable && <label className="party-rounds">Rounds per pot
      <select value={maxRounds} onChange={e => setMaxRounds(Number(e.target.value))}>
        {Array.from({ length: MAX_GAP_ROUNDS }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select>
    </label>}
    <BuyIn bet={bet} />
    {data.error && <div role="alert">{data.error}</div>}
    {(bet.count < 2 || bet.count > 8) && <div role="status">This game needs 2–8 players.</div>}
    <button className="button" disabled={!bet.valid || bet.count < 2 || bet.count > 8}
      onClick={() => actions.startGame({ buyInCents: bet.cents, ...(game.modes ? { partyMode } : {}), ...(adjustable ? { maxRounds } : {}) })}>Start game</button>
    <button className="button button-small" onClick={actions.newGame}>Back to games</button>
  </Screen>;
}

function Dice({ dice }) {
  return <span className="party-dice">{dice.map((face, i) =>
    <span key={i} aria-label={'Die ' + face} role="img">{'⚀⚁⚂⚃⚄⚅'[face - 1]}</span>)}</span>;
}

function BidControls({ data, actions }) {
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

const signs = { rock: '✊ Rock', paper: '✋ Paper', scissors: '✌️ Scissors' };
const stakes = { pass: 'Pass', bet1: '1 pt', bet2: '2 pts', bet3: '3 pts' };

function Flight({ elapsed, canMove, move }) {
  const progress = Math.max(0, Math.min(1, elapsed / MAX_FLIGHT_MS));
  const x = 10 + progress * 280;
  const y = 92 - 80 * progress ** 2;
  return <>
    <div className="party-flight">
      <svg viewBox="0 0 300 100" aria-hidden="true">
        <path d={'M10 92 Q' + (x + 10) / 2 + ' 92 ' + x + ' ' + y} stroke="currentColor" strokeWidth="4" fill="none" />
        <circle cx={x} cy={y} r="6" fill="currentColor" />
      </svg>
      <strong>{elapsed < 0 ? 'Launch in ' + Math.ceil(-elapsed / 1000) : <>
        {(crashRisk(elapsed) * 100).toFixed(1)}%
        <small>Cumulative crash chance</small>
      </>}</strong>
    </div>
    {canMove && <button className="button" disabled={elapsed < 0} onClick={() => move('cash_out')}>Cash out</button>}
  </>;
}

function Recall({ data, move }) {
  const [answer, setAnswer] = useState('');
  const numeric = data.partyMode === 'numbers';
  const length = data.round + 2;
  return <form className="party-recall" onSubmit={event => {
    event.preventDefault();
    if (answer.length === length) move(answer);
  }}>
    <label>Recall {length} {numeric ? 'digits' : 'characters'}
      <input autoFocus autoComplete="off" spellCheck={false} inputMode={numeric ? 'numeric' : 'text'}
        value={answer} onChange={event => setAnswer(event.target.value.toUpperCase()
          .replace(numeric ? /[^0-9]/g : /[^A-Z0-9]/g, '').slice(0, length))} />
    </label>
    <button className="button" disabled={answer.length !== length}>Lock in</button>
  </form>;
}

function Rush({ data, canMove, move }) {
  return <>
    <strong>{games.colour_rush.modes[data.partyMode]}</strong>
    <div className={'rush-word rush-' + data.ink} aria-label={data.word + ' in ' + data.ink}>{data.word}</div>
    <div className="party-actions">
      {RUSH_COLOURS.map(colour => <button key={colour} className={'rush-pick rush-' + colour}
        disabled={!canMove} onClick={() => move(colour)}>{colour}</button>)}
    </div>
  </>;
}

function playerStatus(p, gameId, show, current) {
  if (gameId === 'memory_royale') return p.result || (p.locked ? 'Locked' : 'In play');
  if (gameId === 'colour_rush') return p.score + ' pts \u00b7 ' + (p.result || (p.locked ? 'Locked' : 'Choosing'));
  if (gameId === 'crash') return p.score ? 'Out at ' + exitTime(p.score) : show ? 'Crashed' : 'In flight';
  if (gameId === 'liars_dice') return p.score + (p.score === 1 ? ' die' : ' dice') +
    (p.result ? ' · ' + p.result : current === p.username ? ' · Bidding' : '');
  const label = signs[p.result] || stakes[p.result] || p.result || (p.locked ? 'Locked' : 'Choosing');
  return (gameId === 'in_between' ? p.score + ' pts · ' : '') + label;
}

export function PartyRound({ data, actions, username, canMove, leader, done }) {
  const { gameId, roundId, players, current, bid, cards, round, startedAt, deadlineAt, serverSentAt, revealing } = data;
  const mine = p => p.username.toLowerCase() === username?.toLowerCase();
  const self = players.find(mine);
  const show = done || revealing;
  const { now, receivedAt } = useServerClock({ serverSentAt, deadlineAt, snapshotId: roundId, enabled: !done, intervalMs: gameId === 'crash' ? 50 : 250 });
  const time = serverSentAt + now - receivedAt;
  const seconds = Math.max(0, Math.ceil((deadlineAt - time) / 1000));
  const move = choice => actions.partyMove(choice, roundId);
  const winners = players.filter(p => p.winner);
  const choices = gameId === 'rps_royale' ? signs : stakes;
  const dice = gameId === 'liars_dice';
  const crash = gameId === 'crash';
  return <Screen contentClassName={'vertical fade-in party party-table ' + gameId}>
    <div className="screen-kicker">{games[gameId].title}</div>
    <div className="party-info">
      <strong>Pot {formatCurrency(data.potCents)}</strong>
      {!crash && <span>Round {round}{data.maxRounds ? ' / ' + data.maxRounds : ''}</span>}
      {!done && !crash && <span>{revealing ? 'Next in ' : ''}{seconds}s</span>}
    </div>
    {done && winners.length > 0 && <h2>{winners.map(p => p.username).join(', ')}{winners.length === 1 ? ' wins!' : ' tied'}</h2>}
    {dice && <div className="party-focus">
      {bid ? <strong>{bid.username} bid {bid.quantity} × {bid.face}</strong> : <strong>Opening bid</strong>}
      {!show && <div>{canMove ? 'Your turn' : current + ' to bid'} · {players.reduce((n, p) => n + p.score, 0)} dice in play</div>}
      {!show && self?.active && <div>Your dice <Dice dice={self.dice} /></div>}
    </div>}
    {gameId === 'in_between' && <div className="party-posts">
      <Cards cards={[cards[0]]} /><Cards cards={cards.slice(2)} hidden={!show} /><Cards cards={[cards[1]]} />
    </div>}
    {data.message && <strong role="status">{data.message}</strong>}
    {data.error && <div role="alert">{data.error}</div>}
    {crash && !done && <Flight elapsed={time - startedAt} canMove={canMove} move={move} />}
    {canMove && dice && <BidControls key={roundId} data={data} actions={actions} />}
    {data.sequence && <div className="party-focus">Memorize
      <strong className="memory-sequence">{data.sequence}</strong>
    </div>}
    {canMove && gameId === 'memory_royale' && <Recall key={roundId} data={data} move={move} />}
    {gameId === 'colour_rush' && <Rush data={data} canMove={canMove} move={move} />}
    {canMove && !dice && !crash && !games[gameId].modes && <>
      <strong>{gameId === 'in_between' ? 'Bet on the gap · Ace low' : 'Choose your throw'}</strong>
      <div className="party-actions">{Object.entries(choices).map(([key, text]) =>
        <button className="button" key={key} onClick={() => move(key)}>{text}</button>)}</div>
    </>}
    {!show && !canMove && (!self?.active || self.locked) && <small role="status">
      {!self?.active ? 'Spectating' : crash ? 'Cashed out at ' + exitTime(self.score) : 'Choice locked · Waiting for the table'}
    </small>}
    <ul>{players.map(p => <li key={p.username} className={p.winner || p.username === current ? 'featured' : ''}>
      <b>{p.username}{mine(p) && ' (you)'}</b>
      <span>{playerStatus(p, gameId, show, current)}{p.payoutCents > 0 && ' · Paid ' + formatCurrency(p.payoutCents)}</span>
      {show && p.dice.length > 0 && <Dice dice={p.dice} />}
    </li>)}</ul>
    {done && (leader ? <>
      <button className="button" onClick={actions.playAgain}>Play again</button>
      <div className="party-actions">
        <button className="button button-small" onClick={actions.setupGame}>Settings</button>
        <button className="button button-small" onClick={actions.newGame}>Back to games</button>
      </div>
    </> : <small>Waiting for the host</small>)}
  </Screen>;
}
