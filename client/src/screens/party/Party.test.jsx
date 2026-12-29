import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PartyRound } from './PartyRound';
import { PartySetup } from './PartySetup';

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

test('In Between defaults to five rounds and sends the chosen pot length', () => {
  const startGame = vi.fn();
  render(<PartySetup data={{ gameId: 'in_between' }} players={players} actions={{ startGame }} />);
  const rounds = screen.getByLabelText('Rounds per pot');
  expect(rounds.value).toBe('5');
  fireEvent.change(rounds, { target: { value: '8' } });
  fireEvent.click(screen.getByText('Start game'));
  expect(startGame).toHaveBeenCalledWith({ buyInCents: 0, maxRounds: 8 });
});

test('Crash shows the cumulative probability at ten seconds', () => {
  render(<PartyRound data={{ ...data, gameId: 'crash', serverSentAt: 10100 }} canMove username="Alex" actions={{}} />);
  expect(screen.getByText('Cumulative crash chance')).toBeTruthy();
  expect(screen.getByText('61.5%')).toBeTruthy();
});

test('Memory Royale preserves leading zeros and normalizes letters', () => {
  const partyMove = vi.fn();
  render(<PartyRound data={{ ...data, gameId: 'memory_royale', partyMode: 'alphanumeric' }}
    canMove username="Alex" actions={{ partyMove }} />);
  fireEvent.change(screen.getByLabelText('Recall 3 characters'), { target: { value: '0a7' } });
  fireEvent.click(screen.getByText('Lock in'));
  expect(partyMove).toHaveBeenCalledWith('0A7', 'turn');
});

test('Memory Royale refuses a pasted answer', () => {
  render(<PartyRound data={{ ...data, gameId: 'memory_royale', partyMode: 'numbers' }} canMove username="Alex" actions={{}} />);
  // fireEvent returns false when the default action was prevented.
  expect(fireEvent.paste(screen.getByLabelText('Recall 3 digits'))).toBe(false);
  expect(fireEvent.drop(screen.getByLabelText('Recall 3 digits'))).toBe(false);
});

test('Colour Rush shows the ink and sends the clicked colour', () => {
  const partyMove = vi.fn();
  render(<PartyRound data={{ ...data, gameId: 'colour_rush', partyMode: 'ink', word: 'blue', ink: 'red' }}
    canMove username="Alex" actions={{ partyMove }} />);
  expect(screen.getByLabelText('blue in red').classList.contains('rush-red')).toBe(true);
  expect(screen.getAllByRole('button')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: /red/i }));
  expect(partyMove).toHaveBeenCalledWith('red', 'turn');
});

test('Colour Rush counts everyone in before showing the first word', () => {
  render(<PartyRound data={{ ...data, gameId: 'colour_rush', partyMode: 'ink', revealing: true, message: 'Get ready!',
    serverSentAt: 17100 }} username="Alex" actions={{}} />);
  expect(screen.getByText('Get ready!')).toBeTruthy();
  expect(screen.getByText('Starts in 3s')).toBeTruthy();
  expect(screen.queryAllByRole('button')).toHaveLength(0);
});

test("Liar's Dice sends the chosen number of dice", () => {
  const startGame = vi.fn();
  render(<PartySetup data={{ gameId: 'liars_dice' }} players={players} actions={{ startGame }} />);
  expect(screen.getByLabelText('Dice each').value).toBe('5');
  fireEvent.change(screen.getByLabelText('Dice each'), { target: { value: '3' } });
  fireEvent.click(screen.getByText('Start game'));
  expect(startGame).toHaveBeenCalledWith({ buyInCents: 0, diceEach: 3 });
});
