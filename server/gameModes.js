// @ts-check
const { GAME_STATES } = require('./constants');
const { applyAnswerSubmission } = require('./answerSubmission');
const { canAdvancePastState, isDeadlineExpired } = require('./phaseCoordinator');
const { isPostGameClient } = require('./playAgainFlow');
const { advanceColoursTurn, getColoursWinner, haveAllEligiblePlayersBet, initializeColoursGame, playerKey, removeColoursPlayer } = require('./colours');

/** @param {import('./types.js').GameModeContext} context @returns {Record<import('./types.js').GameId, import('./types.js').GameController>} */
function createGameModes(context) {
    const { game, clients, spotify, trivia, colours, isActiveClient, updateClientState,
        sendJson, sendScoreboardState, getCurrentSelectionPayload, finalizeCurrentRound,
        advanceFromScoreboard, finishGame, resetToSetupWithError } = context;
    const { READY, SETUP, SELECT_ANSWER, WAITING, SCOREBOARD, GAME_OVER } = GAME_STATES;
    /** @type {import('./types.js').ClientPredicate} */
    const isWaiting = (client) => client.state === WAITING;
    const quizCanAdvance = () => canAdvancePastState(clients, SCOREBOARD, isActiveClient);
    const quizProgress = () => {
        if (game.phase === SELECT_ANSWER && canAdvancePastState(clients, SELECT_ANSWER, isActiveClient)) {
            finalizeCurrentRound();
        }
    };
    /** @type {Pick<import('./types.js').GameController, 'sync' | 'handleAnswer' | 'canAdvance' | 'onJoin' | 'onDisconnect' | 'onRemove'>} */
    const quiz = {
        sync(client) {
            if (game.phase === SCOREBOARD || game.phase === GAME_OVER) {
                sendScoreboardState(client, game.phase);
                return true;
            }
            if (game.phase !== SELECT_ANSWER) return false;
            const payload = getCurrentSelectionPayload();
            if (!payload) {
                updateClientState(client, READY);
                return true;
            }
            if (!game.scoreboard[client.id]) {
                game.scoreboard[client.id] = { username: client.username, score: 0 };
            }
            updateClientState(client, client.answer ? WAITING : SELECT_ANSWER, client.answer ? undefined : payload);
            return true;
        },
        handleAnswer(client, payload, receivedAt) {
            if (isDeadlineExpired(game.answerDeadlineAt, receivedAt)) {
                finalizeCurrentRound();
                return;
            }
            const accepted = applyAnswerSubmission({
                activeGameId: game.activeGameId,
                answeredAt: receivedAt,
                client,
                payload,
                startedAt: game.startTime,
                waitingState: WAITING,
                roundId: game.roundId,
                options: getCurrentSelectionPayload()?.options,
            });
            if (!accepted) {
                sendJson(client.ws, { type: 'protocol_error', message: 'This option is not available in the current round.' });
                return;
            }
            updateClientState(client, WAITING);
            quizProgress();
        },
        canAdvance: quizCanAdvance,
        onJoin: quizProgress,
        onDisconnect: quizProgress,
        onRemove() {},
    };
    const quizFinished = () => {
        if (game.rounds < game.maxRounds) return false;
        finishGame((client) => isActiveClient(client) && client.state === WAITING, sendScoreboardState);
        return true;
    };
    const coloursProgress = () => {
        if (game.phase === SELECT_ANSWER && game.colours.roundStage === 'betting'
            && haveAllEligiblePlayersBet(game.colours)) {
            colours.finishColoursBettingPhase();
        }
    };
    return {
        spotify: {
            ...quiz,
            sendSetup: spotify.loadPlaylistsForClient,
            setup: spotify.setup,
            advance() {
                if (!quizFinished()) {
                    spotify.advanceTrackAndStart(isWaiting, { round: game.rounds + 1 });
                }
            },
            replay() {
                spotify.advanceTrackAndStart(isPostGameClient, { resetScores: true });
            },
        },
        trivia: {
            ...quiz,
            sendSetup: trivia.sendTriviaSetup,
            setup: trivia.setup,
            advance() {
                if (quizFinished()) return;
                game.rounds++;
                game.trivia.index = game.rounds - 1;
                trivia.startTriviaRound(isWaiting);
            },
            replay() {
                game.rounds = 1;
                trivia.startTriviaGame(isPostGameClient, { resetScores: true });
            },
        },
        colours: {
            sendSetup: colours.sendColoursSetup,
            setup: colours.setupColoursGame,
            sync(client) {
                if (game.phase === SELECT_ANSWER) {
                    colours.sendColoursRoundState(client);
                    return true;
                }
                if (game.phase === SCOREBOARD || game.phase === GAME_OVER) {
                    colours.sendColoursScoreboardState(client, game.phase);
                    return true;
                }
                return false;
            },
            handleAnswer: colours.handleColoursAnswer,
            canAdvance: colours.canAdvanceColoursScoreboard,
            advance() {
                if (getColoursWinner(game.colours)) {
                    finishGame((client) => isActiveClient(client) && Boolean(client.username), colours.sendColoursScoreboardState);
                    return;
                }
                if (game.colours.bankerAdvancedForRemoval) {
                    game.colours.bankerAdvancedForRemoval = false;
                } else {
                    advanceColoursTurn(game.colours);
                }
                colours.startColoursRound();
            },
            async replay() {
                const usernames = [...clients.values()]
                    .filter((entry) => isActiveClient(entry) && entry.username)
                    .map((entry) => entry.username);
                if (usernames.length < 2) {
                    await resetToSetupWithError('At least two connected players are required.');
                    return;
                }
                game.colours = initializeColoursGame(usernames, game.colours.startingCashCents, undefined, game.colours.betTimeoutMs);
                colours.startColoursRound();
            },
            onJoin: coloursProgress,
            onDisconnect: coloursProgress,
            async onRemove(client) {
                const wasBanker = game.colours.bankerKey === playerKey(client.username);
                if ((game.phase !== SELECT_ANSWER && game.phase !== SCOREBOARD)
                    || !removeColoursPlayer(game.colours, client.username)) return;
                if (wasBanker) game.colours.bankerAdvancedForRemoval = true;
                if (game.phase === SELECT_ANSWER) {
                    if (wasBanker || game.colours.skipped) {
                        colours.showColoursScoreboard();
                    } else if (game.colours.roundStage === 'betting' && haveAllEligiblePlayersBet(game.colours)) {
                        colours.finishColoursBettingPhase();
                    } else {
                        colours.broadcastColoursRoundState();
                    }
                } else if (colours.canAdvanceColoursScoreboard()) {
                    await advanceFromScoreboard();
                }
            },
        },
    };
}

module.exports = { createGameModes };
