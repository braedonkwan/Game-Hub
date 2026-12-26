import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ScoreboardScreen from './ScoreboardScreen';

const scoreboard = {
  1: {
    username: 'Ada',
    score: 1200,
    delta: 150,
    streak: 2,
    roundOutcome: { answered: true, correct: true, answerTimeMs: 800 },
  },
};

describe('ScoreboardScreen', () => {
  test('shows the remaining players across reconnects and reports Spotify loading', () => {
    const players = [
      { id: 1, username: 'Ada', isConnected: true, scoreboardReady: true },
      { id: 2, username: 'Bo', isConnected: true, scoreboardReady: false },
      { id: 3, username: 'Cal', isConnected: false, scoreboardReady: false },
      { id: 4, username: 'Dee', isConnected: true, scoreboardReady: null },
    ];
    const props = { gameId: 'spotify', round: 1, total: 2, scoreboard, players };
    const { rerender } = render(<ScoreboardScreen {...props} currentUsername="Ada" />);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 ready');
    expect(screen.getByText('Waiting for Bo')).toBeVisible();
    rerender(<ScoreboardScreen {...props} currentUsername="Dee" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Waiting for Bo')).toBeVisible();
    rerender(<ScoreboardScreen {...props} currentUsername="Ada"
      players={[players[0], { ...players[1], scoreboardReady: true }]} />);
    expect(screen.getByRole('status')).toHaveTextContent('Starting the next song');
  });

  test('renders progress and locks ready after a successful send', () => {
    const onReady = vi.fn(() => true);

    render(
      <ScoreboardScreen
        scoreboard={scoreboard}
        round={2}
        total={5}
        roundResult={{ answer: 'Song A' }}
        currentUsername="Ada"
        onReady={onReady}
      />
    );

    expect(
      screen.getByText('Round 2 of 5 · 1 of 1 correct')
    ).toBeTruthy();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ready' }));

    expect(onReady).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Ready' }).disabled).toBe(true);
  });

  test('reopens Ready when Spotify sends the scoreboard back with an error', () => {
    const onReady = vi.fn(() => true);
    const { rerender } = render(<ScoreboardScreen scoreboard={scoreboard} onReady={onReady} />);
    const ready = screen.getByRole('button', { name: 'Ready' });
    fireEvent.click(ready);
    expect(ready).toBeDisabled();

    const error = 'Spotify did not confirm the expected song in time.';
    rerender(<ScoreboardScreen scoreboard={{ ...scoreboard }} error={error} onReady={onReady} />);

    expect(screen.getByRole('alert')).toHaveTextContent(error);
    expect(ready).toBeEnabled();
    fireEvent.click(ready);
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  test('keeps ready enabled when send fails', () => {
    const onReady = vi.fn(() => false);

    render(
      <ScoreboardScreen
        scoreboard={null}
        round={null}
        total={null}
        roundResult={null}
        onReady={onReady}
      />
    );

    expect(screen.getByText('No scores yet.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ready' }));

    expect(onReady).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Ready' }).disabled).toBe(false);
  });
});
