// @ts-check
const { GAME_STATES } = require('../constants');
const { createTriviaRoundState } = require('../games/trivia/trivia');
const { createActiveGameState, createRoundState } = require('./roomState');

/** @param {import('../types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetRoundState = (game, clearRoundTimeout = () => {}) => {
    clearRoundTimeout();
    Object.assign(game, createRoundState());
    Object.assign(game.trivia, createTriviaRoundState());
};

/** @param {import('../types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetActiveGameData = (game, clearRoundTimeout = () => {}) => {
    clearRoundTimeout();
    // Refunding a pot that has already been paid does nothing.
    game.pot?.refund();
    Object.assign(game, createActiveGameState());
};

/** @param {import('../types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetRoomState = (game, clearRoundTimeout = () => {}) => {
    resetActiveGameData(game, clearRoundTimeout);
    game.activeGameId = null;
    game.phase = GAME_STATES.LOBBY;
};

module.exports = {
    resetActiveGameData,
    resetRoomState,
    resetRoundState,
};
