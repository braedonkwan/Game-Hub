import { vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useReconnectingSocket from './useReconnectingSocket';
import { refreshOutdatedPage } from '../utils/refreshPage';

vi.mock('../utils/refreshPage', () => ({ refreshOutdatedPage: vi.fn() }));

class MockWebSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.send = vi.fn();
    MockWebSocket.instances.push(this);
  }

  close = vi.fn(() => {
    this.readyState = 3;
    this.onclose?.();
  });
}

describe('useReconnectingSocket', () => {
  const OriginalWebSocket = global.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    global.WebSocket = MockWebSocket;
  });

  afterEach(() => {
    global.WebSocket = OriginalWebSocket;
  });

  test('connects, parses messages, and sends through the active socket', () => {
    const onMessage = vi.fn();
    const onOpen = vi.fn();
    const { result, unmount } = renderHook(() =>
      useReconnectingSocket('ws://game.test', { onMessage, onOpen })
    );
    const socket = MockWebSocket.instances[0];

    expect(socket.url).toBe('ws://game.test');
    expect(result.current.connectionStatus).toBe('connecting');

    act(() => {
      socket.readyState = 1;
      socket.onopen();
    });

    expect(result.current.isConnected).toBe(true);
    expect(result.current.connectionStatus).toBe('connected');
    expect(onOpen).toHaveBeenCalledWith(socket);

    act(() => socket.onmessage({ data: '{"type":"state","state":4}' }));
    expect(onMessage).toHaveBeenCalledWith({ type: 'state', state: 4 });
    expect(refreshOutdatedPage).not.toHaveBeenCalled();
    act(() => socket.onmessage({ data: '{"type":"unknown"}' }));
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(refreshOutdatedPage).toHaveBeenCalledTimes(1);

    expect(result.current.send('ready')).toBe(true);
    expect(socket.send).toHaveBeenCalledWith('ready');
    unmount();
  });

  test('reports disconnected sends without throwing', () => {
    const { result, unmount } = renderHook(() =>
      useReconnectingSocket('ws://game.test')
    );

    expect(result.current.send('ready')).toBe(false);
    expect(result.current.isConnected).toBe(false);
    unmount();
  });

  test('online events leave a healthy connection alone and failed sends preserve the retry status', () => {
    const { result, unmount } = renderHook(() => useReconnectingSocket('ws://game.test'));
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current.connectionStatus).toBe('connected');
    expect(MockWebSocket.instances).toHaveLength(1);

    act(() => socket.close());
    expect(result.current.connectionStatus).toBe('reconnecting');
    expect(result.current.send('ready')).toBe(false);
    expect(result.current.connectionStatus).toBe('reconnecting');
    unmount();
  });

  test('manual reconnect clears the connected flag until the replacement opens', () => {
    const { result, unmount } = renderHook(() => useReconnectingSocket('ws://game.test'));
    const socket = MockWebSocket.instances[0];
    act(() => {
      socket.readyState = 1;
      socket.onopen();
    });
    act(() => result.current.reconnect());
    expect(result.current.isConnected).toBe(false);
    expect(MockWebSocket.instances).toHaveLength(2);
    const replacement = MockWebSocket.instances[1];
    act(() => {
      replacement.readyState = 1;
      replacement.onopen();
    });
    expect(result.current.isConnected).toBe(true);
    expect(result.current.connectionStatus).toBe('connected');
    unmount();
  });
});
