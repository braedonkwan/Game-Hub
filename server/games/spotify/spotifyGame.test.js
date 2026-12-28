const test = require('node:test');
const assert = require('node:assert/strict');
const { songSelection } = require('./spotifyGame');

test('distinct song and artist pairs remain distinct when either contains a separator', async () => {
    const tracks = [['A::B', 'C'], ['A', 'B::C'], ['D', 'E'], ['F', 'G']]
        .map(([name, artist], i) => ({ id: String(i), name, artists: [{ name: artist }] }));
    const round = await songSelection(tracks, tracks[0]);
    assert.equal(round.payload.options.length, 4);
    assert.equal(round.payload.options.find(option => option.id === round.correctOptionId).name, 'A::B');
});
