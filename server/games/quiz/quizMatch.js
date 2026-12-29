// @ts-check
const { randomUUID } = require('node:crypto');
const { GAME_STATES } = require('../../constants');
const { BUY_IN_ERROR } = require('../../room/matchPot');
const { canAdvancePastState, isDeadlineExpired } = require('../../room/phaseCoordinator');
const { playerKey } = require('../../utils');
const { createGameController } = require('../gameController');
const { applyAnswerSubmission } = require('./answerSubmission');
const { addRoundMetadata, buildRoundWaitingPayload, buildScoreboardPayload, buildSelectionPayload } = require('./roundPayload');
const { scoreRound } = require('./roundScoring');

const { READY, SELECT_ANSWER, WAITING, SCOREBOARD, GAME_OVER } = GAME_STATES;

/**
 * Timed multiple-choice rounds with a shared scoreboard and pot. Trivia and Guess the Song
 * supply the questions and everything else happens here.
 * @param {import('../../types.js').GameContext} context @returns {import('../../types.js').QuizMatch}
 */
function createQuizMatch({ game, clients, timings, isActiveClient, isParticipant, broadcast, broadcastPlayers, updateClientState,
    reject, setRoundTimeout, clearRoundTimeout, matchPlayers, openPot, settleGame, checkSessionWinner,
    resetToSetupWithError, finishGame }) {
    // Keyed by player, not socket, so an accepted answer survives a reconnect.
    /** @type {Map<string, {optionId: string, answerTime: number}>} */
    const submissions = new Map();
    /** @typedef {import('../../types.js').ClientRecord} Client */

    const roundInfo = () => ({
        round: game.rounds, roundId: game.roundId, total: game.maxRounds,
        roundStartedAt: game.startTime, answerDeadlineAt: game.answerDeadlineAt,
    });
    const currentSelection = () => buildSelectionPayload({
        activeGameId: game.activeGameId, trivia: game.trivia, selections: game.selections, roundInfo: roundInfo(),
    });
    const scoreboardPayload = () => ({
        ...buildScoreboardPayload({
            activeGameId: game.activeGameId, scoreboard: game.scoreboard, trivia: game.trivia, currentTrack: game.currentTrack,
            lastRoundDeltas: game.lastRoundDeltas, lastRoundOutcomes: game.lastRoundOutcomes,
            round: game.rounds, roundId: game.roundId, maxRounds: game.maxRounds,
        }),
        ...(game.spotifyAdvanceError ? { error: game.spotifyAdvanceError } : {}),
    });
    /** @param {Client} client @param {import('../../../shared/types.js').GameState} state */
    const sendScoreboard = (client, state) => { updateClientState(client, state, scoreboardPayload()); };
    /** @param {Client} client @param {any} selection */
    const sendWaiting = (client, selection) => {
        updateClientState(client, WAITING, buildRoundWaitingPayload({
            gameId: game.activeGameId, roundInfo: roundInfo(), selection,
            answer: submissions.get(playerKey(client.username))?.optionId, potCents: game.pot?.total,
        }));
    };
    /** @param {string} username */
    const canEnter = username => Boolean(game.pot?.eligible(username));

    /** @type {import('../../types.js').QuizMatch['startRound']} */
    function startRound(predicate, payload, { resetScores = false } = {}) {
        clearRoundTimeout();
        if (resetScores && !openPot(matchPlayers(predicate))) {
            return resetToSetupWithError(BUY_IN_ERROR);
        }
        game.roundId = randomUUID();
        game.startTime = Date.now();
        game.answerDeadlineAt = game.startTime + (timings.answerTimeoutMs ?? game.answerTimeoutMs);
        game.phase = SELECT_ANSWER;
        game.spotifyAdvanceError = '';
        game.lastRoundDeltas = null;
        game.lastRoundOutcomes = null;
        submissions.clear();

        const selection = addRoundMetadata({ ...payload, potCents: game.pot?.total }, roundInfo());
        if (game.activeGameId === 'trivia') game.trivia.currentPayload = selection;
        else game.selections = selection;
        broadcast(client => isActiveClient(client) && Boolean(client.username) && predicate(client), client => {
            if (!canEnter(client.username)) return sendWaiting(client, selection);
            if (resetScores || !game.scoreboard[client.id]) {
                game.scoreboard[client.id] = { username: client.username, score: 0 };
            }
            updateClientState(client, SELECT_ANSWER, selection);
        });
        broadcastPlayers();
        setRoundTimeout(finalizeRound, game.answerDeadlineAt - Date.now());
    }

    function finalizeRound() {
        if (game.phase !== SELECT_ANSWER) return;
        clearRoundTimeout();
        const result = scoreRound({
            correctOptionId: game.correctOptionId, limitMs: game.answerDeadlineAt - game.startTime,
            submissions, scoreboard: game.scoreboard,
        });
        game.scoreboard = result.scoreboard;
        game.lastRoundDeltas = result.deltas;
        game.lastRoundOutcomes = result.outcomes;

        const final = game.rounds >= game.maxRounds;
        game.pot?.update(game.scoreboard, final);
        if (final && !settleGame(/** @type {import('../../types.js').GameId} */ (game.activeGameId))) return;
        game.phase = SCOREBOARD;
        broadcast(client => isActiveClient(client) && (client.state === SELECT_ANSWER || client.state === WAITING),
            client => sendScoreboard(client, SCOREBOARD));
        broadcastPlayers();
        if (final) {
            const answer = scoreboardPayload().roundResult?.answer;
            checkSessionWinner(answer ? 'Final answer: ' + answer : 'The final match pot has been paid.');
        }
    }

    // End the round early once every connected participant has answered.
    function progress() {
        if (game.phase !== SELECT_ANSWER || !canAdvancePastState(clients, SELECT_ANSWER, isParticipant)) return false;
        finalizeRound();
        return true;
    }

    /** @type {import('../../types.js').QuizMatch['finishIfOver']} */
    function finishIfOver() {
        // Spectators can see the results without holding up the match.
        for (const client of clients.values()) {
            if (isActiveClient(client) && client.state === SCOREBOARD && !isParticipant(client)) client.state = WAITING;
        }
        if (game.rounds < game.maxRounds) return false;
        finishGame(client => isActiveClient(client) && client.state === WAITING, sendScoreboard);
        return true;
    }

    /** @type {import('../../types.js').QuizMatch['reopenScoreboard']} */
    function reopenScoreboard(error) {
        game.spotifyAdvanceError = error;
        for (const client of clients.values()) client.readyRoundId = null;
        broadcast(client => isActiveClient(client) && Boolean(client.username) && (client.state === WAITING || client.state === SCOREBOARD),
            client => sendScoreboard(client, SCOREBOARD));
        broadcastPlayers();
    }

    /** @type {import('../../types.js').QuizMatch['createController']} */
    const createController = definition => createGameController({
        answerTypes: ['answer'], usesBuyIn: true,
        hasPlayer: canEnter,
        isEntrant: client => Boolean(game.scoreboard[client.id]) && canEnter(client.username),
        sync(client) {
            if (game.phase === SCOREBOARD || game.phase === GAME_OVER) {
                sendScoreboard(client, game.phase);
                return true;
            }
            if (game.phase !== SELECT_ANSWER) return false;
            const selection = currentSelection();
            if (!selection) {
                updateClientState(client, READY);
                return true;
            }
            if (!canEnter(client.username)) {
                sendWaiting(client, selection);
                return true;
            }
            game.scoreboard[client.id] ??= { username: client.username, score: 0 };
            if (submissions.has(playerKey(client.username))) sendWaiting(client, selection);
            else updateClientState(client, SELECT_ANSWER, selection);
            return true;
        },
        handleAnswer(client, payload, receivedAt) {
            if (isDeadlineExpired(game.answerDeadlineAt, receivedAt)) return finalizeRound();
            const selection = currentSelection();
            const accepted = applyAnswerSubmission({
                submissions, payload, username: client.username, options: selection?.options,
                roundId: game.roundId, startedAt: game.startTime, answeredAt: receivedAt,
            });
            if (!accepted) return reject(client, 'This option is not available in the current round.');
            sendWaiting(client, selection);
            if (!progress()) broadcastPlayers();
        },
        canAdvance: () => canAdvancePastState(clients, SCOREBOARD, isParticipant),
        onJoin: progress,
        onDisconnect: progress,
        ...definition,
    });

    return { createController, startRound, finishIfOver, reopenScoreboard };
}

module.exports = { createQuizMatch };
