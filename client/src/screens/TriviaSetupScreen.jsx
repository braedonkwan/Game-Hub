import React, { useEffect, useState } from 'react';
import BuyIn, { useBuyIn } from '../components/BuyIn';
import NumberField from '../components/NumberField';
import Screen from '../components/Screen';
import GameArtwork from '../components/GameArtwork';
import SetupSelect from '../components/SetupSelect';
import SetupSummary from '../components/SetupSummary';
import useSingleSendAction from '../hooks/useSingleSendAction';
import { parseSetupNumber } from '../utils/setupNumber';
import { buildSetupSummary } from '../utils/setupSummary';

const TriviaSetupScreen = ({ config, survival, players, onNewGame, onStart }) => {
  const bet = useBuyIn(players, survival);
  const defaultRounds = config?.maxRoundsDefault ?? 5;
  const minRounds = config?.maxRoundsMin ?? 1;
  const maxRounds = config?.maxRoundsMax ?? 20;
  const defaultGuessSeconds = config?.guessSecondsDefault ?? 30;
  const minGuessSeconds = config?.guessSecondsMin ?? 5;
  const maxGuessSeconds = config?.guessSecondsMax ?? 120;
  const categories = Array.isArray(config?.categories) ? config.categories : [];
  const difficultyOptions =
    Array.isArray(config?.difficulties) && config.difficulties.length
      ? config.difficulties
      : [
          { id: 'any', name: 'Any difficulty' },
          { id: 'easy', name: 'Easy' },
          { id: 'medium', name: 'Medium' },
          { id: 'hard', name: 'Hard' },
      ];
  const typeOptions =
    Array.isArray(config?.types) && config.types.length
      ? config.types
      : [
          { id: 'multiple', name: 'Multiple choice' },
          { id: 'boolean', name: 'True or false' },
      ];
  const defaultCategory = config?.defaultCategory ?? 'any';
  const defaultDifficulty = config?.defaultDifficulty ?? 'any';
  const defaultType = config?.defaultType ?? 'multiple';
  const setupId = config?.setupId ?? 0;
  const errorMessage = config?.error;
  const [rounds, setRounds] = useState(String(defaultRounds));
  const [guessSeconds, setGuessSeconds] = useState(String(defaultGuessSeconds));
  const [category, setCategory] = useState(String(defaultCategory));
  const [difficulty, setDifficulty] = useState(String(defaultDifficulty));
  const [type, setType] = useState(String(defaultType));
  const { isLocked, reset, run } = useSingleSendAction();

  // Only a deliberate new setup session resets entered values. Categories
  // snapshots and rejected submissions retain the current form session ID.
  useEffect(() => {
    setRounds(String(defaultRounds));
    setGuessSeconds(String(defaultGuessSeconds));
    setCategory(String(defaultCategory));
    setDifficulty(String(defaultDifficulty));
    setType(String(defaultType));
    reset();
  }, [
    defaultRounds,
    defaultGuessSeconds,
    defaultCategory,
    defaultDifficulty,
    defaultType,
    setupId,
    reset,
  ]);

  useEffect(() => {
    if (config?.error) reset();
  }, [config, reset]);

  const parsedRounds = parseSetupNumber(rounds, minRounds, maxRounds);
  const parsedGuessSeconds = parseSetupNumber(
    guessSeconds,
    minGuessSeconds,
    maxGuessSeconds
  );
  const categoryOptions = [
    { value: 'any', label: 'Any category' },
    ...categories.map((entry) => ({
      value: String(entry.id),
      label: entry.name,
    })),
  ];
  const difficultySelectOptions = difficultyOptions.map((entry) => ({
    value: entry.id,
    label: entry.name,
  }));
  const typeSelectOptions = typeOptions.map((entry) => ({
    value: entry.id,
    label: entry.name,
  }));
  const canSubmit = bet.valid && Boolean(parsedRounds && parsedGuessSeconds) && !isLocked;
  const setupSummary = buildSetupSummary({
    rounds: parsedRounds,
    guessSeconds: parsedGuessSeconds,
    roundLabel: 'question',
    timerLabel: 'answer',
  });

  const handleSubmit = () => {
    if (!canSubmit) {
      return;
    }
    run(onStart, {
      ...(bet.cents ? { buyInCents: bet.cents } : {}),
      maxRounds: parsedRounds,
      category,
      difficulty,
      type,
      guessSeconds: parsedGuessSeconds,
    });
  };

  return (
    <Screen containerClassName="game-setup">
      <GameArtwork game="trivia" />
      <div className="title">Trivia setup</div>
      <div className="subtitle">Choose your topic, difficulty, and question count.</div>
      {errorMessage ? <div className="error-text">{errorMessage}</div> : null}
      <SetupSummary text={setupSummary} />
      <BuyIn bet={bet} />
      <div className="setup-numbers">
        <NumberField
          label="Number of Questions"
          value={rounds}
          min={minRounds}
          max={maxRounds}
          onChange={setRounds}
        />
        <NumberField
          label="Answer Time"
          value={guessSeconds}
          min={minGuessSeconds}
          max={maxGuessSeconds}
          unit="seconds"
          onChange={setGuessSeconds}
        />
      </div>
      <div className="setup-filters">
        <SetupSelect label="Category" value={category} options={categoryOptions} onChange={setCategory} />
        <SetupSelect label="Difficulty" value={difficulty} options={difficultySelectOptions} onChange={setDifficulty} />
        <SetupSelect label="Question Type" value={type} options={typeSelectOptions} onChange={setType} />
      </div>
      <input
        type="button"
        value="Start Trivia"
        onClick={handleSubmit}
        disabled={!canSubmit}
        className="button"
      />
      {onNewGame && <button className="button button-small" disabled={isLocked} onClick={onNewGame}>Back to games</button>}
      <small className="trivia-credits">
        Questions from <a href="https://opentdb.com/" target="_blank" rel="noreferrer">OpenTDB</a>
        {' '}(<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA</a>)
        {' '}and <a href="https://the-trivia-api.com/" target="_blank" rel="noreferrer">The Trivia API</a>
        {' '}(<a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">CC BY-NC</a>).
      </small>
    </Screen>
  );
};

export default TriviaSetupScreen;
