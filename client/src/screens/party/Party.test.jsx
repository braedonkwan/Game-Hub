import { vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PartyRound } from './PartyRound';
import { PartySetup } from './PartySetup';

const scene = vi.hoisted(() => ({ update: vi.fn(), dispose: vi.fn() }));
const createCrashScene = vi.hoisted(() => vi.fn());
vi.mock('./crashScene', () => ({ createCrashScene }));

beforeEach(() => { createCrashScene.mockReset().mockReturnValue(scene); });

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

const flight = { ...data, gameId: 'crash' };
const stage = () => document.querySelector('.crash-stage');

test('Crash passes each snapshot to the scene and closes it on the way out', async () => {
  const view = render(<PartyRound data={flight} canMove username="Alex" actions={{}} />);
  await waitFor(() => expect(scene.update).toHaveBeenLastCalledWith(flight, expect.any(Number)));
  const done = { ...flight, roundId: 'done', crashMs: 7342, message: 'Crashed at 7.342s.' };
  view.rerender(<PartyRound data={done} done username="Alex" actions={{}} />);
  expect(scene.update).toHaveBeenLastCalledWith(done, expect.any(Number));
  expect(createCrashScene).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(scene.dispose).toHaveBeenCalled();
});

test('Crash stays playable without 3D graphics', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  createCrashScene.mockImplementation(() => { throw new Error('No WebGL'); });
  const partyMove = vi.fn();
  render(<PartyRound data={flight} canMove username="Alex" actions={{ partyMove }} />);
  await waitFor(() => expect(stage().dataset.status).toBe('failed'));
  expect(document.querySelector('.crash-path')).toBeTruthy();
  fireEvent.click(screen.getByText('Cash out'));
  expect(partyMove).toHaveBeenCalledWith('cash_out', 'turn');
});

test('Crash counts down before anyone can cash out', async () => {
  render(<PartyRound data={{ ...flight, startedAt: 2500 }} canMove username="Alex" actions={{}} />);
  await act(async () => {});
  expect(document.querySelector('.crash-count').textContent).toBe('Launch in 3');
  expect(screen.getByText('Cash out').disabled).toBe(true);
});

test('Crash tells a disconnected player apart from a spectator', async () => {
  const view = render(<PartyRound data={flight} username="Alex" actions={{}} />);
  await act(async () => {});
  expect(screen.getByText('Reconnecting…')).toBeTruthy();
  view.rerender(<PartyRound data={flight} username="Casey" actions={{}} />);
  await act(async () => {});
  expect(screen.getByText('Spectating')).toBeTruthy();
});

test('Crash freezes the odds at the crash and names the winner', async () => {
  const seats = [{ ...players[0], score: 62, winner: true }, { ...players[1], score: 0 }];
  render(<PartyRound data={{ ...flight, players: seats, crashMs: 8500, message: 'Crashed at 8.500s.' }} done username="Alex" actions={{}} />);
  await act(async () => {});
  expect(screen.getByText('50.0%')).toBeTruthy();
  expect(screen.getByText('Alex wins!')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Crashed at 8.500s.');
  expect(screen.queryByText('Cash out')).toBeNull();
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

test.each([['ink', /Ink colour/], ['word', /Written word/]])('Rule Flip cues the %s rule', (rule, cue) => {
  render(<PartyRound data={{ ...data, gameId: 'colour_rush', partyMode: 'flip', rule, word: 'blue', ink: 'red' }}
    canMove username="Alex" actions={{}} />);
  expect(screen.getByText(cue)).toBeTruthy();
});

test('Colour Rush starts in Rule Flip unless the leader picks another mode', () => {
  const startGame = vi.fn();
  render(<PartySetup data={{ gameId: 'colour_rush' }} players={players} actions={{ startGame }} />);
  expect(screen.getByLabelText('Mode').selectedOptions[0].textContent).toBe('Rule Flip');
  fireEvent.click(screen.getByText('Start game'));
  expect(startGame).toHaveBeenCalledWith({ buyInCents: 0, maxRounds: 5, partyMode: 'flip' });
});

test('Colour Rush shows the ink and sends the clicked colour', () => {
  const partyMove = vi.fn();
  render(<PartyRound data={{ ...data, gameId: 'colour_rush', partyMode: 'ink', rule: 'ink', word: 'blue', ink: 'red' }}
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
