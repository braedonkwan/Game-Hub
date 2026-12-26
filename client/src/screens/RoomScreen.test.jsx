import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RoomScreen from './RoomScreen';

const host = { username: 'Host', isConnected: true, isLeader: true, entryCents: 1000 };
const guest = { username: 'Guest', isConnected: true };
const props = { room: { mode: 'survival' }, players: [host, guest], connected: true };

test('only the leader starts and must wait for all amounts', () => {
  const actions = { startSession: vi.fn(), chooseMode: vi.fn() };
  const { rerender } = render(<RoomScreen {...props} me={host} actions={actions} />);
  const start = screen.getByRole('button', { name: 'Start session' });
  expect(start).toBeDisabled();
  rerender(<RoomScreen {...props} players={[host, { ...guest, entryCents: 625 }]} me={host} actions={actions} />);
  expect(screen.getByText('$16.25 at the table')).toBeTruthy();
  fireEvent.click(start);
  expect(actions.startSession).toHaveBeenCalledOnce();
});

test('guests can confirm cents but cannot change mode or start', () => {
  const actions = { setEntry: vi.fn(() => true) };
  render(<RoomScreen {...props} me={guest} actions={actions} />);
  expect(screen.queryByText('Start session')).toBeNull();
  expect(screen.getByRole('button', { name: /Earn in Mines/ })).toBeDisabled();
  const confirm = screen.getByRole('button', { name: 'Confirm amount' });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Your starting balance ($)'), { target: { value: '6.25' } });
  fireEvent.click(confirm);
  expect(actions.setEntry).toHaveBeenCalledWith(625);
});
