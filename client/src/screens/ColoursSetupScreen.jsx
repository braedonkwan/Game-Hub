import React, { useEffect, useState } from 'react';
import Screen from '../components/Screen';
import ColourChips from '../components/ColourChips';
import NumberField from '../components/NumberField';
import SetupSelect from '../components/SetupSelect';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { COLOURS_GROSS_PAYOUT_MULTIPLIER } from '../../../shared/protocol.mjs';
import {
  formatCurrency,
  isPartialCurrency,
  parseCurrencyCents,
} from '../utils/colours';
import { parseSetupNumber } from '../utils/setupNumber';

const matchModes = [
  { value: 'classic', label: 'Last player standing' },
  { value: 'quick', label: 'Quick Match' },
];

const ColoursSetupScreen = ({ config, onStart, onNewGame, players = [], survival }) => {
  const defaultCash = config?.startingCashDefault ?? '100.00';
  const useRoomBalance = Boolean(config?.useRoomBalance);
  const connectedPlayerCount = players.filter(player => player?.username && player?.isConnected &&
    (!useRoomBalance || player.balanceCents > 0)).length;
  const hasEnoughPlayers = connectedPlayerCount >= 2;
  const minCash = config?.startingCashMin ?? '1.00';
  const maxCash = config?.startingCashMax ?? '10000.00';
  const defaultBetSeconds = config?.betSecondsDefault ?? 30;
  const minBetSeconds = config?.betSecondsMin ?? 5;
  const maxBetSeconds = config?.betSecondsMax ?? 120;
  const defaultBetLimit = config?.maxRoundsDefault ?? 10;
  const minBetLimit = config?.maxRoundsMin ?? 1;
  const maxBetLimit = config?.maxRoundsMax ?? 50;
  const [startingCash, setStartingCash] = useState(defaultCash);
  const [betSeconds, setBetSeconds] = useState(String(defaultBetSeconds));
  const [matchMode, setMatchMode] = useState('classic');
  const [betLimit, setBetLimit] = useState(String(defaultBetLimit));
  const { isLocked, reset, run } = useSingleSendAction();

  useEffect(() => {
    setStartingCash(defaultCash);
    setBetSeconds(String(defaultBetSeconds));
    setBetLimit(String(defaultBetLimit));
    reset();
  }, [defaultCash, defaultBetSeconds, defaultBetLimit, reset]);

  useEffect(() => {
    if (config?.error) reset();
  }, [config, reset]);

  const cents = parseCurrencyCents(startingCash);
  const minCents = parseCurrencyCents(minCash) ?? 100;
  const maxCents = parseCurrencyCents(maxCash) ?? 1000000;
  const formattedMinCash = formatCurrency(minCents);
  const formattedMaxCash = formatCurrency(maxCents);
  const isValid = useRoomBalance || (cents !== null && cents >= minCents && cents <= maxCents);
  const parsedBetSeconds = parseSetupNumber(
    betSeconds,
    minBetSeconds,
    maxBetSeconds
  );
  const isQuickMatch = matchMode === 'quick';
  const parsedBetLimit = parseSetupNumber(betLimit, minBetLimit, maxBetLimit);
  const canSubmit = hasEnoughPlayers && isValid && Boolean(parsedBetSeconds) &&
    (!isQuickMatch || Boolean(parsedBetLimit)) && !isLocked;

  const handleChange = (event) => {
    if (isPartialCurrency(event.target.value)) setStartingCash(event.target.value);
  };

  return (
    <Screen containerClassName="colours-setup">
      <ColourChips />
      <div className="title">Colours setup</div>
      <div className="subtitle">
        {useRoomBalance ? 'Players use their room balances.' :
          'Choose the starting balance for this room.'} The initial banker is random.
      </div>
      {config?.error ? <div className="error-text">{config.error}</div> : null}
      {!hasEnoughPlayers ? <div className="field-help">{useRoomBalance ? (survival ? 'Waiting for two players with money.' : 'At least two connected players need a positive balance. Play Mines to earn money.') :
        'At least two connected players are required.'}</div> : null}
      <div className="setup-summary">
        Six colours · {parsedBetSeconds || '—'}-second bets · {COLOURS_GROSS_PAYOUT_MULTIPLIER}× gross payout
      </div>
      <SetupSelect label="Match mode" value={matchMode} options={matchModes} onChange={setMatchMode} />
      {isQuickMatch ? (
        <>
          <NumberField label="Bet limit" value={betLimit} min={minBetLimit} max={maxBetLimit} onChange={setBetLimit} />
          <p className="field-help">Highest balance wins. Passes and skipped turns count. The match ends early if only one player remains.</p>
        </>
      ) : null}
      {!useRoomBalance && (<>
        <label className="muted-label" htmlFor="colours-starting-cash">
          Starting cash per player ({formattedMinCash}–{formattedMaxCash})
        </label>
        <div className="currency-input-wrap">
          <span aria-hidden="true">$</span>
          <input
            id="colours-starting-cash"
            type="text"
            inputMode="decimal"
            value={startingCash}
            onChange={handleChange}
            className="short-input currency-input"
          />
        </div>
        {!isValid && startingCash ? (
          <div className="field-help">
            Enter an amount from {formattedMinCash} to {formattedMaxCash}.
          </div>
        ) : null}
      </>)}
      <NumberField
        label="Betting Time"
        value={betSeconds}
        min={minBetSeconds}
        max={maxBetSeconds}
        unit="seconds"
        onChange={setBetSeconds}
      />
      <input
        type="button"
        value="Start Colours"
        onClick={() => {
          if (canSubmit) run(onStart, {
            ...(!useRoomBalance ? { startingCash } : {}),
            betSeconds: parsedBetSeconds,
            ...(isQuickMatch ? { maxRounds: parsedBetLimit } : {}),
          });
        }}
        disabled={!canSubmit}
        className="button"
      />
      {useRoomBalance && !hasEnoughPlayers &&
        <button type="button" className="button" onClick={onNewGame}>Back to games</button>}
    </Screen>
  );
};

export default ColoursSetupScreen;
