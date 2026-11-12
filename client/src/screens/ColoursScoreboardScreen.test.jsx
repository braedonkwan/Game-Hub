import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ColoursScoreboardScreen from './ColoursScoreboardScreen';

const payload = {
  type: 'scoreboard',
  gameId: 'colours',
  round: 3,
  banker: 'Ada',
  bettor: 'Bea',
  nextBanker: 'Ada',
  nextBettor: 'Cam',
  bankerRotates: false,
  winningColour: 'blue',
  skipped: false,
  scores: {
    ada: { username: 'Ada', balanceCents: 12000, deltaCents: 2000, isBanker: true },
    bea: { username: 'Bea', balanceCents: 0, deltaCents: -10000, eliminated: true },
  },
};

test('renders the completed and upcoming bets while waiting for the table', () => {
  const onReady = vi.fn(() => true);
  render(
    <ColoursScoreboardScreen payload={payload} currentUsername="Bea" onReady={onReady} />
  );
  expect(screen.getByText('Blue')).toBeTruthy();
  expect(screen.getByText('$120.00')).toBeTruthy();
  expect(screen.getByText('Eliminated')).toBeTruthy();
  expect(screen.getByText(/Bea vs banker Ada/)).toBeTruthy();
  expect(screen.getByText(/Next:/).textContent).toContain('Cam bets against Ada.');
  fireEvent.click(screen.getByRole('button', { name: 'Continue to next bet' }));
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Waiting for the other players...' }).disabled).toBe(true);
});

test('announces when the banker rotates between bets', () => {
  render(
    <ColoursScoreboardScreen
      payload={{ ...payload, nextBanker: 'Cam', nextBettor: 'Dee', bankerRotates: true }}
      currentUsername="Ada"
      onReady={vi.fn()}
    />
  );
  expect(screen.getByText(/Next:/).textContent).toContain(
    'Dee bets against Cam, the new banker.'
  );
});
