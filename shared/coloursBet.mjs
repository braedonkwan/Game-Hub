import { COLOURS_GROSS_PAYOUT_MULTIPLIER } from './protocol.mjs';

/** @param {number[]} stakes */
export function getColoursBetTotals(stakes) {
    const totalCents = stakes.reduce((total, stake) => total + stake, 0);
    const largestStake = Math.max(0, ...stakes);
    return {
        totalCents,
        // The banker collects the full stake before paying the winning colour.
        bankerLossCents: Math.max(0, largestStake * COLOURS_GROSS_PAYOUT_MULTIPLIER - totalCents),
    };
}

/** @param {number} otherStakes @param {number} bettorBalance @param {number} bankerBalance */
export function getColoursMaxStake(otherStakes, bettorBalance, bankerBalance) {
    // Each added cent costs the banker the payout minus the cent collected.
    const byBankerBalance = Math.floor((bankerBalance + otherStakes) / (COLOURS_GROSS_PAYOUT_MULTIPLIER - 1));
    return Math.max(0, Math.min(bettorBalance - otherStakes, byBankerBalance));
}
