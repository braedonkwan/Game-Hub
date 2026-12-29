import React, { useEffect, useState } from 'react';
import Screen from '../components/Screen';
import ColourChips from '../components/ColourChips';
import NumberField from '../components/NumberField';
import SetupSelect from '../components/SetupSelect';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { COLOURS_GROSS_PAYOUT_MULTIPLIER } from '../../../shared/protocol.mjs';
import { parseSetupNumber } from '../utils/setupNumber';

const matchModes = [
  { value: 'classic', label: 'Last player standing' },
  { value: 'quick', label: 'Quick Match' },
];

const ColoursSetupScreen = ({ config, onStart, onNewGame, players = [], survival }) => {
  const connectedPlayerCount = players.filter(player => player?.username && player?.isConnected &&
    player.balanceCents > 0).length;
  const hasEnoughPlayers = connectedPlayerCount >= 2;
  const defaultBetSeconds = config?.betSecondsDefault ?? 30;
  const minBetSeconds = config?.betSecondsMin ?? 5;
  const maxBetSeconds = config?.betSecondsMax ?? 120;
  const defaultBetLimit = config?.maxRoundsDefault ?? 10;
  const minBetLimit = config?.maxRoundsMin ?? 1;
  const maxBetLimit = config?.maxRoundsMax ?? 50;
  const [betSeconds, setBetSeconds] = useState(String(defaultBetSeconds));
  const [matchMode, setMatchMode] = useState('classic');
  const [betLimit, setBetLimit] = useState(String(defaultBetLimit));
  const { isLocked, reset, run } = useSingleSendAction();

  useEffect(() => {
    setBetSeconds(String(defaultBetSeconds));
    setBetLimit(String(defaultBetLimit));
    reset();
  }, [defaultBetSeconds, defaultBetLimit, reset]);

  useEffect(() => {
    if (config?.error) reset();
  }, [config, reset]);

  const parsedBetSeconds = parseSetupNumber(
    betSeconds,
    minBetSeconds,
    maxBetSeconds
  );
  const isQuickMatch = matchMode === 'quick';
  const parsedBetLimit = parseSetupNumber(betLimit, minBetLimit, maxBetLimit);
  const laps = Math.ceil((parsedBetLimit || 0) / connectedPlayerCount);
  const canSubmit = hasEnoughPlayers && Boolean(parsedBetSeconds) &&
    (!isQuickMatch || Boolean(parsedBetLimit)) && !isLocked;

  return (
    <Screen containerClassName="colours-setup">
      <ColourChips />
      <div className="title">Colours setup</div>
      <div className="subtitle">
        Players use their room balances. The initial banker is random.
      </div>
      {config?.error ? <div className="error-text">{config.error}</div> : null}
      {!hasEnoughPlayers && <div className="field-help">{survival ? 'Waiting for two players with money.' :
        'At least two connected players need a positive balance. Play Mines to earn money.'}</div>}
      <div className="setup-summary">
        Six colours · {parsedBetSeconds || '—'}-second bets · {COLOURS_GROSS_PAYOUT_MULTIPLIER}× gross payout
      </div>
      <SetupSelect label="Match mode" value={matchMode} options={matchModes} onChange={setMatchMode} />
      {isQuickMatch ? (
        <>
          <NumberField label="Bet limit" value={betLimit} min={minBetLimit} max={maxBetLimit} onChange={setBetLimit} />
          {hasEnoughPlayers && laps > 0 && <p className="field-help">
            {laps * connectedPlayerCount} bets with {connectedPlayerCount} players. Everyone bets and banks {laps === 1 ? 'once' : laps + ' times'}.
          </p>}
          <p className="field-help">Highest balance wins. Passes and skipped turns count. The match ends early if only one player remains.</p>
        </>
      ) : null}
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
            betSeconds: parsedBetSeconds,
            ...(isQuickMatch ? { maxRounds: parsedBetLimit } : {}),
          });
        }}
        disabled={!canSubmit}
        className="button"
      />
      {!hasEnoughPlayers &&
        <button type="button" className="button" onClick={onNewGame}>Back to games</button>}
    </Screen>
  );
};

export default ColoursSetupScreen;
