import React, { useState } from 'react';
import Screen from '../components/Screen';
import BuyIn, { useBuyIn } from '../components/BuyIn';
import GameArtwork from '../components/GameArtwork';
import useServerClock from '../hooks/useServerClock';
import { formatCurrency } from '../utils/colours';
import { multiplier } from '../../../shared/crash.mjs';
import { Cards } from './CardTableScreen';
import './Party.css';

const games = {
  liars_dice: {
    title: "Liar's Dice",
    rules: ['Start with five private dice. Bid how many dice across the table show a face. Ones count as ones.',
      'Raise the quantity or keep it and raise the face. Challenge if you think there are fewer matches.',
      'A false bid costs the bidder one die. Otherwise the challenger loses one. Last player with dice wins.',
      'After 20 seconds you challenge automatically or open with one 1.'],
  },
  crash: {
    title: 'Crash',
    rules: ['The multiplier climbs after a three-second countdown. The crash happens 2–15 seconds after launch.',
      'Cash out once. The highest multiplier received by the server before the crash wins the pot.',
      'The multiplier ranks players. It does not multiply the pot. Ties split it. If nobody cashes out, buy-ins are refunded.'],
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
      'Highest score after five deals wins the pot. Ties split it. Points never change your buy-in.'],
  },
};

export function PartySetup({ data, players, survival, actions }) {
  const bet = useBuyIn(players, survival);
  const game = games[data.gameId];
  return <Screen contentClassName={'vertical fade-in party party-setup ' + data.gameId}>
    <GameArtwork game={data.gameId} />
    <h1 className="title">{game.title}</h1>
    <ol>{game.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
    <BuyIn bet={bet} />
    {data.error && <div role="alert">{data.error}</div>}
    {(bet.count < 2 || bet.count > 8) && <div role="status">This game needs 2–8 players.</div>}
    <button className="button" disabled={!bet.valid || bet.count < 2 || bet.count > 8}
      onClick={() => actions.startGame({ buyInCents: bet.cents })}>Start game</button>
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
const factor = score => (score / 100).toFixed(2) + '×';

function Flight({ elapsed, canMove, move }) {
  const progress = Math.max(0, Math.min(1, elapsed / 15000));
  const x = 10 + progress * 280;
  const y = 92 - 80 * progress ** 2;
  return <>
    <div className="party-flight">
      <svg viewBox="0 0 300 100" aria-hidden="true">
        <path d={'M10 92 Q' + (x + 10) / 2 + ' 92 ' + x + ' ' + y} stroke="currentColor" strokeWidth="4" fill="none" />
        <circle cx={x} cy={y} r="6" fill="currentColor" />
      </svg>
      <strong>{elapsed < 0 ? 'Launch in ' + Math.ceil(-elapsed / 1000) : factor(multiplier(elapsed))}</strong>
    </div>
    {canMove && <button className="button" disabled={elapsed < 0} onClick={() => move('cash_out')}>Cash out</button>}
  </>;
}

function playerStatus(p, gameId, show, current) {
  if (gameId === 'crash') return p.score ? factor(p.score) : show ? 'Crashed' : 'Flying';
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
      {!crash && <span>Round {round}{gameId === 'in_between' ? ' / 5' : ''}</span>}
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
    {canMove && !dice && !crash && <>
      <strong>{gameId === 'in_between' ? 'Bet on the gap · Ace low' : 'Choose your throw'}</strong>
      <div className="party-actions">{Object.entries(choices).map(([key, text]) =>
        <button className="button" key={key} onClick={() => move(key)}>{text}</button>)}</div>
    </>}
    {!show && !canMove && (!self?.active || self.locked) && <small role="status">
      {!self?.active ? 'Spectating' : crash ? 'Cashed out at ' + factor(self.score) : 'Choice locked · Waiting for the table'}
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
