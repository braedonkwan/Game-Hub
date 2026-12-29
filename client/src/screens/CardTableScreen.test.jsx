import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CardTableSetup, CardTableRound } from './CardTableScreen';

test('host configures decks and the shuffle interval', () => {
  const startGame = vi.fn();
  render(<CardTableSetup data={{}} players={[{ username: 'Host', isConnected: true }, { username: 'Guest', isConnected: true }]} actions={{ startGame }} />);
  fireEvent.change(screen.getByLabelText('Number of decks'), { target: { value: '3' } });
  const input = screen.getByLabelText('Turns between shuffles');
  fireEvent.change(input, { target: { value: '0' } });
  expect(screen.getByText('Deal cards').disabled).toBe(true);
  fireEvent.change(input, { target: { value: '12' } });
  fireEvent.click(screen.getByText('Deal cards'));
  expect(startGame).toHaveBeenCalledWith({ decks: 3, shuffleEvery: 12, buyInCents: 0 });
});

test('Baccarat offers one draw and sends the current hand ID', () => {
  const baccaratMove = vi.fn(() => true);
  const data = { type: 'baccarat_round', round: 1, roundId: 'hand', current: 'Host',
    hands: [{ username: 'Host', cards: ['7♣', '8♣'], total: 5 }, { username: 'Guest', cards: ['J♣'], total: null }],
    potCents: 200, serverSentAt: 1000, deadlineAt: 21000, decks: 2, shuffleEvery: 4, sinceShuffle: 1 };
  render(<CardTableRound data={data} username="Host" canMove actions={{ baccaratMove }} />);
  expect(screen.getByText(/Aim for 9/)).toBeTruthy();
  fireEvent.click(screen.getByText('Draw'));
  expect(baccaratMove).toHaveBeenCalledWith('draw', 'hand');
  expect(screen.getByText('Stand').disabled).toBe(true);
});

test('a busted player ends their own turn and cannot hit again', () => {
  const blackjackMove = vi.fn(() => true);
  const data = { type: 'blackjack_round', round: 1, roundId: 'abc', current: 'Host',
    hands: [{ username: 'Host', cards: ['K♥', '6♠', '9♣'], total: 25, result: 'Bust' }, { username: 'Guest', cards: ['K♣'], total: null, result: '' }],
    potCents: 0, serverSentAt: 1000, deadlineAt: 21000, decks: 3, shuffleEvery: 12, sinceShuffle: 1 };
  render(<CardTableRound data={data} username="Host" canMove actions={{ blackjackMove }} />);
  expect(screen.getByText('Bust')).toBeTruthy();
  expect(screen.getByText('Hit').disabled).toBe(true);
  fireEvent.click(screen.getByText('End turn'));
  expect(blackjackMove).toHaveBeenCalledWith('stand', 'abc');
});

test('a move is sent once for the displayed turn', () => {
  const blackjackMove = vi.fn(() => true);
  const data = { round: 1, roundId: 'abc', current: 'Host',
    hands: [{ username: 'Host', cards: ['4♥', '6♠'], total: 10 }, { username: 'Guest', cards: ['K♣'], total: null }], potCents: 0,
    serverSentAt: 1000, deadlineAt: 21000, decks: 3, shuffleEvery: 12, sinceShuffle: 1 };
  render(<CardTableRound data={data} username="Host" canMove actions={{ blackjackMove }} />);
  expect(screen.getByLabelText('Face down')).toBeTruthy();
  fireEvent.click(screen.getByText('Hit'));
  fireEvent.click(screen.getByText('Stand'));
  expect(blackjackMove).toHaveBeenCalledTimes(1);
  expect(blackjackMove).toHaveBeenCalledWith('hit', 'abc');
});
