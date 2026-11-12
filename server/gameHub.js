// Shared room lifecycle and WebSocket coordination.
const express = require('express');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');

const {
    PORT,
    HOST,
    SPOTIFY_CONFIGURED,
    SPOTIFY_DISABLED,
} = require('./config');
const { applyAnswerSubmission } = require('./answerSubmission');
const { advanceColoursTurn, createColoursState, getColoursWinner, haveAllEligiblePlayersBet, initializeColoursGame, playerKey, removeColoursPlayer } = require('./colours');
const {
    cancelReconnectCleanup,
    createClientRecord,
    markClientDisconnected,
    removeDisconnectedClient,
} = require('./clientLifecycle');
const {
    applyResumeHandoff,
    findUsernameConflict,
    getUsernameConflictMessage,
} = require('./clientResume');
const {
    GAME_STATES,
    REFRESH_FREQUENCY_MINUTES,
    CONNECTION_HEARTBEAT_MS,
    CONNECTION_RECONNECT_GRACE_MS,
    GAME_OVER_DISPLAY_MS,
    ROUND_ANSWER_TIMEOUT_MS,
} = require('./constants');

const {
    buildGameCatalog,
    COLOURS_GAME_ID,
    GAME_CATALOG,
    SPOTIFY_GAME_ID,
    TRIVIA_GAME_ID,
} = require('./gameCatalog');
const {
    resetActiveGameData: resetActiveGameDataState,
    resetRoomState,
    resetRoundState: resetRoundStateState,
} = require('./gameLifecycle');
const { buildHealthPayload } = require('./health');
const {
    canAdvancePastState,
    isDeadlineExpired,
} = require('./phaseCoordinator');
const { scoreRound } = require('./roundScoring');
const {
    addRoundMetadata,
    buildScoreboardPayload: createScoreboardPayload,
    buildSelectionPayload,
} = require('./roundPayload');
const { createResumeToken, isValidResumeToken } = require('./session');
const { createTaskQueue } = require('./taskQueue');
const { createRoomJobs } = require('./roomJobs');
const {
    buildPlayerListPayload: createPlayerListPayload,
    getActiveLeader: findActiveLeader,
    getLeaderCandidates: findLeaderCandidates,
} = require('./playerRoster');
const {
    canSetupAgain,
    canStartNewGame,
    isPostGameClient,
} = require('./playAgainFlow');
const { createTriviaState } = require('./trivia');
const { normalizeUsername } = require('./utils');
const {
    isOpen,
    sendJson,
    updateClientState,
} = require('./wsTransport');
const {
    attachSocketHeartbeat,
    startHeartbeat,
} = require('./wsHeartbeat');

const {
    SET_USERNAME,
    READY,
    SETUP,
    SELECT_ANSWER,
    WAITING,
    SCOREBOARD,
    GAME_OVER,
    PLAY_AGAIN,
    SELECT_GAME,
} = GAME_STATES;

const { randomUUID } = require('node:crypto');
const { parseClientMessage, MAX_MESSAGE_BYTES } = require('./messages');
const { createSpotifyController } = require('./spotifyController');
const { createTriviaController } = require('./triviaController');
const { createColoursController } = require('./coloursController');

