const crypto = require('node:crypto');
const { MAX_DECKS, MAX_SHUFFLE_EVERY } = require('../../../shared/games.mjs');
const { shuffleArray } = require('../../utils');

const deck = [...'♠♥♦♣'].flatMap(suit =>
    ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].map(rank => rank + suit));

function createShoe(decks, shuffleEvery) {
    if (!Number.isInteger(decks) || decks < 1 || decks > MAX_DECKS ||
        !Number.isInteger(shuffleEvery) || shuffleEvery < 1 || shuffleEvery > MAX_SHUFFLE_EVERY) return null;
    let cards = [];
    let discards = [];
    let round = 0;
    let sinceShuffle = 0;
    function shuffle(pool) {
        cards = shuffleArray(pool, n => crypto.randomInt(n));
        discards = [];
        sinceShuffle = 1;
    }
    return {
        decks, shuffleEvery,
        get round() { return round; },
        get sinceShuffle() { return sinceShuffle; },
        begin(players) {
            round++;
            if (sinceShuffle >= shuffleEvery || cards.length < 2 * players) {
                shuffle(Array(decks).fill(deck).flat());
            } else sinceShuffle++;
        },
        draw() {
            // Only completed hands can be recycled if a long hand exhausts the shoe.
            if (!cards.length) shuffle(discards);
            return cards.pop();
        },
        discard(played) { discards.push(...played); },
    };
}

module.exports = { createShoe };
