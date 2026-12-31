import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { GolfRound } from './GolfRound';
import { GolfSetup } from './GolfSetup';
import { describeHole, describeTotal } from './golfScore';
import HoldButton from './HoldButton';

const scene = vi.hoisted(() => ({ update: vi.fn(), setAim: vi.fn(), setOverview: vi.fn(), dispose: vi.fn() }));
const createGolfScene = vi.hoisted(() => vi.fn());
vi.mock('./golfScene', () => ({ createGolfScene }));

beforeEach(() => {
  createGolfScene.mockReset().mockReturnValue(scene);
  window.scrollTo = vi.fn();
});

const golfer = (username, extra) => ({ username, x: 0, y: 1, putts: 0, total: 0, card: [], finished: false,
  holed: false, locked: false, winner: false, payoutCents: 0, ...extra });
const data = { type: 'golf_round', roundId: 'aim-1', course: 1, hole: 1, holes: 3, pars: [2], phase: 'aim', clock: 0, potCents: 200,
  startedAt: 1000, serverSentAt: 1000, deadlineAt: 26000, players: [golfer('Alex'), golfer('Blake')] };

const show = async (props) => {
  const view = render(<GolfRound data={data} username="Alex" canMove actions={{}} {...props} />);
  await waitFor(() => expect(screen.queryByText(/Lighting up/)).toBeNull());
  return view;
};

test('aiming and power are sent once with the round they belong to', async () => {
  const golfPutt = vi.fn(() => true);
  await show({ actions: { golfPutt } });
  fireEvent.click(screen.getByLabelText('Aim right'));
  fireEvent.change(screen.getByRole('slider'), { target: { value: '72' } });
  expect(scene.setAim).toHaveBeenLastCalledWith({ angle: expect.closeTo(Math.PI / 360), power: 0.72 });
  fireEvent.click(screen.getByText('Putt'));
  fireEvent.click(screen.getByText('Putt'));
  expect(golfPutt).toHaveBeenCalledTimes(1);
  expect(golfPutt).toHaveBeenCalledWith(expect.closeTo(Math.PI / 360), 0.72, 'aim-1');
});

test('both ways to the cup are named until the first putt, then only on the map', async () => {
  const { rerender } = await show();
  expect(screen.getByText('Safe way: par 2')).toBeTruthy();
  expect(screen.getByText('Shortcut: bank it under the gate')).toBeTruthy();
  const next = { ...data, roundId: 'aim-2', players: [golfer('Alex', { putts: 1 }), golfer('Blake')] };
  rerender(<GolfRound data={next} username="Alex" canMove actions={{}} />);
  expect(screen.queryByText(/Shortcut/)).toBeNull();
  fireEvent.click(screen.getByText('Map'));
  expect(screen.getByText(/Shortcut/)).toBeTruthy();
});

test('dragging right and the arrow keys both aim', async () => {
  await show();
  const stage = screen.getByRole('group');
  // jsdom has no PointerEvent, so give a plain event the coordinate the handler reads.
  const pointer = (type, clientX) => fireEvent(stage, Object.assign(new Event(type, { bubbles: true }), { clientX }));
  pointer('pointerdown', 100);
  pointer('pointermove', 140);
  pointer('pointerup', 140);
  const dragged = scene.setAim.mock.lastCall[0].angle;
  expect(dragged).toBeGreaterThan(0.1);
  pointer('pointermove', 300);
  expect(scene.setAim.mock.lastCall[0].angle).toBe(dragged);
  fireEvent.keyDown(stage, { key: 'ArrowLeft' });
  expect(scene.setAim.mock.lastCall[0].angle).toBeLessThan(dragged);
});

test('the next putt faces the cup and keeps the last power', async () => {
  const { rerender } = await show();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '30' } });
  // Bank Shot's cup is at 7.4, 8.5.
  const next = { ...data, roundId: 'aim-2', players: [golfer('Alex', { putts: 1, x: 0, y: 8.5 }), golfer('Blake')] };
  rerender(<GolfRound data={next} username="Alex" canMove actions={{}} />);
  expect(scene.setAim).toHaveBeenLastCalledWith({ angle: expect.closeTo(Math.PI / 2), power: 0.3 });
  expect(screen.getByText(/Putt 2\/6/)).toBeTruthy();
});

test('controls wait while the balls roll and spectators have none', async () => {
  const rolling = { ...data, phase: 'roll', roundId: 'roll-1', seconds: 2 };
  const { unmount } = await show({ data: rolling, canMove: false });
  expect(screen.getByText('Putt').disabled).toBe(true);
  expect(scene.setAim).toHaveBeenLastCalledWith(null);
  expect(screen.getByText('Balls away!')).toBeTruthy();
  unmount();
  expect(scene.dispose).toHaveBeenCalled();
  await show({ username: 'Watcher', canMove: false });
  expect(screen.queryByText('Putt')).toBeNull();
  expect(screen.getByText('Spectating')).toBeTruthy();
});

test('the final card ranks fewest strokes first and ends with the vote', async () => {
  const players = [golfer('Alex', { finished: true, card: [4, 3], total: 7 }),
    golfer('Blake', { finished: true, holed: true, card: [1, 2], total: 3, winner: true, payoutCents: 200 })];
  const over = { ...data, hole: 2, pars: [2, 3], phase: 'result', players };
  await show({ data: over, canMove: false, done: true, nextVote: <p>What next?</p> });
  expect(screen.getByText('Blake wins!')).toBeTruthy();
  expect([...document.querySelectorAll('.golf-scores > li')].map(row => row.textContent)).toEqual([
    'BlakePaid $2.00−2312', 'Alex (you)+2743']);
  expect(screen.getByLabelText('Hole 1: 1, Hole in one!').className).toBe('under');
  expect(screen.getByLabelText('Hole 2: 3, Par').className).toBe('');
  expect(screen.getByText('What next?')).toBeTruthy();
});

