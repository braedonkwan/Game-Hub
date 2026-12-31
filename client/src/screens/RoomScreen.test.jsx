import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RoomScreen from './RoomScreen';

const host = { username: 'Host', isConnected: true, isLeader: true, entryCents: 1000 };
const guest = { username: 'Guest', isConnected: true };
const props = { room: { mode: 'survival' }, players: [host, guest], connected: true };

test('everyone readies up once their own amount is in', () => {
  const actions = { setReady: vi.fn(), chooseMode: vi.fn() };
  const players = [{ ...host, ready: true }, { ...guest, ready: false }];
  const { rerender } = render(<RoomScreen {...props} players={players} me={players[1]} actions={actions} />);
  expect(screen.getByRole('button', { name: 'Ready' })).toBeDisabled();
  expect(screen.getByText('Waiting for Guest')).toBeTruthy();
  const paid = [players[0], { ...players[1], entryCents: 625 }];
  rerender(<RoomScreen {...props} players={paid} me={paid[1]} actions={actions} />);
  expect(screen.getByText('$16.25 at the table')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ready' }));
  expect(actions.setReady).toHaveBeenLastCalledWith(true);
  rerender(<RoomScreen {...props} players={paid} me={paid[0]} actions={actions} />);
  fireEvent.click(screen.getByRole('button', { name: /Tap to undo/ }));
  expect(actions.setReady).toHaveBeenLastCalledWith(false);
});

test('guests can confirm cents but cannot change the mode', () => {
  const actions = { setEntry: vi.fn(() => true) };
  render(<RoomScreen {...props} me={guest} actions={actions} />);
  expect(screen.getByRole('button', { name: /Earn in Mines/ })).toBeDisabled();
  const confirm = screen.getByRole('button', { name: 'Confirm amount' });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Your starting balance ($)'), { target: { value: '6.25' } });
  fireEvent.click(confirm);
  expect(actions.setEntry).toHaveBeenCalledWith(625);
});
