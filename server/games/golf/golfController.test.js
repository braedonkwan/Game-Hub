const test = require('node:test');
const assert = require('node:assert/strict');
const { GAME_STATES } = require('../../constants');
const { validateServerMessage } = require('../../../shared/serverMessages.mjs');
const { validateClientMessage } = require('../../../shared/protocol.mjs');
const { COURSES, MAX_PUTTS, MISSED_HOLE_STROKES } = require('../../../shared/golfCourses.mjs');
const { createMatchPot } = require('../../room/matchPot');
const { createRoomWallet } = require('../../room/roomWallet');
const { createGolfController } = require('./golfController');

const { SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

function table(names = ['Ada', 'Bea', 'Cal'], settings = { maxRounds: 1 }) {
    const wallet = createRoomWallet();
    for (const name of names) wallet.setBalance(name, 1000);
    const game = {}, views = {}, errors = [];
    let expire;
    const clients = names.map(username => ({ username }));
    const controller = createGolfController({
        game, matchPlayers: () => names, openPot: entrants => createMatchPot(wallet, entrants, 100),
        isActiveClient: () => true, broadcastPlayers() {}, settleGame: () => true, checkSessionWinner() {},
        broadcast: (predicate, send) => clients.filter(predicate).forEach(send),
        clearRoundTimeout() {}, setRoundTimeout: task => { expire = task; },
        resetToSetupWithError: error => errors.push(error),
        updateClientState(client, state, payload) {
            const message = JSON.parse(JSON.stringify({ ...payload, state }));
            assert.ok(validateServerMessage(message), JSON.stringify(message));
            views[client.username] = message;
        },
    });
    controller.setup(clients[0], settings, () => true);
    const client = name => clients.find(entry => entry.username === name);
    return {
        controller, game, views, errors, wallet, client, next: () => expire(),
        // Short enough to stop before the first obstacle on every hole.
        putt: (name, power = 0.2, angle = 0, roundId = game.roundId) => controller.handleAnswer(client(name),
            { type: 'golf_putt', roundId, angle, power }, Date.now()),
        row: (viewer, name) => views[viewer].players.find(p => p.username === name),
    };
}

test('putts stay private until everyone is ready, then all balls roll together', () => {
    const { putt, views, row, next } = table();
    assert.equal(views.Ada.state, SELECT_ANSWER);
    putt('Ada');
    assert.equal(views.Ada.state, WAITING);
    assert.equal(views.Bea.state, SELECT_ANSWER);
    assert.deepEqual([row('Bea', 'Ada').locked, row('Bea', 'Ada').path], [true, undefined]);
    putt('Ada', 1); // A second putt changes nothing.
    putt('Bea');
    putt('Cal', 0.25);
    assert.equal(views.Cal.phase, 'roll');
    assert.ok(views.Cal.seconds > 0);
    assert.deepEqual(row('Ada', 'Ada').path, row('Ada', 'Bea').path);
    assert.ok(row('Ada', 'Cal').path.length > row('Ada', 'Bea').path.length);
    const { clock, seconds } = views.Ada;
    next();
    assert.equal(views.Ada.phase, 'aim');
    assert.ok(Math.abs(views.Ada.clock - clock - seconds) < 1e-6, 'The course carries on from where it stopped');
    assert.deepEqual(views.Ada.players.map(p => p.putts), [1, 1, 1]);
    assert.ok(row('Ada', 'Ada').y > 1);
});

test('running out of time costs a stroke and a missed hole counts as seven', () => {
    const { views, next, game, wallet } = table(['Ada', 'Bea']);
    for (let i = 1; i < MAX_PUTTS; i++) {
        next();
        assert.deepEqual(views.Ada.players.map(p => p.putts), [i, i]);
    }
    next();
    assert.equal(game.phase, GAME_OVER);
    assert.deepEqual(views.Ada.players.map(p => p.card), [[MISSED_HOLE_STROKES], [MISSED_HOLE_STROKES]]);
    assert.ok(views.Ada.players.every(p => p.winner && p.payoutCents === 100), 'A tie splits the pot');
    assert.deepEqual([wallet.balance('Ada'), wallet.balance('Bea')], [1000, 1000]);
});

test('late, stale and repeated putts are ignored', () => {
    const { controller, client, game, views, putt } = table(['Ada', 'Bea']);
    const { roundId } = game;
    controller.handleAnswer(client('Ada'), { type: 'golf_putt', roundId, angle: 0, power: 1 }, views.Ada.deadlineAt);
    putt('Ada', 1, 0, 'an-older-round');
    assert.equal(views.Ada.state, SELECT_ANSWER);
    putt('Ada');
    putt('Bea');
    const rolling = game.roundId;
    putt('Ada');
    assert.equal(game.roundId, rolling);
});

test('a player who left does not hold up the table and can come back', () => {
    const { controller, client, putt, views } = table();
    putt('Ada');
    putt('Bea');
    assert.equal(views.Ada.phase, 'aim');
    controller.onRemove(client('Cal'));
    assert.equal(views.Ada.phase, 'roll');
    controller.onJoin(client('Cal'));
    assert.ok(controller.hasPlayer('cal'));
    assert.ok(controller.isEntrant(client('Cal')));
});

test('a match plays every hole, moves on after each result and keeps its length on a rematch', () => {
    const { controller, client, views, next, game } = table(['Ada', 'Bea'], { maxRounds: 3 });
    const seen = [];
    for (let i = 0; i < 100 && game.phase !== GAME_OVER; i++) {
        if (views.Ada.phase === 'aim' && !views.Ada.players[0].putts) {
            seen.push(views.Ada.course);
            assert.deepEqual(views.Ada.pars, seen.map(index => COURSES[index].par), 'Only holes reached so far are sent');
        }
        next();
    }
    assert.equal(new Set(seen).size, 3);
    assert.deepEqual(seen, seen.toSorted((a, b) => a - b));
    assert.equal(views.Ada.players[0].card.length, 3);
    controller.replay(client('Ada'), () => true);
    assert.deepEqual([views.Ada.hole, views.Ada.holes, views.Ada.players[0].total], [1, 3, 0]);
});

test('setup refuses an unplayable match', () => {
    for (const maxRounds of [0, 16, 1.5]) assert.match(table(['Ada', 'Bea'], { maxRounds }).errors[0], /1 to 15 holes/);
    assert.match(table(['Ada']).errors[0], /2 to 8 players/);
});

test('the protocol rejects impossible putts', () => {
    const putt = fields => validateClientMessage({ type: 'golf_putt', roundId: 'round', angle: 0, power: 0.5, ...fields });
    assert.ok(putt({}));
    for (const fields of [{ power: 0 }, { power: 1.01 }, { power: NaN }, { angle: 4 }, { angle: '0' }, { extra: 1 }]) {
        assert.equal(putt(fields), null);
    }
});
