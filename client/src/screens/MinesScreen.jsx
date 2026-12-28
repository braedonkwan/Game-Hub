import React from 'react';
import BuyIn, { useBuyIn } from '../components/BuyIn';
import PlayerCritter from '../components/PlayerCritter';
import Screen from '../components/Screen';
import GameArtwork from '../components/GameArtwork';
import useServerClock from '../hooks/useServerClock';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { getRemainingMs } from '../utils/roundStatus';
import { PlayAgainActions } from './PlayAgainScreen';
import { formatCurrency } from '../utils/currency';
import { isSameUsername } from '../utils/username';
import { MINES_REWARD_CENTS } from '../../../shared/protocol.mjs';
import './Mines.css';

export function MinesSetup({ data, players, survival, onStart, onNewGame }) {
  const bet = useBuyIn(players, survival);
  const count = bet.count;
  return (
    <Screen contentClassName="vertical fade-in mines-setup">
      <GameArtwork game="mines" />
      <h1 className="title">Mines</h1>
      <strong>16 squares &middot; 1 mine &middot; Last player wins</strong>
      <ol>
        {survival ? <>
          <li>Everyone pays once. Hit the mine and you’re out of this match.</li>
          <li>Survivors play fresh boards until one player takes the whole pot.</li>
        </> : <>
        <li>Play for free. Each safe pick earns {formatCurrency(MINES_REWARD_CENTS)} for this board.</li>
        <li>Hit the mine and you lose this board’s earnings. Everyone else banks theirs and moves to a fresh board.</li>
        </>}
        <li>Each board starts with a shuffled turn order. Take turns in that order until someone hits the mine.</li>
        <li>Pass once per match to skip your turn without opening a square. Your pass carries across boards.</li>
        <li>After {data.turnSeconds} seconds, a random square opens for you.</li>
      </ol>
      {survival && <BuyIn bet={bet} mines />}
      {data.error && <div className="error-text" role="alert">{data.error}</div>}
      <span role="status">{count < 2 ? 'Waiting for a second player' : count + ' players ready'}</span>
      <button className="button" disabled={count < 2 || !bet.valid} onClick={() => onStart(survival ? { buyInCents: bet.cents } : {})}>Start Mines</button>
      <button className="button button-small" onClick={onNewGame}>Back to games</button>
    </Screen>
  );
}

function Gem() {
  return (
    <svg viewBox="0 0 60 52" aria-hidden="true">
      <path fill="currentColor" d="M13 3h34l11 16-28 30L2 19Z" />
      <path fill="#fff" d="M13 3h34L30 19Z" />
      <path fill="#ffffff99" d="M2 19 13 3l6 16Z" />
      <path fill="#137db3" d="M2 19h17l11 30Zm56 0H41L30 49Z" />
      <path fill="#fff7" d="M19 19h22L30 49Z" />
    </svg>
  );
}

