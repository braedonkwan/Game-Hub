import React, { useMemo } from 'react';
import ColoursScoreboardTable from '../components/ColoursScoreboardTable';
import Screen from '../components/Screen';
import ScoreboardReady from '../components/ScoreboardReady';
import { COLOURS_GROSS_PAYOUT_MULTIPLIER } from '../../../shared/protocol.mjs';
import { getColoursBetTotals } from '../../../shared/coloursBet.mjs';
import { buildColoursScoreRows, COLOUR_LABELS } from '../utils/colours';
import { formatCurrency } from '../utils/currency';

const BetReveal = ({ bet, colour, bettor }) => {
  if (bet === undefined) return null;
  if (bet === null || bet.totalCents === 0) {
    return <p className="round-result">{bettor || 'The bettor'} {bet ? 'passed.' : 'ran out of betting time.'}</p>;
  }
  const matchedStake = bet.stakes.find((stake) => stake.colour === colour)?.amountCents ?? 0;
  const breaksEven = getColoursBetTotals(bet.stakes.map(({ amountCents }) => amountCents)).bankerLossCents === 0;

  return (
    <section className="colour-bet-reveal" aria-label="Bet breakdown">
      <ul>
        {bet.stakes.map((stake) => (
          <li key={stake.colour} className={`colour-bet--${stake.colour}`}>
            <span className="colour-swatch" aria-hidden="true" />
            <span>{COLOUR_LABELS[stake.colour]}</span>
            <strong>{formatCurrency(stake.amountCents)}</strong>
            {stake.colour === colour ? <small>Matched</small> : null}
          </li>
        ))}
      </ul>
      <p className="colour-payout-formula">
        {formatCurrency(matchedStake)} on {COLOUR_LABELS[colour]} × {COLOURS_GROSS_PAYOUT_MULTIPLIER}
        {' = '}<strong>{formatCurrency(bet.payoutCents)} payout</strong>
      </p>
      {breaksEven ? <p className="colours-draft-status">Breaks even on every colour</p> : null}
      <dl>
        <div><dt>Total staked</dt><dd>{formatCurrency(bet.totalCents)}</dd></div>
        <div><dt>Net after stake</dt><dd>{formatCurrency(bet.payoutCents - bet.totalCents, { signed: true })}</dd></div>
      </dl>
    </section>
  );
};

const ColoursScoreboardScreen = ({ payload, players, currentUsername, onReady }) => {
  const rows = useMemo(
    () => buildColoursScoreRows(payload?.scores, currentUsername),
    [payload?.scores, currentUsername]
  );
  const colour = payload?.winningColour;
  const me = rows.find(row => row.isCurrentPlayer);
  const change = me?.deltaCents;
  const hasNextBet = Boolean(payload?.nextBanker && payload?.nextBettor);
  const continueLabel = hasNextBet ? 'Continue to next bet' : payload?.total ? 'See final balances' : 'Continue';

  return (
    <Screen containerClassName="scoreboard-container" contentClassName="scoreboard-screen vertical fade-in">
      <div className="scoreboard">
        <div className="title">Colours bet result</div>
        <div className="subtitle">
          {payload?.total ? `Quick Match · Bet ${payload.round} of ${payload.total}` : `Round ${payload?.round}`}
          {' · '}{payload?.bettor || 'Player'} vs banker {payload?.banker}
        </div>
        {payload?.skipped ? (
          <div className="round-result">This bet was skipped.</div>
        ) : (
          <>
            {colour && <div className={`colour-result colour-result--${colour}`}>
              <span className="colour-swatch" aria-hidden="true" />
              Winning colour: <strong>{COLOUR_LABELS[colour] || colour}</strong>
            </div>}
            {change !== undefined && change !== 0 && (
              <p className="colour-personal" data-outcome={change > 0 ? 'gain' : 'loss'} role="status">
                You {change > 0 ? 'won' : 'lost'} {formatCurrency(Math.abs(change))}
                {' · '}Balance {formatCurrency(me.balanceCents)}
              </p>
            )}
            <BetReveal bet={payload?.betResult} colour={colour} bettor={payload?.bettor} />
          </>
        )}
        <ColoursScoreboardTable rows={rows} />
        {hasNextBet && (
          <div className="round-result">
            <p>
              Next: <strong>{payload.nextBettor}</strong> bets against{' '}
              <strong>{payload.nextBanker}</strong>
              {payload?.bankerRotates ? ', the new banker' : ''}.
            </p>
          </div>
        )}
      </div>
      <ScoreboardReady
        players={players}
        currentUsername={currentUsername}
        scores={payload?.scores}
        onReady={onReady}
        label={continueLabel}
      />
    </Screen>
  );
};

export default ColoursScoreboardScreen;
