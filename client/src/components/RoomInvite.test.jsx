import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RoomInvite from './RoomInvite';

afterEach(() => vi.unstubAllGlobals());
const answer = (host) => vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ host }) })));

test('the host shares a LAN link and matching QR code instead of localhost', async () => {
  answer('192.168.1.20');
  const prompt = vi.fn();
  vi.stubGlobal('prompt', prompt);
  render(<RoomInvite roomUrl="http://localhost:8888/game" />);
  expect(await screen.findByText('http://192.168.1.20:8888/game')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'QR code to join this room' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
  await vi.waitFor(() => expect(prompt).toHaveBeenCalledWith(expect.any(String), 'http://192.168.1.20:8888/game'));
});

test('a link that only works on the host is labelled and has no QR code', async () => {
  answer(null);
  render(<RoomInvite roomUrl="http://localhost:8888/game" />);
  expect(await screen.findByText(/only opens on this computer/)).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
