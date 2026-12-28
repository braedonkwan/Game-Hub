const express = require('express');
const axios = require('axios');
const { randomBytes, createHash } = require('node:crypto');
const { updateEnvFile } = require('./envFile');

const SPOTIFY_SCOPES = [
    'user-read-playback-state',
    'user-read-currently-playing',
    'user-modify-playback-state',
    'playlist-read-private',
    'playlist-read-collaborative',
].join(' ');

function resolveRedirectUri(value, port = 8888) {
    const uri = new URL(value || `http://127.0.0.1:${port}/callback`);
    if (uri.hostname === 'localhost') uri.hostname = '127.0.0.1';
    if (uri.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(uri.hostname)
        || uri.pathname !== '/callback' || uri.search || uri.hash || uri.username || uri.password) {
        throw new Error('The token helper requires a local callback such as http://127.0.0.1:8888/callback. Register the same URI in the Spotify dashboard.');
    }
    return uri;
}

function createSpotifyAuthApp({ clientId, clientSecret, redirectUri, envPath, request = axios, now = Date.now, onAuthorized = () => {}, signal }) {
    const app = express();
    let pending = null;
    app.use((_req, res, next) => {
        res.set('Cache-Control', 'no-store');
        res.set('Referrer-Policy', 'no-referrer');
        next();
    });
    app.get('/', (_req, res) => {
        const state = randomBytes(32).toString('base64url');
        const verifier = randomBytes(64).toString('base64url');
        pending = { state, verifier, createdAt: now() };
        const params = new URLSearchParams({
            response_type: 'code', client_id: clientId, redirect_uri: redirectUri,
            scope: SPOTIFY_SCOPES, state,
            code_challenge_method: 'S256',
            code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        });
        res.redirect(`https://accounts.spotify.com/authorize?${params}`);
    });
    app.get('/callback', async (req, res) => {
        if (!pending || typeof req.query.state !== 'string' || req.query.state !== pending.state
            || now() - pending.createdAt > 10 * 60 * 1000) {
            res.status(400).send('Authorization session is invalid or expired. Open the token helper again to reconnect.');
            return;
        }
        const { verifier } = pending;
        pending = null;
        if (req.query.error || typeof req.query.code !== 'string' || !req.query.code) {
            res.status(400).send('Spotify authorization was not completed. Open the token helper again to retry.');
            return;
        }
        try {
            const response = await request({
                method: 'post', url: 'https://accounts.spotify.com/api/token',
                data: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code: req.query.code,
                    redirect_uri: redirectUri, code_verifier: verifier }),
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
                },
                timeout: 10000,
                signal,
            });
            if (!response.data?.refresh_token) throw new Error('Missing refresh token.');
            updateEnvFile(envPath, {
                REFRESH_TOKEN: response.data.refresh_token,
                REDIRECT_URI: redirectUri,
                SPOTIFY_DISABLED: 'false',
            });
            console.log('[spotify] Authorization saved to .env and Spotify enabled. Start Game Hub with npm start.');
            res.once('finish', onAuthorized);
            res.send('Spotify reconnected. Your token was saved privately to .env and Spotify was enabled. The helper will close automatically. Start Game Hub with npm start.');
        } catch {
            console.error('[spotify] Could not complete authorization or save .env. Check app credentials, the registered callback URI, and .env file permissions, then retry.');
            res.status(500).send('Unable to complete Spotify setup. Check the helper terminal for next steps.');
        }
    });
    return app;
}

module.exports = { createSpotifyAuthApp, resolveRedirectUri, SPOTIFY_SCOPES };
