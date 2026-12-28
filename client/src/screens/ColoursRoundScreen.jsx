import React, { useEffect, useMemo, useRef, useState } from 'react';
import useServerClock from '../hooks/useServerClock';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { getRemainingMs } from '../utils/roundStatus';
import Screen from '../components/Screen';
import ColoursWatchPanel from '../components/ColoursWatchPanel';
import ColoursSplitPanel from '../components/ColoursSplitPanel';
import { COLOURS_GROSS_PAYOUT_MULTIPLIER } from '../../../shared/protocol.mjs';
import { getColoursMaxStake } from '../../../shared/coloursBet.mjs';
import { COLOUR_LABELS, getDraftBetTotals } from '../utils/colours';
import { formatCurrency, isPartialStake, parseCurrencyCents } from '../utils/currency';

const createEmptyBets = (colours) =>
  Object.fromEntries((colours || []).map((colour) => [colour, '']));

const CHIP_VALUES = [25, 100, 500, 1000];
const chipLabel = cents => formatCurrency(cents).replace(/\.00$/, '');

const getEnteredCents = (value = '') => parseCurrencyCents(value.replace(/\.$/, '')) ?? 0;

const roleMessage = {
  banker: 'You are the banker. Wait for the current player to place their bet.',
  eliminated: 'You have been eliminated, but you can keep watching the game.',
  spectator: 'This game is already underway. You are watching as a spectator.',
  submitted: 'Your bet is locked in. Waiting for the banker to choose a colour.',
  waiting_for_banker: 'Watch for the winning colour.',
  waiting_for_turn: 'Waiting for your turn against the banker.',
};

