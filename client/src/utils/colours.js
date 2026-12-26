import { getColoursBetTotals } from '../../../shared/coloursBet.mjs';

export const COLOUR_LABELS = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
};

export const isPartialCurrency = (value, wholeDigits = 5) =>
  /^\d*(?:\.\d{0,2})?$/.test(value) && value.split('.')[0].length <= wholeDigits;

export const isPartialStake = (value) => isPartialCurrency(value, 9);

export const parseCurrencyCents = (value) => {
  const text = String(value ?? '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
};

export const formatCurrency = (cents, { signed = false } = {}) => {
  const safeCents = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const sign = safeCents < 0 ? '-' : signed && safeCents > 0 ? '+' : '';
  const amount = (Math.abs(safeCents) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}$${amount}`;
};

export const getDraftBetTotals = (bets, colours) => getColoursBetTotals(
  colours.map((colour) => parseCurrencyCents(bets[colour] || '0') ?? Number.NaN)
);

export const buildColoursScoreRows = (scores, currentUsername = '') => {
  const rows = Object.values(scores || {})
    .map((entry) => ({ ...entry, balanceCents: entry.balanceCents ?? entry.score ?? 0 }))
    .sort((left, right) => {
      const balanceDelta = right.balanceCents - left.balanceCents;
      return balanceDelta || String(left.username || '').localeCompare(String(right.username || ''));
    });
  let rank = 0;
  return rows.map((entry, index) => {
    if (entry.balanceCents !== rows[index - 1]?.balanceCents) rank = index + 1;
    return {
      ...entry,
      deltaCents: entry.deltaCents ?? 0,
      isCurrentPlayer:
        Boolean(currentUsername) &&
        String(entry.username || '').toLowerCase() === currentUsername.toLowerCase(),
      rank,
    };
  });
};
