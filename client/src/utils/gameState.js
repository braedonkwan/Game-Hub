import { GAME_STATES } from '../../../shared/protocol.mjs';
export { GAME_STATES };

const KNOWN_GAME_STATES = new Set(Object.values(GAME_STATES));

const isObjectPayload = (payload) =>
  payload && typeof payload === 'object' && !Array.isArray(payload);

export const isKnownGameState = (state) => KNOWN_GAME_STATES.has(state);

export const parseStateMessage = (message) => {
  if (message?.type !== 'state') return null;
  const state = message.state;
  return isKnownGameState(state) ? state : null;
};

const isPlaylistArrayPayload = (payload) =>
  Array.isArray(payload) &&
  payload.length > 0 &&
  payload.every((item) => item?.name && item?.playlistID);

export const isSelectionPayload = (payload) =>
  isObjectPayload(payload) && (payload.type === 'spotify_question' && Array.isArray(payload.options));

const isGameListArrayPayload = (payload) =>
  Array.isArray(payload) &&
  payload.length > 0 &&
  payload.every((item) => item?.type === 'game' && item?.id && item?.name);

export const isPlaylistPayload = (payload) =>
  (payload &&
    isObjectPayload(payload) &&
    payload.type === 'playlist_list' &&
    Array.isArray(payload.playlists)) ||
  isPlaylistArrayPayload(payload);

export const isGameListPayload = (payload) =>
  (payload &&
    isObjectPayload(payload) &&
    payload.type === 'game_list' &&
    Array.isArray(payload.games)) ||
  isGameListArrayPayload(payload);

export const isTriviaSetupPayload = (payload) =>
  isObjectPayload(payload) && payload.type === 'trivia_setup';

export const isTriviaQuestionPayload = (payload) =>
  isObjectPayload(payload) && payload.type === 'trivia_question';

export const isColoursSetupPayload = (payload) =>
  isObjectPayload(payload) && payload.type === 'colours_setup';

export const isColoursRoundPayload = (payload) =>
  isObjectPayload(payload) &&
  payload.type === 'colours_round' &&
  Array.isArray(payload.colours);

export const isScoreboardPayload = (payload) =>
  isObjectPayload(payload) &&
  payload.type === 'scoreboard' &&
  isObjectPayload(payload.scores);

export const isPlayerListPayload = (payload) =>
  isObjectPayload(payload) &&
  payload.type === 'player_list' &&
  Array.isArray(payload.players);

export const isUsernameErrorPayload = (payload) =>
  isObjectPayload(payload) &&
  payload.type === 'username_error' &&
  typeof payload.message === 'string';

export const isSessionPayload = (payload) =>
  isObjectPayload(payload) &&
  payload.type === 'session' &&
  typeof payload.username === 'string' &&
  typeof payload.resumeToken === 'string';
