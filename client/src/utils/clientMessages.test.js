import {
  NEW_GAME_MESSAGE, buildNextVoteMessage, buildSetReadyMessage, buildVoteMessage, buildReadyMessage,
  buildGuessMessage, buildStartGameMessage, buildTriviaAnswerMessage,
  buildColoursBetMessage, buildColoursChoiceMessage, buildUsernameMessage,
} from '../../../shared/clientMessages.mjs';

test('all controls use typed JSON messages', () => {
  expect(JSON.parse(NEW_GAME_MESSAGE)).toEqual({ type: 'new_game' });
  expect(JSON.parse(buildNextVoteMessage('again'))).toEqual({ type: 'vote_next', choice: 'again' });
  expect(JSON.parse(buildSetReadyMessage(false))).toEqual({ type: 'set_ready', ready: false });
  expect(JSON.parse(buildVoteMessage('trivia'))).toEqual({ type: 'vote_game', gameId: 'trivia' });
  expect(JSON.parse(buildUsernameMessage({ username: 'Player', resumeToken: 'token' }))).toEqual({ type: 'set_username', username: 'Player', resumeToken: 'token' });
});

test('game settings are nested without changing their types or losing zero values', () => {
  const settings = { maxRounds: 4, playlistId: 'a'.repeat(22), guessSeconds: 45, type: 'boolean' };
  expect(JSON.parse(buildStartGameMessage(settings))).toEqual({ type: 'start_game', settings });
  expect(JSON.parse(buildStartGameMessage({ betSeconds: 45 }))).toEqual({ type: 'start_game', settings: { betSeconds: 45 } });
});

test('answers send only an opaque option ID and the current round ID', () => {
  expect(JSON.parse(buildGuessMessage({ id: 'opaque', name: 'Song', artists: 'Artist' }, 'round-1'))).toEqual({ type: 'answer', roundId: 'round-1', optionId: 'opaque' });
  expect(JSON.parse(buildTriviaAnswerMessage('opaque', 'round-2'))).toEqual({ type: 'answer', roundId: 'round-2', optionId: 'opaque' });
  expect(JSON.parse(buildReadyMessage('round-2'))).toEqual({ type: 'ready', roundId: 'round-2' });
});

test('Colours actions identify the betting or banker phase', () => {
  expect(JSON.parse(buildColoursBetMessage({ red: '0.50' }, 'bet-phase'))).toEqual({ type: 'colours_bet', roundId: 'bet-phase', bets: { red: '0.50' } });
  expect(JSON.parse(buildColoursChoiceMessage('red', 'choice-phase'))).toEqual({ type: 'colours_choice', roundId: 'choice-phase', colour: 'red' });
});
