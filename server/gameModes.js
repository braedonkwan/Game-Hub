// @ts-check
const { GAME_STATES } = require('./constants');
const { applyAnswerSubmission } = require('./answerSubmission');
const { canAdvancePastState, isDeadlineExpired } = require('./phaseCoordinator');
const { advanceColoursTurn, isColoursMatchOver, haveAllEligiblePlayersBet, playerKey, removeColoursPlayer } = require('./colours');

/** @param {import('./types.js').GameModeContext} context @returns {Record<import('./types.js').GameId, import('./types.js').GameController>} */
function createGameModes(context) {
    const { game, clients, spotify, trivia, colours, mines, isActiveClient, isConnectedParticipant, updateClientState,
        sendJson, sendScoreboardState, getCurrentSelectionPayload, finalizeCurrentRound,
        advanceFromScoreboard, finishGame, returnRoomToGameSelect, broadcastPlayers,
        canEnterQuiz, sendRoundWaitingState, submissions, restoreSpotifyScoreboard } = context;
    const { READY, SETUP, SELECT_ANSWER, WAITING, SCOREBOARD, GAME_OVER } = GAME_STATES;
    /** @type {import('./types.js').ClientPredicate} */
    const isWaiting = (client) => client.state === WAITING;
    const canAdvance = () => canAdvancePastState(clients, SCOREBOARD, isConnectedParticipant);
    const quizProgress = () => {
        if (game.phase === SELECT_ANSWER && canAdvancePastState(clients, SELECT_ANSWER, isConnectedParticipant)) {
            finalizeCurrentRound();
            return true;
        }
        return false;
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
            if (!canEnterQuiz(client.username)) {
                sendRoundWaitingState(client, payload);
                return true;
            }
            game.scoreboard[client.id] ??= { username: client.username, score: 0 };
            const submission = submissions.get(playerKey(client.username));
            if (submission) {
                client.answer = submission.optionId;
                client.answerTime = submission.answerTime;
                sendRoundWaitingState(client, payload);
            } else {
                updateClientState(client, SELECT_ANSWER, payload);
            }
            return true;
        },
        handleAnswer(client, payload, receivedAt) {
            if (isDeadlineExpired(game.answerDeadlineAt, receivedAt)) {
                finalizeCurrentRound();
                return;
            }
            const selection = getCurrentSelectionPayload();
            const accepted = applyAnswerSubmission({
                activeGameId: game.activeGameId,
                answeredAt: receivedAt,
                client,
                payload,
                startedAt: game.startTime,
                waitingState: WAITING,
                roundId: game.roundId,
                options: selection?.options,
            });
            if (!accepted) {
                sendJson(client.ws, { type: 'protocol_error', message: 'This option is not available in the current round.' });
                return;
            }
            if (typeof client.answer === 'string') {
                submissions.set(playerKey(client.username), { optionId: client.answer, answerTime: client.answerTime });
            }
            sendRoundWaitingState(client, selection);
            if (!quizProgress()) broadcastPlayers();
        },
        canAdvance,
        onJoin: quizProgress,
        onDisconnect: quizProgress,
        onRemove() {},
    };
    const quizFinished = () => {
        // Spectators can see the results without holding up the match.
        for (const client of clients.values()) {
            if (isActiveClient(client) && client.state === SCOREBOARD && !isConnectedParticipant(client)) client.state = WAITING;
        }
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
                    spotify.advanceTrackAndStart(
                        client => isWaiting(client) || client.state === SCOREBOARD,
                        { round: game.rounds + 1, onFailure: restoreSpotifyScoreboard }
                    );
                }
            },
            replay(_client, predicate) {
                spotify.advanceTrackAndStart(predicate, { resetScores: true });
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
            replay(_client, predicate) {
                game.rounds = 1;
                trivia.startTriviaGame(predicate, { resetScores: true });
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
            canAdvance,
            advance() {
                if (isColoursMatchOver(game.colours)) {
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
            replay(client) {
                colours.startMatch(client, game.colours);
            },
            onJoin: coloursProgress,
            onDisconnect: coloursProgress,
            async onRemove(client) {
                const wasBanker = game.colours.bankerKey === playerKey(client.username);
                if ((game.phase !== SELECT_ANSWER && game.phase !== SCOREBOARD)
                    || !removeColoursPlayer(game.colours, client.username)) return;
                if (!game.colours.playerOrder.length) return returnRoomToGameSelect();
                if (wasBanker) game.colours.bankerAdvancedForRemoval = true;
                if (game.phase === SELECT_ANSWER) {
                    if (wasBanker || game.colours.skipped) {
                        colours.showColoursScoreboard();
                    } else if (game.colours.roundStage === 'betting' && haveAllEligiblePlayersBet(game.colours)) {
                        colours.finishColoursBettingPhase();
                    } else {
                        colours.broadcastColoursRoundState();
                    }
                } else {
                    await advanceFromScoreboard();
                }
            },
        },
        mines: {
            sendSetup(client, error) {
                mines.setup(client, error);
            },
            setup: (client, settings) => mines.start(client, settings.buyInCents),
            sync(client) {
                if (game.phase !== SELECT_ANSWER && game.phase !== GAME_OVER) return false;
                mines.send(client);
                return true;
            },
            handleAnswer(client, command, receivedAt) {
                if (command.type === 'mines_pick') mines.answer(client, command, receivedAt);
            },
            canAdvance: () => false,
            advance() {},
            replay: client => mines.start(client, game.mines?.buyInCents),
            onJoin() {},
            onDisconnect() {},
            onRemove(client) {
                if (game.phase !== SELECT_ANSWER || !game.mines) return;
                const survivors = new Set(game.mines.players.map(playerKey));
                if (game.mines.pot && survivors.has(playerKey(client.username)) &&
                    ![...clients.values()].some(entry => isActiveClient(entry) && survivors.has(playerKey(entry.username)))) {
                    // Cleanup order cannot decide who wins an abandoned pot.
                    return returnRoomToGameSelect();
                }
                mines.remove(client.username);
            },
        },
    };
}

module.exports = { createGameModes };
