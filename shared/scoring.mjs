export const MAX_ROUND_SCORE = 1000;

/** @param {number} elapsedMs @param {number} [maxScore] */
export function calculateRoundScore(elapsedMs, maxScore = MAX_ROUND_SCORE) {
    if (!Number.isFinite(elapsedMs)) return 0;
    return Math.max(0, maxScore - Math.round(Math.sqrt(Math.max(0, elapsedMs))));
}
