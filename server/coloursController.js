const { randomUUID } = require('node:crypto');
const { GAME_STATES } = require('./constants');
const { COLOURS_GAME_ID } = require('./gameCatalog');
const { isDeadlineExpired } = require('./phaseCoordinator');
const { updateClientState: defaultUpdateClientState } = require('./wsTransport');
const {
    COLOUR_NAMES,
    beginColoursBankerChoice,
    buildColoursSetupPayload,
    getColoursNextTurn,
    haveAllEligiblePlayersBet,
    initializeColoursGame,
    isColoursMatchOver,
    playerKey,
    prepareColoursRound,
    selectColoursWinningColour,
    settleColoursRound,
    submitColoursBet,
    validateColoursSetup,
} = require('./colours');

function createColoursController({ game, clients, isActiveClient, broadcast, broadcastPlayers, clearRoundTimeout, setRoundTimeout, wallet, settleGame, checkSessionWinner, updateClientState = defaultUpdateClientState }) {
    const { SETUP, SELECT_ANSWER, WAITING, SCOREBOARD } = GAME_STATES;
    const sendColoursSetup = (client, error) => {
        updateClientState(
            client,
            SETUP,
            { ...buildColoursSetupPayload(error), useRoomBalance: true }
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
            ...(game.colours.betLimit === null ? {} : { total: game.colours.betLimit }),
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
            total: game.colours.betLimit,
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
        checkSessionWinner?.('Winning colour: ' + game.colours.winningColour + '.');
        return true;
    }


    function startMatch(client, { startingCashCents, betTimeoutMs, betLimit }) {
        const usernames = [...clients.values()]
            .filter((entry) => isActiveClient(entry) && entry.username && wallet.balance(entry.username) > 0)
            .map((entry) => entry.username);
        if (usernames.length < 2) {
            game.phase = SETUP;
            broadcast((entry) => isActiveClient(entry) && !entry.gameleader,
                (entry) => updateClientState(entry, GAME_STATES.READY));
            sendColoursSetup(client, 'At least two connected players with a positive balance are required.');
            return;
        }
        game.colours = initializeColoursGame(
            usernames, startingCashCents, undefined, betTimeoutMs, betLimit,
            (username) => wallet.balance(username)
        );
        game.scoreboard = {};
        startColoursRound();
    }

    function setupColoursGame(client, cfg) {
        const setup = validateColoursSetup({
            ...cfg,
            startingCash: '100.00',
        });
        if (!setup.ok) {
            sendColoursSetup(client, setup.error);
            return;
        }
        startMatch(client, setup);
    }
    function handleColoursAnswer(client, payload, receivedAt) {
            const now = receivedAt;
            if (isDeadlineExpired(game.colours.betDeadlineAt, now)) {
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
            return;

    }
    return { getColoursPlayer, sendColoursSetup, sendColoursRoundState, broadcastColoursRoundState, sendColoursScoreboardState, showColoursScoreboard, startColoursRound, finishColoursBettingPhase, finalizeColoursRound, setupColoursGame, handleColoursAnswer, startMatch };
}
module.exports = { createColoursController };
