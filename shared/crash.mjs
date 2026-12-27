/** Display and settlement both use hundredths of a multiplier.
 * @param {number} elapsedMs */
export function multiplier(elapsedMs) {
    return Math.floor(100 * Math.exp(Math.max(0, elapsedMs) / 6000));
}
