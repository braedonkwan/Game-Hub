import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { MAZES } from '../../../../shared/chompMazes.mjs';
import { packPellets } from '../../../../shared/chomp.mjs';
import { publishFrame } from '../../utils/liveFrames';
import { ChompRound } from './ChompRound';
import { ChompSetup } from './ChompSetup';
import { createMotion, pickCue } from './chompMotion';
import { readHeading } from './useSteering';

const painter = vi.hoisted(() => ({ draw: vi.fn(), pop: vi.fn() }));
const createPainter = vi.hoisted(() => vi.fn());
vi.mock('./chompPainter', async (original) => ({ ...(await original()), createPainter }));

const maze = MAZES[0];
const chomper = (x, y, extra) => ({ x, y, dir: -1, want: -1, out: 0, score: 0, power: 0, safe: 0, away: false, ...extra });
const view = (players, extra) => ({ players, ghosts: [], pellets: packPellets(maze.pellets.map(() => true)), fruit: false, frenzy: false, ...extra });
const row = (username, extra) => ({ username, score: 0, gained: 0, tally: { ghosts: 0, steals: 0, caught: 0 }, winner: false, payoutCents: 0, ...extra });
const data = (extra) => ({ type: 'chomp_round', roundId: 'maze-1', maze: 0, round: 1, rounds: 3, phase: 'play', potCents: 200,
  startedAt: 1000, serverSentAt: 1000, deadlineAt: 61000, players: [row('Alex'), row('Blake')],
  view: view([chomper(1, 9), chomper(19, 9)]), ...extra });
const frame = (players, extra) => ({ type: 'chomp_frame', roundId: 'maze-1', ...view(players), events: [], ...extra });

beforeEach(() => {
  vi.useFakeTimers();
  painter.pop.mockReset();
  createPainter.mockReset().mockReturnValue(painter);
  window.scrollTo = vi.fn();
});
afterEach(() => vi.useRealTimers());

const show = (props) => {
  const actions = { chompSteer: vi.fn(() => true) };
  const view = render(<ChompRound data={data()} username="Alex" canMove actions={actions} {...props} />);
  return { ...view, ...actions };
};

test('arrow keys and WASD steer, and a held key is sent once', () => {
  const { chompSteer } = show();
  fireEvent.keyDown(window, { code: 'ArrowRight' });
  fireEvent.keyDown(window, { code: 'ArrowRight' });
  expect(chompSteer.mock.calls).toEqual([[1, 'maze-1']]);
  vi.advanceTimersByTime(100);
  fireEvent.keyDown(window, { code: 'KeyW' });
  expect(chompSteer).toHaveBeenLastCalledWith(0, 'maze-1');
  fireEvent.keyDown(window, { code: 'KeyS', ctrlKey: true });
  expect(chompSteer).toHaveBeenCalledTimes(2);
});

test('mashing keys stays under the server message limit and ends on the last turn', () => {
  const { chompSteer } = show();
  const codes = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  for (let i = 0; i < 100; i++) {
    fireEvent.keyDown(window, { code: codes[i % 4] });
    vi.advanceTimersByTime(10);
  }
  vi.advanceTimersByTime(100);
  expect(chompSteer.mock.calls.length).toBeLessThanOrEqual(18);
  expect(chompSteer).toHaveBeenLastCalledWith(3, 'maze-1');
});

test('swiping the maze steers, with several turns in one drag', () => {
  const { chompSteer } = show();
  const stage = screen.getByRole('group');
  // jsdom has no PointerEvent, so give a plain event the coordinates the handler reads.
  const pointer = (type, clientX, clientY) => fireEvent(stage, Object.assign(new Event(type, { bubbles: true }), { clientX, clientY }));
  pointer('pointerdown', 100, 100);
  pointer('pointermove', 105, 102);
  expect(chompSteer).not.toHaveBeenCalled();
  pointer('pointermove', 130, 104);
  vi.advanceTimersByTime(100);
  pointer('pointermove', 132, 140);
  expect(chompSteer.mock.calls.map(([heading]) => heading)).toEqual([1, 2]);
  pointer('pointerup', 132, 140);
  pointer('pointermove', 10, 140);
  expect(chompSteer).toHaveBeenCalledTimes(2);
});

test('spectators have no controls and players have none between rounds', () => {
  const watching = show({ username: 'Watcher', canMove: false });
  expect(screen.getByText('Spectating')).toBeTruthy();
  expect(screen.queryByLabelText('Up')).toBeNull();
  watching.unmount();
  const { chompSteer } = show({ canMove: false, data: data({ phase: 'result', players: [row('Alex', { score: 90, gained: -20 }), row('Blake')] }) });
  fireEvent.keyDown(window, { code: 'ArrowUp' });
  expect(chompSteer).not.toHaveBeenCalled();
  expect(screen.getByText('Round over')).toBeTruthy();
  expect(screen.getByText('−20')).toBeTruthy();
});

