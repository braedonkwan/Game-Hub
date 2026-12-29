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
test('a stale player response can be confirmed by the currently playing song', async () => {
    let now = 0;
    const result = await waitForPlayback({
        playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old', 'new']),
        readPlayback: async () => state('old'),
        readCurrentlyPlaying: async () => ({ is_playing: true, item: state('new').item }),
        now: () => now, pause: async ms => { now += ms; },
    });
    assert.equal(result.id, 'new');
    assert.equal(now, 250);
});

test('an unrelated currently playing song cannot override a stale player response', async () => {
    let now = 0;
    let checks = 0;
    await assert.rejects(waitForPlayback({
        playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old', 'new']),
        readPlayback: async () => state('old'),
        readCurrentlyPlaying: async () => { checks++; return state('unrelated'); },
        now: () => now, pause: async ms => { now += ms; },
    }), /previous song/);
    assert.equal(checks, 1);
});

test('playback confirmation times out when Spotify keeps reporting the old song', async () => {
    let now = 0;
    await assert.rejects(waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old']), readPlayback: async () => state('old'), timeoutMs: 500, now: () => now, pause: async (ms) => { now += ms; } }), /kept reporting the previous song/);
});
test('an advance accepts a new playlist song when Spotify omits the playback context', async () => {
    const result = await waitForPlayback({ playlistId: 'mix', previousTrackId: 'old',
        trackIds: new Set(['old', 'new']), readPlayback: async () => ({ ...state('new'), context: null }) });
    assert.equal(result.id, 'new');
});
test('an advance still requires a song from the playlist when Spotify omits the context', async () => {
    let now = 0;
    await assert.rejects(waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old']),
        readPlayback: async () => ({ ...state('other'), context: null }), timeoutMs: 500,
        now: () => now, pause: async (ms) => { now += ms; } }), /a song outside the selected playlist/);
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

test('a stuck playback check is cancelled and tried again', async () => {
    const signals = [];
    const result = await waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old', 'new']),
        readPlayback: (signal) => {
            signals.push(signal);
            return signals.length === 1 ? new Promise(() => {}) : Promise.resolve(state('new'));
        }, checkTimeoutMs: 15, pollMs: 1 });
    assert.equal(result.id, 'new');
    assert.deepEqual(signals.map((signal) => signal.aborted), [true, false]);
});

test('a song confirmed after 15 seconds still starts the round without constant polling', async () => {
    let now = 0;
    let checks = 0;
    const result = await waitForPlayback({ playlistId: 'mix', previousTrackId: 'old', trackIds: new Set(['old', 'new']),
        readPlayback: async () => { checks++; return state(now >= 15000 ? 'new' : 'old'); },
        now: () => now, pause: async (ms) => { now += ms; } });
    assert.equal(result.id, 'new');
    assert.equal(now, 15000);
    assert.equal(checks, 25);
});
