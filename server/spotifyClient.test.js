const test = require('node:test');
const assert = require('node:assert/strict');
const { createSpotifyClient } = require('./spotifyClient');

const failure = (status, data = { error: { message: 'Upstream error' } }, headers = {}) =>
    Object.assign(new Error('SECRET should never be exposed'), { response: { status, data, headers } });
const track = (id) => ({ id, name: `Song ${id}`, artists: [{ name: 'Artist' }], type: 'track' });

function fixture(handleApi, options = {}) {
    const calls = [];
    let tokens = 0;
    const client = createSpotifyClient({
        clientId: 'client', clientSecret: 'secret', refreshToken: 'refresh', wait: async () => {},
        request: async (config) => {
            calls.push(config);
            if (config.url.endsWith('/api/token')) {
                tokens++;
                return { data: { access_token: `access-${tokens}`, expires_in: 3600 } };
            }
            return handleApi(config);
        },
        ...options,
    });
    return { client, calls };
}

test('an abandoned room cannot start playback after its shared token refresh completes', async () => {
    let finishToken;
    let tokenStarted;
    let playbackCalls = 0;
    const waiting = new Promise((resolve) => { tokenStarted = resolve; });
    const { client } = fixture(null, { request: async (config) => {
        if (config.url.endsWith('/api/token')) {
            tokenStarted();
            return new Promise((resolve) => { finishToken = resolve; });
        }
        playbackCalls++;
        return { data: {} };
    } });
    const cancellation = new AbortController();
    const playback = client.playPlaylist('a'.repeat(22), { signal: cancellation.signal });
    await waiting;
    cancellation.abort();
    finishToken({ data: { access_token: 'access', expires_in: 3600 } });
    await assert.rejects(playback);
    assert.equal(playbackCalls, 0);
    assert.equal(client.isSpotifyReady(), true);
});

test('cancelling a retry backoff stops that request without cancelling other room requests', async () => {
    let backoffStarted;
    let reads = 0;
    const waiting = new Promise((resolve) => { backoffStarted = resolve; });
    const { client } = fixture(() => {
        if (++reads === 1) throw failure(503);
        return { data: { is_playing: true } };
    }, { wait: (_ms, signal) => {
        backoffStarted();
        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    } });
    const cancellation = new AbortController();
    const reading = client.getPlaybackState({ signal: cancellation.signal });
    await waiting;
    cancellation.abort();
    await assert.rejects(reading);
    assert.equal(reads, 1);
    assert.deepEqual(await client.getPlaybackState(), { is_playing: true });
});

