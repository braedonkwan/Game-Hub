import { calculateRoundScore } from '../../../shared/scoring.mjs';

const formatElapsedSeconds = elapsedMs => (Math.max(0, elapsedMs) / 1000).toFixed(1);

const WARNING_REMAINING_MS = 5000;

export const getRemainingMs = ({ deadlineAt, serverSentAt, now, receivedAt }) => {
  if (!Number.isFinite(deadlineAt) || !Number.isFinite(serverSentAt)) return 0;
  return Math.max(0, deadlineAt - serverSentAt - Math.max(0, now - receivedAt));
};

export const buildRoundTimer = ({
  answerDeadlineAt,
  maxScore,
  now,
  receivedAt,
  roundStartedAt,
  serverSentAt,
}) => {
  const hasTimer =
    Number.isFinite(roundStartedAt) &&
    Number.isFinite(serverSentAt) &&
    Number.isFinite(maxScore);

  if (!hasTimer) {
    return null;
  }

  const elapsedMs = Math.max(0, serverSentAt - roundStartedAt) + (now - receivedAt);
  const hasDeadline =
    Number.isFinite(answerDeadlineAt) && answerDeadlineAt > roundStartedAt;
  const limitMs = hasDeadline ? answerDeadlineAt - roundStartedAt : undefined;
  const score = calculateRoundScore(elapsedMs, limitMs, maxScore);

  if (!hasDeadline) {
    return {
      label: `${formatElapsedSeconds(elapsedMs)}s elapsed`,
      progressPercent: null,
      score,
      urgencyLevel: 'elapsed',
    };
  }

  const totalMs = Math.max(1, answerDeadlineAt - roundStartedAt);
  const remainingMs = getRemainingMs({ deadlineAt: answerDeadlineAt, serverSentAt, now, receivedAt });
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const urgencyLevel =
    remainingMs <= 0
      ? 'expired'
      : remainingMs <= WARNING_REMAINING_MS
        ? 'warning'
        : 'normal';

  return {
    label: remainingSeconds > 0 ? `${remainingSeconds}s left` : "Time's up",
    progressPercent: Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)),
    score,
    urgencyLevel,
  };
};