export function MinesRound({ data, username, canPick, onPick, onPass, replayActions }) {
  const { roundId, round, size, current, safe, hit, winner, players, out,
    lastPlayer, automatic, passed, serverSentAt, deadlineAt, balances, potCents, lastLossCents, error } = data;
  const { isLocked: pending, run } = useSingleSendAction(data);
  const clock = useServerClock({ serverSentAt, deadlineAt, snapshotId: roundId, enabled: !winner });
  const seconds = Math.ceil(getRemainingMs({ serverSentAt, deadlineAt, ...clock }) / 1000);
  const remaining = size ** 2 - safe.length;
  const mineHit = hit !== null;
  const isMe = name => isSameUsername(name, username);
  const prompt = winner ? (isMe(winner) ? 'You win!' : winner + ' wins!')
    : mineHit ? lastPlayer + ' is out!'
    : canPick ? 'Pick a square' : current + '\u2019s turn';
  const last = mineHit ? hit : safe.at(-1);
  const result = passed ? lastPlayer + ' passed.' : lastPlayer
    ? lastPlayer + (automatic ? ' auto-picked ' : ' picked ') + (last + 1) + (mineHit ? ' \u00b7 Mine!' : ' \u00b7 Safe')
    : 'One hidden mine. Last player wins.';
  const self = balances.find(player => isMe(player.username));
  const pendingCash = self?.winningsCents ?? 0;
  const locked = !canPick || !current || pending || !seconds;

  return (
    <Screen contentClassName="vertical fade-in mines-table">
      <div className="mine-heading">
        <strong>Mines &middot; Board {round}</strong>
        <span>{winner ? 'Game over' : mineHit ? 'New board in ' : 'Auto-pick in '}
          {!winner && <b role="timer">{seconds}s</b>}
        </span>
      </div>
      <div className="mine-call" aria-live="polite">
        <h1 className="title">{prompt}</h1>
        <div>
          {result}
          {!potCents && !passed && lastPlayer && (!mineHit || lastLossCents > 0) &&
            <strong className="mine-change"> {formatCurrency(mineHit ? -lastLossCents : MINES_REWARD_CENTS, { signed: true })}</strong>}
        </div>
      </div>
      <div className="mine-earnings">
        {potCents > 0 ? <span>{winner ? 'Pot paid' : 'Winner takes all'} <b>{formatCurrency(potCents)}</b></span> : <>
        <span>Safe pick <b>+{formatCurrency(MINES_REWARD_CENTS)}</b></span>
        <span>At risk <b>{formatCurrency(pendingCash)}</b></span>
        </>}
        {!winner && players.some(isMe) && (
          <button type="button" className="mine-pass" disabled={locked || self?.passUsed}
            onClick={() => run(onPass, roundId)}>
            {self?.passUsed ? 'Pass used' : 'Pass (1)'}
          </button>
        )}
      </div>
      {error && <div className="error-text" role="alert">{error}</div>}
      <div className="mine-grid" role="group" aria-label="Minefield" key={round}>
        {Array.from({ length: size ** 2 }, (_, i) => {
          const opened = safe.includes(i);
          const exploded = i === hit;
          const kind = exploded ? 'hit' : opened ? 'safe' : 'hidden';
          return (
            <button type="button" key={i} disabled={locked || opened}
              className={'mine-cell mine-cell--' + kind}
              aria-label={'Square ' + (i + 1) + (opened ? ', safe' : exploded ? ', mine' : '')}
              onClick={() => run(onPick, i, roundId)}>
              {exploded ? <GameArtwork game="mines" /> : opened ? <Gem /> : i + 1}
            </button>
          );
        })}
      </div>
      <div className="mine-stats">
        <span><b>{players.length}</b> left</span>
        <span><b>{safe.length}</b> safe picks</span>
        <span>{mineHit ? 'Mine revealed' : <>Risk <b>1 in {remaining}</b></>}</span>
      </div>
      {winner && (replayActions
        ? <PlayAgainActions {...replayActions} />
        : <p className="mine-wait">Waiting for the room leader to choose the next game.</p>)}
      <section className="mine-order">
        <strong>Turn order and balances</strong>
        <ol>
          {balances.map(({ username: name, balanceCents, winningsCents, passUsed }) => (
            <li key={name} aria-current={current === name ? 'step' : undefined}>
              <PlayerCritter name={name} />
              <span>
                {name}{isMe(name) && ' (you)'}
                {current === name && ' \u00b7 Picking'}
                {current && players[1] === name && ' \u00b7 Up next'}
                {passUsed && !winner && !out.includes(name) && ' · Passed'}
                {out.includes(name) && ' \u00b7 Out'}
                {winner === name && ' \u00b7 Winner'}
              </span>
              <b>{winningsCents > 0 && <small>+{formatCurrency(winningsCents)} pending </small>}{formatCurrency(balanceCents)}</b>
            </li>
          ))}
        </ol>
      </section>
    </Screen>
  );
}