function createGameHubServer({ config = {}, spotify = require('./spotify'), triviaApi = require('./trivia'), timings = {} } = {}) {
    const { refreshAccessToken, isSpotifyReady, getSpotifyUnavailableReason } = spotify;
    const port = config.port ?? PORT;
    const host = config.host ?? HOST;
    const spotifyConfigured = config.spotifyConfigured ?? SPOTIFY_CONFIGURED;
    const spotifyDisabled = config.spotifyDisabled ?? SPOTIFY_DISABLED;
    let closing = false;
    let refreshInterval;
    let closeInFlight;
    const timers = new Set();
    const roomQueue = createTaskQueue((error) => console.error('[room]', error.message));
    const enqueueRoom = (task) => roomQueue(async () => { if (!closing) await task(); });
    const jobs = createRoomJobs({ enqueue: enqueueRoom });
    const scheduleTask = (task, delay) => {
        if (closing) return null;
        const timer = setTimeout(() => { timers.delete(timer); enqueueRoom(task); }, delay);
        timers.add(timer);
        return timer;
    };
    const setRoundTimeout = (task, delay) => { roundTimeout = scheduleTask(task, delay); };
    let roundTimeout = null;
    let scoreboardTransitionInProgress = false;

    // express + websocket setup
    const app = express();
    const server = http.createServer(app);
    const wss = new WebSocket.Server({ server, perMessageDeflate: false, maxPayload: MAX_MESSAGE_BYTES });
    app.get('/health', (_req, res) => {
        res.json(
            buildHealthPayload({
                activeClientCount: [...clients.values()].filter(isActiveClient).length,
                activeGameId: game.activeGameId,
                clientCount: clients.size,
                phase: game.phase,
                spotifyConfigured,
                spotifyDisabled,
                spotifyReady: isSpotifyReady(),
                spotifyError: isSpotifyReady() ? '' : getSpotifyUnavailableReason(),
            })
        );
    });
    app.use('/game', express.static(path.join(__dirname, '..', 'client', 'build')));
    app.get('/game/*', (_req, res) => {
        res.sendFile(path.join(__dirname, '..', 'client', 'build', 'index.html'));
    });

    // keep-alive heartbeat to prevent idle disconnects
    const stopHeartbeat = startHeartbeat(wss, timings.heartbeatMs ?? CONNECTION_HEARTBEAT_MS);

    const clients = new Map();
    let clientIDCounter = 0;
    const game = {
        activeGameId: null,
        setupId: randomUUID(),
        playlist: [],
        selections: null,
        scoreboard: {},
        rounds: 1,
        maxRounds: 0,
        startTime: 0,
        answerDeadlineAt: 0,
        answerTimeoutMs: ROUND_ANSWER_TIMEOUT_MS,
        phase: SET_USERNAME,
        trivia: createTriviaState(),
        colours: createColoursState(),
        lastRoundDeltas: null,
        lastRoundOutcomes: null,
    };

    const isActiveClient = (client) => !!client && isOpen(client.ws);
    const buildGameListPayload = () => ({
        type: 'game_list',
        games: buildGameCatalog({
            spotifyAvailable: isSpotifyReady(),
            spotifyUnavailableReason: getSpotifyUnavailableReason(),
        }),
    });
    const sendGameList = (client) =>
        updateClientState(client, SELECT_GAME, buildGameListPayload());
    const sendUsernameError = (client, message) =>
        sendJson(client.ws, { type: 'username_error', message });
    const sendSession = (client) =>
        sendJson(client.ws, {
            type: 'session',
            username: client.username,
            resumeToken: client.resumeToken,
        });
    const canSendSetup = (client, gameId) => clients.get(client.id) === client
        && isActiveClient(client) && client.gameleader && game.activeGameId === gameId && game.phase === SETUP;
    const spotifyController = createSpotifyController({ game, spotify, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError, playbackTimeoutMs: timings.playbackTimeoutMs });
    const { sendPlaylistList, loadPlaylistsForClient, advanceTrackAndStart } = spotifyController;
    const triviaController = createTriviaController({ game, triviaApi, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError });
    const { sendTriviaSetup, startTriviaRound, startTriviaGame } = triviaController;
    const coloursController = createColoursController({ game, clients, isActiveClient, broadcast, broadcastPlayers, clearRoundTimeout, setRoundTimeout });
    const { getColoursPlayer, sendColoursSetup, sendColoursRoundState, broadcastColoursRoundState, sendColoursScoreboardState, showColoursScoreboard, startColoursRound, finishColoursBettingPhase, finalizeColoursRound, canAdvanceColoursScoreboard } = coloursController;
    const GAME_HANDLERS = {
        [SPOTIFY_GAME_ID]: {
            setup: async (client) => {
                await loadPlaylistsForClient(client);
            },
        },
        [TRIVIA_GAME_ID]: {
            setup: async (client) => {
                await sendTriviaSetup(client);
            },
        },
        [COLOURS_GAME_ID]: {
            setup: async (client) => {
                sendColoursSetup(client);
            },
        },
    };
    const buildPlayerListPayload = () =>
        createPlayerListPayload(clients, isActiveClient);
    function broadcastPlayers() {
        const payload = buildPlayerListPayload();
        broadcast((client) => isActiveClient(client), (client) => {
            sendJson(client.ws, payload);
        });
    };
    const getRoundInfo = () => ({
        round: game.rounds,
        roundId: game.roundId,
        total: game.maxRounds,
        roundStartedAt: game.startTime,
        answerDeadlineAt: game.answerDeadlineAt,
    });
    const buildScoreboardPayload = () =>
        createScoreboardPayload({
            activeGameId: game.activeGameId,
            lastRoundDeltas: game.lastRoundDeltas,
            lastRoundOutcomes: game.lastRoundOutcomes,
            maxRounds: game.maxRounds,
            round: game.rounds,
            roundId: game.roundId,
            currentTrack: game.currentTrack,
            scoreboard: game.scoreboard,
            selections: game.selections,
            trivia: game.trivia,
        });
    const sendScoreboardState = (client, state) => {
        updateClientState(client, state, buildScoreboardPayload());
    };
    const setCurrentSelectionPayload = (payload) => {
        if (game.activeGameId === TRIVIA_GAME_ID) {
            game.trivia.currentPayload = payload;
            return;
        }
        game.selections = payload;
    };
    const getCurrentSelectionPayload = () =>
        buildSelectionPayload({
            activeGameId: game.activeGameId,
            trivia: game.trivia,
            selections: game.selections,
            roundInfo: getRoundInfo(),
        });
    function startSelectionPhase(predicate, payload, { resetScores = false } = {}) {
        if (closing) return;
        jobs.invalidate();
        clearRoundTimeout();
        game.roundId = randomUUID();
        game.startTime = Date.now();
        game.answerDeadlineAt = game.startTime + (timings.answerTimeoutMs ?? game.answerTimeoutMs);
        game.phase = SELECT_ANSWER;
        game.lastRoundDeltas = null;
        game.lastRoundOutcomes = null;
        const roundPayload = addRoundMetadata(payload, getRoundInfo());
        setCurrentSelectionPayload(roundPayload);
        broadcast(predicate, (client, id) => {
            client.answer = null;
            client.answerTime = 0;
            if (resetScores || !game.scoreboard[id]) {
                game.scoreboard[id] = { username: client.username, score: 0 };
            }
            updateClientState(client, SELECT_ANSWER, roundPayload);
        });
        setRoundTimeout(finalizeCurrentRound, game.answerDeadlineAt - Date.now());
    };
    function broadcast(predicate, cb) {
        clients.forEach((client, id) => {
            if (predicate(client)) {
                cb(client, id);
            }
        });
    };

    function clearRoundTimeout() {
        if (roundTimeout) {
            clearTimeout(roundTimeout);
            timers.delete(roundTimeout);
            roundTimeout = null;
        }
    }

    const getActiveLeader = () => findActiveLeader(clients, isActiveClient);

    const hasActiveLeader = () => Boolean(getActiveLeader());

    const getLeaderCandidates = () =>
        findLeaderCandidates(clients, isActiveClient, game.phase);

    const promoteNextLeader = async () => {
        if (clients.size === 0 || hasActiveLeader()) {
            return;
        }
        const candidates = getLeaderCandidates().sort(([a], [b]) => a - b);
        if (!candidates.length) {
            return;
        }
        const [, nextLeader] = candidates[0];
        clients.forEach((client) => {
            client.gameleader = false;
        });
        nextLeader.gameleader = true;
        broadcastPlayers();
        if (game.phase === SET_USERNAME || game.phase === SELECT_GAME) {
            game.phase = SELECT_GAME;
            sendGameList(nextLeader);
            return;
        }
        if (game.phase === SETUP) {
            if (game.activeGameId === SPOTIFY_GAME_ID) {
                await loadPlaylistsForClient(nextLeader);
                return;
            }
            if (game.activeGameId === TRIVIA_GAME_ID) {
                await sendTriviaSetup(nextLeader);
                return;
            }
            if (game.activeGameId === COLOURS_GAME_ID) {
                sendColoursSetup(nextLeader);
                return;
            }
        }
        if (game.phase === PLAY_AGAIN) {
            updateClientState(nextLeader, PLAY_AGAIN);
        }
    };

    const ensureLeaderAssigned = async () => {
        if (hasActiveLeader()) {
            return;
        }
        await promoteNextLeader();
    };

    const scheduleDisconnectedClientCleanup = (clientID, client) => {
        timers.delete(client.reconnectCleanup);
        cancelReconnectCleanup(client);
        markClientDisconnected(client);
        client.reconnectCleanup = scheduleTask(async () => {
            const removedColoursBanker =
                game.activeGameId === COLOURS_GAME_ID &&
                game.colours.bankerKey === playerKey(client.username);
            const result = removeDisconnectedClient({
                clients,
                clientID,
                client,
                scoreboard: game.scoreboard,
            });
            if (!result.removed) {
                return;
            }
            if (result.roomEmpty) {
                resetGameState();
                return;
            }
            if (
                game.activeGameId === COLOURS_GAME_ID &&
                [SELECT_ANSWER, SCOREBOARD].includes(game.phase) &&
                removeColoursPlayer(game.colours, client.username)
            ) {
                if (removedColoursBanker) {
                    game.colours.bankerAdvancedForRemoval = true;
                }
                if (game.phase === SELECT_ANSWER) {
                    if (removedColoursBanker || game.colours.skipped) {
                        showColoursScoreboard();
                    } else if (
                        game.colours.roundStage === 'betting' &&
                        haveAllEligiblePlayersBet(game.colours)
                    ) {
                        finishColoursBettingPhase();
                    } else {
                        broadcastColoursRoundState();
                    }
                } else if (game.phase === SCOREBOARD && canAdvanceColoursScoreboard()) {
                    await advanceFromScoreboard().catch((err) => {
                        console.error('[ERROR] Failed to advance Colours after removal.', err?.message || err);
                    });
                }
            }
            broadcastPlayers();
            if (!hasActiveLeader()) {
                await promoteNextLeader().catch((err) => {
                    console.error(
                        '[ERROR] Failed to promote leader after reconnect window expired.',
                        err?.message || err
                    );
                });
            }
        }, timings.reconnectGraceMs ?? CONNECTION_RECONNECT_GRACE_MS);
    };

    const ensureScoreboardEntry = (client) => {
        const clientId = client?.id;
        if (clientId === undefined || clientId === null) {
            return;
        }
        if (!game.scoreboard[clientId]) {
            game.scoreboard[clientId] = { username: client.username, score: 0 };
        }
    };

    const syncClientState = async (client) => {
        if (!client?.username) {
            updateClientState(client, SET_USERNAME);
            return;
        }
        if (game.phase === SET_USERNAME || game.phase === SELECT_GAME) {
            if (client.gameleader) {
                game.phase = SELECT_GAME;
                sendGameList(client);
                return;
            }
            updateClientState(client, READY);
            return;
        }
        if (game.phase === SETUP) {
            if (client.gameleader) {
                if (game.activeGameId === SPOTIFY_GAME_ID) {
                    await loadPlaylistsForClient(client);
                    return;
                }
                if (game.activeGameId === TRIVIA_GAME_ID) {
                    await sendTriviaSetup(client);
                    return;
                }
                if (game.activeGameId === COLOURS_GAME_ID) {
                    sendColoursSetup(client);
                    return;
                }
            }
            updateClientState(client, READY);
            return;
        }
        if (game.phase === SELECT_ANSWER) {
            if (game.activeGameId === COLOURS_GAME_ID) {
                sendColoursRoundState(client);
                return;
            }
            const payload = getCurrentSelectionPayload();
            if (payload) {
                ensureScoreboardEntry(client);
                if (client.answer) {
                    updateClientState(client, WAITING);
                } else {
                    updateClientState(client, SELECT_ANSWER, payload);
                }
                return;
            }
            updateClientState(client, READY);
            return;
        }
        if (game.phase === SCOREBOARD) {
            if (game.activeGameId === COLOURS_GAME_ID) {
                sendColoursScoreboardState(client, SCOREBOARD);
            } else {
                sendScoreboardState(client, SCOREBOARD);
            }
            return;
        }
        if (game.phase === GAME_OVER) {
            if (game.activeGameId === COLOURS_GAME_ID) {
                sendColoursScoreboardState(client, GAME_OVER);
            } else {
                sendScoreboardState(client, GAME_OVER);
            }
            return;
        }
        if (game.phase === PLAY_AGAIN) {
            if (client.gameleader) {
                updateClientState(client, PLAY_AGAIN);
            } else {
                updateClientState(client, READY);
            }
            return;
        }
        updateClientState(client, READY);
    };

    function scoreCurrentRound() {
        const result = scoreRound({
            activeGameId: game.activeGameId,
            triviaAnswer: game.trivia.correctAnswer,
            currentTrack: game.currentTrack,
            correctOptionId: game.correctOptionId,
            clients,
            scoreboard: game.scoreboard,
            waitingState: WAITING,
        });
        game.scoreboard = result.scoreboard;
        game.lastRoundDeltas = result.deltas;
        game.lastRoundOutcomes = result.outcomes;
    }

    function finalizeCurrentRound() {
        if (game.phase !== SELECT_ANSWER) {
            return false;
        }
        clearRoundTimeout();
        scoreCurrentRound();
        game.phase = SCOREBOARD;
        broadcast(
            (client) =>
                isActiveClient(client) &&
                (client.state === SELECT_ANSWER || client.state === WAITING),
            (client) => {
                updateClientState(client, SCOREBOARD, buildScoreboardPayload());
            }
        );
        return true;
    }

    async function advanceFromScoreboard() {
        const canAdvance = game.activeGameId === COLOURS_GAME_ID
            ? canAdvanceColoursScoreboard()
            : canAdvancePastState(clients, SCOREBOARD, isActiveClient);
        if (
            game.phase !== SCOREBOARD ||
            scoreboardTransitionInProgress || jobs.has('game') ||
            !canAdvance
        ) {
            return false;
        }

        scoreboardTransitionInProgress = true;
        try {
            if (game.activeGameId === COLOURS_GAME_ID) {
                const winner = getColoursWinner(game.colours);
                if (winner) {
                    game.phase = GAME_OVER;
                    broadcast(
                        (client) => isActiveClient(client) && client.username,
                        (client) => sendColoursScoreboardState(client, GAME_OVER)
                    );
                    setRoundTimeout(() => {
                    if (game.phase !== GAME_OVER) return;
                    game.phase = PLAY_AGAIN;
                    broadcast(
                        (client) => isActiveClient(client) && client.gameleader,
                        (client) => updateClientState(client, PLAY_AGAIN)
                    );

                    }, timings.gameOverDisplayMs ?? GAME_OVER_DISPLAY_MS);
                    return true;
                }
                if (game.colours.bankerAdvancedForRemoval) {
                    game.colours.bankerAdvancedForRemoval = false;
                } else {
                    advanceColoursTurn(game.colours);
                }
                startColoursRound();
                return true;
            }
            if (game.rounds >= game.maxRounds) {
                game.phase = GAME_OVER;
                broadcast(
                    (client) => isActiveClient(client) && client.state === WAITING,
                    (client) => {
                        sendScoreboardState(client, GAME_OVER);
                    }
                );
                setRoundTimeout(() => {
                if (game.phase !== GAME_OVER) return;
                game.phase = PLAY_AGAIN;
                broadcast(
                    (client) =>
                        isActiveClient(client) &&
                        client.state === GAME_OVER &&
                        client.gameleader,
                    (client) => {
                        updateClientState(client, PLAY_AGAIN);
                    }
                );

                }, timings.gameOverDisplayMs ?? GAME_OVER_DISPLAY_MS);
                return true;
            }

            if (game.activeGameId === TRIVIA_GAME_ID) {
                game.rounds += 1;
                game.trivia.index = game.rounds - 1;
                await startTriviaRound((client) => client.state === WAITING);
                return true;
            }
            try {
                advanceTrackAndStart((client) => client.state === WAITING, { round: game.rounds + 1 });
            } catch (err) {
                console.error(
                    '[ERROR] Failed to advance Spotify round.',
                    err?.message || err?.response?.data || err
                );
                await resetToSetupWithError(
                    err?.message || 'Unable to advance the Spotify round.'
                );
            }
            return true;
        } finally {
            scoreboardTransitionInProgress = false;
        }
    }

    function resetRoundState() {
        jobs.invalidate();
        resetRoundStateState(game, clearRoundTimeout);
    }

    function resetGameState() {
        jobs.invalidate();
        resetRoomState(game, clearRoundTimeout);
    }

    function resetActiveGameData({ preserveSetup = false } = {}) {
        jobs.invalidate();
        resetActiveGameDataState(game, clearRoundTimeout);
        if (!preserveSetup) game.setupId = randomUUID();
    }

    async function returnRoomToGameSelect() {
        resetActiveGameData();
        game.activeGameId = null;
        game.phase = SELECT_GAME;
        await ensureLeaderAssigned();
        broadcast((client) => isActiveClient(client), (client) => {
            if (client.gameleader) {
                sendGameList(client);
            } else {
                updateClientState(client, READY);
            }
        });
        broadcastPlayers();
    }

    async function resetToSetupWithError(errorMessage) {
        resetActiveGameData({ preserveSetup: true });
        game.phase = SETUP;
        const leader = getActiveLeader();
        broadcast(
            (client) => isActiveClient(client) && !client.gameleader,
            (client) => {
                updateClientState(client, READY);
            }
        );
        if (!leader) {
            return;
        }
        if (game.activeGameId === SPOTIFY_GAME_ID) {
            await loadPlaylistsForClient(leader, errorMessage);
            return;
        }
        if (game.activeGameId === TRIVIA_GAME_ID) {
            await sendTriviaSetup(leader, errorMessage);
            return;
        }
        if (game.activeGameId === COLOURS_GAME_ID) {
            sendColoursSetup(leader, errorMessage);
            return;
        }
        updateClientState(leader, READY);
    }

    async function handleSetUsername(client, message) {
        const { username, resumeToken } = message;
        const trimmed = normalizeUsername(username);
        if (!trimmed) {
            return;
        }
        const existingEntry = findUsernameConflict(clients, client.id, trimmed);
        if (existingEntry) {
            const [existingId, existingClient] = existingEntry;
            if (!isValidResumeToken(existingClient.resumeToken, resumeToken)) {
                sendUsernameError(
                    client,
                    getUsernameConflictMessage(existingClient, isActiveClient)
                );
                return;
            }
            // The old socket may still be open during a resume. Its close
            // handler cannot cancel jobs after the old client is removed.
            if (existingClient.gameleader && [SETUP, PLAY_AGAIN].includes(game.phase)) jobs.invalidate();
            timers.delete(existingClient.reconnectCleanup);
            applyResumeHandoff({
                clients,
                existingId,
                existingClient,
                newClient: client,
                username: trimmed,
                scoreboard: game.scoreboard,
            });
        }
        client.username = trimmed;
        client.resumeToken = createResumeToken();
        if (!client.gameleader) {
            await ensureLeaderAssigned();
        }
        sendSession(client);
        await syncClientState(client);
        broadcastPlayers();
        if (game.phase === SELECT_ANSWER) {
            if (game.activeGameId === COLOURS_GAME_ID) {
                if (
                    game.colours.roundStage === 'betting' &&
                    haveAllEligiblePlayersBet(game.colours)
                ) {
                    finishColoursBettingPhase();
                }
            } else if (canAdvancePastState(clients, SELECT_ANSWER, isActiveClient)) {
                finalizeCurrentRound();
            }
        } else if (
            game.phase === SCOREBOARD &&
            (game.activeGameId === COLOURS_GAME_ID
                ? canAdvanceColoursScoreboard()
                : canAdvancePastState(clients, SCOREBOARD, isActiveClient))
        ) {
            await advanceFromScoreboard();
        }
    }

    async function handleGameSelect(client, cfg) {
        if (!client.gameleader) {
            return;
        }
        const gameId = cfg?.gameId;
        if (!gameId) {
            return;
        }
        const selectedGame = GAME_CATALOG.find((entry) => entry.id === gameId);
        if (!selectedGame) {
            return;
        }
        if (selectedGame.id === SPOTIFY_GAME_ID && !isSpotifyReady()) {
            sendGameList(client);
            return;
        }
        resetActiveGameData();
        game.activeGameId = selectedGame.id;
        game.phase = SETUP;
        const handler = GAME_HANDLERS[game.activeGameId];
        if (handler?.setup) {
            await handler.setup(client);
            return;
        }
        updateClientState(client, READY);
    }

    async function handleSetup(client, cfg) {
        if (!client.gameleader) {
            return;
        }
        if (![SPOTIFY_GAME_ID, TRIVIA_GAME_ID, COLOURS_GAME_ID].includes(game.activeGameId)) {
            return;
        }
        if (!cfg) {
            return;
        }
        if (jobs.has('game')) {
            sendJson(client.ws, { type: 'protocol_error', message: 'The game is already starting. Please wait.' });
            return;
        }
        const predicate = (entry) => entry.state === READY || entry.state === SETUP;
        if (game.activeGameId === SPOTIFY_GAME_ID) await spotifyController.setup(client, cfg, predicate);
        else if (game.activeGameId === TRIVIA_GAME_ID) await triviaController.setup(client, cfg, predicate);
        else coloursController.setupColoursGame(client, cfg);
    }

    function handleSelectAnswer(client, payload, receivedAt) {
        if (!payload) {
            return;
        }
        if (game.activeGameId === COLOURS_GAME_ID) { coloursController.handleColoursAnswer(client, payload, receivedAt); return; }
        const answeredAt = receivedAt;
        if (isDeadlineExpired(game.answerDeadlineAt, answeredAt)) {
            finalizeCurrentRound();
            return;
        }
        const accepted = applyAnswerSubmission({
            activeGameId: game.activeGameId,
            answeredAt,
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

        if (canAdvancePastState(clients, SELECT_ANSWER, isActiveClient)) {
            finalizeCurrentRound();
        }
    }

    async function handleScoreboard(client) {
        client.state = WAITING;
        await advanceFromScoreboard();
    }

    async function handlePlayAgain(client, message) {
        if (message.type === 'setup_game') {
            if (!canSetupAgain(client, game.activeGameId)) {
                return;
            }
            resetActiveGameData();
            game.phase = SETUP;
            broadcast(isPostGameClient, (c) => {
                if (!c.gameleader) {
                    updateClientState(c, READY);
                }
            });
            if (game.activeGameId === SPOTIFY_GAME_ID) {
                await loadPlaylistsForClient(client);
                return;
            }
            if (game.activeGameId === TRIVIA_GAME_ID) {
                await sendTriviaSetup(client);
                return;
            }
            if (game.activeGameId === COLOURS_GAME_ID) {
                sendColoursSetup(client);
            }
            return;
        }
        if (message.type === 'play_again') {
            if (jobs.has('game')) return;
            const coloursStartingCashCents = game.colours.startingCashCents;
            const coloursBetTimeoutMs = game.colours.betTimeoutMs;
            resetRoundState();
            if (game.activeGameId === COLOURS_GAME_ID) {
                const usernames = [...clients.values()]
                    .filter((entry) => isActiveClient(entry) && entry.username)
                    .map((entry) => entry.username);
                if (usernames.length < 2) {
                    game.phase = SETUP;
                    broadcast(
                        (entry) => isActiveClient(entry) && !entry.gameleader,
                        (entry) => updateClientState(entry, READY)
                    );
                    sendColoursSetup(client, 'At least two connected players are required.');
                    return;
                }
                game.colours = initializeColoursGame(
                    usernames,
                    coloursStartingCashCents,
                    undefined,
                    coloursBetTimeoutMs
                );
                startColoursRound();
                return;
            }
            if (game.activeGameId === TRIVIA_GAME_ID) {
                game.rounds = 1;
                startTriviaGame(
                    isPostGameClient,
                    { resetScores: true }
                );
                return;
            }
            try {
                await advanceTrackAndStart(isPostGameClient, { resetScores: true });
            } catch (error) {
                await resetToSetupWithError(error.message || 'Unable to restart the Spotify game.');
            }
            return;
        }
        if (message.type === 'new_game') {
            if (!canStartNewGame(client)) {
                return;
            }
            await returnRoomToGameSelect();
        }
    }

    // on client connection
    wss.on('connection', (ws, req) => {
        attachSocketHeartbeat(ws);
        const remoteAddress = req?.socket?.remoteAddress || 'unknown';
        const userAgent = req?.headers?.['user-agent'] || 'unknown';
        const forwardedFor = req?.headers?.['x-forwarded-for'] || '';

        const clientID = clientIDCounter++;
        enqueueRoom(() => { clients.set(clientID, createClientRecord({ id: clientID, ws })); broadcastPlayers(); });
        console.log(
            `[ws] Connected (id: ${clientID}). Waiting for username. IP=${remoteAddress} UA=${userAgent} ${forwardedFor ? `XFF=${forwardedFor}` : ''}`
        );

        ws.on('error', (err) => {
            console.error(`[ws] Error (id: ${clientID}).`, err?.message || err);
        });

        let pendingMessages = 0;
        ws.on('message', (raw, binary) => {
            const receivedAt = Date.now();
            const message = parseClientMessage(raw, binary);
            if (!message) { sendJson(ws, { type: 'protocol_error', message: 'Invalid game message.' }); return; }
            if (++pendingMessages > 32) { ws.close(1008, 'Too many pending messages'); return; }
            enqueueRoom(async () => {
                const client = clients.get(clientID);
                if (!client || client.ws !== ws) return;
                const reject = () => sendJson(ws, { type: 'protocol_error', message: 'This action is no longer available. Refresh the current game state.' });
                if (message.roundId && message.roundId !== game.roundId) { reject(); return; }
                switch (client.state) {
                    case SET_USERNAME: if (message.type === 'set_username') await handleSetUsername(client, message); else reject(); break;
                    case SELECT_GAME: if (message.type === 'select_game') await handleGameSelect(client, message); else reject(); break;
                    case SETUP: if (message.type === 'start_game') await handleSetup(client, message.settings); else reject(); break;
                    case SELECT_ANSWER:
                        if (['answer', 'colours_bet', 'colours_choice'].includes(message.type)) handleSelectAnswer(client, message, receivedAt); else reject();
                        break;
                    case SCOREBOARD: if (message.type === 'ready') await handleScoreboard(client); else reject(); break;
                    case PLAY_AGAIN:
                        if (['play_again', 'setup_game', 'new_game'].includes(message.type)) await handlePlayAgain(client, message); else reject();
                        break;
                    default: reject();
                }
            }).finally(() => { pendingMessages--; });
        });

        // on client close
        ws.on('close', (code, reason) => { enqueueRoom(async () => {
            const reasonText = reason ? reason.toString() : '';
            console.log(
                `[ws] Disconnected (id: ${clientID}). Code=${code}${reasonText ? ` Reason=${reasonText}` : ''}`
            );
            const disconnectedClient = clients.get(clientID);
            if (!disconnectedClient) {
                return;
            }
            const wasLeader = disconnectedClient?.gameleader;
            if (wasLeader && [SETUP, PLAY_AGAIN].includes(game.phase)) jobs.invalidate();
            scheduleDisconnectedClientCleanup(clientID, disconnectedClient);
            broadcastPlayers();
            if (game.phase === SELECT_ANSWER) {
                if (game.activeGameId === COLOURS_GAME_ID) {
                    if (
                        game.colours.roundStage === 'betting' &&
                        haveAllEligiblePlayersBet(game.colours)
                    ) {
                        finishColoursBettingPhase();
                    }
                } else if (canAdvancePastState(clients, SELECT_ANSWER, isActiveClient)) {
                    finalizeCurrentRound();
                }
            } else if (
                game.phase === SCOREBOARD &&
                (game.activeGameId === COLOURS_GAME_ID
                    ? canAdvanceColoursScoreboard()
                    : canAdvancePastState(clients, SCOREBOARD, isActiveClient))
            ) {
                await advanceFromScoreboard().catch((err) => {
                    console.error(
                        '[ERROR] Failed to advance after a scoreboard disconnect.',
                        err?.message || err
                    );
                });
            }
            if (wasLeader || !hasActiveLeader()) {
                await promoteNextLeader().catch((err) => {
                    console.error(
                        '[ERROR] Failed to promote leader after disconnect.',
                        err?.message || err
                    );
                });
            }
        }); });
    });

    const refreshSpotifyAvailability = () => {
        const publish = () => broadcast(
            (client) =>
                isActiveClient(client) &&
                client.gameleader &&
                client.state === SELECT_GAME && game.phase === SELECT_GAME,
            (client) => sendGameList(client)
        );
        jobs.run('spotify-auth', () => refreshAccessToken(5000), publish, {
            scope: 'server', fail: (error) => { console.error('[spotify]', error.message); publish(); },
        });
    };

    async function startServer() {
        await new Promise((resolve, reject) => {
            const handleError = (err) => {
                server.off('listening', handleListening);
                reject(err);
            };
            const handleListening = () => {
                server.off('error', handleError);
                console.log(`[server] Listening on http://${host}:${server.address().port}`);
                resolve();
            };
            server.once('error', handleError);
            server.once('listening', handleListening);
            server.listen(port, host);
        });

        if (!spotifyConfigured || closing) {
            return;
        }
        refreshSpotifyAvailability();
        if (closing) return;
        refreshInterval = setInterval(
            refreshSpotifyAvailability,
            timings.spotifyRefreshMs ?? REFRESH_FREQUENCY_MINUTES * 60 * 1000
        );
    }


    async function close() {
        if (closeInFlight) return closeInFlight;
        closing = true;
        jobs.close();
        spotify.cancelPendingRequests?.();
        stopHeartbeat();
        clearInterval(refreshInterval);
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        for (const client of clients.values()) cancelReconnectCleanup(client);
        closeInFlight = (async () => {
            for (const socket of wss.clients) socket.terminate();
            await new Promise((resolve) => wss.close(resolve));
            server.closeAllConnections?.();
            if (server.listening) await new Promise((resolve) => server.close(resolve));
            await roomQueue(() => {});
            clients.clear();
        })();
        return closeInFlight;
    }
    return { app, server, start: startServer, close };
}
module.exports = { createGameHubServer };
