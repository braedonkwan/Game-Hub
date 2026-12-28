const { playerKey } = require('../utils');

const BUY_IN_ERROR = 'A paid match needs two or more players and everyone must afford the buy-in. Lower it or earn money in Mines.';

function canBuyIn(wallet, names, buyIn) {
    const entrants = new Set(names.map(playerKey));
    return !entrants.has('') && entrants.size === names.length
        && Number.isSafeInteger(buyIn) && buyIn >= 0 && Number.isSafeInteger(names.length * buyIn)
        && (!buyIn || names.length >= 2) && names.every(name => {
            const balance = wallet.balance(name);
            return Number.isSafeInteger(balance) && balance >= buyIn
                && Number.isSafeInteger(balance + (names.length - 1) * buyIn);
        });
}

function createMatchPot(wallet, names, buyIn) {
    if (!canBuyIn(wallet, names, buyIn)) return null;
    const entrants = new Set(names.map(playerKey));
    const total = entrants.size * buyIn;
    for (const key of entrants) wallet.setBalance(key, wallet.balance(key) - buyIn);
    let open = true;

    function refund() {
        if (!open) return;
        open = false;
        for (const key of entrants) wallet.setBalance(key, wallet.balance(key) + buyIn);
    }

    function update(scores, final) {
        if (!open) return;
        let rows = Object.values(scores);
        if (buyIn) {
            // Connection IDs can change. Pay each entrant once, in original buy-in order.
            const byName = new Map(rows.map(row => [playerKey(row.username), row]));
            rows = [...entrants].map(key => byName.get(key)).filter(Boolean);
        }
        const best = Math.max(...rows.map(row => row.score));
        const winners = rows.filter(row => row.score === best);
        if (final && !winners.length) return refund();
        if (final) {
            open = false;
            winners.forEach((row, index) => {
                row.payoutCents = Math.floor(total / winners.length) + Number(index < total % winners.length);
                wallet.setBalance(row.username, wallet.balance(row.username) + row.payoutCents);
            });
        }
        for (const row of rows) {
            row.potCents = total;
            row.balanceCents = wallet.balance(row.username);
        }
    }

    return {
        total, update, refund,
        eligible: name => !buyIn || entrants.has(playerKey(name)),
        committed: name => open && entrants.has(playerKey(name)) ? buyIn : 0,
    };
}

module.exports = { BUY_IN_ERROR, canBuyIn, createMatchPot };
