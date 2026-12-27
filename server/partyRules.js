const crypto = require('node:crypto');
const { createShoe } = require('./cardShoe');
const { multiplier } = require('../shared/crash.mjs');

const throws = ['rock', 'paper', 'scissors'];
const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const rank = card => ['A','2','3','4','5','6','7','8','9','10','J','Q','K'].indexOf(card.slice(0, -1));

function dealGap() {
    const shoe = createShoe(1, 1);
    shoe.begin(2);
    const low = shoe.draw();
    const remaining = Array.from({ length: 51 }, () => shoe.draw());
    const index = remaining.findIndex(card => Math.abs(rank(card) - rank(low)) >= 2);
    const [high] = remaining.splice(index, 1);
    // The third card can still be any of the fifty remaining cards.
    return [...[low, high].sort((a, b) => rank(a) - rank(b)), remaining[crypto.randomInt(50)]];
}

function gapResult([low, high, third]) {
    const value = rank(third);
    if (value === rank(low) || value === rank(high)) return -2;
    return value > rank(low) && value < rank(high) ? 1 : -1;
}

function resolveThrows(players) {
    const choices = new Set(players.map(p => p.choice));
    if (choices.size !== 2) return 'Draw! Everyone still in throws again.';
    const win = [...choices].find(choice => choices.has(beats[choice]));
    for (const p of players) {
        p.active = p.choice === win;
        p.score = Number(p.active);
    }
    return win + ' beats ' + beats[win] + '.';
}

function createMatch(id, names) {
    const dice = id === 'liars_dice';
    const players = names.map(username => ({
        username, score: dice ? 5 : Number(id === 'rps_royale'), active: true,
        choice: null, result: '', dice: [],
    }));
    const match = { id, players, round: 0, bid: null, current: dice ? players[0] : null,
        cards: [], message: '', revealing: false };
    return match;
}

function beginRound(m) {
    m.round++;
    m.bid = null;
    m.message = '';
    m.revealing = false;
    for (const p of m.players) {
        p.choice = null;
        if (!p.active) { p.dice = []; p.result = 'Out'; continue; }
        p.result = '';
        if (m.id === 'liars_dice') p.dice = Array.from({ length: p.score }, () => 1 + crypto.randomInt(6));
    }
    if (m.id === 'in_between') m.cards = dealGap();
}

function nextSeat(m, player) {
    const index = m.players.indexOf(player);
    return [...m.players.slice(index + 1), ...m.players.slice(0, index)].find(p => p.active);
}

function diceTurn(m, command) {
    const { bid, current } = m;
    if (command.type === 'dice_bid') {
        const { quantity, face } = command;
        const count = m.players.reduce((sum, p) => sum + p.dice.length, 0);
        if (quantity > count || (bid && (quantity < bid.quantity ||
            (quantity === bid.quantity && face <= bid.face)))) return 'invalid';
        m.bid = { username: current.username, quantity, face };
        m.current = nextSeat(m, current);
        return 'turn';
    }
    if (!bid || command.move !== 'challenge') return 'invalid';
    const actual = m.players.flatMap(p => p.dice).filter(value => value === bid.face).length;
    const loser = actual >= bid.quantity ? current : m.players.find(p => p.username === bid.username);
    loser.score--;
    loser.active = loser.score > 0;
    loser.result = loser.active ? 'Lost a die' : 'Out';
    m.message = current.username + ' challenged. Found ' + actual + ' matching dice. ' + loser.username + ' loses a die.';
    m.current = loser.active ? loser : nextSeat(m, loser);
    return m.players.filter(p => p.active).length === 1 ? 'finish' : 'reveal';
}

function resolveChoices(m) {
    const live = m.players.filter(p => p.active);
    if (m.id === 'rps_royale') {
        for (const p of live) {
            p.choice ??= throws[crypto.randomInt(3)];
            p.result = p.choice;
        }
        m.message = resolveThrows(live);
        const left = live.filter(p => p.active).length;
        if (m.round === 20 && left > 1) m.message = 'Round limit reached. Survivors share the pot.';
        return left === 1 || m.round === 20 ? 'finish' : 'reveal';
    }
    const factor = gapResult(m.cards);
    m.message = factor === 1 ? 'Inside! Bets win.' : factor === -2 ? 'On a post! Lose twice your bet.' : 'Outside. Bets lose.';
    for (const p of live) {
        const stake = Number(p.choice?.slice(3)) || 0;
        const delta = stake * factor;
        p.score += delta;
        p.result = stake ? (delta > 0 ? '+' : '') + delta + ' pts' : 'Pass';
    }
    return m.round === 5 ? 'finish' : 'reveal';
}

function move(m, player, command, elapsed) {
    if (m.id === 'liars_dice') return diceTurn(m, command);
    const choice = command.move;
    if (m.id === 'crash') {
        if (choice !== 'cash_out' || elapsed < 0) return 'invalid';
        player.score = multiplier(elapsed);
    } else if (m.id === 'rps_royale' ? !throws.includes(choice) :
        !['pass', 'bet1', 'bet2', 'bet3'].includes(choice)) return 'invalid';
    player.choice = choice;
    if (m.id === 'crash' || m.players.some(p => p.active && !p.choice)) return 'wait';
    return resolveChoices(m);
}

function expire(m) {
    if (m.id === 'crash') return 'finish';
    if (m.id === 'liars_dice') return diceTurn(m, m.bid ? { move: 'challenge' } :
        { type: 'dice_bid', quantity: 1, face: 1 });
    return resolveChoices(m);
}

module.exports = { createMatch, beginRound, move, expire, gapResult, resolveThrows };
