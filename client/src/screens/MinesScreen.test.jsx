import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MinesRound } from './MinesScreen';

const data = {
  roundId: 'first', round: 1, size: 4, safe: [0], hit: null, lastPlayer: 'Alex',
  current: 'Sam', players: ['Sam', 'Alex'], out: [], deadlineAt: 21000, serverSentAt: 1000,
  balances: [{ username: 'Sam', balanceCents: 10000 }, { username: 'Alex', balanceCents: 10500 }],
  lastLossCents: 0,
};

test('only unopened squares are playable and only one pick is sent per turn', () => {
  const onPick = vi.fn(() => true);
  render(<MinesRound data={data} username="Sam" canPick onPick={onPick} />);
  expect(screen.getByText('1 in 15')).toBeTruthy();
  expect(screen.getByText(/Sam.*Picking/)).toBeTruthy();
  expect(screen.getByText(/Alex.*Up next/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Square 1, safe' }));
  const square = screen.getByRole('button', { name: 'Square 2' });
  fireEvent.click(square);
  fireEvent.click(screen.getByRole('button', { name: 'Square 3' }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith(1, 'first');
});

test('passing locks the board and a used pass shows no safe-pick reward', () => {
  const onPass = vi.fn(() => true);
  const onPick = vi.fn();
  const props = { username: 'Sam', canPick: true, onPass, onPick };
  const { rerender } = render(<MinesRound {...props} data={data} />);
  const pass = screen.getByRole('button', { name: 'Pass (1)' });
  fireEvent.click(pass);
  fireEvent.click(pass);
  fireEvent.click(screen.getByRole('button', { name: 'Square 2' }));
  expect(onPass).toHaveBeenCalledExactlyOnceWith('first');
  expect(onPick).not.toHaveBeenCalled();
  rerender(<MinesRound {...props} data={{ ...data, roundId: 'next', passed: true,
    balances: data.balances.map(p => ({ ...p, passUsed: true })) }} />);
  expect(screen.getByText('Alex passed.')).toBeTruthy();
  expect(document.querySelector('.mine-change')).toBeNull();
  expect(screen.getByRole('button', { name: 'Pass used' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Square 2' }).disabled).toBe(false);
});

test('spectators see the mine and winner with the board locked', () => {
  const props = { username: 'Viewer', canPick: false, onPick: vi.fn() };
  const { rerender } = render(<MinesRound {...props} data={data} />);
  expect(screen.getAllByRole('button').every(button => button.disabled)).toBe(true);
  rerender(<MinesRound {...props} data={{ ...data, hit: 1, current: null, winner: 'Alex',
    players: ['Alex'], lastPlayer: 'Sam', out: ['Sam'] }} />);
  expect(screen.getByRole('heading', { name: 'Alex wins!' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Square 2, mine' }).disabled).toBe(true);
});

test('the room leader can replay directly from the result', () => {
  const replayActions = { onPlayAgain: vi.fn(() => true), onSetupGame: vi.fn(), onNewGame: vi.fn() };
  render(<MinesRound username="Sam" canPick={false} replayActions={replayActions}
    data={{ ...data, hit: 1, current: null, winner: 'Alex', players: ['Alex'], out: ['Sam'] }} />);
  expect(screen.getByRole('button', { name: 'Setup Game' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'New Game' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Play Again' }));
  expect(replayActions.onPlayAgain).toHaveBeenCalledOnce();
});
