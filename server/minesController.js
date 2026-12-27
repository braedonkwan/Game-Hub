const crypto = require('node:crypto');
const { MINES_REWARD_CENTS } = require('../shared/protocol.mjs');
const { createMatchPot } = require('./matchPot');
const { GAME_STATES } = require('./constants');
const { shuffleArray } = require('./utils');
const { updateClientState: defaultUpdateClientState } = require('./wsTransport');

const { SETUP, READY, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;
const SIZE = 4;
const CELLS = SIZE ** 2;
const sameName = (a, b) => a?.toLowerCase() === b?.toLowerCase();

function createMinesController({ game, clients, isActiveClient, broadcast, broadcastPlayers,
    clearRoundTimeout, setRoundTimeout, timings, wallet, session, settleGame, checkSessionWinner,
    updateClientState = defaultUpdateClientState }) {
    const turnMs = timings.minesTurnMs ?? 20000;
    const participating = (client) => isActiveClient(client) && client.username;
    const setup = (client, error) => updateClientState(client, SETUP, {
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
            balances, potCents: game.mines.pot?.total ?? 0, lastLossCents: game.mines.lastLossCents, ...(error ? { error } : {}),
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
        const { players, pot, hit, lastPlayer } = game.mines;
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

    function start(leader, buyInCents) {
        const players = [...clients.values()].filter(participating).map(c => c.username)
            .filter(name => !session?.survival || wallet.balance(name) > 0);
        const pot = session?.survival && buyInCents > 0 ? createMatchPot(wallet, players, buyInCents) : null;
        if (players.length < 2 || (session?.survival && !pot)) {
            game.phase = SETUP;
            broadcast((c) => participating(c) && !c.gameleader, (c) => updateClientState(c, READY));
            setup(leader, session?.survival ? 'At least two players need money. Choose a positive buy-in everyone still in can afford.' : 'At least two players are needed.');
            return;
        }
        game.phase = SELECT_ANSWER;
        game.mines = { players, pot, buyInCents, out: [], round: 0, winnings: new Map(), passes: new Set() };
        freshBoard();
    }

    function bankSurvivors() {
        const { players, winnings } = game.mines;
        for (const name of players) wallet.setBalance(name, wallet.balance(name) + (winnings.get(name) ?? 0));
        winnings.clear();
        return Boolean(game.mines.pot) || settleGame('mines');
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
            if (!board.pot) board.winnings.set(board.lastPlayer, earned + MINES_REWARD_CENTS);
            board.safe.push(index);
            board.players.push(board.lastPlayer);
            beginTurn();
        }
    }

    function answer(client, message, receivedAt) {
        const board = game.mines;
        if (game.phase !== SELECT_ANSWER || message.roundId !== game.roundId || board.hit !== null ||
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
            if (!bankSurvivors()) return;
            finish();
        }
        else if (index === 0 && board.hit === null) beginTurn();
        else publish();
    }

    return { setup, start, send, answer, remove };
}

module.exports = { createMinesController };
