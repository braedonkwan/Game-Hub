const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRetryAfter } = require('./triviaErrors');

test('Trivia retry delays honor numeric and date headers with a five second minimum', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    assert.equal(parseRetryAfter('12', now), 12000);
    assert.equal(parseRetryAfter('Thu, 01 Jan 2026 00:00:09 GMT', now), 9000);
    for (const value of ['0', '-1', 'invalid', undefined]) assert.equal(parseRetryAfter(value, now), 5000);
});
