const test = require('node:test');
const assert = require('node:assert/strict');
const { createMessageLimiter, readServerLimits, resolveServerLimits } = require('./wsLimits');

test('message limiter bounds bursts and refills over time', () => {
    let now = 1000;
    const allow = createMessageLimiter({ messagesPerSecond: 2, messageBurst: 3, now: () => now });
    assert.deepEqual([allow(), allow(), allow(), allow()], [true, true, true, false]);
    now += 250;
    assert.equal(allow(), false);
    now += 250;
    assert.equal(allow(), true);
    assert.equal(allow(), false);
    now -= 1000;
    assert.equal(allow(), false);
    now += 11000;
    assert.deepEqual([allow(), allow(), allow(), allow()], [true, true, true, false]);
});

test('environment limits are configurable and invalid or contradictory values fail early', () => {
    assert.equal(readServerLimits({ MAX_PLAYERS: '12' }).maxPlayers, 12);
    assert.equal(readServerLimits({ WS_MAX_BUFFERED_BYTES: '1024' }).maxBufferedBytes, 1024);
    for (const value of ['0', '-1', '1.5', 'invalid', 'Infinity']) {
        assert.throws(() => readServerLimits({ MAX_PLAYERS: value }), /positive integer/);
    }
    assert.throws(() => resolveServerLimits({ maxPlayers: 3, maxConnections: 2 }), /at least/);
});
