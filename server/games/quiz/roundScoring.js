const { calculateRoundScore } = require('../../../shared/scoring.mjs');
const { playerKey } = require('../../utils');

// Accepted answers belong to the round and can outlive their socket.
/**
 * @param {{correctOptionId: string | null, limitMs?: number, submissions: Map<string, {optionId: string, answerTime: number}>, scoreboard: import('../../types.js').RoomState['scoreboard']}} round
 * @returns {{
 *   scoreboard: import('../../types.js').RoomState['scoreboard'],
 *   deltas: NonNullable<import('../../types.js').RoomState['lastRoundDeltas']>,
 *   outcomes: NonNullable<import('../../types.js').RoomState['lastRoundOutcomes']>
 * }}
 */
function scoreRound({ correctOptionId, limitMs, submissions, scoreboard }) {
    const deltas = {};
    const outcomes = {};
    const scores = {};
    for (const [id, row] of Object.entries(scoreboard)) {
        const submission = submissions.get(playerKey(row.username));
        const answered = Boolean(submission?.optionId);
        const correct = answered && submission.optionId === correctOptionId;
        const points = correct ? calculateRoundScore(submission.answerTime, limitMs) : 0;
        deltas[id] = points;
        outcomes[id] = {
            answered, correct,
            ...(answered ? { answerTimeMs: submission.answerTime } : {}),
        };
        scores[id] = {
            ...row,
            score: row.score + points,
            streak: correct ? (row.streak ?? 0) + 1 : 0,
        };
    }
    return { scoreboard: scores, deltas, outcomes };
}

module.exports = { scoreRound };
