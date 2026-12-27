import { encodeCommand } from './protocol.mjs';

/** @param {Extract<import('./types.js').ClientMessage, {type: 'party_move'}>['move']} move @param {string} roundId */
export const buildPartyMove = (move, roundId) => encodeCommand('party_move', { roundId, move });
/** @param {number} quantity @param {number} face @param {string} roundId */
export const buildDiceBid = (quantity, face, roundId) => encodeCommand('dice_bid', { roundId, quantity, face });

export const PLAY_AGAIN_MESSAGE = encodeCommand('play_again', {});
export const SETUP_GAME_MESSAGE = encodeCommand('setup_game', {});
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
/** @param {'spotify' | 'trivia' | 'colours' | 'mines' | 'blackjack' | 'baccarat' | 'liars_dice' | 'crash' | 'rps_royale' | 'in_between' | 'memory_royale' | 'colour_rush'} gameId */
export const buildGameSelectMessage = (gameId) => encodeCommand('select_game', { gameId });
/** @param {'spotify' | 'trivia' | 'colours' | 'mines' | 'blackjack' | 'baccarat' | 'liars_dice' | 'crash' | 'rps_royale' | 'in_between' | 'memory_royale' | 'colour_rush'} [gameId] */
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
export const START_SESSION = encodeCommand('start_session', {});
export const END_SESSION = encodeCommand('end_session', {});
export const OPEN_LOBBY = encodeCommand('open_lobby', {});
