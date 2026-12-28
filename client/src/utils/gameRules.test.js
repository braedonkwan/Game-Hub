import { GAME_IDS, GAME_NAMES } from '../../../shared/games.mjs';
import { findGameId, getGameRules } from './gameRules';

test.each(GAME_IDS)('%s has rules guests can find from its name', (id) => {
  expect(findGameId(GAME_NAMES[id])).toBe(id);
  expect(getGameRules(id).length).toBeGreaterThan(1);
});

test('an unknown or missing game has no rules', () => {
  expect(findGameId(undefined)).toBeUndefined();
  expect(getGameRules(undefined)).toEqual([]);
});
