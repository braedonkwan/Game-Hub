import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../utils/currency';
import OptionCard from '../components/OptionCard';
import RoundStatus from '../components/RoundStatus';
import Screen from '../components/Screen';
import ControlHint from '../components/ControlHint';
import useSingleSendAction from '../hooks/useSingleSendAction';
import useOptionShortcuts from '../hooks/useOptionShortcuts';
import { buildTriviaOptions, findTriviaOptionByKey } from '../utils/triviaOptions';

const TriviaQuestionScreen = ({
  category,
  difficulty,
  question,
  questionType,
  options,
  round,
  total,
  startedAt,
  deadlineAt,
  serverSentAt,
  maxScore,
  error,
  onAnswer,
  potCents,
}) => {
  const { isLocked: hasSubmitted, reset, run } = useSingleSendAction(options);
  const [submittedAnswer, setSubmittedAnswer] = useState('');
  const optionItems = useMemo(() => buildTriviaOptions(options), [options]);
  const title = useMemo(
    () => (round && total ? `Question ${round} of ${total}` : 'Trivia'),
    [round, total]
  );
  const metaItems = [category, difficulty, questionType]
    .filter(Boolean)
    .map((value) => String(value));

  useEffect(reset, [question, error, reset]);

  const submitAnswer = useCallback((answer) => {
    if (run(onAnswer, answer)) setSubmittedAnswer(answer);
  }, [onAnswer, run]);
  const submitShortcutAnswer = useCallback(
    (option) => submitAnswer(option.id),
    [submitAnswer]
  );

  useOptionShortcuts({
    disabled: hasSubmitted,
    findOptionByKey: findTriviaOptionByKey,
    items: optionItems,
    onSelect: submitShortcutAnswer,
  });

  return (
    <Screen containerClassName="fade-in" contentClassName="answer-stage">
      <RoundStatus
        round={round}
        total={total}
        startedAt={startedAt}
        deadlineAt={deadlineAt}
        serverSentAt={serverSentAt}
        maxScore={maxScore}
      />
      {error ? <div className="error-text">{error}</div> : null}
      <div className="title">{title}</div>
      {metaItems.length ? (
        <div className="question-meta">
          {metaItems.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      ) : null}
      <div className="text-container">{question}</div>
      {potCents > 0 && <strong className="match-pot">Winner takes {formatCurrency(potCents)}</strong>}
      <ControlHint keyboard="Press A-D or 1-4 to answer." touch="Tap your answer to lock it in." />
      <div className="grid">
        {optionItems.map((option, index) => (
          <OptionCard
            key={`${option.title}-${index}`}
            eyebrow={option.label}
            title={option.title}
            submitted={hasSubmitted && submittedAnswer === option.id}
            onClick={() => submitAnswer(option.id)}
            disabled={hasSubmitted}
          />
        ))}
      </div>
    </Screen>
  );
};

export default TriviaQuestionScreen;
