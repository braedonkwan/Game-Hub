const crypto = require('node:crypto');
const { MINES_REWARD_CENTS } = require('../../../shared/protocol.mjs');
const { createGameController } = require('../gameController');
const { GAME_STATES } = require('../../constants');
const { playerKey, shuffleArray } = require('../../utils');

const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;
const SIZE = 4;
const CELLS = SIZE ** 2;
const sameName = (a, b) => playerKey(a) === playerKey(b);

function createMinesController({ game, clients, isActiveClient, broadcast, broadcastPlayers,
    clearRoundTimeout, setRoundTimeout, timings, wallet, session, matchPlayers, openPot, settleGame, checkSessionWinner,
    updateClientState, resetToSetupWithError, returnToGameSelect }) {
    const turnMs = timings.minesTurnMs ?? 20000;
    const participating = (client) => isActiveClient(client) && client.username;
    const sendSetup = (client, error) => updateClientState(client, SETUP, {
        type: 'mines_setup', turnSeconds: Math.ceil(turnMs / 1000), ...(error ? { error } : {}),
    });

    function send(client, error) {
        // Only the square that actually exploded may leave the server.
        const { players, out, safe, hit, lastPlayer, automatic, round, deadlineAt } = game.mines;
        const balances = [...players, ...out].map(username => ({
            username, passUsed: game.mines.passes.has(username), balanceCents: wallet.balance(username), winningsCents: game.mines.winnings.get(username) ?? 0,
        }));
        const winner = players.length === 1 ? players[0] : null;
        const current = winner || hit !== null ? null : players[0];
        const state = winner ? GAME_OVER : sameName(current, client.username) ? SELECT_ANSWER : WAITING;
        updateClientState(client, state, {
            type: 'mines_round', roundId: game.roundId, size: SIZE, round, players, out,
            safe, hit, lastPlayer, automatic, passed: game.mines.passed, winner, current, deadlineAt, serverSentAt: Date.now(),
            balances, potCents: game.pot?.total ?? 0, lastLossCents: game.mines.lastLossCents, ...(error ? { error } : {}),
        });
    }

    function publish() {
        broadcast(participating, (client) => send(client));
        broadcastPlayers();
    }

    function schedule(delay, next) {
        clearRoundTimeout();
        const id = crypto.randomUUID();
        game.roundId = id;
        game.mines.deadlineAt = Date.now() + delay;
        setRoundTimeout(() => {
            if (game.roundId === id) next();
        }, delay);
        publish();
    }

    function finish() {
        clearRoundTimeout();
        game.roundId = crypto.randomUUID();
        const { pot } = game;
        const { players, hit, lastPlayer } = game.mines;
        pot?.update([{ username: players[0], score: 1 }], true);
        if (pot && !settleGame('mines')) return;
        game.phase = GAME_OVER;
        publish();
        if (pot) checkSessionWinner(hit === null ? 'Last survivor wins the Mines pot.' :
            lastPlayer + ' hit the mine on square ' + (hit + 1) + '. The survivor takes the Mines pot.');
    }

    function beginTurn() {
        schedule(turnMs, () => {
            const remaining = Array.from({ length: CELLS }, (_, i) => i)
                .filter((index) => !game.mines.safe.includes(index));
            pick(remaining[crypto.randomInt(remaining.length)], true);
        });
    }

    function freshBoard() {
        Object.assign(game.mines, {
            players: shuffleArray(game.mines.players, length => crypto.randomInt(length)),
            mine: crypto.randomInt(CELLS), safe: [], hit: null, lastPlayer: null,
            automatic: false, passed: false, lastLossCents: 0, round: game.mines.round + 1,
        });
        beginTurn();
    }

    // Only Last Player Standing matches have a pot. Otherwise the board pays its survivors.
    function start(buyInCents = 0) {
        const { survival } = session;
        const players = matchPlayers(participating);
        game.buyInCents = survival ? buyInCents : 0;
        game.pot = null;
        if (players.length < 2 || (survival && !(buyInCents > 0 && openPot(players)))) {
            return resetToSetupWithError(survival
                ? 'At least two players need money. Choose a positive buy-in everyone still in can afford.'
                : 'At least two players are needed.');
        }
        game.phase = SELECT_ANSWER;
        game.mines = { players, out: [], round: 0, winnings: new Map(), passes: new Set() };
        freshBoard();
    }

    function bankSurvivors() {
        const { players, winnings } = game.mines;
        for (const name of players) wallet.setBalance(name, wallet.balance(name) + (winnings.get(name) ?? 0));
        winnings.clear();
        return Boolean(game.pot) || settleGame('mines');
    }

    function pick(index, automatic) {
        const board = game.mines;
        board.lastPlayer = board.players.shift();
        board.automatic = automatic;
        board.passed = false;
        const earned = board.winnings.get(board.lastPlayer) ?? 0;
        if (index === board.mine) {
            board.lastLossCents = earned;
            if (!bankSurvivors()) return;
            board.hit = index;
            board.out.push(board.lastPlayer);
            if (board.players.length === 1) finish();
            else schedule(timings.minesRevealMs ?? 2600, freshBoard);
        } else {
            if (!game.pot) board.winnings.set(board.lastPlayer, earned + MINES_REWARD_CENTS);
            board.safe.push(index);
            board.players.push(board.lastPlayer);
            beginTurn();
        }
    }

    function answer(client, message, receivedAt) {
        const board = game.mines;
        if (message.roundId !== game.roundId || board.hit !== null ||
            !sameName(board.players[0], client.username) || receivedAt >= board.deadlineAt) return;
        if (message.type === 'mines_pass') {
            const player = board.players[0];
            if (board.passes.has(player)) return send(client, 'You already passed this match.');
            board.passes.add(player);
            board.lastPlayer = player;
            board.automatic = false;
            board.passed = true;
            board.players.push(board.players.shift());
            return beginTurn();
        }
        const { index } = message;
        if (index < 0 || index >= CELLS || board.safe.includes(index)) return;
        pick(index, false);
    }

    function remove(username) {
        const board = game.mines;
        const index = board.players.findIndex((player) => sameName(player, username));
        if (index < 0) return;
        board.winnings.delete(board.players[index]);
        board.out.push(...board.players.splice(index, 1));
        if (board.players.length === 1) {
            if (bankSurvivors()) finish();
        } else if (index === 0 && board.hit === null) beginTurn();
        else publish();
    }

    const isSurvivor = username => Boolean(game.mines?.players.some(name => sameName(name, username)));

    return createGameController({
        answerTypes: ['mines_pick', 'mines_pass'], directReplay: true,
        hasPlayer: isSurvivor,
        isEntrant: client => isSurvivor(client.username) || Boolean(game.mines?.out.some(name => sameName(name, client.username))),
        sendSetup,
        setup: (_client, settings) => start(settings.buyInCents),
        replay: () => start(game.buyInCents),
        sync(client) {
            if (game.phase !== SELECT_ANSWER && game.phase !== GAME_OVER) return false;
            send(client);
            return true;
        },
        handleAnswer: answer,
        onRemove(client) {
            if (game.phase !== SELECT_ANSWER || !isSurvivor(client.username)) return;
            // Cleanup order cannot decide who wins an abandoned pot.
            if (game.pot && ![...clients.values()].some(entry => participating(entry) && isSurvivor(entry.username))) {
                return returnToGameSelect();
            }
            remove(client.username);
        },
    });
}

module.exports = { createMinesController };
