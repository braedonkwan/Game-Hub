import { findPlayer, isSameUsername } from './username';

test('usernames match regardless of case, and missing names never match', () => {
  expect(isSameUsername('Ada', 'aDA')).toBe(true);
  expect(isSameUsername('Ada', 'Bea')).toBe(false);
  expect(isSameUsername('', '')).toBe(false);
  expect(isSameUsername(undefined, undefined)).toBe(false);
  const ada = { username: 'Ada' };
  expect(findPlayer([{ username: '' }, ada], 'ada')).toBe(ada);
  expect(findPlayer(undefined, 'ada')).toBeUndefined();
});
