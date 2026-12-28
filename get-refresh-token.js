const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { createSpotifyAuthApp, resolveRedirectUri } = require('./server/games/spotify/spotifyAuth');

async function start() {
    const { CLIENT_ID: clientId, CLIENT_SECRET: clientSecret } = process.env;
    if (!clientId || !clientSecret) {
        throw new Error('Set CLIENT_ID and CLIENT_SECRET in .env before connecting Spotify.');
    }
    const uri = resolveRedirectUri(process.env.REDIRECT_URI, process.env.PORT || 8888);
    const abortController = new AbortController();
    const close = () => {
        abortController.abort();
        server.close();
        server.closeIdleConnections?.();
    };
    const app = createSpotifyAuthApp({ clientId, clientSecret, redirectUri: uri.href, envPath: path.join(__dirname, '.env'), onAuthorized: close, signal: abortController.signal });
    const host = uri.hostname === '[::1]' ? '::1' : uri.hostname;
    const helperUrl = `${uri.origin}/`;
    const server = app.listen(Number(uri.port) || 80, host, async () => {
        console.log(`Register this exact redirect URI in the Spotify developer dashboard: ${uri.href}`);
        console.log(`Spotify reconnect helper: ${helperUrl}`);
        try {
            const { default: open } = await import('open');
            await open(helperUrl);
        } catch {
            console.log(`Open ${helperUrl} in your browser to reconnect Spotify.`);
        }
    });
    server.on('error', (error) => {
        console.error(error.code === 'EADDRINUSE'
            ? 'The callback port is in use. Stop Game Hub or the other token helper, then run npm run get-token again.'
            : 'Unable to start the local Spotify token helper. Check the callback address and port.');
        process.exitCode = 1;
    });
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
}

start().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
