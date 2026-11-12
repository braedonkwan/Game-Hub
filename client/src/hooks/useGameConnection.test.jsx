import { vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import useGameConnection from './useGameConnection';
import GameSelectScreen from '../screens/GameSelectScreen';
import { GAME_STATES } from '../utils/gameState';

class MockWebSocket {
  static instances = [];
  constructor() { this.readyState = 0; this.send = vi.fn(); MockWebSocket.instances.push(this); }
  close() { this.readyState = 3; }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
}
function Lobby() {
  const connection = useGameConnection('ws://game.test');
  return connection.gameData?.games
    ? <GameSelectScreen games={connection.gameData.games} onSelect={connection.actions.selectGame} players={[]} />
    : null;
}

test('protocol rejections unlock the lobby on every attempt, even with the same error and catalog', () => {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket);
  localStorage.clear();
  try {
    const { unmount } = render(<Lobby />);
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
      socket.receive({ type: 'game_list', games: [
        { id: 'spotify', name: 'Spotify Guess the Song', available: true },
        { id: 'trivia', name: 'Trivia Challenge', available: true },
      ] });
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      fireEvent.click(screen.getByRole('button', { name: /Spotify Guess the Song/ }));
      expect(screen.getByRole('button', { name: /Trivia Challenge/ })).toBeDisabled();
      act(() => socket.receive({ type: 'protocol_error', message: 'Please select another game.' }));
      expect(screen.getByRole('button', { name: /Trivia Challenge/ })).toBeEnabled();
    }
    fireEvent.click(screen.getByRole('button', { name: /Trivia Challenge/ }));
    expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ gameId: 'trivia', type: 'select_game' }));
    unmount();
  } finally { vi.unstubAllGlobals(); }
});

test('atomic scoreboard events preserve game-over state and JSON state events update the screen', () => {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket);
  sessionStorage.clear();
  try {
    const { result, unmount } = renderHook(() => useGameConnection('ws://game.test'));
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
      socket.receive({ type: 'scoreboard', state: GAME_STATES.GAME_OVER, gameId: 'trivia',
        roundId: 'round', round: 1, total: 1, scores: {}, roundResult: { answer: 'Yes' } });
    });
    expect(result.current.gameState).toBe(GAME_STATES.GAME_OVER);
    expect(result.current.gameData.roundResult.answer).toBe('Yes');
    act(() => socket.receive({ type: 'state', state: GAME_STATES.PLAY_AGAIN }));
    expect(result.current.gameState).toBe(GAME_STATES.PLAY_AGAIN);
    act(() => socket.receive({ type: 'scoreboard', state: 999, scores: {} }));
    expect(result.current.gameState).toBe(GAME_STATES.PLAY_AGAIN);
    act(() => socket.receive({ type: 'state', state: GAME_STATES.SET_USERNAME }));
    expect(result.current.gameState).toBe(GAME_STATES.SET_USERNAME);
    expect(result.current.gameData).toBeNull();
    unmount();
  } finally { vi.unstubAllGlobals(); }
});
