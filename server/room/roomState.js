// @ts-check
const { randomUUID } = require('node:crypto');
const { GAME_STATES, ROUND_ANSWER_TIMEOUT_MS } = require('../constants');
const { createColoursState } = require('../games/colours/colours');
const { createTriviaState } = require('../games/trivia/trivia');

function createRoundState() {
    return {
        scoreboard: {}, rounds: 1, startTime: 0, answerDeadlineAt: 0,
        roundId: null, correctOptionId: null, currentTrack: null, spotifyAdvanceError: '',
        lastRoundDeltas: null, lastRoundOutcomes: null,
    };
}

function createActiveGameState() {
    return {
        ...createRoundState(),
        playlist: [], playlistId: undefined, lastTrackId: undefined, selections: null,
        maxRounds: 0, answerTimeoutMs: ROUND_ANSWER_TIMEOUT_MS,
        trivia: createTriviaState(), colours: createColoursState(), mines: null, pot: null, buyInCents: 0,
    };
}

/** @returns {import('../types.js').RoomState} */
function createRoomState() {
    return { ...createActiveGameState(), activeGameId: null, setupId: randomUUID(), phase: GAME_STATES.LOBBY };
}

module.exports = { createRoomState, createActiveGameState, createRoundState };
