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
const { advanceColoursTurn, createColoursState, haveAllEligiblePlayersBet, isColoursMatchOver, playerKey, removeColoursPlayer } = require('./colours');
const {
    cancelReconnectCleanup,
    createClientRecord,
    markClientDisconnected,
    removeDisconnectedClient,
} = require('./clientLifecycle');
const {
    applyResumeHandoff,
    transferPlayerScore,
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
    MINES_GAME_ID,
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
    buildRoundWaitingPayload,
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
    SET_USERNAME, LOBBY, SESSION_OVER,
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
const { canBuyIn, createMatchPot } = require('./matchPot');
const { createRoomSession } = require('./roomSession');
const { createRoomWallet } = require('./roomWallet');
const { createMinesController } = require('./minesController');
const { createColoursController } = require('./coloursController');

function createGameHubServer({ config = {}, spotify = require('./spotify'), triviaApi = require('./trivia'), timings = {}, wallet = createRoomWallet(), saveSession } = {}) {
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
    const session = createRoomSession(wallet, saveSession);
    let pot;
    let buyInCents = 0;
    const submissions = new Map();
    let clientIDCounter = 0;
    const game = {
        activeGameId: null,
        setupId: randomUUID(),
        playlist: [],
        selections: null,
        spotifyAdvanceError: '',
        scoreboard: {},
        rounds: 1,
        maxRounds: 0,
        startTime: 0,
        answerDeadlineAt: 0,
        answerTimeoutMs: ROUND_ANSWER_TIMEOUT_MS,
        phase: LOBBY,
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
        }).map(item => item.id === MINES_GAME_ID && session.survival ? {
            ...item, description: 'Dodge the mine. The last survivor takes the entire pot.',
        } : item),
    });
    const sendGameList = (client) =>
        updateClientState(client, client.gameleader ? SELECT_GAME : READY, buildGameListPayload());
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
    const coloursController = createColoursController({ game, clients, isActiveClient, broadcast, broadcastPlayers, clearRoundTimeout, setRoundTimeout, wallet, settleGame, checkSessionWinner });
    const { getColoursPlayer, sendColoursSetup, sendColoursRoundState, broadcastColoursRoundState, sendColoursScoreboardState, showColoursScoreboard, startColoursRound, finishColoursBettingPhase, finalizeColoursRound } = coloursController;
    const mines = createMinesController({ game, clients, isActiveClient, broadcast, broadcastPlayers,
        clearRoundTimeout, setRoundTimeout, timings, wallet, session, settleGame, checkSessionWinner });
    const GAME_HANDLERS = {
        [MINES_GAME_ID]: mines,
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
    function buildPlayerListPayload() {
        const roster = createPlayerListPayload(clients, isActiveClient, wallet);
        if (game.phase === SELECT_GAME) {
            for (const player of roster.players) {
                const vote = clients.get(player.id)?.vote;
                if (vote && player.isConnected && !player.isLeader) player.vote = vote;
            }
        }
        const watching = name => {
            if (game.phase !== SELECT_ANSWER) return false;
            if (game.activeGameId === MINES_GAME_ID) return !game.mines.players.some(p => playerKey(p) === playerKey(name));
            if (game.activeGameId === COLOURS_GAME_ID) return !game.colours.players[playerKey(name)]?.balanceCents;
            return !pot?.eligible(name);
        };
        const payload = session.describe(roster, game.mines?.pot ?? pot, watching);
        if (game.phase === SCOREBOARD) {
            for (const player of roster.players) {
                const client = clients.get(player.id);
                if (!player.isConnected || !player.username) continue;
                // null identifies a viewer who can watch the results without holding up the room.
                player.scoreboardReady = isConnectedParticipant(client) ? client.state === WAITING : null;
                if (player.scoreboardReady === true) player.status = 'Ready';
            }
        }
        if (game.phase === SETUP && game.activeGameId) {
            payload.room.setupName = GAME_CATALOG.find(item => item.id === game.activeGameId).name;
        }
        return payload;
    }
    function broadcastPlayers() {
        const payload = buildPlayerListPayload();
        broadcast((client) => isActiveClient(client), (client) => {
            sendJson(client.ws, payload);
        });
    };
    function showRoomState(phase) {
        game.phase = phase;
        broadcast(c => isActiveClient(c) && c.username, c => updateClientState(c, phase));
        broadcastPlayers();
    }

    function finishSession(summary, winner) {
        resetActiveGameData();
        game.activeGameId = null;
        session.finish(summary, winner);
        showRoomState(SESSION_OVER);
    }

    function settleGame(gameId) {
        if (session.settle(gameId)) return true;
        finishSession('This result could not be verified or saved. The last settled balances have been restored. Check the host server log.');
        return false;
    }

    function checkSessionWinner(summary) {
        if (!session.running || !session.survival) return;
        const remaining = session.remaining();
        if (remaining.length === 1) finishSession(summary, remaining[0]);
    }

    function roomCommand(client, message) {
        const fail = message => sendJson(client.ws, { type: 'protocol_error', message });
        if (!client.username) return fail('Join the lobby first.');
        if (message.type === 'set_entry' && game.phase === LOBBY) {
            if (!session.enter(client.username, message.cents)) return fail('Enter a positive starting balance.');
            return broadcastPlayers();
        }
        if (!client.gameleader) return fail('Only the leader can do that.');
        if (game.phase === LOBBY && message.type === 'choose_mode') {
            session.choose(message.mode);
            return broadcastPlayers();
        }
        if (game.phase === LOBBY && message.type === 'start_session') {
            const names = [...clients.values()].filter(c => c.username && isActiveClient(c)).map(c => c.username);
            const error = session.start(names);
            if (error) return fail(error);
            triviaController.resetHistory();
            return returnRoomToGameSelect();
        }
        if (message.type === 'end_session' && session.running) {
            return finishSession('The leader ended the session. Unfinished match buy-ins were returned.');
        }
        if (message.type === 'open_lobby' && game.phase === SESSION_OVER) {
            session.reset();
            return showRoomState(LOBBY);
        }
        return fail('That action is unavailable right now.');
    }

    const getRoundInfo = () => ({
        round: game.rounds,
        roundId: game.roundId,
        total: game.maxRounds,
        roundStartedAt: game.startTime,
        answerDeadlineAt: game.answerDeadlineAt,
    });
    const buildScoreboardPayload = () => ({
        ...createScoreboardPayload({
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
        }),
        ...(game.spotifyAdvanceError ? { error: game.spotifyAdvanceError } : {}),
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
    const sendRoundWaitingState = (client, selection) => {
        updateClientState(client, WAITING, buildRoundWaitingPayload({
            gameId: game.activeGameId,
            roundInfo: getRoundInfo(),
            selection,
            answer: client.answer,
            potCents: pot.total,
        }));
    };
    const matchPlayers = predicate => [...clients.values()]
        .filter(c => predicate(c) && isActiveClient(c) && c.username && (!session.survival || wallet.balance(c.username) > 0))
        .map(c => c.username);
    const buyInError = 'A paid match needs two or more players and everyone must afford the buy-in. Lower it or earn money in Mines.';

    function startSelectionPhase(predicate, payload, { resetScores = false } = {}) {
        if (closing) return;
        jobs.invalidate();
        clearRoundTimeout();
        game.roundId = randomUUID();
        game.startTime = Date.now();
        game.answerDeadlineAt = game.startTime + (timings.answerTimeoutMs ?? game.answerTimeoutMs);
        game.phase = SELECT_ANSWER;
        game.spotifyAdvanceError = '';
        if (resetScores) {
            pot = createMatchPot(wallet, matchPlayers(predicate), buyInCents);
            if (!pot) return resetToSetupWithError(buyInError);
        }
        submissions.clear();
        game.lastRoundDeltas = null;
        game.lastRoundOutcomes = null;
        const roundPayload = addRoundMetadata({ ...payload, potCents: pot.total }, getRoundInfo());
        setCurrentSelectionPayload(roundPayload);
        // A disconnected player may still have a previous round's answer in their record.
        for (const client of clients.values()) {
            client.answer = null;
            client.answerTime = 0;
        }
        broadcast(client => isActiveClient(client) && client.username && predicate(client), (client, id) => {
            if (!pot.eligible(client.username)) return sendRoundWaitingState(client, roundPayload);
            if (resetScores || !game.scoreboard[id]) {
                game.scoreboard[id] = { username: client.username, score: 0 };
            }
            updateClientState(client, SELECT_ANSWER, roundPayload);
        });
        broadcastPlayers();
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
        nextLeader.vote = undefined;
        broadcastPlayers();
        if (game.phase === LOBBY || game.phase === SESSION_OVER) {
            updateClientState(nextLeader, game.phase);
            return;
        }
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
            if (game.activeGameId === MINES_GAME_ID) return mines.setup(nextLeader);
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
        const cleanup = async () => {
            if (clients.get(clientID) !== client) return;
            // A locked Colours bet must survive until the banker chooses or times out.
            if (game.activeGameId === COLOURS_GAME_ID && game.phase === SELECT_ANSWER &&
                game.colours.roundStage === 'banker_choice' &&
                [game.colours.bankerKey, game.colours.bettorKey].includes(playerKey(client.username))) {
                const remaining = game.colours.betDeadlineAt - Date.now();
                if (remaining > 0) {
                    client.reconnectCleanup = scheduleTask(cleanup, remaining + 1);
                    return;
                }
                finalizeColoursRound();
            }
            const removedColoursBanker =
                game.activeGameId === COLOURS_GAME_ID &&
                game.colours.bankerKey === playerKey(client.username);
            const result = removeDisconnectedClient({
                clients,
                clientID,
                client,
                // A paid entry stays in the running even after the connection expires.
                scoreboard: pot?.total ? undefined : game.scoreboard,
            });
            if (!result.removed) {
                return;
            }
            session.disconnect(client);
            if (result.roomEmpty) {
                resetGameState();
                return;
            }
            // No quiz players remain, even within the reconnect window. Release the pot
            // and let the remaining viewers select a new game.
            if (pot && [SELECT_ANSWER, SCOREBOARD].includes(game.phase)
                && ![...clients.keys()].some(id => Object.hasOwn(game.scoreboard, id))) {
                await returnRoomToGameSelect();
                return;
            }
            if (game.activeGameId === MINES_GAME_ID && game.phase === SELECT_ANSWER) {
                const survivors = new Set(game.mines.players.map(playerKey));
                if (game.mines.pot && survivors.has(playerKey(client.username)) &&
                    ![...clients.values()].some(c => isActiveClient(c) && survivors.has(playerKey(c.username)))) {
                    // Cleanup order must never choose a paid winner when everyone leaves.
                    await returnRoomToGameSelect();
                    return;
                }
                mines.remove(client.username);
            }
            if (
                game.activeGameId === COLOURS_GAME_ID &&
                [SELECT_ANSWER, SCOREBOARD].includes(game.phase) &&
                removeColoursPlayer(game.colours, client.username)
            ) {
                if (!game.colours.playerOrder.length) return returnRoomToGameSelect();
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
                } else if (game.phase === SCOREBOARD) {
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
        };
        client.reconnectCleanup = scheduleTask(cleanup, timings.reconnectGraceMs ?? CONNECTION_RECONNECT_GRACE_MS);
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
        if (game.phase === LOBBY || game.phase === SESSION_OVER) {
            updateClientState(client, game.phase);
            return;
        }
        if (game.phase === SET_USERNAME || game.phase === SELECT_GAME) {
            sendGameList(client);
            return;
        }
        if (game.activeGameId === MINES_GAME_ID && [SELECT_ANSWER, GAME_OVER].includes(game.phase)) {
            return mines.send(client);
        }
        if (game.phase === SETUP) {
            if (client.gameleader) {
                if (game.activeGameId === MINES_GAME_ID) return mines.setup(client);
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
                if (!pot.eligible(client.username)) return sendRoundWaitingState(client, payload);
                ensureScoreboardEntry(client);
                const submission = submissions.get(playerKey(client.username));
                if (submission) {
                    client.answer = submission.optionId;
                    client.answerTime = submission.answerTime;
                    sendRoundWaitingState(client, payload);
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
            // Keep the scoreboard visible while restoring a previously accepted Ready.
            if (client.readyRoundId === game.roundId || jobs.has('game')) client.state = WAITING;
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
            submissions,
            scoreboard: game.scoreboard,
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
        pot.update(game.scoreboard, game.rounds >= game.maxRounds);
        if (game.rounds >= game.maxRounds && !settleGame(game.activeGameId)) return false;
        game.phase = SCOREBOARD;
        broadcast(
            (client) =>
                isActiveClient(client) &&
                (client.state === SELECT_ANSWER || client.state === WAITING),
            (client) => {
                updateClientState(client, SCOREBOARD, buildScoreboardPayload());
            }
        );
        broadcastPlayers();
        if (game.rounds >= game.maxRounds && session.survival) {
            const answer = buildScoreboardPayload().roundResult?.answer;
            checkSessionWinner(answer ? 'Final answer: ' + answer : 'The final match pot has been paid.');
        }
        return true;
    }

    function isConnectedParticipant(client) {
        if (!client.username || !isActiveClient(client)) return false;
        if (game.activeGameId === COLOURS_GAME_ID) return Boolean(getColoursPlayer(client));
        return Boolean(game.scoreboard[client.id] && pot?.eligible(client.username));
    }

    function restoreSpotifyScoreboard(error) {
        game.spotifyAdvanceError = error;
        for (const client of clients.values()) client.readyRoundId = null;
        broadcast(
            client => isActiveClient(client) && client.username && [WAITING, SCOREBOARD].includes(client.state),
            client => sendScoreboardState(client, SCOREBOARD)
        );
        broadcastPlayers();
    }

    async function advanceFromScoreboard() {
        if (game.phase !== SCOREBOARD || scoreboardTransitionInProgress || jobs.has('game')) return false;
        if (!canAdvancePastState(clients, SCOREBOARD, isConnectedParticipant)) return false;

        scoreboardTransitionInProgress = true;
        try {
            if (game.activeGameId === COLOURS_GAME_ID) {
                if (isColoursMatchOver(game.colours)) {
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
            // Spectators see the scores but need not confirm before the next round.
            broadcast(c => isActiveClient(c) && c.state === SCOREBOARD && !isConnectedParticipant(c), c => { c.state = WAITING; });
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
            advanceTrackAndStart(
                (client) => client.state === WAITING || client.state === SCOREBOARD,
                { round: game.rounds + 1, onFailure: restoreSpotifyScoreboard }
            );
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
        pot = null;
        session.reset();
        game.phase = LOBBY;
        submissions.clear();
    }

    function resetActiveGameData({ preserveSetup = false } = {}) {
        jobs.invalidate();
        pot?.refund();
        game.mines?.pot?.refund();
        pot = null;
        buyInCents = 0;
        resetActiveGameDataState(game, clearRoundTimeout);
        if (!preserveSetup) game.setupId = randomUUID();
    }

    async function returnRoomToGameSelect() {
        resetActiveGameData();
        game.activeGameId = null;
        game.phase = SELECT_GAME;
        for (const client of clients.values()) client.vote = undefined;
        await ensureLeaderAssigned();
        broadcast(client => isActiveClient(client) && client.username, sendGameList);
        broadcastPlayers();
    }

    async function resetToSetupWithError(errorMessage) {
        resetActiveGameData({ preserveSetup: true });
        game.phase = SETUP;
        const leader = getActiveLeader();
        broadcastPlayers();
        broadcast(
            (client) => isActiveClient(client) && client.username && !client.gameleader,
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
        const reservation = session.reservation(trimmed);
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
            client.vote = existingClient.vote;
            applyResumeHandoff({
                clients,
                existingId,
                existingClient,
                newClient: client,
                username: trimmed,
                scoreboard: game.scoreboard,
                lastRoundDeltas: game.lastRoundDeltas,
                lastRoundOutcomes: game.lastRoundOutcomes,
            });
        } else if (reservation) {
            if (!isValidResumeToken(reservation.resumeToken, resumeToken)) {
                return sendUsernameError(client, 'That name is reserved for this session. Rejoin from the original tab or choose another name.');
            }
            transferPlayerScore(reservation.id, client.id, trimmed, game);
        }
        client.username = trimmed;
        session.join(trimmed);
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
            } else if (game.activeGameId !== MINES_GAME_ID && canAdvancePastState(clients, SELECT_ANSWER, isConnectedParticipant)) {
                finalizeCurrentRound();
            }
        } else if (game.phase === SCOREBOARD) {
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
        broadcast(c => isActiveClient(c) && c.username && !c.gameleader, c => updateClientState(c, READY));
        const handler = GAME_HANDLERS[game.activeGameId];
        if (handler?.setup) {
            await handler.setup(client);
            broadcastPlayers();
            return;
        }
        updateClientState(client, READY);
    }

    async function handleSetup(client, cfg) {
        if (!client.gameleader) {
            return;
        }
        if (!GAME_HANDLERS[game.activeGameId]) {
            return;
        }
        if (!cfg) {
            return;
        }
        if (jobs.has('game')) {
            sendJson(client.ws, { type: 'protocol_error', message: 'The game is already starting. Please wait.' });
            return;
        }
        buyInCents = [TRIVIA_GAME_ID, SPOTIFY_GAME_ID].includes(game.activeGameId) ? cfg.buyInCents ?? 0 : 0;
        const predicate = (entry) => entry.state === READY || entry.state === SETUP;
        if (session.survival && [TRIVIA_GAME_ID, SPOTIFY_GAME_ID].includes(game.activeGameId) && buyInCents <= 0) {
            return resetToSetupWithError('Choose a positive buy-in in Last Player Standing.');
        }
        if (!canBuyIn(wallet, matchPlayers(predicate), buyInCents)) return resetToSetupWithError(buyInError);
        if (game.activeGameId === SPOTIFY_GAME_ID) await spotifyController.setup(client, cfg, predicate);
        else if (game.activeGameId === TRIVIA_GAME_ID) await triviaController.setup(client, cfg, predicate);
        else if (game.activeGameId === MINES_GAME_ID) mines.start(client, cfg.buyInCents);
        else coloursController.setupColoursGame(client, cfg);
    }

    function handleSelectAnswer(client, payload, receivedAt) {
        if (!payload) {
            return;
        }
        if (game.activeGameId === MINES_GAME_ID) return;
        if (game.activeGameId === COLOURS_GAME_ID) { coloursController.handleColoursAnswer(client, payload, receivedAt); return; }
        const answeredAt = receivedAt;
        if (isDeadlineExpired(game.answerDeadlineAt, answeredAt)) {
            finalizeCurrentRound();
            return;
        }
        const key = playerKey(client.username);
        const selection = getCurrentSelectionPayload();
        const accepted = applyAnswerSubmission({
            activeGameId: game.activeGameId,
            answeredAt,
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
        submissions.set(key, { optionId: client.answer, answerTime: client.answerTime });
        sendRoundWaitingState(client, selection);

        if (canAdvancePastState(clients, SELECT_ANSWER, isConnectedParticipant)) {
            finalizeCurrentRound();
        } else {
            broadcastPlayers();
        }
    }

    async function handleScoreboard(client) {
        client.state = WAITING;
        client.readyRoundId = game.roundId;
        broadcastPlayers();
        await advanceFromScoreboard();
    }

    async function handlePlayAgain(client, message) {
        if (!client.gameleader) return;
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
            if (game.activeGameId === MINES_GAME_ID) return mines.setup(client);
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
            const replay = entry => isPostGameClient(entry) || entry.state === READY;
            if (!canBuyIn(wallet, matchPlayers(replay), buyInCents)) return resetToSetupWithError(buyInError);
            resetRoundState();
            if (game.activeGameId === MINES_GAME_ID) return mines.start(client, game.mines?.buyInCents);
            if (game.activeGameId === COLOURS_GAME_ID) return coloursController.startMatch(client, game.colours);
            if (game.activeGameId === TRIVIA_GAME_ID) {
                game.rounds = 1;
                startTriviaGame(
                    replay,
                    { resetScores: true }
                );
                return;
            }
            try {
                await advanceTrackAndStart(replay, { resetScores: true });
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
                if (['choose_mode', 'set_entry', 'start_session', 'end_session', 'open_lobby'].includes(message.type)) {
                    return roomCommand(client, message);
                }
                switch (client.state) {
                    case LOBBY:
                    case SESSION_OVER: reject(); break;
                    case SET_USERNAME: if (message.type === 'set_username') await handleSetUsername(client, message); else reject(); break;
                    case READY:
                        if (message.type !== 'vote_game' || game.phase !== SELECT_GAME || client.gameleader ||
                            (message.gameId && !buildGameListPayload().games.some(g => g.id === message.gameId && g.available))) {
                            reject();
                            break;
                        }
                        client.vote = message.gameId;
                        broadcastPlayers();
                        break;
                    case SELECT_GAME: if (message.type === 'select_game') await handleGameSelect(client, message); else reject(); break;
                    case SETUP:
                        if (message.type === 'start_game') await handleSetup(client, message.settings);
                        else if (message.type === 'new_game' && client.gameleader) {
                            await returnRoomToGameSelect();
                        } else reject();
                        break;
                    case SELECT_ANSWER:
                        if (game.activeGameId === MINES_GAME_ID && message.type === 'mines_pick') {
                            mines.answer(client, message, receivedAt);
                        } else if (['answer', 'colours_bet', 'colours_choice'].includes(message.type)) {
                            handleSelectAnswer(client, message, receivedAt);
                        } else reject();
                        break;
                    case SCOREBOARD: if (message.type === 'ready') await handleScoreboard(client); else reject(); break;
                    case GAME_OVER:
                        if (game.activeGameId === MINES_GAME_ID && client.gameleader &&
                            ['play_again', 'setup_game', 'new_game'].includes(message.type)) {
                            await handlePlayAgain(client, message);
                        } else reject();
                        break;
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
            if (game.phase === SCOREBOARD && game.activeGameId === SPOTIFY_GAME_ID &&
                jobs.has('game') && ![...clients.values()].some(isConnectedParticipant)) {
                jobs.invalidate();
                restoreSpotifyScoreboard('All players disconnected while the next song was loading.');
            } else {
                broadcastPlayers();
            }
            if (game.phase === SELECT_ANSWER) {
                if (game.activeGameId === COLOURS_GAME_ID) {
                    if (
                        game.colours.roundStage === 'betting' &&
                        haveAllEligiblePlayersBet(game.colours)
                    ) {
                        finishColoursBettingPhase();
                    }
                } else if (game.activeGameId !== MINES_GAME_ID && canAdvancePastState(clients, SELECT_ANSWER, isConnectedParticipant)) {
                    finalizeCurrentRound();
                }
            } else if (game.phase === SCOREBOARD) {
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
        const publish = () => {
            if (game.phase !== SELECT_GAME) return;
            for (const client of clients.values()) {
                if (!isSpotifyReady() && client.vote === SPOTIFY_GAME_ID) client.vote = undefined;
            }
            broadcast(client => isActiveClient(client) && client.username, sendGameList);
            broadcastPlayers();
        };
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
                wss.off('error', handleError);
                wss.on('error', error => console.error('[server]', error.message));
                console.log(`[server] Listening on http://${host}:${server.address().port}`);
                resolve();
            };
            // ws forwards HTTP listen errors before later HTTP listeners can handle them.
            wss.once('error', handleError);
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
