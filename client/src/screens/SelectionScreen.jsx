import React, { useCallback, useMemo, useState } from 'react';
import { formatCurrency } from '../utils/currency';
import OptionCard from '../components/OptionCard';
import RoundStatus from '../components/RoundStatus';
import Screen from '../components/Screen';
import ControlHint from '../components/ControlHint';
import useSingleSendAction from '../hooks/useSingleSendAction';
import useOptionShortcuts from '../hooks/useOptionShortcuts';
import {
  buildSelectionOptions,
  findSelectionOptionByKey,
} from '../utils/selectionOptions';

const SelectionScreen = ({ selections, onGuess }) => {
  const { isLocked: hasSubmitted, run } = useSingleSendAction(selections);
  const [submittedKey, setSubmittedKey] = useState('');
  const optionItems = useMemo(
    () => buildSelectionOptions(selections),
    [selections]
  );

  const submitGuess = useCallback((option) => {
    if (run(onGuess, option.selection)) setSubmittedKey(option.key);
  }, [onGuess, run]);

  useOptionShortcuts({
    disabled: hasSubmitted,
    findOptionByKey: findSelectionOptionByKey,
    items: optionItems,
    onSelect: submitGuess,
  });

  return (
    <Screen containerClassName="fade-in" contentClassName="answer-stage">
      <RoundStatus
        round={selections?.round}
        total={selections?.total}
        startedAt={selections?.roundStartedAt}
        deadlineAt={selections?.answerDeadlineAt}
        serverSentAt={selections?.serverSentAt}
        maxScore={selections?.maxScore}
      />
      {selections?.error ? <div className="error-text">{selections.error}</div> : null}
      <div className="question-heading">
        <div className="track-wave" aria-hidden="true">
          {[2, 4, 3, 6, 8, 4, 2, 5, 9, 7, 4, 6, 3, 2, 4, 7, 5, 3, 1].map((height, i) => (
            <i key={i} style={{ height: height * 5, animationDelay: `${-i * .13}s` }} />
          ))}
        </div>
        <span className="screen-kicker">NAME THAT TRACK</span>
        <h1 className="title">Sound familiar?</h1>
      </div>
      {selections?.potCents > 0 && <strong className="match-pot">Winner takes {formatCurrency(selections?.potCents)}</strong>}
      <ControlHint keyboard="Press A-D or 1-4 to guess." touch="Tap the song you recognise." />
      <div className="grid">
        {optionItems.map((option) => (
          <OptionCard
            key={option.key}
            eyebrow={option.label}
            title={option.title}
            description={option.description}
            submitted={hasSubmitted && submittedKey === option.key}
            onClick={() => submitGuess(option)}
            disabled={hasSubmitted}
          />
        ))}
      </div>
    </Screen>
  );
};

export default SelectionScreen;
