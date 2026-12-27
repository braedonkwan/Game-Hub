const crypto = require('node:crypto');
const { GAME_STATES } = require('./constants');
const { playerKey } = require('./utils');
const { createMatch, beginRound, move, expire } = require('./partyRules');
const { multiplier } = require('../shared/crash.mjs');
const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

function createPartyController({ game, id, name, matchPlayers, openPot, broadcast, broadcastPlayers,
    isActiveClient, clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner,
    updateClientState, resetToSetupWithError, timings = {} }) {
    let match, pot, startedAt, deadlineAt;
    const crash = id === 'crash';
    const find = username => match?.players.find(p => playerKey(p.username) === playerKey(username));
    const canPlay = p => game.phase === SELECT_ANSWER && !match.revealing && p?.active &&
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
            type: 'party_round', gameId: id, roundId: game.roundId, round: match.round, potCents: pot.total,
            current: show ? null : match.current?.username ?? null, bid: match.bid,
            startedAt, serverSentAt: Date.now(), deadlineAt: crash || done ? 0 : deadlineAt,
            revealing: match.revealing, message: match.message, ...(error ? { error } : {}),
            cards: show ? match.cards : match.cards.slice(0, 2),
            players: match.players.map(p => ({
                username: p.username, active: p.active, score: p.score, locked: Boolean(p.choice),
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
            const point = (multiplier(deadlineAt - startedAt) / 100).toFixed(2);
            match.message = 'Crashed at ' + point + '×.' + (refund ? ' Nobody cashed out. Buy-ins refunded.' : '');
            for (const p of match.players) p.result = p.score ? 'Cashed out' : 'Crashed';
        }
        const winners = match.players.filter(p => !refund && p.score === best);
        for (const p of winners) p.winner = true;
        if (refund) pot.refund();
        else pot.update(match.players, true);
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
        match.revealing = next === 'reveal';
        const now = Date.now();
        startedAt = now + (crash ? timings.crashCountdownMs ?? 3000 : 0);
        const duration = match.revealing ? timings.partyRevealMs ?? 3500 :
            crash ? timings.crashFlightMs ?? 2000 + crypto.randomInt(13001) :
            timings.partyTurnMs ?? (id === 'liars_dice' ? 20000 : 12000);
        deadlineAt = startedAt + duration;
        setRoundTimeout(() => {
            if (game.roundId !== token || game.phase !== SELECT_ANSWER) return;
            transition(match.revealing ? 'start' : expire(match));
        }, deadlineAt - now);
        publish();
    }

    function start(predicate) {
        const names = matchPlayers(predicate);
        if (names.length < 2 || names.length > 8) return resetToSetupWithError(name + ' needs 2 to 8 players.');
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and balances.');
        match = createMatch(id, names);
        game.phase = SELECT_ANSWER;
        transition('start');
    }

    function handleAnswer(client, command, receivedAt) {
        const p = find(client.username);
        if (!canPlay(p) || command.roundId !== game.roundId || receivedAt >= deadlineAt) return;
        if (!['party_move', 'dice_bid'].includes(command.type)) return;
        const next = move(match, p, command, receivedAt - startedAt);
        if (next === 'invalid') return sync(client, crash ? 'Wait for launch.' : 'Choose a valid move.');
        transition(next);
    }

    return {
        answerTypes: id === 'liars_dice' ? ['dice_bid', 'party_move'] : ['party_move'],
        usesBuyIn: true, directReplay: true,
        sendSetup, sync, handleAnswer,
        setup: (_, settings, predicate) => start(predicate),
        replay: (_, predicate) => start(predicate),
        hasPlayer: username => Boolean(find(username)?.active),
        canAdvance: () => false,
        advance() {}, onJoin() {}, onDisconnect() {}, onRemove() {},
    };
}

module.exports = { createPartyController };
