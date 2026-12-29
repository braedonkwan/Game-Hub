import React from 'react';
import PlayerCritter from '../../components/PlayerCritter';
import Screen from '../../components/Screen';
import useServerClock from '../../hooks/useServerClock';
import { formatCurrency } from '../../utils/currency';
import { isSameUsername } from '../../utils/username';
import { exitTime } from '../../../../shared/crash.mjs';
import { Cards } from '../CardTableScreen';
import { BidControls, Dice, Flight, Recall, Rush } from './PartyControls';
import { PARTY_GAMES, STAKES, THROWS } from './partyGames';
import './Party.css';

function playerStatus(p, gameId, show, current) {
  if (gameId === 'memory_royale') return p.result || (p.locked ? 'Locked' : 'In play');
  if (gameId === 'colour_rush') return p.score + ' pts \u00b7 ' + (p.result || (p.locked ? 'Locked' : show ? 'Ready' : 'Choosing'));
  if (gameId === 'crash') return p.score ? 'Out at ' + exitTime(p.score) : show ? 'Crashed' : 'In flight';
  if (gameId === 'liars_dice') return p.score + (p.score === 1 ? ' die' : ' dice') +
    (p.result ? ' · ' + p.result : current === p.username ? ' · Bidding' : '');
  const label = THROWS[p.result] || STAKES[p.result] || p.result || (p.locked ? 'Locked' : 'Choosing');
  return (gameId === 'in_between' ? p.score + ' pts · ' : '') + label;
}

export function PartyRound({ data, actions, username, canMove, leader, done }) {
  const { gameId, roundId, players, current, bid, cards, round, startedAt, deadlineAt, serverSentAt, revealing } = data;
  const mine = p => isSameUsername(p.username, username);
  const self = players.find(mine);
  const show = done || revealing;
  const { now, receivedAt } = useServerClock({ serverSentAt, deadlineAt, snapshotId: roundId, enabled: !done, intervalMs: gameId === 'crash' ? 50 : 250 });
  const time = serverSentAt + now - receivedAt;
  const seconds = Math.max(0, Math.ceil((deadlineAt - time) / 1000));
  const move = choice => actions.partyMove(choice, roundId);
  const winners = players.filter(p => p.winner);
  const choices = gameId === 'rps_royale' ? THROWS : STAKES;
  const dice = gameId === 'liars_dice';
  const crash = gameId === 'crash';
  return <Screen contentClassName={'vertical fade-in party party-table ' + gameId}>
    <div className="screen-kicker">{PARTY_GAMES[gameId].title}</div>
    <div className="party-info">
      <strong>Pot {formatCurrency(data.potCents)}</strong>
      {!crash && <span>Round {round}{data.maxRounds ? ' / ' + data.maxRounds : ''}</span>}
      {!done && !crash && <span>{!revealing ? '' : gameId === 'colour_rush' && !data.word ? 'Starts in ' : 'Next in '}{seconds}s</span>}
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
    {gameId === 'colour_rush' && data.word && <Rush data={data} canMove={canMove} move={move} />}
    {canMove && !dice && !crash && !PARTY_GAMES[gameId].modes && <>
      <strong>{gameId === 'in_between' ? 'Bet on the gap · Ace low' : 'Choose your throw'}</strong>
      <div className="party-actions">{Object.entries(choices).map(([key, text]) =>
        <button className="button" key={key} onClick={() => move(key)}>{text}</button>)}</div>
    </>}
    {!show && !canMove && (!self?.active || self.locked) && <small role="status">
      {!self?.active ? 'Spectating' : crash ? 'Cashed out at ' + exitTime(self.score) : 'Choice locked · Waiting for the table'}
    </small>}
    <ul>{players.map(p => <li key={p.username} className={p.winner || p.username === current ? 'featured' : ''}>
      <PlayerCritter name={p.username} />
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
