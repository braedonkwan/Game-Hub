const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_ROUND_SCORE, calculateRoundScore } = require('../../../shared/scoring.mjs');

test('calculateRoundScore awards full points for instant answers', () => {
    assert.equal(calculateRoundScore(0), 1000);
    assert.equal(MAX_ROUND_SCORE, 1000);
});

test('calculateRoundScore falls evenly to half at the time limit', () => {
    assert.equal(calculateRoundScore(2500, 10000), 875);
    assert.equal(calculateRoundScore(5000, 10000), 750);
    assert.equal(calculateRoundScore(10000, 10000), 500);
    assert.equal(calculateRoundScore(5000, 20000), 875);
});

test('calculateRoundScore never drops below half for a late timer', () => {
    assert.equal(calculateRoundScore(100000000), 500);
});

test('calculateRoundScore handles negative elapsed time defensively', () => {
    assert.equal(calculateRoundScore(-100), 1000);
});