const ColoursRoundScreen = ({ data, currentUsername, onBet, onChooseColour }) => {
  const colours = useMemo(
    () => (Array.isArray(data?.colours) ? data.colours : []),
    [data?.colours]
  );
  const [bets, setBets] = useState(() => createEmptyBets(colours));
  const [history, setHistory] = useState([]);
  const [chip, setChip] = useState(100);
  const { isLocked: sent, reset, run } = useSingleSendAction(data?.roundId);
  const [splitOpen, setSplitOpen] = useState(false);
  const splitButton = useRef(null);
  const { now, receivedAt } = useServerClock({ serverSentAt: data?.serverSentAt,
    deadlineAt: data?.betDeadlineAt, startedAt: data?.roundStartedAt,
    snapshotId: data?.roundId, enabled: Boolean(data?.betDeadlineAt) });

  useEffect(() => {
    setBets(createEmptyBets(colours));
    setHistory([]);
    setSplitOpen(false);
  }, [data?.round, data?.phase, data?.roundId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data?.error) reset();
  }, [data, reset]);

  const { totalCents, bankerLossCents } = getDraftBetTotals(bets, colours);
  const bettorBalance = data?.balanceCents ?? 0;
  const bankerBalance = data?.banker?.balanceCents ?? 0;
  const amountsValid = Number.isFinite(totalCents);
  const withinBalance = amountsValid && totalCents <= bettorBalance;
  const covered = bankerLossCents <= bankerBalance;
  const canSubmit = data?.canBet && totalCents > 0 && withinBalance && covered && !sent;
  const breaksEven = totalCents > 0 && bankerLossCents === 0;
  const outcomes = colours.map(colour => getEnteredCents(bets[colour]) * COLOURS_GROSS_PAYOUT_MULTIPLIER - totalCents);
  const hasDraft = colours.some((colour) => bets[colour]);
  const remainingMs = getRemainingMs({ deadlineAt: data?.betDeadlineAt,
    serverSentAt: data?.serverSentAt, now, receivedAt });
  const remainingSeconds = Math.ceil(remainingMs / 1000);

  const saveDraft = next => {
    setHistory(previous => [...previous.slice(-49), bets]);
    setBets(next);
  };

  const undo = () => {
    if (!history.length) return;
    setBets(history.at(-1));
    setHistory(history.slice(0, -1));
  };

  const updateBet = (colour, value) => {
    if (isPartialStake(value)) saveDraft({ ...bets, [colour]: value });
  };

  const getMaxBetCents = (colour) => {
    const otherBetsCents = colours.reduce((total, currentColour) => {
      if (currentColour === colour) return total;
      return total + getEnteredCents(bets[currentColour]);
    }, 0);
    return getColoursMaxStake(otherBetsCents, bettorBalance, bankerBalance);
  };

  const setQuickBet = (colour, cents) => {
    updateBet(colour, (cents / 100).toFixed(2));
  };

  const replaceDraft = (nextBets = {}) => {
    saveDraft({ ...createEmptyBets(colours), ...nextBets });
    setSplitOpen(false);
    splitButton.current?.focus();
  };

  const submit = (nextBets) => {
    if (sent) return;
    const normalized = Object.fromEntries(
      colours.map((colour) => [colour, nextBets[colour] || '0.00'])
    );
    run(onBet, normalized);
  };

  const chooseColour = (colour) => {
    run(onChooseColour, colour);
  };

  return (
    <Screen containerClassName={`colours-container${data?.canBet ? ' colours-betting' : ''}`}>
      <div className="colours-round-header">
        <div>
          <div className="title">Colours</div>
          <div className="subtitle">
            {data?.total ? `Quick Match · Bet ${data.round} of ${data.total}` : `Round ${data?.round}`}
            {' · Banker: '}{data?.banker?.username}
            {data?.canBet && <strong> ({formatCurrency(bankerBalance)})</strong>}
          </div>
        </div>
        {data?.betDeadlineAt ? (
          <div className={`colours-timer${remainingSeconds <= 5 ? ' colours-timer--urgent' : ''}`}
            style={{ '--remaining': `${Math.min(100, 100 * remainingMs / Math.max(1, data.betDeadlineAt - data.roundStartedAt))}%` }}>
            {remainingSeconds}s
          </div>
        ) : null}
      </div>

      {!data?.canBet && (
        <div className="colours-balance-strip">
          {data?.balanceCents !== null && (
            <span>Your balance: <strong>{formatCurrency(data?.balanceCents)}</strong></span>
          )}
          <span>Current bettor: <strong>{data?.bettor?.username || '—'}</strong></span>
        </div>
      )}

      {data?.error ? <div className="error-text">{data.error}</div> : null}

      {data?.canChooseColour ? (
        <>
          <div className="subtitle">
            {data.submittedCount ? `${data.bettor?.username || 'The player'} has locked in their bet.` : 'The betting time has ended.'}
            {' '}Choose the winning colour.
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
          <div className="colours-bet-guide">
            <span>Pick a chip or type a bet. Matches pay {COLOURS_GROSS_PAYOUT_MULTIPLIER}× total.</span>
            <div className="colours-chips" role="group" aria-label="Chip value">
              {CHIP_VALUES.map(value => (
                <button type="button" key={value} aria-pressed={chip === value}
                  disabled={sent || splitOpen} onClick={() => setChip(value)}>{chipLabel(value)}</button>
              ))}
            </div>
          </div>
          <div className="colours-draft-tools">
            <button ref={splitButton} type="button" className="button button-small" aria-expanded={splitOpen}
              aria-controls={splitOpen ? 'colours-split-panel' : undefined}
              disabled={sent} onClick={() => setSplitOpen((open) => !open)}>
              {splitOpen ? 'Cancel split' : 'Split evenly'}
            </button>
            <button type="button" className="button button-small" disabled={sent || splitOpen || !history.length}
              onClick={undo}>Undo</button>
            <button type="button" className="button button-small" disabled={sent || (!hasDraft && !splitOpen)}
              onClick={() => replaceDraft()}>
              Clear all
            </button>
          </div>
          {splitOpen ? (
            <ColoursSplitPanel colours={colours} bets={bets} totalCents={totalCents}
              bettorBalance={bettorBalance} bankerBalance={bankerBalance} onApply={replaceDraft} disabled={sent} />
          ) : (
            <>
              <div className="colour-bet-grid">
                {colours.map((colour, index) => {
                  const colourLabel = COLOUR_LABELS[colour] || colour;
                  const currentCents = getEnteredCents(bets[colour]);
                  const maxCents = getMaxBetCents(colour);
                  const increment = Math.min(chip, Math.max(0, maxCents - currentCents));
                  const incrementLabel = formatCurrency(increment || chip);
                  return (
                    <div key={colour} className={`colour-bet colour-bet--${colour}`} data-staked={currentCents > 0}>
                      <span className="colour-swatch" aria-hidden="true" />
                      <strong>{colourLabel}</strong>
                      <span className="currency-input-wrap colour-bet-input">
                        <span aria-hidden="true">$</span>
                        <input
                          aria-label={`${colourLabel} bet`}
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          onFocus={event => event.target.select()}
                          value={bets[colour] ?? ''}
                          onChange={(event) => updateBet(colour, event.target.value)}
                          disabled={sent}
                        />
                      </span>
                      <div className="colour-quick-stakes">
                        <button
                          type="button"
                          className="colour-bet-add"
                          aria-label={`Add ${incrementLabel} to ${colourLabel} bet`}
                          disabled={sent || increment === 0}
                          onClick={() => setQuickBet(colour, currentCents + increment)}
                        >
                          +{chipLabel(increment || chip)}
                        </button>
                        <button
                          type="button"
                          className="colour-bet-max"
                          aria-label={`Max ${colourLabel} bet`}
                          disabled={sent || maxCents === 0 || currentCents === maxCents}
                          onClick={() => setQuickBet(colour, maxCents)}
                        >
                          Max
                        </button>
                      </div>
                      <small className="colour-preview" data-outcome={outcomes[index] > 0 ? 'gain' : outcomes[index] < 0 ? 'loss' : undefined}>
                        {amountsValid && totalCents > 0
                          ? 'If ' + colourLabel + ' ' + formatCurrency(outcomes[index], { signed: true })
                          : 'Max ' + formatCurrency(maxCents)}
                      </small>
                    </div>
                  );
                })}
              </div>
              <div className="colours-bet-dock">
                <div className={`bet-total${withinBalance && covered ? '' : ' bet-total--invalid'}`}>
                  Total bet: <strong>{amountsValid ? formatCurrency(totalCents) : '—'}</strong>
                  {' / '}{formatCurrency(bettorBalance)}
                  <div className="colours-draft-status" role="status">
                    {!amountsValid ? 'Enter valid amounts.' : !withinBalance ? 'Your bet exceeds your balance.' :
                      !covered ? 'Banker is short ' + formatCurrency(bankerLossCents - bankerBalance) + '. Reduce the largest bet or split it.' :
                      breaksEven ? 'Breaks even on every colour' : totalCents > 0 ?
                        'Net result ' + formatCurrency(Math.min(...outcomes), { signed: true }) + ' to ' +
                          formatCurrency(Math.max(...outcomes), { signed: true }) :
                        'Choose a bet or pass for free.'}
                  </div>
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
              </div>
            </>
          )}
        </>
      ) : (
        <ColoursWatchPanel data={data} currentUsername={currentUsername} message={roleMessage[data?.role]} />
      )}
    </Screen>
  );
};

export default ColoursRoundScreen;
