const test = require('node:test');
const assert = require('node:assert/strict');
const { GAME_STATES } = require('../../constants');
const { MAZES } = require('../../../shared/chompMazes.mjs');
const { canLeave } = require('../../../shared/chomp.mjs');
const { validateClientMessage } = require('../../../shared/protocol.mjs');
const { validateServerMessage } = require('../../../shared/serverMessages.mjs');
const { createMatchPot } = require('../../room/matchPot');
const { createRoomWallet } = require('../../room/roomWallet');
const { createChompController } = require('./chompController');

const { SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

function table(names = ['Ada', 'Bea'], settings = { maxRounds: 1 }) {
    const wallet = createRoomWallet();
    for (const name of names) wallet.setBalance(name, 1000);
    const game = {}, views = {}, frames = {}, errors = [];
    let clock = 1000, timer;
    const clients = [...names, 'Viewer'].map(username => ({ username }));
    const controller = createChompController({
        game, matchPlayers: () => names, openPot: entrants => createMatchPot(wallet, entrants, 100), now: () => clock,
        isActiveClient: client => !client.gone, broadcastPlayers() {}, settleGame: () => true, checkSessionWinner() {},
        broadcast: (predicate, send) => clients.filter(predicate).forEach(send),
        clearRoundTimeout() { timer = null; }, setRoundTimeout: (task, delay) => { timer = { task, delay }; },
        resetToSetupWithError: error => errors.push(error),
        updateClientState(client, state, payload) {
            const message = JSON.parse(JSON.stringify({ ...payload, state }));
            assert.ok(validateServerMessage(message), JSON.stringify(message));
            client.state = state;
            (message.type === 'chomp_frame' ? frames : views)[client.username] = message;
        },
    });
    controller.setup(clients[0], settings, () => true);
    const next = () => { const { task, delay } = timer; clock += delay; task(); };
    return {
        controller, game, views, frames, errors, wallet, next,
        client: name => clients.find(entry => entry.username === name),
        until(phase) { for (let i = 0; i < 3000 && views.Ada.phase !== phase && game.phase !== GAME_OVER; i++) next(); },
        stall(ms) { clock += ms; timer.task(); },
        steer: (name, heading, roundId = game.roundId) => controller.handleAnswer(clients.find(c => c.username === name),
            { type: 'chomp_steer', roundId, heading }),
    };
}

test('a turn pressed during the countdown counts once play begins', () => {
    const { views, frames, steer, next } = table();
    assert.deepEqual([views.Ada.phase, views.Ada.state, views.Viewer.state], ['ready', SELECT_ANSWER, WAITING]);
    const { roundId } = views.Ada;
    const start = views.Ada.view.players[0];
    for (const heading of [0, 1, 2, 3]) steer('Ada', heading);
    steer('Viewer', 1);
    next();
    assert.deepEqual([views.Ada.phase, views.Ada.roundId, views.Ada.view.players[0].want], ['play', roundId, 3]);
    steer('Ada', [0, 1, 2, 3].find(heading => canLeave(MAZES[views.Ada.maze], start.x, start.y, heading)));
    next();
    assert.equal(frames.Ada.roundId, roundId);
    assert.equal(frames.Viewer.state, WAITING);
    for (let i = 0; i < 10; i++) next();
    assert.notDeepEqual([frames.Ada.players[0].x, frames.Ada.players[0].y], [start.x, start.y]);
});

test('a round lasts a minute and a match uses a new maze each time', () => {
    const { views, next, until, game } = table(['Ada', 'Bea'], { maxRounds: 3 });
    const mazes = [], ids = [];
    while (game.phase !== GAME_OVER) {
        mazes.push(views.Ada.maze);
        ids.push(views.Ada.roundId);
        until('play');
        assert.equal(views.Ada.deadlineAt - views.Ada.startedAt, 60000);
        until('result');
        if (game.phase === GAME_OVER) break;
        assert.equal(views.Ada.state, WAITING);
        next();
    }
    assert.equal(new Set(mazes).size, 3);
    assert.equal(new Set(ids).size, 3);
    assert.equal(views.Ada.round, 3);
});

test('the highest total takes the pot and scores carry between rounds', () => {
    const { views, steer, next, until, game, wallet, controller, client } = table(['Ada', 'Bea'], { maxRounds: 2 });
    let turns = 0;
    while (game.phase !== GAME_OVER) {
        if (views.Ada.phase === 'play') steer('Ada', turns++ % 4);
        next();
        if (views.Ada.phase === 'result' && game.phase !== GAME_OVER) {
            const [ada] = views.Ada.players;
            assert.equal(ada.score, ada.gained);
        }
    }
    const [ada, bea] = views.Ada.players;
    const paid = 1000 + (ada.winner && !bea.winner ? 100 : ada.winner ? 0 : -100);
    assert.equal(ada.winner, ada.score >= bea.score);
    assert.equal(wallet.balance('Ada'), paid);
    assert.equal(wallet.balance('Ada') + wallet.balance('Bea'), 2000);
    controller.replay(client('Ada'), () => true);
    assert.deepEqual([views.Ada.round, views.Ada.rounds, views.Ada.players[0].score], [1, 2, 0]);
    until('play');
});

test('stale steering and steering between rounds change nothing', () => {
    const { views, steer, until, controller, client } = table(['Ada', 'Bea'], { maxRounds: 2 });
    steer('Ada', 1, 'an-older-round');
    controller.sync(client('Ada'));
    assert.equal(views.Ada.view.players[0].want, -1);
    until('result');
    const { want } = views.Ada.view.players[0];
    steer('Ada', (want + 1) % 4);
    controller.sync(client('Ada'));
    assert.equal(views.Ada.view.players[0].want, want);
});

test('a stalled server slows the maze down rather than skipping ahead', () => {
    const { frames, steer, until, next, stall } = table();
    until('play');
    for (const heading of [0, 1, 2, 3]) steer('Ada', heading);
    next();
    const before = frames.Ada.players[0].safe;
    stall(1500);
    assert.ok(before - frames.Ada.players[0].safe <= 250);
});

test('a player who disconnects is lifted out of the maze and can come back', () => {
    const { controller, client, frames, until, next } = table(['Ada', 'Bea', 'Cal']);
    until('play');
    client('Cal').gone = true;
    controller.onDisconnect(client('Cal'));
    next();
    assert.equal(frames.Ada.players[2].away, true);
    client('Cal').gone = false;
    assert.ok(controller.sync(client('Cal')));
    controller.onJoin(client('Cal'));
    next();
    assert.equal(frames.Cal.players[2].away, false);
    controller.onRemove(client('Cal'));
    assert.ok(controller.hasPlayer('cal') && controller.isEntrant(client('Cal')));
});

test('setup refuses an unplayable match', () => {
    for (const maxRounds of [0, 6, 1.5]) assert.match(table(['Ada', 'Bea'], { maxRounds }).errors[0], /1 to 5 rounds/);
    assert.match(table(['Ada']).errors[0], /2 to 8 players/);
});

test('the protocol rejects impossible headings', () => {
    const steer = heading => validateClientMessage({ type: 'chomp_steer', roundId: 'round', heading });
    assert.ok(steer(0) && steer(3));
    for (const heading of [-1, 4, 1.5, '1', null]) assert.equal(steer(heading), null);
});

test('the final table counts ghosts, steals and times caught over the match', () => {
    const { views, frames, steer, next, game } = table(['Ada', 'Bea'], { maxRounds: 2 });
    const expected = [0, 1].map(() => ({ ghosts: 0, steals: 0, caught: 0 }));
    let last, turns = 0;
    while (game.phase !== GAME_OVER) {
        if (views.Ada.phase === 'play') steer(turns % 2 ? 'Ada' : 'Bea', Math.floor(turns++ / 7) % 4);
        next();
        if (frames.Ada === last || !frames.Ada) continue;
        last = frames.Ada;
        for (const { kind, player, rival } of last.events) {
            if (kind === 'ghost') expected[player].ghosts++;
            if (kind === 'caught') expected[player].caught++;
            if (kind === 'steal') { expected[player].steals++; expected[rival].caught++; }
        }
    }
    assert.deepEqual(views.Ada.players.map(p => p.tally), expected);
    assert.ok(expected[0].caught + expected[1].caught > 0, 'The match should have something to count');
});
