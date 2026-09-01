import React, { useMemo } from 'react';
import ColoursScoreboardTable from '../components/ColoursScoreboardTable';
import Screen from '../components/Screen';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { buildColoursScoreRows, COLOUR_LABELS } from '../utils/colours';

const ColoursScoreboardScreen = ({ payload, currentUsername, onReady }) => {
  const { isLocked, run } = useSingleSendAction();
  const rows = useMemo(
    () => buildColoursScoreRows(payload?.scores, currentUsername),
    [payload?.scores, currentUsername]
  );
  const colour = payload?.winningColour;
  const hasNextBet = Boolean(payload?.nextBanker && payload?.nextBettor);
  const continueLabel = hasNextBet ? 'Continue to next bet' : 'Continue';

  return (
    <Screen containerClassName="scoreboard-container" contentClassName="scoreboard-screen vertical fade-in">
      <div className="scoreboard">
        <div className="title">Colours bet result</div>
        <div className="subtitle">
          Round {payload?.round} · {payload?.bettor || 'Player'} vs banker {payload?.banker}
        </div>
        {payload?.skipped ? (
          <div className="round-result">This bet was skipped.</div>
        ) : (
          <div className={`colour-result colour-result--${colour}`}>
            <span className="colour-swatch" aria-hidden="true" />
            Winning colour: <strong>{COLOUR_LABELS[colour] || colour}</strong>
          </div>
        )}
        <ColoursScoreboardTable rows={rows} />
        {hasNextBet ? (
          <div className="round-result">
            Next: <strong>{payload.nextBettor}</strong> bets against{' '}
            <strong>{payload.nextBanker}</strong>
            {payload?.bankerRotates ? ', the new banker' : ''}.
          </div>
        ) : (
          <div className="round-result">The game will finish when everyone continues.</div>
        )}
      </div>
      <input
        type="button"
        value={isLocked ? 'Waiting for the other players...' : continueLabel}
        onClick={() => run(onReady)}
        disabled={isLocked}
        className="button"
      />
    </Screen>
  );
};

export default ColoursScoreboardScreen;