test('refresh uses a form body and Basic auth, persists rotation, and reuses the new refresh token', async () => {
    const calls = [];
    const saved = [];
    const client = createSpotifyClient({
        clientId: 'client', clientSecret: 'secret', refreshToken: 'old', saveRefreshToken: (value) => saved.push(value),
        request: async (config) => {
            calls.push(config);
            return { data: { access_token: 'access', expires_in: 3600, refresh_token: 'rotated' } };
        },
    });
    await Promise.all([client.refreshAccessToken(), client.refreshAccessToken()]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('client:secret').toString('base64')}`);
    assert.equal(calls[0].headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(calls[0].data.get('refresh_token'), 'old');
    assert.equal(calls[0].data.get('client_id'), 'client');
    assert.equal(calls[0].params, undefined);
    assert.deepEqual(saved, ['rotated']);
    await client.refreshAccessToken();
    assert.equal(calls[1].data.get('refresh_token'), 'rotated');
});

test('revoked tokens stop retries and surface a safe reconnect reason', async () => {
    let calls = 0;
    const { client } = fixture(null, { request: async () => {
        calls++;
        throw failure(400, { error: 'invalid_grant', error_description: 'Refresh token revoked SECRET' });
    } });
    await assert.rejects(client.refreshAccessToken(), /reconnect Spotify/);
    await assert.rejects(client.refreshAccessToken(), /reconnect Spotify/);
    assert.equal(calls, 1);
    assert.equal(client.isSpotifyReady(), false);
    assert.doesNotMatch(client.getSpotifyUnavailableReason(), /SECRET|connecting/);
});

test('disabled Spotify never attempts network access', async () => {
    const { client, calls } = fixture(null, { disabled: true });
    await assert.rejects(client.refreshAccessToken(), /disabled/);
    assert.equal(calls.length, 0);
});

test('invalid client credentials are distinguished from a revoked user authorization', async () => {
    const { client } = fixture(null, { request: async () => { throw failure(401, { error: 'invalid_client' }); } });
    await assert.rejects(client.refreshAccessToken(), /client ID and secret/);
    assert.match(client.getSpotifyUnavailableReason(), /credentials are invalid/);
});

test('token endpoint rate limits also suppress repeated refresh attempts', async () => {
    let calls = 0;
    const { client } = fixture(null, { request: async () => {
        calls++;
        throw failure(429, { error: { reason: 'QUOTA_EXCEEDED' } }, { 'retry-after': '60' });
    } });
    await assert.rejects(client.refreshAccessToken(), /quota/);
    await assert.rejects(client.refreshAccessToken(), /quota/);
    assert.equal(calls, 1);
});

test('playlist items support both schemas, pagination, and unplayable entries', async () => {
    const { client, calls } = fixture(async (config) => config.url.includes('offset=')
        ? { data: { items: [{ item: track('3') }, { track: track('4') }], next: null } }
        : { data: { items: [{ item: track('1') }, { track: track('2') }, null, { item: null },
            { item: { ...track('episode'), type: 'episode' } },
            { item: { ...track('local'), is_local: true } },
            { item: { ...track('unplayable'), is_playable: false } }],
        next: 'https://api.spotify.com/v1/playlists/mix/items?offset=2' } });
    assert.deepEqual((await client.loadPlaylist('mix')).map((item) => item.id), ['1', '2', '3', '4']);
    assert.match(calls[1].url, /\/mix\/items$/);
    assert.equal(calls.length, 3);
});

test('older apps fall back to the legacy playlist endpoint when items is unsupported', async () => {
    const { client, calls } = fixture(async (config) => {
        if (config.url.endsWith('/items')) throw failure(404);
        return { data: { items: ['1', '2', '3', '4'].map((id) => ({ track: track(id) })) } };
    });
    assert.equal((await client.loadPlaylist('mix')).length, 4);
    assert.match(calls[2].url, /\/mix\/tracks$/);
});

test('playlist access denial is actionable and is not retried through a different endpoint', async () => {
    const { client, calls } = fixture(async () => { throw failure(403); });
    await assert.rejects(client.loadPlaylist('mix'), /own or collaborate on/);
    assert.equal(calls.length, 2);
});

test('too few unique songs fail before any playback command', async () => {
    const { client, calls } = fixture(async () => ({ data: { items: ['1', '1', '2', '3'].map((id) => ({ item: track(id) })) } }));
    await assert.rejects(client.loadPlaylist('mix'), /at least 4 unique/);
    assert.equal(calls.filter((call) => call.url.includes('/me/player')).length, 0);
});

test('user playlist pagination tolerates deleted playlist entries', async () => {
    const { client } = fixture(async (config) => config.url.includes('offset=')
        ? { data: { items: [{ id: 'b', name: 'B' }] } }
        : { data: { items: [null, { id: 'a', name: 'A' }], next: 'https://api.spotify.com/v1/me/playlists?offset=1' } });
    assert.deepEqual(await client.getUserPlaylists(), [{ name: 'A', playlistID: 'a' }, { name: 'B', playlistID: 'b' }]);
});

test('an expired API token is refreshed once and the request uses the replacement', async () => {
    const authHeaders = [];
    const { client } = fixture(async (config) => {
        authHeaders.push(config.headers.Authorization);
        if (authHeaders.length === 1) throw failure(401);
        return { data: { items: [] } };
    });
    await client.getUserPlaylists();
    assert.deepEqual(authHeaders, ['Bearer access-1', 'Bearer access-2']);
});

test('a repeated 401 does not loop and marks Spotify unavailable', async () => {
    const { client, calls } = fixture(async () => { throw failure(401); });
    await assert.rejects(client.getUserPlaylists(), /reconnect/);
    assert.equal(calls.length, 4);
    assert.equal(client.isSpotifyReady(), false);
});

test('access token expiry triggers renewal before the next request', async () => {
    let time = 0;
    const { client, calls } = fixture(async () => ({ data: { items: [] } }), { now: () => time });
    await client.getUserPlaylists();
    time = 3600001;
    assert.equal(client.isSpotifyReady(), false);
    await client.getUserPlaylists();
    assert.equal(calls.filter((call) => call.url.endsWith('/api/token')).length, 2);
});

test('quota errors honor Retry-After without blindly repeating requests', async () => {
    let time = 0;
    const { client, calls } = fixture(async () => { throw failure(429, { error: { reason: 'QUOTA_EXCEEDED' } }, { 'retry-after': '60' }); }, { now: () => time });
    await assert.rejects(client.getUserPlaylists(), /quota/);
    await assert.rejects(client.getUserPlaylists(), /quota/);
    assert.equal(calls.length, 2);
    time = 61000;
    await assert.rejects(client.getUserPlaylists(), /quota/);
    assert.equal(calls.length, 3);
});

test('transient reads retry, while failed skip commands are not duplicated', async () => {
    let reads = 0;
    const { client, calls } = fixture(async (config) => {
        if (config.method === 'get' && ++reads === 2) return { data: { items: [] } };
        throw failure(503);
    });
    await client.getUserPlaylists();
    await assert.rejects(client.nextTrack(), /Unable to connect/);
    assert.equal(calls.filter((call) => call.url.endsWith('/next')).length, 1);
});

test('shuffle explicitly requests the enabled state on the active device', async () => {
    const { client, calls } = fixture(async () => ({ status: 204 }));
    await client.enableShuffle();
    const command = calls.at(-1);
    assert.equal(command.method, 'put');
    assert.match(command.url, /\/me\/player\/shuffle$/);
    assert.deepEqual(command.params, { state: true });
});

test('missing devices and scopes produce useful errors', async () => {
    const device = fixture(async () => { throw failure(404); });
    await assert.rejects(device.client.playPlaylist('mix'), /No active Spotify device/);
    const scopes = fixture(async () => { throw failure(403, { error: { message: 'Insufficient client scope' } }); });
    await assert.rejects(scopes.client.getCurrentTrack(), /permissions are missing/);
});

test('currently playing accepts songs and handles empty playback or episodes', async () => {
    const responses = [{ status: 204, data: '' }, { data: { item: { id: 'episode', type: 'episode' } } }, { data: { item: track('song') } }];
    const { client } = fixture(async () => responses.shift());
    assert.equal(await client.getCurrentTrack(), null);
    assert.equal(await client.getCurrentTrack(), null);
    assert.deepEqual(await client.getCurrentTrack(), track('song'));
});
