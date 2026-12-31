import { getResultCue, getTickDelays, getTurnId } from './cues';
import { GAME_STATES } from './gameState';

const { SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

test('a turn is identified by its round only while the player can act', () => {
  expect(getTurnId(SELECT_ANSWER, { roundId: 'a' })).toBe('a');
  expect(getTurnId(WAITING, { roundId: 'a' })).toBeNull();
  expect(getTurnId(SELECT_ANSWER, null)).toBeNull();
});

test('countdown ticks use the server clock and skip those already missed', () => {
  expect(getTickDelays({ serverSentAt: 1000, deadlineAt: 21000 })).toEqual([17000, 18000, 19000]);
  expect(getTickDelays({ serverSentAt: 1000, answerDeadlineAt: 3500 })).toEqual([500, 1500]);
  expect(getTickDelays({ serverSentAt: 1000, betDeadlineAt: 5000 })).toHaveLength(3);
  expect(getTickDelays({ serverSentAt: 1000, deadlineAt: 0 })).toEqual([]);
});

test.each([
  ['chomp', { type: 'chomp_round', players: [{ username: 'Ada', winner: true }, { username: 'Bo', winner: false }] }],
  ['golf', { type: 'golf_round', players: [{ username: 'Ada', winner: true }, { username: 'Bo', winner: false }] }],
  ['party', { type: 'party_round', players: [{ username: 'Ada', winner: true }, { username: 'Bo', winner: false }] }],
  ['cards', { type: 'blackjack_round', hands: [{ username: 'Ada', winner: true }, { username: 'Bo', winner: false }] }],
  ['mines', { type: 'mines_round', winner: 'Ada' }],
  ['quiz', { type: 'scoreboard', gameId: 'trivia', scores: { 1: { username: 'Ada', score: 900 }, 2: { username: 'Bo', score: 20 } } }],
  ['colours', { type: 'scoreboard', gameId: 'colours', scores: {
    1: { username: 'Ada', score: 0, balanceCents: 500 }, 2: { username: 'Bo', score: 0, balanceCents: 0, eliminated: true } } }],
])('%s results tell winners and everyone else apart', (_, data) => {
  expect(getResultCue(GAME_OVER, data, 'ada')).toBe('win');
  expect(getResultCue(GAME_OVER, data, 'Bo')).toBe('over');
  expect(getResultCue(WAITING, data, 'Ada')).toBeNull();
});

test('a quiz where nobody scored has no winner', () => {
  const data = { type: 'scoreboard', gameId: 'trivia', scores: { 1: { username: 'Ada', score: 0 } } };
  expect(getResultCue(GAME_OVER, data, 'Ada')).toBe('over');
});
