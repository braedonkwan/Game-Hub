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
  test('renders labeled game options and ignores unavailable shortcuts', () => {
    const onSelect = vi.fn(() => true);

    render(<GameSelectScreen games={games} onSelect={onSelect} players={[]} />);

    expect(screen.getByText('Press A-D or 1-4 to vote.')).toBeTruthy();
    expect(screen.getByText('1 game ready, 1 unavailable')).toBeTruthy();
    expect(screen.getByText('A - Music')).toBeTruthy();
    expect(screen.getByText('B - Trivia')).toBeTruthy();
    expect(screen.getByText('Spotify is unavailable.')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'A' });
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'B' });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('trivia');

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
    expect(screen.queryByText('Press A-D or 1-4 to vote.')).toBeNull();
  });
});

test('a player can switch or withdraw a vote and offline votes are excluded', () => {
  const onSelect = vi.fn();
  const players = [
    { id: 1, username: 'Ada', isConnected: true, vote: 'trivia' },
    { id: 2, username: 'Cam', isConnected: false, vote: 'trivia' },
  ];
  render(<GameSelectScreen currentUsername="Ada" onSelect={onSelect} players={players}
    games={games.map(game => ({ ...game, available: true }))} />);
  expect(screen.getByText('1 vote · Yours')).toBeTruthy();
  const selected = screen.getByRole('button', { name: /Trivia Challenge/ });
  expect(selected).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(selected);
  expect(onSelect).toHaveBeenLastCalledWith(undefined);
  fireEvent.click(screen.getByRole('button', { name: /Guess the Song/ }));
  expect(onSelect).toHaveBeenLastCalledWith('spotify');
});

test('a player who is out of money watches the vote', () => {
  const onSelect = vi.fn();
  render(<GameSelectScreen currentUsername="Ada" onSelect={onSelect} games={[games[1]]}
    players={[{ id: 1, username: 'Ada', isConnected: true, ready: null }, { id: 2, username: 'Bea', isConnected: true, ready: false }]} />);
  expect(screen.getByRole('heading', { name: 'The table is voting' })).toBeTruthy();
  fireEvent.keyDown(window, { key: 'A' });
  expect(screen.getByRole('button', { name: /Trivia Challenge/ })).toBeDisabled();
  expect(onSelect).not.toHaveBeenCalled();
});
