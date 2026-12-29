import React, { useState } from 'react';
import Screen from '../components/Screen';
import PlayerCritter from '../components/PlayerCritter';
import GameArtwork from '../components/GameArtwork';
import BuyIn, { useBuyIn } from '../components/BuyIn';
import useServerClock from '../hooks/useServerClock';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { getRemainingMs } from '../utils/roundStatus';
import { formatCurrency } from '../utils/currency';
import { isSameUsername } from '../utils/username';
import {
  DEFAULT_DECKS, DEFAULT_SHUFFLE_EVERY, MAX_DECKS, MAX_SHUFFLE_EVERY, MAX_TABLE_PLAYERS, MIN_TABLE_PLAYERS,
} from '../../../shared/games.mjs';
import './CardTable.css';

export function CardTableSetup({ data, players, survival, actions }) {
  const baccarat = data.type === 'baccarat_setup';
  const [decks, setDecks] = useState(DEFAULT_DECKS);
  const [shuffleEvery, setShuffleEvery] = useState(DEFAULT_SHUFFLE_EVERY);
  const bet = useBuyIn(players, survival);
  const valid = bet.valid && bet.count >= MIN_TABLE_PLAYERS && bet.count <= MAX_TABLE_PLAYERS &&
    Number.isInteger(shuffleEvery) && shuffleEvery >= 1 && shuffleEvery <= MAX_SHUFFLE_EVERY;
  return (
    <Screen contentClassName="vertical fade-in bj">
      <GameArtwork game={baccarat ? 'baccarat' : 'blackjack'} />
      <h1 className="title">{baccarat ? 'Baccarat' : 'Blackjack'}</h1>
      <div className="bj-settings">
        <label>Number of decks
          <select value={decks} onChange={e => setDecks(Number(e.target.value))}>
            {Array.from({ length: MAX_DECKS }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </label>
        <label>Turns between shuffles
          <input type="number" min="1" max={MAX_SHUFFLE_EVERY} step="1" inputMode="numeric" value={shuffleEvery}
            onChange={e => setShuffleEvery(e.target.value === '' ? '' : Number(e.target.value))} />
        </label>
      </div>
      <small>One turn is a full hand for the table. Choose 1–{MAX_SHUFFLE_EVERY} turns. Cards shuffle sooner if the shoe runs out.</small>
      <div className="bj-rules">
        {baccarat ? <>
          Closest to 9 wins the pot. Ties split it. Aces count as 1, tens and face cards as 0.
          Keep only the last digit of the sum. For example, 7 + 8 scores 5.
          <p>On 0–5, draw one card or stand. On 6–9, you can only stand.
            A two-card 8 or 9 is a natural and ties any equal score.</p>
        </> : <>
          Highest hand up to 21 wins the pot. Aces count as 1 or 11. A two-card blackjack beats any other 21.
          Ties split the pot. If everyone busts, all buy-ins are refunded.
          <p>If you bust or reach 21, end your turn when you like. Nobody is told until showdown.</p>
        </>}
        <p>Your first card stays hidden from opponents until showdown. The first player rotates each hand.
          You stand automatically after 20 seconds per move.</p>
      </div>
      <BuyIn bet={bet} />
      {bet.count < MIN_TABLE_PLAYERS && <div role="status">Waiting for a second player</div>}
      {bet.count > MAX_TABLE_PLAYERS && <div role="alert">Up to {MAX_TABLE_PLAYERS} players can play.</div>}
      {data.error && <div role="alert">{data.error}</div>}
      <button className="button" disabled={!valid}
        onClick={() => actions.startGame({ decks, shuffleEvery, buyInCents: bet.cents })}>Deal cards</button>
      <button className="button button-small" onClick={actions.newGame}>Back to games</button>
    </Screen>
  );
}

export function Cards({ cards, hidden }) {
  return <div className="bj-cards">
    {hidden && <span className="bj-back" aria-label="Face down" role="img" />}
    {cards.map((card, i) => <span key={i} className={/[♥♦]/.test(card) ? 'red' : ''}>
      {card.slice(0, -1)}<b>{card.slice(-1)}</b>
    </span>)}
  </div>;
}

export function CardTableRound({ data, actions, username, canMove, leader }) {
  const { roundId, round, hands, current, deadlineAt, serverSentAt, decks, sinceShuffle, shuffleEvery } = data;
  const baccarat = data.type === 'baccarat_round';
  const done = !current;
  const winners = hands.filter(h => h.winner);
  const summary = !winners.length ? (data.potCents ? 'Everyone busted · Buy-ins refunded' : 'Everyone busted')
    : winners.length === 1 ? winners[0].username + ' wins!'
    : winners.map(h => h.username).join(', ') + (data.potCents ? ' split the pot' : ' tied');
  const clock = useServerClock({ deadlineAt, serverSentAt, snapshotId: roundId, enabled: !done });
  const seconds = Math.ceil(getRemainingMs({ deadlineAt, serverSentAt, ...clock }) / 1000);
  const { isLocked, run } = useSingleSendAction(roundId);
  const move = choice => {
    const send = baccarat ? actions.baccaratMove : actions.blackjackMove;
    run(send, choice, roundId);
  };
  const mine = h => isSameUsername(h.username, username);
  return (
    <Screen contentClassName="vertical fade-in bj">
      <div className="screen-kicker">{baccarat ? 'Baccarat' : 'Blackjack'} · Hand {round} · Pot {formatCurrency(data.potCents)}</div>
      <small>{decks} {decks === 1 ? 'deck' : 'decks'} · Turn {sinceShuffle} of {shuffleEvery} · {sinceShuffle === shuffleEvery ? 'Shuffle next hand' : 'Same shoe next hand unless low'}</small>
      <section className="bj-felt" role="status">
        <strong>{done ? summary : (canMove ? 'Your move' : current + ' to play') + ' · ' + seconds + 's'}</strong>
        {!done && <div>{baccarat ? 'Aim for 9 · Only the last digit counts' : 'First cards stay private until showdown'}</div>}
      </section>
      {[...hands].sort((a, b) => Number(mine(b)) - Number(mine(a))).map(h => (
        <section className={'bj-seat' + (h.winner || h.username === current ? ' active' : '')} key={h.username}>
          <PlayerCritter name={h.username} />
          <div className="bj-player"><strong>{h.username}{mine(h) && ' (you)'}{h.total !== null && ' · ' + h.total}</strong>
            <div>{h.result || (h.username === current ? 'Playing' : 'Waiting')}
              {h.payoutCents > 0 && ' · Paid ' + formatCurrency(h.payoutCents)}</div>
          </div>
          <Cards cards={h.cards} hidden={h.total === null} />
          {mine(h) && canMove && h.result && <small>You can’t take another card. Only you can see this, so end your turn when you like.</small>}
          {mine(h) && canMove && <div className="bj-actions">
            <button className="button" disabled={isLocked || !seconds || Boolean(h.result)} onClick={() => move(baccarat ? 'draw' : 'hit')}>{baccarat ? 'Draw' : 'Hit'}</button>
            <button className="button" disabled={isLocked || !seconds} onClick={() => move('stand')}>{h.result ? 'End turn' : 'Stand'}</button>
          </div>}
        </section>
      ))}
      {done && (leader ? <>
        <button className="button" onClick={actions.playAgain}>Deal next hand</button>
        <div className="bj-actions">
          <button className="button button-small" onClick={actions.setupGame}>Change settings</button>
          <button className="button button-small" onClick={actions.newGame}>Back to games</button>
        </div>
      </> : <small>Waiting for the host to deal.</small>)}
    </Screen>
  );
}
