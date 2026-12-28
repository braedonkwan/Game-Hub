import { buildColoursScoreRows, getDraftBetTotals } from './colours';

describe('Colours helpers', () => {
  test('totals bets and builds balance rankings', () => {
    expect(getDraftBetTotals({ red: '1.25', blue: '2.00' }, ['red', 'blue'])).toEqual({ totalCents: 325, bankerLossCents: 875 });
    expect(
      buildColoursScoreRows(
        {
          ada: { username: 'Ada', balanceCents: 500, deltaCents: -100 },
          bea: { username: 'Bea', balanceCents: 900, deltaCents: 100 },
        },
        'Ada'
      ).map(({ username, rank, isCurrentPlayer }) => ({ username, rank, isCurrentPlayer }))
    ).toEqual([
      { username: 'Bea', rank: 1, isCurrentPlayer: false },
      { username: 'Ada', rank: 2, isCurrentPlayer: true },
    ]);
  });
});
