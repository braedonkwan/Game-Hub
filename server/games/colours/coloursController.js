const { randomUUID } = require('node:crypto');
const { playerKey } = require('../../utils');
const { GAME_STATES } = require('../../constants');
const { canAdvancePastState, isDeadlineExpired } = require('../../room/phaseCoordinator');
const { createGameController } = require('../gameController');
const {
    COLOUR_NAMES,
    advanceColoursTurn,
    beginColoursBankerChoice,
    buildColoursSetupPayload,
    getColoursNextTurn,
    haveAllEligiblePlayersBet,
    initializeColoursGame,
    isColoursMatchOver,
    prepareColoursRound,
    removeColoursPlayer,
    selectColoursWinningColour,
    settleColoursRound,
    submitColoursBet,
    validateColoursSetup,
} = require('./colours');

const COLOURS_GAME_ID = 'colours';
const { SETUP, SELECT_ANSWER, WAITING, SCOREBOARD, GAME_OVER } = GAME_STATES;

function createColoursController({ game, clients, wallet, isActiveClient, isParticipant, broadcast, broadcastPlayers, updateClientState,
    clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner, resetToSetupWithError, advanceFromScoreboard, finishGame }) {
    const sendColoursSetup = (client, error) => {
        updateClientState(
            client,
            SETUP,
            buildColoursSetupPayload(error)
        );
    };
    const getColoursPlayer = (client) =>
        game.colours.players[playerKey(client?.username)] || null;

    const getColoursRole = (client) => {
        const key = playerKey(client?.username);
        const player = game.colours.players[key];
        if (!player) return 'spectator';
        if (player.eliminated || player.balanceCents <= 0) return 'eliminated';
        if (game.colours.roundStage === 'banker_choice') {
            return key === game.colours.bankerKey
                ? 'banker_choosing'
                : 'waiting_for_banker';
        }
        if (key === game.colours.bankerKey) return 'banker';
        if (game.colours.bets[key]) return 'submitted';
        return game.colours.eligibleKeys.includes(key) ? 'bettor' : 'waiting_for_turn';
    };

    const buildColoursPlayers = () =>
        game.colours.playerOrder
            .map((key) => {
                const player = game.colours.players[key];
                if (!player) return null;
                return {
                    username: player.username,
                    balanceCents: player.balanceCents,
                    deltaCents: game.colours.lastDeltas[key] ?? 0,
                    eliminated: player.eliminated,
                    isBanker: key === game.colours.roundBankerKey,
                    submitted: Boolean(game.colours.bets[key]),
                };
            })
            .filter(Boolean);

    const buildColoursRoundPayload = (client, error) => {
        const role = getColoursRole(client);
        const player = getColoursPlayer(client);
        const banker = game.colours.players[game.colours.bankerKey];
        const bettor = game.colours.players[game.colours.bettorKey];
        return {
            type: 'colours_round',
            gameId: COLOURS_GAME_ID,
            roundId: game.roundId,
            round: game.colours.round,
            ...(game.colours.totalTurns === null ? {} : { total: game.colours.totalTurns }),
            banker: banker
                ? { username: banker.username, balanceCents: banker.balanceCents }
                : null,
            bettor: bettor
                ? { username: bettor.username, balanceCents: bettor.balanceCents }
                : null,
            colours: COLOUR_NAMES,
            players: buildColoursPlayers(),
            role,
            canBet: role === 'bettor',
            canChooseColour: role === 'banker_choosing',
            phase: game.colours.roundStage,
            balanceCents: player?.balanceCents ?? null,
            roundStartedAt: game.colours.roundStartedAt,
            betDeadlineAt: game.colours.betDeadlineAt,
            serverSentAt: Date.now(),
            submittedCount: Object.keys(game.colours.bets).length,
            eligibleCount: game.colours.eligibleKeys.length,
            ...(error ? { error } : {}),
        };
    };

    const sendColoursRoundState = (client, error) => {
        const payload = buildColoursRoundPayload(client, error);
        updateClientState(
            client,
            payload.canBet || payload.canChooseColour ? SELECT_ANSWER : WAITING,
            payload
        );
    };

    const broadcastColoursRoundState = () => {
        broadcast(
            (client) => isActiveClient(client) && client.username,
            (client) => sendColoursRoundState(client)
        );
        broadcastPlayers();
    };

    const buildColoursScoreboardPayload = () => {
        const nextTurn = isColoursMatchOver(game.colours) ? {} : getColoursNextTurn(game.colours);
        const nextBanker = game.colours.players[nextTurn.bankerKey];
        const nextBettor = game.colours.players[nextTurn.bettorKey];
        return {
            type: 'scoreboard',
            gameId: COLOURS_GAME_ID,
            roundId: game.roundId,
            round: game.colours.round,
            total: game.colours.totalTurns,
            banker: game.colours.roundBankerUsername,
            bettor: game.colours.roundBettorUsername,
            nextBanker: nextBanker?.username || null,
            nextBettor: nextBettor?.username || null,
            bankerRotates: Boolean(nextTurn.bankerRotates),
            winningColour: game.colours.winningColour,
            skipped: game.colours.skipped,
            betResult: game.colours.betResult,
            scores: Object.fromEntries(
                buildColoursPlayers().map((player) => [player.username.toLowerCase(), {
                    username: player.username,
                    score: player.balanceCents,
                    balanceCents: player.balanceCents,
                    deltaCents: player.deltaCents,
                    eliminated: player.eliminated,
                    isBanker: player.isBanker,
                }])
            ),
        };
    };

    const sendColoursScoreboardState = (client, state) => {
        updateClientState(client, state, buildColoursScoreboardPayload());
    };

    const showColoursScoreboard = () => {
        clearRoundTimeout();
        game.phase = SCOREBOARD;
        broadcast(
            (client) => isActiveClient(client) && client.username,
            (client) => sendColoursScoreboardState(client, SCOREBOARD)
        );
        broadcastPlayers();
    };

    const startColoursRound = () => {
        clearRoundTimeout();
        prepareColoursRound(game.colours);
        game.roundId = randomUUID();
        game.rounds = game.colours.round;
        if (game.colours.skipped) {
            showColoursScoreboard();
            return;
        }
        game.phase = SELECT_ANSWER;
        broadcastColoursRoundState();
        setRoundTimeout(() => {
            finishColoursBettingPhase();
        }, game.colours.betDeadlineAt - Date.now());
    };

    function finishColoursBettingPhase() {
        if (
            game.activeGameId !== COLOURS_GAME_ID ||
            game.phase !== SELECT_ANSWER ||
            game.colours.roundStage !== 'betting'
        ) {
            return false;
        }
        clearRoundTimeout();
        const state = game.colours;
        const bets = state.bets[state.bettorKey];
        if (!bets || !Object.values(bets).some(amount => amount > 0)) {
            state.roundStage = 'settled';
            state.betResult = bets ? { stakes: [], totalCents: 0, payoutCents: 0 } : null;
            showColoursScoreboard();
            return true;
        }
        beginColoursBankerChoice(state);
        game.roundId = randomUUID();
        broadcastColoursRoundState();
        setRoundTimeout(() => {
            finalizeColoursRound();
        }, game.colours.betDeadlineAt - Date.now());
        return true;
    }

    function finalizeColoursRound() {
        if (
            game.activeGameId !== COLOURS_GAME_ID ||
            game.phase !== SELECT_ANSWER ||
            game.colours.roundStage !== 'banker_choice'
        ) {
            return false;
        }
        clearRoundTimeout();
        settleColoursRound(game.colours);
        for (const player of Object.values(game.colours.players)) {
            wallet.setBalance(player.username, player.balanceCents);
        }
        if (!settleGame('colours')) return false;
        showColoursScoreboard();
        checkSessionWinner('Winning colour: ' + game.colours.winningColour + '.');
        return true;
    }

    function startMatch({ betTimeoutMs, betLimit }) {
        const usernames = [...clients.values()]
            .filter((entry) => isActiveClient(entry) && entry.username && wallet.balance(entry.username) > 0)
            .map((entry) => entry.username);
        if (usernames.length < 2) {
            return resetToSetupWithError('At least two connected players with a positive balance are required.');
        }
        game.colours = initializeColoursGame(
            usernames, username => wallet.balance(username), undefined, betTimeoutMs, betLimit
        );
        game.scoreboard = {};
        startColoursRound();
    }

    function setupColoursGame(client, cfg) {
        const setup = validateColoursSetup(cfg);
        if (!setup.ok) {
            sendColoursSetup(client, setup.error);
            return;
        }
        return startMatch(setup);
    }

    function handleColoursAnswer(client, payload, receivedAt) {
        if (isDeadlineExpired(game.colours.betDeadlineAt, receivedAt)) {
            if (game.colours.roundStage === 'betting') {
                finishColoursBettingPhase();
            } else {
                finalizeColoursRound();
            }
            return;
        }
        if (game.colours.roundStage === 'banker_choice') {
            if (payload.type !== 'colours_choice') {
                sendColoursRoundState(client, 'Choose one of the six colours.');
                return;
            }
            const result = selectColoursWinningColour(
                game.colours,
                client.username,
                payload.colour
            );
            if (!result.ok) {
                sendColoursRoundState(client, result.error);
                return;
            }
            finalizeColoursRound();
            return;
        }
        if (payload.type !== 'colours_bet') {
            sendColoursRoundState(client, 'That bet could not be read.');
            return;
        }
        const result = submitColoursBet(game.colours, client.username, payload.bets);
        if (!result.ok) {
            sendColoursRoundState(client, result.error);
            return;
        }
        broadcastColoursRoundState();
        if (haveAllEligiblePlayersBet(game.colours)) {
            finishColoursBettingPhase();
        }
    }

    const allBetsPlaced = () => game.phase === SELECT_ANSWER && game.colours.roundStage === 'betting'
        && haveAllEligiblePlayersBet(game.colours);
    const finishBettingIfReady = () => { if (allBetsPlaced()) finishColoursBettingPhase(); };

    return createGameController({
        answerTypes: ['colours_bet', 'colours_choice'],
        hasPlayer: username => Boolean(game.colours.players[playerKey(username)]?.balanceCents),
        isEntrant: client => Boolean(getColoursPlayer(client)),
        sendSetup: sendColoursSetup,
        setup: setupColoursGame,
        replay: () => startMatch(game.colours),
        sync(client) {
            if (game.phase === SELECT_ANSWER) sendColoursRoundState(client);
            else if (game.phase === SCOREBOARD || game.phase === GAME_OVER) sendColoursScoreboardState(client, game.phase);
            else return false;
            return true;
        },
        handleAnswer: handleColoursAnswer,
        canAdvance: () => canAdvancePastState(clients, SCOREBOARD, isParticipant),
        advance() {
            if (isColoursMatchOver(game.colours)) {
                return finishGame((client) => isActiveClient(client) && Boolean(client.username), sendColoursScoreboardState);
            }
            advanceColoursTurn(game.colours);
            startColoursRound();
        },
        onJoin: finishBettingIfReady,
        onDisconnect: finishBettingIfReady,
        // A locked bet must survive until the banker chooses or times out.
        delayRemoval(client) {
            const { roundStage, bankerKey, bettorKey, betDeadlineAt } = game.colours;
            if (game.phase !== SELECT_ANSWER || roundStage !== 'banker_choice'
                || ![bankerKey, bettorKey].includes(playerKey(client.username))) return 0;
            const remaining = betDeadlineAt - Date.now();
            if (remaining > 0) return remaining + 1;
            finalizeColoursRound();
            return 0;
        },
        async onRemove(client) {
            const wasBanker = game.colours.bankerKey === playerKey(client.username);
            if ((game.phase !== SELECT_ANSWER && game.phase !== SCOREBOARD)
                || !removeColoursPlayer(game.colours, client.username)) return;
            if (game.phase === SCOREBOARD) return advanceFromScoreboard();
            if (wasBanker || game.colours.skipped) showColoursScoreboard();
            else if (allBetsPlaced()) finishColoursBettingPhase();
            else broadcastColoursRoundState();
        },
    });
}

module.exports = { createColoursController };
