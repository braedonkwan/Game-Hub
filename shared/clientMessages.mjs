import { encodeCommand } from './protocol.mjs';

/** @param {Extract<import('./types.js').ClientMessage, {type: 'party_move'}>['move']} move @param {string} roundId */
export const buildPartyMove = (move, roundId) => encodeCommand('party_move', { roundId, move });
/** @param {number} quantity @param {number} face @param {string} roundId */
export const buildDiceBid = (quantity, face, roundId) => encodeCommand('dice_bid', { roundId, quantity, face });
/** @param {number} angle @param {number} power @param {string} roundId */
export const buildGolfPutt = (angle, power, roundId) => encodeCommand('golf_putt', { roundId, angle, power });
/** @param {number} heading @param {string} roundId */
export const buildChompSteer = (heading, roundId) => encodeCommand('chomp_steer', { roundId, heading });

/** @param {Extract<import('./types.js').ClientMessage, {type: 'vote_next'}>['choice']} choice */
export const buildNextVoteMessage = choice => encodeCommand('vote_next', { choice });
export const NEW_GAME_MESSAGE = encodeCommand('new_game', {});
/** @param {number} index @param {string} roundId */
export const buildMinesPickMessage = (index, roundId) =>
    encodeCommand('mines_pick', { roundId, index });
/** @param {string} roundId */
export const buildMinesPassMessage = roundId => encodeCommand('mines_pass', { roundId });
/** @param {'hit' | 'stand'} move @param {string} roundId */
export const buildBlackjackMove = (move, roundId) => encodeCommand('blackjack_move', { roundId, move });
/** @param {'draw' | 'stand'} move @param {string} roundId */
export const buildBaccaratMove = (move, roundId) => encodeCommand('baccarat_move', { roundId, move });
/** @param {string} roundId */
export const buildReadyMessage = (roundId) => encodeCommand('ready', { roundId });
/** @param {{username: string, resumeToken?: string}} player */
export const buildUsernameMessage = ({ username, resumeToken = '' }) => encodeCommand('set_username', { username, resumeToken });
/** @param {import('./types.js').GameSettings} settings */
export const buildStartGameMessage = (settings) => encodeCommand('start_game', { settings });
/** @param {import('./games.mjs').GameId} [gameId] */
export const buildVoteMessage = gameId => encodeCommand('vote_game', gameId ? { gameId } : {});
/** @param {string} optionId @param {string} roundId */
export const buildTriviaAnswerMessage = (optionId, roundId) =>
    encodeCommand('answer', { roundId, optionId });
/** @param {{id: string}} selection @param {string} roundId */
export const buildGuessMessage = (selection, roundId) =>
    buildTriviaAnswerMessage(selection.id, roundId);
/** @param {Partial<Record<import('./types.js').Colour, number | string>>} bets @param {string} roundId */
export const buildColoursBetMessage = (bets, roundId) => encodeCommand('colours_bet', { roundId, bets });
/** @param {import('./types.js').Colour} colour @param {string} roundId */
export const buildColoursChoiceMessage = (colour, roundId) => encodeCommand('colours_choice', { roundId, colour });

/** @param {'earn' | 'survival'} mode */
export const buildModeMessage = mode => encodeCommand('choose_mode', { mode });
/** @param {number} cents */
export const buildEntryMessage = cents => encodeCommand('set_entry', { cents });
/** @param {boolean} ready */
export const buildSetReadyMessage = ready => encodeCommand('set_ready', { ready });
export const END_SESSION = encodeCommand('end_session', {});
