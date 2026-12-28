// @ts-check
export { parseCurrencyCents } from '../../../shared/currency.mjs';

// Accept what a player may have typed so far, such as "12." on the way to "12.50".
/** @param {string} value @param {number} [wholeDigits] */
export const isPartialCurrency = (value, wholeDigits = 5) =>
  /^\d*(?:\.\d{0,2})?$/.test(value) && value.split('.')[0].length <= wholeDigits;

/** @param {string} value */
export const isPartialStake = (value) => isPartialCurrency(value, 9);

/** @param {number | null | undefined} cents @param {{signed?: boolean}} [options] */
export const formatCurrency = (cents, { signed = false } = {}) => {
  const safeCents = Number.isFinite(cents) ? Math.trunc(Number(cents)) : 0;
  const sign = safeCents < 0 ? '-' : signed && safeCents > 0 ? '+' : '';
  const amount = (Math.abs(safeCents) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}$${amount}`;
};
