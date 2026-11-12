import { encodeCommand } from './protocol.mjs';

export const PLAY_AGAIN_MESSAGE = encodeCommand('play_again', {});
export const SETUP_GAME_MESSAGE = encodeCommand('setup_game', {});
export const NEW_GAME_MESSAGE = encodeCommand('new_game', {});
/** @param {string} roundId */
export const buildReadyMessage = (roundId) => encodeCommand('ready', { roundId });
/** @param {{username: string, resumeToken?: string}} player */
export const buildUsernameMessage = ({ username, resumeToken = '' }) => encodeCommand('set_username', { username, resumeToken });
/** @param {import('./types.js').GameSettings} settings */
export const buildStartGameMessage = (settings) => encodeCommand('start_game', { settings });
/** @param {'spotify' | 'trivia' | 'colours'} gameId */
export const buildGameSelectMessage = (gameId) => encodeCommand('select_game', { gameId });
/** @param {{id: string}} selection @param {string} roundId */
export const buildGuessMessage = (selection, roundId) => encodeCommand('answer', { roundId, optionId: selection.id });
/** @param {string} optionId @param {string} roundId */
export const buildTriviaAnswerMessage = (optionId, roundId) => encodeCommand('answer', { roundId, optionId });
/** @param {Partial<Record<import('./types.js').Colour, number | string>>} bets @param {string} roundId */
export const buildColoursBetMessage = (bets, roundId) => encodeCommand('colours_bet', { roundId, bets });
/** @param {import('./types.js').Colour} colour @param {string} roundId */
export const buildColoursChoiceMessage = (colour, roundId) => encodeCommand('colours_choice', { roundId, colour });
