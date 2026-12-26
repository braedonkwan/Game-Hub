import { vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
  const players = ['Ada', 'Bea'].map((username, id) => ({ id, username, isConnected: true, scoreboardReady: false }));
  const { rerender } = render(
    <ColoursScoreboardScreen payload={payload} players={players} currentUsername="Bea" onReady={onReady} />
  );
  expect(screen.getByText('Blue')).toBeTruthy();
  expect(screen.getByText('$120.00')).toBeTruthy();
  expect(screen.getByText('Eliminated')).toBeTruthy();
  expect(screen.getByText(/Bea vs banker Ada/)).toBeTruthy();
  expect(screen.getByText(/Next:/).textContent).toContain('Cam bets against Ada.');
  fireEvent.click(screen.getByRole('button', { name: 'Continue to next bet' }));
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button')).toBeDisabled();
  rerender(<ColoursScoreboardScreen payload={payload} currentUsername="Bea" onReady={onReady}
    players={[players[0], { ...players[1], scoreboardReady: true }]} />);
  expect(screen.getByText('1 of 2 ready')).toBeVisible();
  expect(screen.getByText('Waiting for Ada')).toBeVisible();
  expect(screen.getByRole('button')).toBeDisabled();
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

test('reveals the individual stakes, payout, and net result', () => {
  render(<ColoursScoreboardScreen payload={{ ...payload, betResult: {
    stakes: [{ colour: 'red', amountCents: 200 }, { colour: 'blue', amountCents: 500 }],
    totalCents: 700, payoutCents: 3000,
  } }} />);
  const reveal = within(screen.getByRole('region', { name: 'Bet breakdown' }));
  expect(reveal.getByText('Matched').closest('li').textContent).toContain('Blue');
  expect(reveal.getByText('$2.00')).toBeTruthy();
  expect(reveal.getByText('$30.00 payout')).toBeTruthy();
  expect(reveal.getByText(/\$5\.00 on Blue × 6/)).toBeTruthy();
  expect(reveal.getByText('+$23.00')).toBeTruthy();
});

test('pass and timeout results omit the winning colour', () => {
  const passed = { ...payload, winningColour: null, betResult: { stakes: [], totalCents: 0, payoutCents: 0 } };
  const { rerender } = render(<ColoursScoreboardScreen payload={passed} />);
  expect(screen.getByText('Bea passed.')).toBeTruthy();
  expect(screen.queryByText(/Winning colour/)).toBeNull();
  rerender(<ColoursScoreboardScreen payload={{ ...passed, betResult: null }} />);
  expect(screen.getByText('Bea ran out of betting time.')).toBeTruthy();
});

test('shows the banker their own result and new balance', () => {
  render(<ColoursScoreboardScreen payload={payload} currentUsername="Ada" />);
  expect(screen.getByRole('status').textContent).toContain('You won $20.00 · Balance $120.00');
});
