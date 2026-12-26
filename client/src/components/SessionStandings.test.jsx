import { fireEvent, render, screen, within } from '@testing-library/react';
import SessionStandings from './SessionStandings';

const table = [
  { username: 'Lee', balanceCents: 500, committedCents: 500, openingCents: 500, byGame: { trivia: 500 } },
  { username: 'Sam', balanceCents: 0, committedCents: 500, openingCents: 1000, byGame: { trivia: -500 } },
];

test('all-in players stay in until settlement and see per-game net and committed funds', () => {
  const players = ['Lee', 'Sam', 'Guest'].map(username => ({ username, isConnected: true }));
  render(<SessionStandings room={{ mode: 'survival', running: true, table }} username="SAM" players={players} />);
  expect(screen.getByText('Watching · Guest')).toBeTruthy();
  expect(screen.queryByText(/Out/)).toBeNull();
  const sam = screen.getByRole('button', { name: /Sam/ });
  expect(within(sam).getByText('-$5.00')).toBeTruthy();
  expect(within(sam).getByText('You')).toBeTruthy();
  fireEvent.click(sam);
  expect(screen.getByText('Trivia').nextElementSibling.textContent).toBe('-$5.00');
  expect(screen.getByText('Started with').nextElementSibling.textContent).toBe('$10.00');
  fireEvent.click(sam);
  expect(screen.queryByText('Trivia')).toBeNull();
});

test('equal final balances share a rank even with different starting amounts', () => {
  const standings = table.map(row => ({ ...row, committedCents: 0, balanceCents: 500 }));
  render(<SessionStandings room={{ standings, mode: 'earn', running: false }} />);
  expect(screen.getAllByText('1')).toHaveLength(2);
  expect(screen.queryByText('Offline')).toBeNull();
});
