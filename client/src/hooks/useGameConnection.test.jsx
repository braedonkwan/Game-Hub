import { vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import useGameConnection from './useGameConnection';
import GameScreenRouter from '../components/GameScreenRouter';
import { GAME_STATES } from '../utils/gameState';
import { getScreenData } from '../utils/screenData';

class MockWebSocket {
  static instances = [];
  constructor() { this.readyState = 0; this.send = vi.fn(); MockWebSocket.instances.push(this); }
  close() { this.readyState = 3; }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
}
function ConnectedGame() {
  const connection = useGameConnection('ws://game.test');
  return <GameScreenRouter {...connection} screenData={getScreenData(connection.gameData)} />;
}

test('protocol rejections are explained on every attempt, even with the same error and catalog', () => {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket);
  localStorage.clear();
  try {
    const { unmount } = render(<ConnectedGame />);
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
      expect(screen.queryByRole('alert')).toBeNull();
      act(() => socket.receive({ type: 'protocol_error', message: 'Please select another game.' }));
      expect(screen.getByRole('button', { name: /Trivia Challenge/ })).toBeEnabled();
      expect(screen.getByRole('alert')).toHaveTextContent('Please select another game.');
    }
    fireEvent.click(screen.getByRole('button', { name: /Trivia Challenge/ }));
    expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ gameId: 'trivia', type: 'vote_game' }));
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
    const scoreboard = result.current.gameData;
    act(() => socket.receive({ type: 'protocol_error', message: 'That round has ended.' }));
    expect(result.current.gameData).toBe(scoreboard);
    expect(result.current.actionRejection.message).toBe('That round has ended.');
    act(() => socket.receive({ type: 'state', state: GAME_STATES.PLAY_AGAIN }));
    expect(result.current.gameState).toBe(GAME_STATES.PLAY_AGAIN);
    expect(result.current.actionRejection).toBeNull();
    act(() => socket.receive({ type: 'scoreboard', state: 999, scores: {} }));
    expect(result.current.gameState).toBe(GAME_STATES.PLAY_AGAIN);
    act(() => socket.receive({ type: 'state', state: GAME_STATES.SET_USERNAME }));
    expect(result.current.gameState).toBe(GAME_STATES.SET_USERNAME);
    expect(result.current.gameData).toBeNull();
    unmount();
  } finally { vi.unstubAllGlobals(); }
});

test('a rejected lobby action is explained and the message clears on the next attempt', () => {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket);
  localStorage.clear();
  try {
    const { result, unmount } = renderHook(() => useGameConnection('ws://game.test'));
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
      socket.receive({ type: 'state', state: GAME_STATES.LOBBY });
    });
    const message = 'Could not save opening balances. Check storage on the host and retry.';
    for (let attempt = 0; attempt < 2; attempt++) {
      act(() => socket.receive({ type: 'protocol_error', message }));
      expect(result.current.gameState).toBe(GAME_STATES.LOBBY);
      expect(result.current.actionRejection.message).toBe(message);
      expect(result.current.gameData).toBeNull();
      act(() => { result.current.actions.setReady(true); });
      expect(result.current.actionRejection).toBeNull();
    }
    unmount();
  } finally { vi.unstubAllGlobals(); }
});

test('a rejected vote is explained and the choice stays open', () => {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket);
  sessionStorage.clear();
  try {
    const { unmount } = render(<ConnectedGame />);
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
      socket.receive({ type: 'session', username: 'Ada', resumeToken: 'token' });
      socket.receive({ type: 'state', state: GAME_STATES.PLAY_AGAIN });
      socket.receive({ type: 'player_list', players: [{ id: 1, username: 'Ada', isLeader: false, isConnected: true,
        state: GAME_STATES.PLAY_AGAIN, status: 'Voting', ready: false }], room: { mode: 'earn', running: true } });
    });
    const replay = screen.getByRole('button', { name: 'Play again' });
    fireEvent.click(replay);
    expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ choice: 'again', type: 'vote_next' }));
    act(() => socket.receive({ type: 'protocol_error', message: 'Please try again.' }));
    expect(replay).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Please try again.');
    fireEvent.click(replay);
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
  } finally { vi.unstubAllGlobals(); }
});
