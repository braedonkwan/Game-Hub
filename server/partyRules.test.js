const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch, beginRound, move, expire, gapResult, resolveThrows } = require('./partyRules');

function match(id) {
    const m = createMatch(id, ['Ada', 'Bea', 'Cal']);
    beginRound(m);
    return m;
}

test('dice bids must rise, respect the remaining dice and count exact faces', () => {
    const m = match('liars_dice');
    const bid = (quantity, face) => move(m, m.current, { type: 'dice_bid', quantity, face });
    assert.equal(bid(16, 1), 'invalid');
    assert.equal(bid(3, 2), 'turn');
    assert.equal(bid(3, 2), 'invalid');
    assert.equal(bid(2, 6), 'invalid');
    assert.equal(bid(3, 3), 'turn');
    for (const p of m.players) p.dice = [3,1,1,1,1];
    assert.equal(expire(m), 'reveal');
    assert.equal(m.current.username, 'Cal');
    assert.equal(m.current.score, 4);
    beginRound(m);
    assert.equal(m.current.dice.length, 4);
    assert.equal(bid(14, 6), 'turn');
    m.players[0].dice[0] = 1;
    assert.equal(expire(m), 'reveal');
    assert.equal(m.current.score, 3);
});

test('royale replays one or three throws and eliminates only the beaten group', () => {
    for (const [choices, expected] of [
        [['rock','paper','scissors'], [true,true,true]],
        [['paper','paper','paper'], [true,true,true]],
        [['rock','scissors','rock'], [true,false,true]],
        [['rock','paper','rock'], [false,true,false]],
        [['scissors','paper','paper'], [true,false,false]],
    ]) {
        const players = choices.map(choice => ({ choice, active: true }));
        resolveThrows(players);
        assert.deepEqual(players.map(p => p.active), expected);
    }
});

test('In Between uses strict boundaries, ace low, double losses on posts and automatic passes', () => {
    assert.equal(gapResult(['A♠','K♦','10♣']), 1);
    assert.equal(gapResult(['3♠','Q♦','A♥']), -1);
    assert.equal(gapResult(['3♠','Q♦','Q♥']), -2);
    const m = match('in_between');
    m.cards = ['3♠','Q♦','3♥'];
    move(m, m.players[0], { move: 'bet3' });
    assert.equal(expire(m), 'reveal');
    assert.deepEqual(m.players.map(p => p.score), [-6,0,0]);
});

test('Crash rejects early cash-outs and records the server multiplier', () => {
    const m = match('crash');
    const cash = { move: 'cash_out' };
    assert.equal(move(m, m.players[0], cash, -1), 'invalid');
    move(m, m.players[0], cash, 0);
    move(m, m.players[1], cash, 6000);
    assert.deepEqual(m.players.map(p => p.score), [100,271,0]);
    assert.equal(expire(m), 'finish');
});
