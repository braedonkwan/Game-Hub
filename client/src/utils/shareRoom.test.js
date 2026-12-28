import { vi } from 'vitest';
import { copyRoomUrl, findInviteUrl, getRoomUrl, isLocalOnlyUrl } from './shareRoom';

describe('share room helpers', () => {
  test('reads the current room url from a location-like object', () => {
    expect(getRoomUrl({ href: 'http://localhost/game/' })).toBe(
      'http://localhost/game/'
    );
    expect(getRoomUrl(null)).toBe('');
  });

  test('recognizes links that only open on the host computer', () => {
    expect(isLocalOnlyUrl('http://localhost:8888/game')).toBe(true);
    expect(isLocalOnlyUrl('http://127.0.0.1:8888/game')).toBe(true);
    expect(isLocalOnlyUrl('http://192.168.1.20:8888/game')).toBe(false);
    expect(isLocalOnlyUrl('')).toBe(false);
  });

  test('swaps localhost for the LAN address and keeps the port and path', async () => {
    const fetchFn = vi.fn(async () => ({ json: async () => ({ host: '192.168.1.20' }) }));
    await expect(findInviteUrl('http://localhost:8888/game', fetchFn)).resolves.toBe('http://192.168.1.20:8888/game');
    expect(fetchFn).toHaveBeenCalledWith('http://localhost:8888/game/invite');
  });

  test('leaves a shareable link alone and falls back when the lookup fails', async () => {
    const fetchFn = vi.fn(() => Promise.reject(new Error('offline')));
    await expect(findInviteUrl('http://192.168.1.20:8888/game', fetchFn)).resolves.toBe('http://192.168.1.20:8888/game');
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(findInviteUrl('http://localhost:8888/game', fetchFn)).resolves.toBe('http://localhost:8888/game');
    const noLan = async () => ({ json: async () => ({ host: null }) });
    await expect(findInviteUrl('http://localhost:8888/game', noLan)).resolves.toBe('http://localhost:8888/game');
  });

  test('copies the room url when clipboard access is available', async () => {
    const clipboard = { writeText: vi.fn(() => Promise.resolve()) };

    await expect(copyRoomUrl('http://localhost/game/', clipboard)).resolves.toBe(
      true
    );
    expect(clipboard.writeText).toHaveBeenCalledWith('http://localhost/game/');
  });

  test('reports copy failure defensively', async () => {
    await expect(copyRoomUrl('', { writeText: vi.fn() })).resolves.toBe(false);
    await expect(copyRoomUrl('http://localhost/game/', null)).resolves.toBe(false);
    await expect(
      copyRoomUrl('http://localhost/game/', {
        writeText: vi.fn(() => Promise.reject(new Error('blocked'))),
      })
    ).resolves.toBe(false);
  });
});
