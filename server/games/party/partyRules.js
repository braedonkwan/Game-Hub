const crypto = require('node:crypto');
const { createShoe } = require('../cards/cardShoe');
const { shuffleArray } = require('../../utils');
const { DEFAULT_GAP_ROUNDS, MAX_DICE_EACH, RUSH_COLOURS, RUSH_MISS_POINTS, RUSH_MS } = require('../../../shared/protocol.mjs');
const { exitScore } = require('../../../shared/crash.mjs');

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

// Each throw scores the players it beats minus the players who beat it. The lowest score is out.
function resolveThrows(players) {
    const count = Object.fromEntries(throws.map(choice => [choice, players.filter(p => p.choice === choice).length]));
    const margin = choice => count[beats[choice]] - count[throws.find(other => beats[other] === choice)];
    const shown = throws.filter(choice => count[choice]);
    const worst = Math.min(...shown.map(margin));
    const out = shown.filter(choice => margin(choice) === worst);
    if (out.length === shown.length) return 'Draw! Everyone still in throws again.';
    for (const p of players) {
        p.active = !out.includes(p.choice);
        p.score = Number(p.active);
    }
    const [win] = shown.filter(choice => !out.includes(choice));
    if (shown.length === 2) return win + ' beats ' + out[0] + '.';
    return out.join(' and ') + (out.length === 1 ? ' loses' : ' lose') + ' to more players than anyone else.';
}

function createMatch(id, names, maxRounds = DEFAULT_GAP_ROUNDS, partyMode, diceEach = MAX_DICE_EACH) {
    const dice = id === 'liars_dice';
    // Turn order matters here, so joining first must not decide who opens.
    const seats = dice ? shuffleArray(names, length => crypto.randomInt(length)) : names;
    const players = seats.map(username => ({
        username, score: dice ? diceEach : Number(id === 'rps_royale'), active: true,
        choice: null, result: '', dice: [],
    }));
    const match = { id, players, maxRounds, partyMode, diceEach, round: 0, bid: null, current: dice ? players[0] : null,
        cards: [], message: '', revealing: false, finalists: null };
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
    if (m.id === 'memory_royale') {
        const alphabet = m.partyMode === 'numbers' ? '0123456789' : '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        m.sequence = Array.from({ length: m.round + 2 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
        m.memorizing = true;
    }
    if (m.id === 'colour_rush') {
        m.word = RUSH_COLOURS[crypto.randomInt(4)];
        m.ink = RUSH_COLOURS[crypto.randomInt(4)];
        m.rule = m.partyMode;
        if (m.partyMode === 'flip') {
            m.rule = crypto.randomInt(2) ? 'word' : 'ink';
            // The two answers always differ, so nobody scores without reading the cue.
            const others = RUSH_COLOURS.filter(colour => colour !== m.word);
            m.ink = others[crypto.randomInt(others.length)];
        }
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

// When the last players all miss together, the closest answer wins.
function breakMemoryTie(m, live) {
    const correct = p => [...m.sequence].filter((character, i) => p.choice?.[i] === character).length;
    const best = Math.max(...live.map(correct));
    for (const p of live) if (p.choice) p.result = 'Missed · ' + correct(p) + '/' + m.sequence.length + ' in place';
    m.finalists = live.filter(p => correct(p) === best);
    m.message += m.finalists.length === 1 ? ' ' + m.finalists[0].username + ' was closest.' : ' The closest players tied.';
}

function resolveChoices(m) {
    const live = m.players.filter(p => p.active);
    if (m.id === 'memory_royale') {
        for (const p of live) {
            p.active = p.choice === m.sequence;
            if (p.active) p.score++;
            p.result = p.active ? 'Correct' : p.choice ? 'Missed' : 'Time up';
        }
        const left = live.filter(p => p.active).length;
        m.message = 'Sequence: ' + m.sequence + '.';
        if (left === 0) breakMemoryTie(m, live);
        return left <= 1 || m.round === 20 ? 'finish' : 'reveal';
    }
    if (m.id === 'colour_rush') {
        const target = m[m.rule];
        m.message = (m.rule === 'ink' ? 'Ink' : 'Word') + ' was ' + target + '.';
        for (const p of live) {
            const points = p.choice === target ? Math.max(1, Math.ceil((RUSH_MS - p.elapsed) / 5)) :
                p.choice ? -RUSH_MISS_POINTS : 0;
            p.score += points;
            p.result = points > 0 ? '+' + points + ' in ' + (p.elapsed / 1000).toFixed(2) + 's' :
                p.choice ? points + ' for ' + p.choice : 'Time up';
        }
        return m.round === m.maxRounds ? 'finish' : 'reveal';
    }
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
    return m.round === m.maxRounds ? 'finish' : 'reveal';
}

function move(m, player, command, elapsed) {
    if (m.id === 'liars_dice') return diceTurn(m, command);
    const choice = command.move;
    if (m.id === 'crash') {
        if (choice !== 'cash_out' || elapsed < 0) return 'invalid';
        player.score = exitScore(elapsed);
    } else if (m.id === 'memory_royale') {
        if (m.memorizing || choice?.length !== m.sequence.length ||
            !(m.partyMode === 'numbers' ? /^[0-9]+$/ : /^[A-Z0-9]+$/).test(choice)) return 'invalid';
    } else if (m.id === 'colour_rush') {
        if (!RUSH_COLOURS.includes(choice) || elapsed < 0 || elapsed >= RUSH_MS) return 'invalid';
        player.elapsed = elapsed;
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
