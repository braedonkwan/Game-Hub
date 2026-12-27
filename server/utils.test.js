const test = require('node:test');
const assert = require('node:assert/strict');
const {
    decodeHtml,
    MAX_USERNAME_LENGTH,
    normalizeUsername,
    playerKey,
} = require('./utils');

test('normalizeUsername trims and limits display names', () => {
    assert.equal(normalizeUsername('  Ada  '), 'Ada');
    assert.equal(
        normalizeUsername('A'.repeat(MAX_USERNAME_LENGTH + 4)).length,
        MAX_USERNAME_LENGTH
    );
});

test('player keys ignore spacing and case and reject empty names', () => {
    assert.equal(playerKey('  Ada  '), 'ada');
    assert.equal(playerKey(null), '');
});

test('decodeHtml handles Open Trivia DB entities', () => {
    assert.equal(
        decodeHtml(
            'Tom &amp; Jerry said &quot;it&#039;s fine&quot; &rsquo;til Caf&eacute;&#33;'
        ),
        'Tom & Jerry said "it\'s fine" \'til Cafe!'
    );
});

test('decodeHtml preserves unknown entities for visibility', () => {
    assert.equal(
        decodeHtml('Question &unknown; answer &#99999999;'),
        'Question &unknown; answer &#99999999;'
    );
});
