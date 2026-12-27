import { GAME_STATES } from './gameState';
import { parseSocketMessage } from './connection';

describe('shared game message validation', () => {
  test.each(Object.values(GAME_STATES))('accepts game state %i', state => {
    const message = { type: 'state', state };
    expect(parseSocketMessage(JSON.stringify(message))).toEqual(message);
  });

  test.each([
    { type: 'state', state: 999 },
    { type: 'player_list', players: null },
    { type: 'username_error' },
    { type: 'session', username: 'Player' },
    { type: 'playlist_list', playlists: null },
    { type: 'game_list', games: null },
    { type: 'spotify_question', options: [] },
    { type: 'scoreboard', scores: [] },
  ])('rejects malformed $type events before rendering', event => {
    expect(parseSocketMessage(JSON.stringify(event))).toBeNull();
  });
});
