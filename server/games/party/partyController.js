const crypto = require('node:crypto');
const { GAME_STATES } = require('../../constants');
const { playerKey } = require('../../utils');
const { MIN_TABLE_PLAYERS, MAX_TABLE_PLAYERS } = require('../../../shared/games.mjs');
const { createGameController } = require('../gameController');
const { createMatch, beginRound, move, expire } = require('./partyRules');
const { DEFAULT_GAP_ROUNDS, MAX_DICE_EACH, MAX_GAP_ROUNDS, RUSH_MS } = require('../../../shared/protocol.mjs');
const { SAFE_MS, MAX_FLIGHT_MS } = require('../../../shared/crash.mjs');
const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

function createPartyController({ game, id, name, matchPlayers, openPot, broadcast, broadcastPlayers,
    isActiveClient, clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner,
    updateClientState, resetToSetupWithError, timings = {} }) {
    let match, pot, startedAt, deadlineAt;
    const memory = id === 'memory_royale';
    const rush = id === 'colour_rush';
    const configurableRounds = rush || id === 'in_between';
    const crash = id === 'crash';
    const find = username => match?.players.find(p => playerKey(p.username) === playerKey(username));
    const canPlay = p => game.phase === SELECT_ANSWER && !match.memorizing && !match.revealing && p?.active &&
        !p.choice && (!match.current || match.current === p);

    function sendSetup(client, error) {
        updateClientState(client, SETUP, { type: 'party_setup', gameId: id, ...(error ? { error } : {}) });
    }

    function sync(client, error) {
        if (![SELECT_ANSWER, GAME_OVER].includes(game.phase)) return false;
        const self = find(client.username);
        const done = game.phase === GAME_OVER;
        const show = done || match.revealing;
        updateClientState(client, done ? GAME_OVER : canPlay(self) ? SELECT_ANSWER : WAITING, {
            type: 'party_round', gameId: id, roundId: game.roundId, round: Math.max(1, match.round), potCents: pot.total,
            ...(configurableRounds ? { maxRounds: match.maxRounds } : {}),
            ...(rush ? { partyMode: match.partyMode, word: match.word, ink: match.ink, rule: match.rule } : {}),
            ...(memory ? { partyMode: match.partyMode, ...(match.memorizing ? { sequence: match.sequence } : {}) } : {}),
            ...(crash && done ? { crashMs: deadlineAt - startedAt } : {}),
            current: show ? null : match.current?.username ?? null, bid: match.bid,
            startedAt, serverSentAt: Date.now(), deadlineAt: crash || done ? 0 : deadlineAt,
            revealing: match.revealing, message: match.message, ...(error ? { error } : {}),
            cards: show ? match.cards : match.cards.slice(0, 2),
            players: match.players.map(p => ({
                username: p.username, active: p.active,
                score: crash && !show && self !== p ? 0 : p.score,
                locked: Boolean(p.choice) && (!crash || show || self === p),
                dice: show || self === p ? p.dice : [],
                result: show || !p.active ? p.result : self === p ? p.choice ?? '' : '',
                winner: Boolean(p.winner), payoutCents: p.payoutCents ?? 0,
            })),
        });
        return true;
    }

    function publish() {
        broadcast(c => isActiveClient(c) && c.username, c => sync(c));
        broadcastPlayers();
    }

    function finish() {
        clearRoundTimeout();
        game.roundId = crypto.randomUUID();
        const best = Math.max(...match.players.map(p => p.score));
        const refund = crash && !best;
        if (crash) {
            const point = ((deadlineAt - startedAt) / 1000).toFixed(3);
            match.message = 'Crashed at ' + point + 's.' + (refund ? ' Nobody cashed out. Buy-ins refunded.' : '');
            for (const p of match.players) p.result = p.score ? 'Cashed out' : 'Crashed';
        }
        const winners = match.finalists ?? match.players.filter(p => !refund && p.score === best);
        for (const p of winners) p.winner = true;
        if (refund) pot.refund();
        else pot.update(winners, true);
        if (!settleGame(id)) return;
        game.phase = GAME_OVER;
        publish();
        checkSessionWinner(name + ' won by ' + winners.map(p => p.username).join(', ') + '.');
    }

    function transition(next) {
        if (next === 'finish') return finish();
        if (next === 'wait') return publish();
        clearRoundTimeout();
        const token = game.roundId = crypto.randomUUID();
        if (next === 'start') beginRound(match);
        if (next === 'recall') match.memorizing = false;
        const ready = next === 'ready';
        if (ready) match.message = 'Get ready!';
        match.revealing = ready || next === 'reveal';
        const now = Date.now();
        startedAt = now + (crash ? timings.crashCountdownMs ?? 3000 : 0);
        const duration = ready ? timings.rushReadyMs ?? 3000 :
            match.revealing ? timings.partyRevealMs ?? (rush ? 1600 : 3500) :
            match.memorizing ? timings.memoryPreviewMs ?? 2000 + match.sequence.length * 400 :
            rush ? RUSH_MS :
            crash ? timings.crashFlightMs ?? crypto.randomInt(SAFE_MS + 1, MAX_FLIGHT_MS + 1) :
            timings.partyTurnMs ?? (id === 'liars_dice' ? 20000 : 12000);
        deadlineAt = startedAt + duration;
        setRoundTimeout(() => {
            if (game.roundId !== token || game.phase !== SELECT_ANSWER) return;
            transition(match.memorizing ? 'recall' : match.revealing ? 'start' : expire(match));
        }, deadlineAt - now);
        publish();
    }

    function start(predicate, { maxRounds = DEFAULT_GAP_ROUNDS, partyMode, diceEach = MAX_DICE_EACH }) {
        if (memory || rush) {
            const modes = memory ? ['numbers', 'alphanumeric'] : ['flip', 'ink', 'word'];
            partyMode ??= modes[0];
            if (!modes.includes(partyMode)) return resetToSetupWithError('Choose a valid mode.');
        }
        if (configurableRounds && (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > MAX_GAP_ROUNDS)) {
            return resetToSetupWithError('Choose 1 to ' + MAX_GAP_ROUNDS + ' rounds.');
        }
        if (id === 'liars_dice' && (!Number.isInteger(diceEach) || diceEach < 1 || diceEach > MAX_DICE_EACH)) {
            return resetToSetupWithError('Choose 1 to ' + MAX_DICE_EACH + ' dice each.');
        }
        const names = matchPlayers(predicate);
        if (names.length < MIN_TABLE_PLAYERS || names.length > MAX_TABLE_PLAYERS) {
            return resetToSetupWithError(`${name} needs ${MIN_TABLE_PLAYERS} to ${MAX_TABLE_PLAYERS} players.`);
        }
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and balances.');
        match = createMatch(id, names, maxRounds, partyMode, diceEach);
        game.phase = SELECT_ANSWER;
        // The leader knows when they press Start. Give everyone the same notice before a speed round.
        transition(rush ? 'ready' : 'start');
    }

    function handleAnswer(client, command, receivedAt) {
        const p = find(client.username);
        if (!canPlay(p) || command.roundId !== game.roundId || receivedAt >= deadlineAt) return;
        if (!['party_move', 'dice_bid'].includes(command.type)) return;
        const next = move(match, p, command, receivedAt - startedAt);
        if (next === 'invalid') return sync(client, crash ? 'Wait for launch.' : 'Choose a valid move.');
        if (crash) return sync(client);
        transition(next);
    }

    return createGameController({
        answerTypes: id === 'liars_dice' ? ['dice_bid', 'party_move'] : ['party_move'],
        usesBuyIn: true, directReplay: true,
        // Exits stay private until the crash, including in the player list.
        concealedStatus: crash ? 'In flight' : '',
        sendSetup, sync, handleAnswer,
        setup: (_, settings, predicate) => start(predicate, settings),
        replay: (_, predicate) => start(predicate, match),
        hasPlayer: username => Boolean(find(username)?.active),
        // Knocked-out players still belong to the match and see it through.
        isEntrant: client => Boolean(find(client.username)),
    });
}

module.exports = { createPartyController };
