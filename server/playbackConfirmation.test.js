const test = require('node:test');
const assert = require('node:assert/strict');
const { waitForPlayback, requireActiveDevice } = require('./playbackConfirmation');

const state = (id) => ({ device: { is_active: true }, is_playing: true, context: { uri: 'spotify:playlist:mix' }, item: { id, type: 'track' } });
test('playback confirmation waits for a different song in the selected playlist', async () => {
    const states = [state('old'), { ...state('new'), is_playing: false }, { ...state('new'), context: { uri: 'spotify:playlist:other' } }, state('new')];
    let now = 0;
    const result = await waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old', 'new']), readPlayback: async () => states.shift(), now: () => now, pause: async (ms) => { now += ms; } });
    assert.equal(result.id, 'new');
    assert.equal(now, 750);
});
test('playback confirmation times out when Spotify keeps reporting the old song', async () => {
    let now = 0;
    await assert.rejects(waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old']), readPlayback: async () => state('old'), timeoutMs: 500, now: () => now, pause: async (ms) => { now += ms; } }), /in time/);
});
test('playback confirmation is cancelled on shutdown', async () => {
    const controller = new AbortController();
    const pending = waitForPlayback({ playlistId: 'mix', trackIds: new Set(['new']), readPlayback: async () => state('old'), signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, /cancelled/);
});
test('preflight requires an active unrestricted device', () => {
    assert.throws(() => requireActiveDevice(null), /start playback/);
    assert.throws(() => requireActiveDevice({ device: { is_active: true, is_restricted: true } }), /another device/);
    assert.doesNotThrow(() => requireActiveDevice(state('song')));
});

test('the playback deadline also bounds a request that never resolves', async () => {
    await assert.rejects(waitForPlayback({ playlistId: 'mix', trackIds: new Set(['new']),
        readPlayback: () => new Promise(() => {}), timeoutMs: 15 }), /in time/);
});
