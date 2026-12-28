import React, { useMemo } from 'react';
import { formatCurrency } from '../utils/currency';
import RoundResult from '../components/RoundResult';
import ScoreboardTable from '../components/ScoreboardTable';
import Screen from '../components/Screen';
import ScoreboardReady from '../components/ScoreboardReady';
import { buildScoreRows } from '../utils/scoreboard';

const ScoreboardScreen = ({
  scoreboard,
  gameId,
  players,
  error,
  round,
  total,
  roundResult,
  currentUsername = '',
  onReady,
}) => {
  const scoreRows = useMemo(
    () => buildScoreRows(scoreboard, currentUsername),
    [scoreboard, currentUsername]
  );
  const pot = scoreRows[0]?.potCents;
  const hasProgress = Number.isFinite(round) && Number.isFinite(total) && total > 0;
  const correct = scoreRows.filter(row => row.roundOutcome?.correct).length;
  const summary = [
    hasProgress && `Round ${round} of ${total}`,
    scoreRows.some(row => row.roundOutcome) && `${correct} of ${scoreRows.length} correct`,
    pot > 0 && `Pot ${formatCurrency(pot)}`,
  ].filter(Boolean).join(' · ');

  return (
    <Screen
      containerClassName="scoreboard-container"
      contentClassName="scoreboard-screen vertical fade-in"
    >
      <div className="scoreboard">
        <div className="title slide-up">Scoreboard</div>
        {summary && <div className="subtitle">{summary}</div>}
        <RoundResult result={roundResult} />
        {error && <div className="error-text" role="alert">{error}</div>}
        {scoreRows.length ? (
          <ScoreboardTable rows={scoreRows} />
        ) : (
          <div className="hub-empty">No scores yet.</div>
        )}
      </div>
      <ScoreboardReady
        players={players}
        currentUsername={currentUsername}
        scores={scoreboard}
        onReady={onReady}
        startingSong={gameId === 'spotify' && round < total}
        label={error ? 'Ready to retry' : 'Ready'}
      />
    </Screen>
  );
};

export default ScoreboardScreen;
