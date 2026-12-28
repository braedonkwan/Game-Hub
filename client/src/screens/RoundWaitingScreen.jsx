import React from 'react';
import PlayerList from '../components/PlayerList';
import { formatCurrency } from '../utils/currency';
import Screen from '../components/Screen';
import useServerClock from '../hooks/useServerClock';
import { GAME_STATES } from '../utils/gameState';
import { getRemainingMs } from '../utils/roundStatus';

const RoundWaitingScreen = ({ data, players = [], currentUsername }) => {
  const { round, total, roundId, roundStartedAt, answerDeadlineAt, serverSentAt, lockedAnswer } = data;
  const { now, receivedAt } = useServerClock({
    serverSentAt, startedAt: roundStartedAt, deadlineAt: answerDeadlineAt, snapshotId: roundId,
  });
  const remainingSeconds = Math.ceil(getRemainingMs({
    deadlineAt: answerDeadlineAt, serverSentAt, now, receivedAt,
  }) / 1000);
  const roundPlayers = players.filter(({ username, state }) =>
    username && (state === GAME_STATES.SELECT_ANSWER || state === GAME_STATES.WAITING)
  );
  const activePlayers = roundPlayers.filter(({ isConnected, spectating }) => isConnected && !spectating);
  const lockedCount = activePlayers.filter(({ state }) => state === GAME_STATES.WAITING).length;

  return (
    <Screen>
      <section className="round-waiting" aria-labelledby="round-waiting-title">
        <div className="round-waiting-header">
          <span>Round {round} of {total}</span>
          <span role="timer">{remainingSeconds ? `${remainingSeconds}s left` : 'Time’s up'}</span>
        </div>
        <h1 className="title" id="round-waiting-title">{lockedAnswer ? 'Answer locked in' : 'Watching this match'}</h1>
        {lockedAnswer ? (
          <div className="round-result">
            <span className="round-result-label">Your answer</span>
            <strong>{lockedAnswer.answer}</strong>
            {lockedAnswer.detail ? <span>{lockedAnswer.detail}</span> : null}
          </div>
        ) : null}
        {data.potCents > 0 && <strong>Pot {formatCurrency(data.potCents)}</strong>}
        {activePlayers.length > 0 ? (
          <div className="round-waiting-progress">
            <p id="round-lock-count" aria-live="polite">{lockedCount} of {activePlayers.length} locked in</p>
            <progress aria-labelledby="round-lock-count" value={lockedCount} max={activePlayers.length} />
          </div>
        ) : null}
        <PlayerList
          players={roundPlayers}
          currentUsername={currentUsername}
          isLocked={(player) => player.isConnected && !player.spectating && player.state === GAME_STATES.WAITING}
        />
      </section>
    </Screen>
  );
};

export default RoundWaitingScreen;
