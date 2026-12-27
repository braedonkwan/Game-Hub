export const SAFE_MS = 2000;
export const MAX_FLIGHT_MS = 15000;

// Fraction of all equally likely crash times at or before this point.
/** @param {number} elapsedMs */
export function crashRisk(elapsedMs) {
    const fraction = (elapsedMs - SAFE_MS) / (MAX_FLIGHT_MS - SAFE_MS);
    return Math.max(0, Math.min(1, fraction));
}

// Reserve zero for missed flights. All exits in one tenth share a score.
/** @param {number} elapsedMs */
export function exitScore(elapsedMs) {
    return 1 + Math.floor(elapsedMs / 100);
}

/** @param {number} score */
export function exitTime(score) {
    return ((score - 1) / 10).toFixed(1) + 's';
}
