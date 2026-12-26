import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GameSelectScreen from './GameSelectScreen';

const games = [
  {
    id: 'spotify',
    name: 'Spotify Guess the Song',
    description: 'Guess tracks.',
    tag: 'Music',
    available: false,
    unavailableReason: 'Spotify is unavailable.',
  },
  {
    id: 'trivia',
    name: 'Trivia Challenge',
    description: 'Answer questions.',
    tag: 'Trivia',
    available: true,
  },
];

describe('GameSelectScreen', () => {
  test('unlocks available games when the server returns a rejected selection', () => {
    const onSelect = vi.fn(() => true);
    const initial = games.map((game) => ({ ...game, available: true }));
    const { rerender } = render(<GameSelectScreen games={initial} onSelect={onSelect} players={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Spotify Guess the Song/ }));
    expect(screen.getByRole('button', { name: /Trivia Challenge/ }).disabled).toBe(true);
    rerender(<GameSelectScreen games={games} onSelect={onSelect} players={[]} />);
    expect(screen.getByRole('button', { name: /Trivia Challenge/ }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Trivia Challenge/ }));
    expect(onSelect).toHaveBeenLastCalledWith('trivia');
  });
  test('renders labeled game options and ignores unavailable shortcuts', () => {
    const onSelect = vi.fn(() => true);

    render(<GameSelectScreen games={games} onSelect={onSelect} players={[]} />);

    expect(screen.getByText('Press A-D or 1-4 to pick a game.')).toBeTruthy();
    expect(screen.getByText('1 game ready, 1 unavailable')).toBeTruthy();
    expect(screen.getByText('A - Music')).toBeTruthy();
    expect(screen.getByText('B - Trivia')).toBeTruthy();
    expect(screen.getByText('Spotify is unavailable.')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'A' });
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'B' });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('trivia');

    fireEvent.keyDown(window, { key: 'B' });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test('keeps games selectable when sending fails', () => {
    const onSelect = vi.fn(() => false);

    render(<GameSelectScreen games={games} onSelect={onSelect} players={[]} />);

    fireEvent.click(screen.getByRole('button', { name: /Trivia Challenge/ }));
    fireEvent.click(screen.getByRole('button', { name: /Trivia Challenge/ }));

    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  test('renders empty game state without shortcut hint', () => {
    render(<GameSelectScreen games={[]} onSelect={vi.fn()} players={[]} />);

    expect(screen.getByText('No games available yet.')).toBeTruthy();
    expect(screen.queryByText(/games ready/)).toBeNull();
    expect(screen.queryByText('Press A-D or 1-4 to pick a game.')).toBeNull();
  });
});

test('a guest can switch or withdraw a vote and offline votes are excluded', () => {
  const onSelect = vi.fn();
  const players = [
    { id: 1, username: 'Ada', isConnected: true, vote: 'trivia' },
    { id: 2, username: 'Cam', isConnected: false, vote: 'trivia' },
  ];
  render(<GameSelectScreen voting currentUsername="Ada" onSelect={onSelect} players={players}
    games={games.map(game => ({ ...game, available: true }))} />);
  expect(screen.getByText('1 vote · Yours')).toBeTruthy();
  const selected = screen.getByRole('button', { name: /Trivia Challenge/ });
  expect(selected).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(selected);
  expect(onSelect).toHaveBeenLastCalledWith(undefined);
  fireEvent.click(screen.getByRole('button', { name: /Guess the Song/ }));
  expect(onSelect).toHaveBeenLastCalledWith('spotify');
});
