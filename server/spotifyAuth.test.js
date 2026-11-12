const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const dotenv = require('dotenv');
const { createSpotifyAuthApp, resolveRedirectUri } = require('./spotifyAuth');
const { updateEnvFile } = require('./envFile');

async function helper(t, options = {}) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-spotify-'));
    const envPath = path.join(directory, '.env');
    fs.writeFileSync(envPath, '# Keep this comment\r\nCLIENT_ID=client\r\nCLIENT_SECRET="secret#value"\r\nPORT=8888\r\nSPOTIFY_DISABLED=true\r\nREFRESH_TOKEN=revoked\r\n');
    const calls = [];
    const app = createSpotifyAuthApp({
        clientId: 'client', clientSecret: 'secret#value', redirectUri: 'http://127.0.0.1:8888/callback', envPath,
        request: async (config) => { calls.push(config); return { data: { refresh_token: 'new-token' } }; },
        ...options,
    });
    const server = await new Promise((resolve) => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    t.after(async () => {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
        fs.unlinkSync(envPath);
        fs.rmdirSync(directory);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(base, { redirect: 'manual' });
    return { base, envPath, calls, server, auth: new URL(response.headers.get('location')) };
}

test('callback URI migration uses explicit loopback IPs and rejects nonlocal callbacks', () => {
    assert.equal(resolveRedirectUri('http://localhost:8888/callback').href, 'http://127.0.0.1:8888/callback');
    assert.equal(resolveRedirectUri(undefined, 9999).port, '9999');
    assert.equal(resolveRedirectUri('http://[::1]:8888/callback').hostname, '[::1]');
    for (const uri of ['http://example.com/callback', 'https://example.com/callback', 'http://127.0.0.1/other', 'http://127.0.0.1/callback?extra=1']) {
        assert.throws(() => resolveRedirectUri(uri), /local callback/);
    }
});

test('authorization grants current-track scope, validates PKCE, and saves credentials without exposing the token', async (t) => {
    let completed = false;
    const { base, envPath, calls, auth } = await helper(t, { onAuthorized: () => { completed = true; } });
    assert.equal(auth.origin, 'https://accounts.spotify.com');
    assert.match(auth.searchParams.get('scope'), /user-read-currently-playing/);
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
    const callback = `${base}/callback?code=code&state=${auth.searchParams.get('state')}`;
    const response = await fetch(callback);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await response.text(), /new-token/);
    assert.equal(completed, true);
    const verifier = calls[0].data.get('code_verifier');
    assert.equal(createHash('sha256').update(verifier).digest('base64url'), auth.searchParams.get('code_challenge'));
    assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('client:secret#value').toString('base64')}`);
    const contents = fs.readFileSync(envPath, 'utf8');
    const env = dotenv.parse(contents);
    assert.equal(env.REFRESH_TOKEN, 'new-token');
    assert.equal(env.SPOTIFY_DISABLED, 'false');
    assert.equal(env.REDIRECT_URI, 'http://127.0.0.1:8888/callback');
    assert.equal(env.CLIENT_SECRET, 'secret#value');
    assert.match(contents, /^# Keep this comment\r\n/);
    assert.equal((await fetch(callback)).status, 400);
    assert.equal(calls.length, 1);
});

test('invalid or missing OAuth state cannot exchange codes or overwrite credentials', async (t) => {
    const { base, envPath, calls } = await helper(t);
    const before = fs.readFileSync(envPath, 'utf8');
    assert.equal((await fetch(`${base}/callback?code=code&state=wrong`)).status, 400);
    assert.equal((await fetch(`${base}/callback?code=code`)).status, 400);
    assert.equal(calls.length, 0);
    assert.equal(fs.readFileSync(envPath, 'utf8'), before);
});

test('the helper can close its listener automatically after delivering a successful callback', async (t) => {
    let server;
    const helperState = await helper(t, { onAuthorized: () => { server.close(); server.closeIdleConnections?.(); } });
    server = helperState.server;
    const response = await fetch(`${helperState.base}/callback?code=code&state=${helperState.auth.searchParams.get('state')}`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Spotify reconnected/);
    assert.equal(server.listening, false);
});

test('expired and denied authorizations leave the saved token unchanged', async (t) => {
    let time = 0;
    const expired = await helper(t, { now: () => time });
    time = 600001;
    assert.equal((await fetch(`${expired.base}/callback?code=code&state=${expired.auth.searchParams.get('state')}`)).status, 400);
    assert.equal(expired.calls.length, 0);
    const denied = await helper(t);
    assert.equal((await fetch(`${denied.base}/callback?error=access_denied&state=${denied.auth.searchParams.get('state')}`)).status, 400);
    assert.equal(dotenv.parse(fs.readFileSync(denied.envPath)).REFRESH_TOKEN, 'revoked');
});

test('failed token exchanges do not disclose secrets or overwrite .env', async (t) => {
    const { base, envPath, auth } = await helper(t, { request: async () => { throw new Error('SECRET'); } });
    const before = fs.readFileSync(envPath, 'utf8');
    const response = await fetch(`${base}/callback?code=code&state=${auth.searchParams.get('state')}`);
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), /SECRET/);
    assert.equal(fs.readFileSync(envPath, 'utf8'), before);
});

test('environment updates replace duplicate keys, quote values, and preserve unrelated settings', async (t) => {
    const { envPath } = await helper(t);
    fs.appendFileSync(envPath, 'export REFRESH_TOKEN=duplicate\r\n');
    updateEnvFile(envPath, { REFRESH_TOKEN: 'rotated#token' });
    const env = dotenv.parse(fs.readFileSync(envPath));
    assert.equal(env.REFRESH_TOKEN, 'rotated#token');
    assert.equal(env.PORT, '8888');
    assert.throws(() => updateEnvFile(envPath, { REFRESH_TOKEN: 'bad\nvalue' }), /Invalid/);
});
