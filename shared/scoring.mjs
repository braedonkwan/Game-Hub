export const MAX_ROUND_SCORE = 1000;
const DEFAULT_LIMIT_MS = 30000;

// Points fall evenly from full to half across the time limit. Every second costs the same,
// so a slow connection loses little and a correct answer always beats a wrong one.
/** @param {number} elapsedMs @param {number} [limitMs] @param {number} [maxScore] */
export function calculateRoundScore(elapsedMs, limitMs = DEFAULT_LIMIT_MS, maxScore = MAX_ROUND_SCORE) {
    if (!Number.isFinite(elapsedMs)) return 0;
    const used = Math.max(0, Math.min(1, elapsedMs / limitMs));
    return Math.round(maxScore * (1 - used / 2));
}
