const test = require('node:test');
const assert = require('node:assert/strict');
const { createShoe } = require('./cardShoe');
const { total, showdown } = require('./blackjack');

test('aces soften, natural blackjack beats three-card 21 and busted players lose', () => {
    assert.equal(total(['A♣', 'A♥', '9♦']), 21);
    assert.equal(total(['A♣', 'A♥', '9♦', 'K♠']), 21);
    const natural = ['A♣', 'K♠'];
    const twentyOne = ['9♥', '5♦', '7♣'];
    assert.deepEqual(play([natural, twentyOne, ['K♥', 'Q♥', '3♥']]), [1200, 900, 900]);
});

function play(cards) {
    const wallet = require('../../room/roomWallet').createRoomWallet();
    const names = cards.map((_, i) => 'Player' + i);
    for (const name of names) wallet.setBalance(name, 1000);
    const pot = require('../../room/matchPot').createMatchPot(wallet, names, 100);
    showdown(cards.map((cards, i) => ({ cards, username: names[i] })), pot);
    return names.map(name => wallet.balance(name));
}

test('only the highest non-busted hands share the pot and all busts refund', () => {
    const bust = ['K♥', 'Q♥', '3♥'];
    assert.deepEqual(play([['10♣', '9♣'], ['K♦', '9♦'], ['8♥', '10♥']]), [1050, 1050, 900]);
    assert.deepEqual(play([bust, ['10♣', '9♦', '5♦']]), [1000, 1000]);
});

test('shoe enforces settings and contains exactly one copy per deck', () => {
    for (const args of [[0, 5], [9, 5], [1, 0], [1, 101], [2, 1.5]]) assert.equal(createShoe(...args), null);
    const shoe = createShoe(2, 100);
    shoe.begin(1);
    const cards = Array.from({ length: 104 }, () => shoe.draw());
    assert.equal(new Set(cards).size, 52);
    for (const card of new Set(cards)) assert.equal(cards.filter(c => c === card).length, 2);
    shoe.begin(1);
    assert.equal(shoe.sinceShuffle, 1);
    assert.ok(shoe.draw());
});
