const test = require('node:test');
const assert = require('node:assert/strict');
const { parseClientMessage } = require('./messages');
const parse = (value) => parseClientMessage(Buffer.from(JSON.stringify(value)));

test('incoming messages require a known type, bounded data and the exact allowed fields', () => {
    for (const message of [null, [], { type: 'unknown' }, { type: 'ready' },
        { type: 'answer', roundId: 'round', optionId: 'option', correct: true },
        { type: 'answer', roundId: '', optionId: 'option' },
        { type: 'set_username', username: 'x'.repeat(100) },
        { type: 'start_game', settings: { startingCash: '500.00' } },
        { type: 'start_game', settings: { maxRounds: '5' } },
        { type: 'start_game', settings: { guessSeconds: 5.5 } },
        { type: 'start_game', settings: { playlistId: '../private' } },
        { type: 'start_game', settings: { difficulty: 'impossible' } },
        { type: 'start_game', settings: { unexpected: true } },
        { type: 'colours_bet', roundId: 'round', bets: { unknown: 50 } }]) assert.equal(parse(message), null);
    assert.equal(parseClientMessage(Buffer.from('ready')), null);
    assert.equal(parseClientMessage(Buffer.from('{')), null);
    assert.equal(parseClientMessage(Buffer.from('x'.repeat(8193))), null);
    assert.equal(parseClientMessage(Buffer.from('{}'), true), null);
});

test('incoming round actions preserve opaque IDs and valid setup values', () => {
    for (const message of [
        { type: 'answer', roundId: 'round-id', optionId: 'option-id' },
        { type: 'ready', roundId: 'round-id' },
        { type: 'start_game', settings: { maxRounds: 5, playlistId: 'a'.repeat(22), guessSeconds: 10 } },
        { type: 'colours_bet', roundId: 'round-id', bets: { red: '0.50', blue: '' } },
        { type: 'new_game' },
    ]) assert.deepEqual(parse(message), message);
});
