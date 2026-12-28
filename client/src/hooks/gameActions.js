// @ts-check
import * as commands from '../../../shared/clientMessages.mjs';

/** @typedef {import('../../../shared/types.js').ClientMessage} ClientMessage */
/** @typedef {import('../../../shared/types.js').Colour} Colour */

/**
 * Every command a screen can send. Each returns whether the socket accepted it.
 * @param {(message: string) => boolean} send
 */
export const createGameActions = (send) => ({
  // Lobby and session
  /** @param {Extract<ClientMessage, {type: 'choose_mode'}>['mode']} mode */
  chooseMode: (mode) => send(commands.buildModeMessage(mode)),
  /** @param {number} cents */
  setEntry: (cents) => send(commands.buildEntryMessage(cents)),
  startSession: () => send(commands.START_SESSION),
  endSession: () => send(commands.END_SESSION),
  openLobby: () => send(commands.OPEN_LOBBY),

  // Choosing, starting and replaying a game
  /** @param {Extract<ClientMessage, {type: 'vote_game'}>['gameId']} gameId */
  voteGame: (gameId) => send(commands.buildVoteMessage(gameId)),
  /** @param {Extract<ClientMessage, {type: 'select_game'}>['gameId']} gameId */
  selectGame: (gameId) => send(commands.buildGameSelectMessage(gameId)),
  /** @param {import('../../../shared/types.js').GameSettings} settings */
  startGame: (settings) => send(commands.buildStartGameMessage(settings)),
  /** @param {string} roundId */
  sendReady: (roundId) => send(commands.buildReadyMessage(roundId)),
  playAgain: () => send(commands.PLAY_AGAIN_MESSAGE),
  setupGame: () => send(commands.SETUP_GAME_MESSAGE),
  newGame: () => send(commands.NEW_GAME_MESSAGE),

  // Round actions carry the ID of the round on screen.
  /** @param {{id: string}} selection @param {string} roundId */
  sendGuess: (selection, roundId) => send(commands.buildGuessMessage(selection, roundId)),
  /** @param {string} answer @param {string} roundId */
  sendTriviaAnswer: (answer, roundId) => send(commands.buildTriviaAnswerMessage(answer, roundId)),
  /** @param {Partial<Record<Colour, string | number>>} bets @param {string} roundId */
  sendColoursBet: (bets, roundId) => send(commands.buildColoursBetMessage(bets, roundId)),
  /** @param {Colour} colour @param {string} roundId */
  sendColoursChoice: (colour, roundId) => send(commands.buildColoursChoiceMessage(colour, roundId)),
  /** @param {number} index @param {string} roundId */
  sendMinesPick: (index, roundId) => send(commands.buildMinesPickMessage(index, roundId)),
  /** @param {string} roundId */
  sendMinesPass: (roundId) => send(commands.buildMinesPassMessage(roundId)),
  /** @param {'hit' | 'stand'} move @param {string} roundId */
  blackjackMove: (move, roundId) => send(commands.buildBlackjackMove(move, roundId)),
  /** @param {'draw' | 'stand'} move @param {string} roundId */
  baccaratMove: (move, roundId) => send(commands.buildBaccaratMove(move, roundId)),
  /** @param {Extract<ClientMessage, {type: 'party_move'}>['move']} move @param {string} roundId */
  partyMove: (move, roundId) => send(commands.buildPartyMove(move, roundId)),
  /** @param {number} quantity @param {number} face @param {string} roundId */
  diceBid: (quantity, face, roundId) => send(commands.buildDiceBid(quantity, face, roundId)),
});
