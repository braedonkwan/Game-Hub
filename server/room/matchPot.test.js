const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatchPot } = require('./matchPot');
const { createRoomWallet } = require('./roomWallet');

const names = ['A', 'B', 'C'];
function fundedWallet() {
    const wallet = createRoomWallet();
    for (const name of names) wallet.setBalance(name, 100);
    return wallet;
}

test('odd cents follow buy-in order even if a reconnect reorders the winners', () => {
    const wallet = fundedWallet();
    const pot = createMatchPot(wallet, names, 51);
    const scores = [{ username: 'B', score: 10 }, { username: 'C', score: 0 }, { username: 'a', score: 10 }];
    pot.update(scores, false);
    assert.equal(pot.committed('A'), 51);
    pot.update(scores, true);
    pot.update(scores, true);
    pot.refund();
    assert.deepEqual(scores.map(row => row.payoutCents), [76, undefined, 77]);
    assert.deepEqual(names.map(wallet.balance), [126, 125, 49]);
    assert.equal(pot.committed('A'), 0);
});

test('invalid buy-ins leave every balance intact', () => {
    const wallet = fundedWallet();
    for (const buyIn of [NaN, 1.5, -1, 101]) assert.equal(createMatchPot(wallet, names, buyIn), null);
    assert.equal(createMatchPot(wallet, ['A', 'a', 'B'], 20), null);
    assert.deepEqual(names.map(wallet.balance), [100, 100, 100]);
});

test('no eligible winner refunds each buy-in once, even if settlement is retried', () => {
    const wallet = fundedWallet();
    const pot = createMatchPot(wallet, names, 100);
    pot.update([{ username: 'Viewer', score: 1 }], true);
    pot.refund();
    pot.update([{ username: 'A', score: 1 }], true);
    assert.deepEqual(names.map(wallet.balance), [100, 100, 100]);
    assert.equal(wallet.balance('Viewer'), 0);
});