test('a browser without 3D says so and can still putt', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  createGolfScene.mockImplementation(() => { throw new Error('no WebGL'); });
  await show();
  expect(screen.getByRole('alert').textContent).toMatch(/could not start 3D/);
  expect(screen.getByText('Putt').disabled).toBe(false);
});

test('setup sends the number of holes', () => {
  const startGame = vi.fn();
  const players = ['Alex', 'Blake'].map(username => ({ username, isConnected: true, balanceCents: 500 }));
  render(<GolfSetup data={{}} players={players} actions={{ startGame }} />);
  fireEvent.change(screen.getByLabelText('Holes'), { target: { value: '9' } });
  fireEvent.click(screen.getByText('Start game'));
  expect(startGame).toHaveBeenCalledWith({ buyInCents: 0, maxRounds: 9 });
});

test.each([[1, 3, 'Hole in one!'], [2, 4, 'Eagle!'], [2, 3, 'Birdie!'], [3, 3, 'Par'], [4, 3, 'Bogey'], [6, 3, '+3'], [7, 4, 'Missed']])(
  '%i strokes on a par %i is %s', (strokes, par, name) => { expect(describeHole(strokes, par)).toBe(name); });

test('Enter putts from the course but not from the map button', async () => {
  const golfPutt = vi.fn(() => true);
  await show({ actions: { golfPutt } });
  fireEvent.keyDown(screen.getByText('Map'), { key: 'Enter' });
  expect(golfPutt).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('group'), { key: 'Enter' });
  expect(golfPutt).toHaveBeenCalledOnce();
});

test('a finished hole is called out over the course', async () => {
  const players = [golfer('Alex', { finished: true, holed: true, card: [1], total: 1 }), golfer('Blake')];
  await show({ data: { ...data, players }, canMove: false });
  expect(document.querySelector('.golf-callout').textContent).toBe('Hole in one!');
});

test('bounces are found along a path, but not a ball rolling to a stop', async () => {
  const { findKnocks } = await vi.importActual('./golfScene');
  const roll = Array.from({ length: 30 }, (_, i) => [0, i * 0.1 - i * i * 0.0014, 0]).flat();
  expect(findKnocks(roll)).toEqual([]);
  const bounce = Array.from({ length: 20 }, (_, i) => [0, i < 10 ? i * 0.1 : 2 - i * 0.1, 0]).flat();
  expect(findKnocks(bounce)).toEqual([10 / 30]);
});

test('ball positions blend between path points', async () => {
  const { samplePath } = await vi.importActual('./golfScene');
  const path = [0, 0, 0, 1, 2, 0, 1, 4, 0];
  expect(samplePath(path, 0.5 / 30)).toMatchObject({ x: 0.5, y: 1, ended: false });
  expect(samplePath(path, -1)).toMatchObject({ x: 0, y: 0 });
  expect(samplePath(path, 9)).toMatchObject({ x: 1, y: 4, ended: true });
});

test('standings show strokes against par as soon as a hole is finished', async () => {
  const players = [golfer('Alex', { putts: 1 }), golfer('Blake', { card: [3], total: 3, finished: true, holed: true })];
  await show({ data: { ...data, players } });
  expect(screen.getByText('Aiming putt 2')).toBeTruthy();
  expect(screen.getByLabelText('+1 against par').textContent).toBe('+1');
  expect(document.querySelector('.golf-card')).toBeNull();
});

test.each([[[], 0, null], [[2], 2, 'E'], [[2, 5], 7, '+2'], [[1, 2], 3, '−2']])('a card of %j is %s against par', (card, total, name) => {
  expect(describeTotal({ card, total }, [2, 3, 4])).toBe(name);
});

test('holding an aim button repeats until it is let go or switched off', () => {
  vi.useFakeTimers();
  const onPress = vi.fn();
  const { rerender } = render(<HoldButton onPress={onPress}>Aim</HoldButton>);
  const button = screen.getByText('Aim');
  fireEvent.pointerDown(button);
  expect(onPress).toHaveBeenCalledTimes(1);
  // The click that follows a tap must not count twice.
  fireEvent.click(button, { detail: 1 });
  expect(onPress).toHaveBeenCalledTimes(1);
  act(() => { vi.advanceTimersByTime(500); });
  const held = onPress.mock.calls.length;
  expect(held).toBeGreaterThan(3);
  fireEvent.pointerUp(button);
  act(() => { vi.advanceTimersByTime(500); });
  expect(onPress).toHaveBeenCalledTimes(held);
  fireEvent.pointerDown(button);
  rerender(<HoldButton onPress={onPress} disabled>Aim</HoldButton>);
  act(() => { vi.advanceTimersByTime(500); });
  expect(onPress).toHaveBeenCalledTimes(held + 1);
  vi.useRealTimers();
});

test('a wormhole is a clean jump, not a bounce or a streak', async () => {
  const { findKnocks, samplePath } = await vi.importActual('./golfScene');
  const path = Array.from({ length: 20 }, (_, i) => (i < 10 ? [0, i * 0.1, 0] : [6 + (i - 10) * 0.1, 9, 0])).flat();
  expect(findKnocks(path)).toEqual([]);
  expect(samplePath(path, 9.5 / 30)).toMatchObject({ x: 0, y: expect.closeTo(0.9) });
  expect(samplePath(path, 10 / 30)).toMatchObject({ x: 6, y: 9 });
});
