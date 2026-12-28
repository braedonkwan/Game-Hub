const { playerKey } = require('../../utils');

// A submission belongs to the player for this round, even if their socket changes.
function applyAnswerSubmission({ submissions, username, payload, roundId, options, startedAt, answeredAt }) {
    const key = playerKey(username);
    if (!key || submissions.has(key) || !roundId || payload?.type !== 'answer' ||
        payload.roundId !== roundId || !payload.optionId ||
        !options?.some(option => option.id === payload.optionId)) return false;

    const elapsed = answeredAt - startedAt;
    if (!Number.isFinite(elapsed)) return false;
    submissions.set(key, { optionId: payload.optionId, answerTime: Math.max(0, elapsed) });
    return true;
}

module.exports = { applyAnswerSubmission };
