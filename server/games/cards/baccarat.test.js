const test = require('node:test');
const assert = require('node:assert/strict');
const { total, status, showdown } = require('./baccarat');
const { createMatchPot } = require('../../room/matchPot');
const { createRoomWallet } = require('../../room/roomWallet');

test('Baccarat scores the last digit, offers draws through five and stops after three cards', () => {
    assert.equal(total(['A♥', '10♣', 'Q♦']), 1);
    assert.equal(total(['9♥', '8♠', '7♥']), 4);
    assert.equal(status(['7♥', '8♦']), '');
    assert.equal(status(['6♣', 'K♣']), 'Stand');
    assert.equal(status(['9♣', 'J♣']), 'Natural');
    assert.equal(status(['7♥', '8♦', '6♠']), 'Drew');
});

test('equal scores split the pot even when only one hand is a natural', () => {
    const wallet = createRoomWallet();
    const names = ['Ada', 'Bea', 'Cal'];
    names.forEach(name => wallet.setBalance(name, 100));
    const pot = createMatchPot(wallet, names, 50);
    const hands = [['9♥', 'K♣'], ['2♥', '3♠', '4♣'], ['A♠', '7♦']]
        .map((cards, i) => ({ username: names[i], cards }));
    showdown(hands, pot);
    assert.deepEqual(hands.map(hand => hand.winner), [true, true, false]);
    assert.deepEqual(names.map(name => wallet.balance(name)), [125, 125, 50]);
});
