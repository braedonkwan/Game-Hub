const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createMatch, beginRound, move, expire, gapResult, resolveThrows } = require('./partyRules');

function match(id) {
    const m = createMatch(id, ['Ada', 'Bea', 'Cal']);
    beginRound(m);
    return m;
}

test("Liar's Dice draws seats at random", t => {
    t.mock.method(crypto, 'randomInt', () => 0);
    const m = createMatch('liars_dice', ['Ada', 'Bea', 'Cal']);
    assert.deepEqual(m.players.map(p => p.username), ['Bea', 'Cal', 'Ada']);
    assert.equal(m.current.username, 'Bea');
});

test('dice bids must rise, respect the remaining dice and count exact faces', t => {
    t.mock.method(crypto, 'randomInt', length => length - 1);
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

test('royale replays level throws and eliminates the group beaten by the most players', () => {
    for (const [choices, expected] of [
        [['rock','paper','scissors'], [true,true,true]],
        [['paper','paper','paper'], [true,true,true]],
        [['rock','scissors','rock'], [true,false,true]],
        [['rock','paper','rock'], [false,true,false]],
        [['scissors','paper','paper'], [true,false,false]],
        [['rock','rock','paper','scissors'], [true,true,true,false]],
        [['rock','rock','rock','paper','paper','scissors'], [false,false,false,true,true,false]],
        [['rock','rock','paper','paper','scissors','scissors'], [true,true,true,true,true,true]],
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

test('Crash rejects early exits and ties server receipts in the same tenth', () => {
    const m = match('crash');
    const cash = { move: 'cash_out' };
    assert.equal(move(m, m.players[0], cash, -1), 'invalid');
    move(m, m.players[0], cash, 0);
    move(m, m.players[1], cash, 6000);
    move(m, m.players[2], cash, 6099);
    assert.deepEqual(m.players.map(p => p.score), [1,61,61]);
    assert.equal(expire(m), 'finish');
});

test('Crash displays the cumulative probability across the full flight', () => {
    const { crashRisk } = require('../../../shared/crash.mjs');
    assert.equal(crashRisk(0), 0);
    assert.equal(crashRisk(1500), 0);
    assert.equal(crashRisk(2000), 0);
    assert.equal(crashRisk(8500), 0.5);
    assert.equal(crashRisk(10000), 8 / 13);
    assert.equal(crashRisk(15000), 1);
    assert.equal(crashRisk(16000), 1);
});

test('Colour Rush rewards faster correct picks, penalizes misses and gives zero on timeout', () => {
    const m = createMatch('colour_rush', ['A','B','C','D'], 1, 'word');
    beginRound(m);
    m.ink = 'green';
    m.word = 'blue';
    move(m, m.players[0], { move: 'blue' }, 500);
    move(m, m.players[1], { move: 'blue' }, 2000);
    move(m, m.players[2], { move: 'green' }, 100);
    assert.equal(expire(m), 'finish');
    assert.deepEqual(m.players.map(p => p.score), [900, 600, -250, 0]);
    assert.equal(m.players[2].result, '-250 for green');
});

test('Rule Flip draws a new rule each round and scores the one shown', () => {
    const m = createMatch('colour_rush', ['A','B'], 100, 'flip');
    const seen = new Set();
    for (let i = 0; i < 100; i++) {
        beginRound(m);
        seen.add(m.rule);
        assert.notEqual(m.ink, m.word);
        const before = m.players.map(p => p.score);
        const other = m.rule === 'ink' ? 'word' : 'ink';
        move(m, m.players[0], { move: m[m.rule] }, 0);
        move(m, m.players[1], { move: m[other] }, 0);
        assert.deepEqual(m.players.map((p, seat) => p.score - before[seat]), [1000, -250]);
    }
    assert.deepEqual([...seen].sort(), ['ink', 'word']);
});

test('Numeric memory rejects letters and keeps survivors tied if all time out', () => {
    const m = createMatch('memory_royale', ['A','B'], 5, 'numbers');
    beginRound(m);
    assert.match(m.sequence, /^[0-9]{3}$/);
    assert.equal(move(m, m.players[0], { move: m.sequence }), 'invalid');
    m.memorizing = false;
    assert.equal(move(m, m.players[0], { move: 'ABC' }), 'invalid');
    assert.equal(expire(m), 'finish');
    assert.deepEqual(m.players.map(p => p.score), [0, 0]);
});

test('Memory breaks a shared miss by characters in the right place', () => {
    const play = (...answers) => {
        const m = createMatch('memory_royale', ['A','B','C'], 5, 'numbers');
        beginRound(m);
        m.sequence = '123';
        m.memorizing = false;
        answers.forEach((answer, i) => answer && move(m, m.players[i], { move: answer }));
        if (answers.includes(null)) expire(m);
        return m.finalists?.map(p => p.username) ?? null;
    };
    assert.deepEqual(play('124', '199', null), ['A']);
    assert.deepEqual(play('124', '923', '111'), ['A', 'B']);
    assert.equal(play('123', '124', '124'), null);
});
