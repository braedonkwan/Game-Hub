// @ts-check
const { GAME_STATES, ROUND_ANSWER_TIMEOUT_MS } = require('./constants');
const { createColoursState } = require('./colours');
const { createTriviaState } = require('./trivia');

/** @param {import('./types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetRoundState = (game, clearRoundTimeout = () => {}) => {
    clearRoundTimeout();
    game.rounds = 1;
    game.scoreboard = {};
    game.startTime = 0;
    game.roundId = null;
    game.correctOptionId = null;
    game.currentTrack = null;
    game.spotifyAdvanceError = '';
    game.trivia.correctOptionId = null;
    game.answerDeadlineAt = 0;
    game.trivia.correctAnswer = '';
    game.trivia.currentPayload = null;
    game.trivia.index = 0;
    game.lastRoundDeltas = null;
    game.lastRoundOutcomes = null;
};

/** @param {import('./types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetActiveGameData = (game, clearRoundTimeout = () => {}) => {
    resetRoundState(game, clearRoundTimeout);
    game.maxRounds = 0;
    game.answerTimeoutMs = ROUND_ANSWER_TIMEOUT_MS;
    game.playlist = [];
    game.selections = null;
    game.trivia = createTriviaState();
    game.mines = null;
    game.colours = createColoursState();
};

/** @param {import('./types.js').RoomState} game @param {() => void} [clearRoundTimeout] */
const resetRoomState = (game, clearRoundTimeout = () => {}) => {
    resetActiveGameData(game, clearRoundTimeout);
    game.activeGameId = null;
    game.phase = GAME_STATES.SET_USERNAME;
};

module.exports = {
    resetActiveGameData,
    resetRoomState,
    resetRoundState,
};