test('live frames update the scores, show points and say when you are caught', () => {
  show();
  const events = [{ kind: 'caught', player: 0, points: 100, x: 1, y: 9 }];
  act(() => {
    publishFrame(frame([chomper(1, 9, { out: 2500, score: 40 }), chomper(19, 9, { score: 1250 })], { events }));
    publishFrame({ ...frame([chomper(1, 9, { score: 9999 }), chomper(19, 9)]), roundId: 'an-older-round' });
    vi.advanceTimersByTime(250);
  });
  expect(painter.pop).toHaveBeenCalledWith(events[0]);
  expect(screen.getByText('Caught!')).toBeTruthy();
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Blake1,250', 'Alex (you)40']);
});

test('the final table ranks the winner first and ends with the vote', () => {
  show({ done: true, canMove: false, nextVote: <p>What next?</p>, data: data({ phase: 'result',
    players: [row('Alex', { score: 300 }), row('Blake', { score: 900, tally: { ghosts: 3, steals: 1, caught: 2 }, winner: true, payoutCents: 200 })] }) });
  expect(screen.getByText('Blake wins!')).toBeTruthy();
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Blake3 ghosts · 1 rival · caught 2 timesPaid $2.00900', 'Alex (you)caught 0 times300']);
  expect(screen.getByText('What next?')).toBeTruthy();
});

test('a browser that cannot draw says so', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  createPainter.mockImplementation(() => { throw new Error('no canvas'); });
  show();
  expect(screen.getByRole('alert').textContent).toMatch(/could not draw/);
});

test('setup sends the number of rounds', () => {
  const startGame = vi.fn();
  const players = ['Alex', 'Blake'].map((username) => ({ username, isConnected: true, balanceCents: 500 }));
  render(<ChompSetup data={{}} players={players} actions={{ startGame }} />);
  fireEvent.change(screen.getByLabelText('Rounds'), { target: { value: '5' } });
  fireEvent.click(screen.getByText('Start game'));
  expect(startGame).toHaveBeenCalledWith({ buyInCents: 0, maxRounds: 5 });
});

describe('motion between updates', () => {
  test('your own turn shows before the server answers and survives an older update', () => {
    const motion = createMotion(maze, 0, view([chomper(5, 9, { dir: 1, want: 1 }), chomper(19, 9)]));
    motion.step(0.05);
    expect(motion.steer(3)).toBe(true);
    expect(motion.steer(3)).toBe(false);
    motion.step(0.05);
    const turned = motion.scene().players[0];
    expect(turned.dir).toBe(3);
    // This update left the server before it heard about the turn.
    motion.sync(frame([chomper(5.4, 9, { dir: 1, want: 1 }), chomper(19, 9)]));
    const corrected = motion.scene().players[0];
    expect(corrected.dir).toBe(3);
    expect(corrected.x).toBeCloseTo(turned.x);
  });

  test('being caught forgets the old turn, and a respawn is not smoothed', () => {
    const motion = createMotion(maze, 0, view([chomper(5, 9, { dir: 1, want: 1 }), chomper(19, 9)]));
    motion.steer(3);
    motion.sync(frame([chomper(1, 3, { out: 2000 }), chomper(19, 9)]));
    motion.sync(frame([chomper(1, 3), chomper(19, 9)]));
    expect(motion.scene().players[0]).toMatchObject({ x: 1, y: 3, dir: -1 });
    expect(motion.steer(3)).toBe(true);
  });

  test('everything holds still when updates stop', () => {
    const motion = createMotion(maze, -1, view([chomper(1, 9, { dir: 1, want: 1 }), chomper(19, 9)]));
    for (let i = 0; i < 100; i++) motion.step(0.05);
    expect(motion.scene().players[0].x).toBeLessThan(4);
  });
});

test('each frame has at most one sound, for the player it concerns', () => {
  const before = view([chomper(1, 9), chomper(2, 9)]);
  const after = (events, score = 0) => frame([chomper(1, 9, { score }), chomper(2, 9)], { events });
  expect(pickCue(before, after([], 10), 0)).toBe('munch');
  expect(pickCue(before, after([], 10), 1)).toBeNull();
  expect(pickCue(before, after([{ kind: 'power', player: 0 }], 50), 0)).toBe('power');
  expect(pickCue(before, after([{ kind: 'steal', player: 0, rival: 1 }]), 0)).toBe('snatch');
  expect(pickCue(before, after([{ kind: 'steal', player: 0, rival: 1 }]), 1)).toBe('caught');
  expect(pickCue(before, after([], 10), -1)).toBeNull();
  const frenzied = { ...after([], 10), frenzy: true };
  expect(pickCue(before, frenzied, 0)).toBe('frenzy');
  expect(pickCue({ ...before, frenzy: true }, frenzied, 0)).toBe('munch');
});

test.each([[20, 5, 1], [-20, 5, 3], [3, 20, 2], [3, -20, 0], [5, 5, null]])('a drag of %i, %i means %s', (dx, dy, heading) => {
  expect(readHeading(dx, dy, 14)).toBe(heading);
});

test('double pellets are announced when the last stretch begins', () => {
  show();
  expect(screen.queryByText('Double pellets!')).toBeNull();
  act(() => {
    publishFrame(frame([chomper(1, 9), chomper(19, 9)], { frenzy: true }));
    vi.advanceTimersByTime(250);
  });
  expect(screen.getByText('Double pellets!')).toBeTruthy();
});
