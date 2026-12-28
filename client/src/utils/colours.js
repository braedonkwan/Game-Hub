import { getColoursBetTotals } from '../../../shared/coloursBet.mjs';
import { parseCurrencyCents } from './currency';
import { isSameUsername } from './username';

export const COLOUR_LABELS = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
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
      isCurrentPlayer: isSameUsername(entry.username, currentUsername),
      rank,
    };
  });
};
