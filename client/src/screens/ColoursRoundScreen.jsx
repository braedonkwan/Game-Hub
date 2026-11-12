import React, { useEffect, useMemo, useState } from 'react';
import useServerClock from '../hooks/useServerClock';
import { getRemainingMs } from '../utils/roundStatus';
import Screen from '../components/Screen';
import {
  COLOUR_LABELS,
  formatCurrency,
  getBetTotalCents,
  isPartialCurrency,
  parseCurrencyCents,
} from '../utils/colours';

const createEmptyBets = (colours) =>
  Object.fromEntries((colours || []).map((colour) => [colour, '']));

const roleMessage = {
  banker: 'You are the banker. Wait for the current player to place their bet.',
  eliminated: 'You have been eliminated, but you can keep watching the game.',
  spectator: 'This game is already underway. You are watching as a spectator.',
  submitted: 'Your bet is locked in. Waiting for the banker to choose a colour.',
  waiting_for_banker: 'The bet is locked in. Waiting for the banker to choose a colour.',
  waiting_for_turn: 'Waiting for your turn against the banker.',
};

const ColoursRoundScreen = ({ data, onBet, onChooseColour }) => {
  const colours = useMemo(
    () => (Array.isArray(data?.colours) ? data.colours : []),
    [data?.colours]
  );
  const [bets, setBets] = useState(() => createEmptyBets(colours));
  const [sent, setSent] = useState(false);
  const { now, receivedAt } = useServerClock({ serverSentAt: data?.serverSentAt,
    deadlineAt: data?.betDeadlineAt, startedAt: data?.roundStartedAt,
    snapshotId: data?.roundId, enabled: Boolean(data?.betDeadlineAt) });

  useEffect(() => {
    setBets(createEmptyBets(colours));
    setSent(false);
  }, [data?.round, data?.phase, data?.roundId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data?.error) setSent(false);
  }, [data?.error]);


  const totalCents = useMemo(
    () => getBetTotalCents(bets, colours),
    [bets, colours]
  );
  const amountsValid = colours.every((colour) => {
    const cents = parseCurrencyCents(bets[colour] || '0');
    return cents !== null && cents <= (data?.perColourMaxCents ?? 0);
  });
  const totalValid =
    Number.isFinite(totalCents) && totalCents <= (data?.totalMaxCents ?? 0);
  const canSubmit = data?.canBet && amountsValid && totalValid && !sent;
  const remainingMs = getRemainingMs({ deadlineAt: data?.betDeadlineAt,
    serverSentAt: data?.serverSentAt, now, receivedAt });
  const remainingSeconds = Math.ceil(remainingMs / 1000);

  const updateBet = (colour, value) => {
    if (isPartialCurrency(value)) {
      setBets((current) => ({ ...current, [colour]: value }));
    }
  };

  const setMaxBet = (colour) => {
    const otherBetsCents = colours.reduce((total, currentColour) => {
      if (currentColour === colour) return total;
      return total + (parseCurrencyCents(bets[currentColour] || '0') ?? 0);
    }, 0);
    const remainingTotalCents = Math.max(
      0,
      (data?.totalMaxCents ?? 0) - otherBetsCents
    );
    const maxBetCents = Math.min(
      data?.perColourMaxCents ?? 0,
      remainingTotalCents
    );
    setBets((current) => ({
      ...current,
      [colour]: (maxBetCents / 100).toFixed(2),
    }));
  };

  const submit = (nextBets) => {
    if (sent) return;
    const normalized = Object.fromEntries(
      colours.map((colour) => [colour, nextBets[colour] || '0.00'])
    );
    if (onBet(normalized)) setSent(true);
  };

  const chooseColour = (colour) => {
    if (sent || typeof onChooseColour !== 'function') return;
    if (onChooseColour(colour)) setSent(true);
  };

  return (
    <Screen containerClassName="colours-container">
      <div className="colours-round-header">
        <div>
          <div className="title">Colours</div>
          <div className="subtitle">Round {data?.round} · Banker: {data?.banker?.username}</div>
        </div>
        {data?.betDeadlineAt ? (
          <div className={`colours-timer${remainingSeconds <= 5 ? ' colours-timer--urgent' : ''}`}>
            {remainingSeconds}s
          </div>
        ) : null}
      </div>

      <div className="colours-balance-strip">
        {data?.balanceCents !== null ? (
          <span>Your balance: <strong>{formatCurrency(data?.balanceCents)}</strong></span>
        ) : null}
        <span>
          Current bettor: <strong>{data?.bettor?.username || '—'}</strong>
        </span>
      </div>

      {data?.error ? <div className="error-text">{data.error}</div> : null}

      {data?.canChooseColour ? (
        <>
          <div className="subtitle">
            {data?.bettor?.username || 'The player'} has locked in their bet. Choose the winning colour.
          </div>
          <div className="colour-choice-grid">
            {colours.map((colour) => (
              <button
                key={colour}
                type="button"
                className={`colour-choice-button colour-bet--${colour}`}
                disabled={sent}
                onClick={() => chooseColour(colour)}
              >
                <span className="colour-swatch" aria-hidden="true" />
                <strong>{COLOUR_LABELS[colour] || colour}</strong>
              </button>
            ))}
          </div>
          {sent ? <div className="setup-summary">Colour selected</div> : null}
        </>
      ) : data?.canBet ? (
        <>
          <div className="subtitle">
            Up to {formatCurrency(data.perColourMaxCents)} per colour and{' '}
            {formatCurrency(data.totalMaxCents)} total.
          </div>
          <div className="colour-bet-grid">
            {colours.map((colour) => {
              const colourLabel = COLOUR_LABELS[colour] || colour;
              return (
                <div key={colour} className={`colour-bet colour-bet--${colour}`}>
                  <span className="colour-swatch" aria-hidden="true" />
                  <strong>{colourLabel}</strong>
                  <span className="currency-input-wrap colour-bet-input">
                    <span aria-hidden="true">$</span>
                    <input
                      aria-label={`${colourLabel} bet`}
                      type="text"
                      inputMode="decimal"
                      value={bets[colour] ?? ''}
                      onChange={(event) => updateBet(colour, event.target.value)}
                      disabled={sent}
                    />
                    <button
                      type="button"
                      className="colour-bet-max"
                      aria-label={`Max ${colourLabel} bet`}
                      disabled={sent}
                      onClick={() => setMaxBet(colour)}
                    >
                      Max
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
          <div className={`bet-total${totalValid ? '' : ' bet-total--invalid'}`}>
            Total bet: <strong>{formatCurrency(Number.isFinite(totalCents) ? totalCents : 0)}</strong>
            {' / '}{formatCurrency(data.totalMaxCents)}
          </div>
          <div className="colour-actions">
            <button type="button" className="button" disabled={!canSubmit} onClick={() => submit(bets)}>
              {sent ? 'Bet submitted' : 'Submit bet'}
            </button>
            <button
              type="button"
              className="button button-small"
              disabled={sent}
              onClick={() => submit(createEmptyBets(colours))}
            >
              Pass ($0)
            </button>
          </div>
        </>
      ) : (
        <div className="colours-watch-card">
          <div className="colour-wheel" aria-hidden="true" />
          <div>{roleMessage[data?.role] || 'Waiting for the colour draw.'}</div>
          {data?.bettor?.username ? <strong>{data.bettor.username} is betting now</strong> : null}
        </div>
      )}
    </Screen>
  );
};

export default ColoursRoundScreen;
