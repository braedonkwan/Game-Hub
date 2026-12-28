import { vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useGameCues from './useGameCues';
import { GAME_STATES } from '../utils/gameState';
import * as sound from '../utils/sound';

const { SELECT_ANSWER, WAITING } = GAME_STATES;
const turn = (over = {}) => ({
  gameState: SELECT_ANSWER, username: 'Ada',
  gameData: { type: 'mines_round', roundId: 'one', serverSentAt: 1000, deadlineAt: 11000, ...over },
});
let playCue;

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  playCue = vi.spyOn(sound, 'playCue').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());
const played = () => playCue.mock.calls.map(([name]) => name);

test('a new turn chimes once, names the tab and counts down', () => {
  const { rerender } = renderHook(useGameCues, { initialProps: turn() });
  expect(document.title).toBe('Your turn · Game Hub');
  expect(played()).toEqual(['turn']);
  // Another player's move refreshes the snapshot four seconds in.
  act(() => vi.advanceTimersByTime(4000));
  rerender(turn({ serverSentAt: 5000 }));
  act(() => vi.advanceTimersByTime(6000));
  expect(played()).toEqual(['turn', 'tick', 'tick', 'tick']);
});

test('acting stops the countdown and clears the tab title', () => {
  const { rerender } = renderHook(useGameCues, { initialProps: turn() });
  rerender({ ...turn(), gameState: WAITING });
  act(() => vi.advanceTimersByTime(20000));
  expect(played()).toEqual(['turn']);
  expect(document.title).toBe('Game Hub');
});

test('muting is remembered, silences ticks and unmuting does not repeat the chime', () => {
  const { result } = renderHook(useGameCues, { initialProps: turn() });
  act(() => result.current.toggleMuted());
  expect(sound.loadMuted()).toBe(true);
  act(() => vi.advanceTimersByTime(8000));
  act(() => result.current.toggleMuted());
  expect(played()).toEqual(['turn']);
});

test('nothing plays over a song', () => {
  renderHook(useGameCues, { initialProps: turn({ type: 'spotify_question' }) });
  act(() => vi.advanceTimersByTime(20000));
  expect(played()).toEqual([]);
  expect(document.title).toBe('Your turn · Game Hub');
});
