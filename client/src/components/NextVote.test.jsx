import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import NextVote from './NextVote';

const ada = { id: 1, username: 'Ada', isConnected: true, ready: true, nextVote: 'again' };
const bea = { id: 2, username: 'Bea', isConnected: true, ready: false };
const out = { id: 3, username: 'Cam', isConnected: true, ready: null };

test('shows the votes so far, who is missing, and lets a player change their mind', () => {
  const onVote = vi.fn();
  render(<NextVote players={[ada, bea, out]} me={ada} onVote={onVote} />);
  expect(screen.getByRole('button', { name: /Play again/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('1 vote')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('1 of 2 votedWaiting for Bea');
  fireEvent.click(screen.getByRole('button', { name: 'Pick another game' }));
  expect(onVote).toHaveBeenCalledWith('games');
});

test('players without a vote watch, and a chosen replay cannot be changed while it loads', () => {
  const { rerender } = render(<NextVote players={[ada, bea, out]} me={out} onVote={vi.fn()} />);
  expect(screen.getAllByRole('button').every(button => button.disabled)).toBe(true);
  expect(screen.getByText(/players are voting/)).toBeTruthy();
  rerender(<NextVote players={[ada]} me={ada} onVote={vi.fn()} starting />);
  expect(screen.getByText('Starting…')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Play again/ })).toBeDisabled();
});
