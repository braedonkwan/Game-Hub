const { ROOM_STARTING_BALANCE_CENTS } = require('../../shared/protocol.mjs');
const { playerKey } = require('../utils');

function createRoomWallet() {
    const balances = new Map();
    return {
        balance(username) {
            return balances.get(playerKey(username)) ?? ROOM_STARTING_BALANCE_CENTS;
        },
        setBalance(username, amount) {
            balances.set(playerKey(username), amount);
        },
        reset() {
            balances.clear();
        },
    };
}

module.exports = { createRoomWallet };
