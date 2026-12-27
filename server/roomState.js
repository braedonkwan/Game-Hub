// @ts-check
const { randomUUID } = require('node:crypto');
const { GAME_STATES, ROUND_ANSWER_TIMEOUT_MS } = require('./constants');
const { createColoursState } = require('./colours');
const { createTriviaState } = require('./trivia');

/** @returns {import('./types.js').RoomState} */
function createRoomState() {
    return {
        activeGameId: null, setupId: randomUUID(), playlist: [], selections: null,
        scoreboard: {}, rounds: 1, maxRounds: 0, startTime: 0,
        answerDeadlineAt: 0, answerTimeoutMs: ROUND_ANSWER_TIMEOUT_MS,
        roundId: null, correctOptionId: null, currentTrack: null,
        phase: GAME_STATES.LOBBY, trivia: createTriviaState(), colours: createColoursState(),
        mines: null, spotifyAdvanceError: '',
        lastRoundDeltas: null, lastRoundOutcomes: null,
    };
}

module.exports = { createRoomState };
