import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PartyRound, PartySetup } from './PartyScreen';

const players = ['Alex', 'Blake'].map(username => ({
  username, active: true, isConnected: true, score: 5, dice: [], result: '', locked: false,
}));
const data = { players, round: 1, roundId: 'turn', potCents: 200, cards: [], startedAt: 100,
  serverSentAt: 200, deadlineAt: 20100, revealing: false };

test('a maximum dice bid leaves only a challenge', () => {
  const partyMove = vi.fn();
  const bid = { username: 'Blake', quantity: 10, face: 6 };
  render(<PartyRound data={{ ...data, gameId: 'liars_dice', bid }} canMove username="Alex" actions={{ partyMove }} />);
  expect(screen.queryByText('Raise')).toBeNull();
  fireEvent.click(screen.getByText('Challenge'));
  expect(partyMove).toHaveBeenCalledWith('challenge', 'turn');
});

test('party setup requires two players even in free practice', () => {
  render(<PartySetup data={{ gameId: 'crash' }} players={players.slice(0, 1)} actions={{}} />);
  expect(screen.getByText('Start game').disabled).toBe(true);
});

test.each([
  ['in_between', /3 pts/, 'bet3'],
  ['rps_royale', /Paper$/, 'paper'],
  ['crash', /Cash out/, 'cash_out'],
])('%s submits a choice tied to its snapshot', (gameId, label, choice) => {
  const partyMove = vi.fn();
  render(<PartyRound data={{ ...data, gameId, cards: ['2♣', '9♦'] }} canMove username="Alex" actions={{ partyMove }} />);
  fireEvent.click(screen.getByRole('button', { name: label }));
  expect(partyMove).toHaveBeenCalledWith(choice, 'turn');
});
