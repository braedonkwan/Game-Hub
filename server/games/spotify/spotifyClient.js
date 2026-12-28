const axios = require('axios');
const { setTimeout: delay } = require('node:timers/promises');
const { MAX_ATTEMPTS, SPOTIFY_RETRY_ATTEMPTS, SPOTIFY_RETRY_DELAY_MS } = require('../../constants');

const API = 'https://api.spotify.com/v1';
const REQUEST_TIMEOUT_MS = 10000;
const sleep = (ms, signal) => delay(ms, undefined, { signal });
const isTransient = (error) => !error.response || error.response.status >= 500;

function spotifyError(error, operation) {
    const status = error.response?.status;
    const data = error.response?.data;
    const reason = data?.error?.reason || data?.reason;
    let message;
    if (data?.error === 'invalid_client') {
        message = 'Spotify application credentials are invalid. The server host needs to check the client ID and secret.';
    } else if (data?.error === 'invalid_grant' || status === 401) {
        message = 'Spotify authorization expired or was revoked. The server host needs to reconnect Spotify.';
    } else if (status === 429) {
        message = reason === 'QUOTA_EXCEEDED'
            ? 'Spotify API quota has been exceeded. Try again later; Development Mode apps share the developer account quota.'
            : 'Spotify is rate limiting requests. Wait before trying again.';
    } else if (status === 403 && /scope/i.test(data?.error?.message || '')) {
        message = 'Spotify permissions are missing. The server host needs to reconnect Spotify to grant the required permissions.';
    } else if (status === 403 && operation === 'playlist') {
        message = 'Spotify denied access to this playlist. Use a playlist you own or collaborate on, and check Premium and app access.';
    } else if (status === 403) {
        message = 'Spotify denied access. The server host should check Premium, app access, and Spotify permissions.';
    } else if (status === 404 && operation === 'player') {
        message = 'No active Spotify device. Open Spotify on the host device and start playback, then try again.';
    } else if (status === 404 && operation === 'playlist') {
        message = 'Spotify could not find this playlist or its contents. Choose a playlist you own or collaborate on.';
    } else {
        message = 'Unable to connect to Spotify. Try again shortly.';
    }
    // Never expose Axios errors: their request config contains credentials.
    return Object.assign(new Error(message), { status, reason });
}

function createSpotifyClient({
    clientId,
    clientSecret,
    refreshToken: initialRefreshToken,
    configured = true,
    disabled = false,
    request = axios,
    wait = sleep,
    now = Date.now,
    saveRefreshToken = () => {},
} = {}) {
    let accessToken = null;
    let refreshToken = initialRefreshToken;
    let expiresAt = 0;
    let refreshInFlight = null;
    let authorizationInvalid = false;
    let lastError = '';
    let retryAfterAt = 0;
    let rateLimitMessage = '';
    const requestAbort = new AbortController();

    const isSpotifyReady = () => Boolean(accessToken) && now() < expiresAt;
    const getSpotifyUnavailableReason = () => {
        if (disabled) return 'Spotify is disabled on this server.';
        if (!configured) return 'Spotify credentials are not configured.';
        return lastError || 'Spotify is connecting. Try again shortly.';
    };

    async function performRefresh(delayMs) {
        if (!configured || disabled) throw new Error(getSpotifyUnavailableReason());
        if (authorizationInvalid) throw new Error(lastError);
        if (now() < retryAfterAt) throw new Error(rateLimitMessage);
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                const response = await request({
                    method: 'post',
                    url: 'https://accounts.spotify.com/api/token',
                    data: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }),
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
                    },
                    timeout: REQUEST_TIMEOUT_MS,
                    signal: requestAbort.signal,
                });
                if (!response.data?.access_token) throw new Error('Missing access token.');
                accessToken = response.data.access_token;
                expiresAt = now() + (Number(response.data.expires_in) || 3600) * 1000;
                lastError = '';
                if (response.data.refresh_token && response.data.refresh_token !== refreshToken) {
                    refreshToken = response.data.refresh_token;
                    try {
                        saveRefreshToken(refreshToken);
                    } catch {
                        console.warn('[spotify] Unable to save the rotated refresh token. Check .env file permissions before restarting.');
                    }
                }
                return accessToken;
            } catch (error) {
                const safeError = spotifyError(error, 'auth');
                lastError = safeError.message;
                if (error.response?.status === 429) {
                    const seconds = Number(error.response.headers?.['retry-after']);
                    retryAfterAt = now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000;
                    rateLimitMessage = safeError.message;
                }
                if (error.response?.data?.error === 'invalid_grant' || error.response?.data?.error === 'invalid_client') {
                    authorizationInvalid = true;
                    accessToken = null;
                }
                if (requestAbort.signal.aborted || !isTransient(error) || attempt === MAX_ATTEMPTS) throw safeError;
                await wait(delayMs, requestAbort.signal);
            }
        }
    }

    function refreshAccessToken(delayMs = SPOTIFY_RETRY_DELAY_MS) {
        if (!refreshInFlight) {
            refreshInFlight = performRefresh(delayMs).finally(() => { refreshInFlight = null; });
        }
        return refreshInFlight;
    }

    async function spotifyRequest(config, operation) {
        const signal = config.signal ? AbortSignal.any([config.signal, requestAbort.signal]) : requestAbort.signal;
        signal.throwIfAborted();
        if (now() < retryAfterAt) {
            throw new Error(rateLimitMessage);
        }
        if (!accessToken || now() >= expiresAt - 30000) await refreshAccessToken();
        signal.throwIfAborted();
        let refreshedAfter401 = false;
        for (let attempt = 1; ; attempt++) {
            try {
                return await request({
                    ...config,
                    headers: { Authorization: `Bearer ${accessToken}` },
                    timeout: REQUEST_TIMEOUT_MS,
                    signal,
                });
            } catch (error) {
                if (signal.aborted) throw spotifyError(error, operation);
                if (error.response?.status === 401 && !refreshedAfter401) {
                    refreshedAfter401 = true;
                    await refreshAccessToken();
                    continue;
                }
                if (error.response?.status === 401) {
                    accessToken = null;
                    lastError = spotifyError(error, operation).message;
                }
                if (error.response?.status === 429) {
                    const seconds = Number(error.response.headers?.['retry-after']);
                    retryAfterAt = now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000;
                    rateLimitMessage = spotifyError(error, operation).message;
                }
                // Retrying playback commands can skip two tracks after an ambiguous failure.
                if (requestAbort.signal.aborted || config.method !== 'get' || !isTransient(error) || attempt >= SPOTIFY_RETRY_ATTEMPTS) {
                    throw spotifyError(error, operation);
                }
                await wait(SPOTIFY_RETRY_DELAY_MS, signal);
            }
        }
    }

    async function getUserPlaylists({ signal } = {}) {
        const playlists = [];
        let url = `${API}/me/playlists`;
        while (url) {
            const response = await spotifyRequest({ method: 'get', url, signal }, 'playlists');
            playlists.push(...(response.data.items || [])
                .filter((playlist) => playlist?.id)
                .map((playlist) => ({ name: playlist.name, playlistID: playlist.id })));
            url = response.data.next;
        }
        return playlists;
    }

    async function loadPlaylist(playlistId, { signal } = {}) {
        const tracks = [];
        const base = `${API}/playlists/${encodeURIComponent(playlistId)}`;
        let url = `${base}/items`;
        let firstPage = true;
        while (url) {
            let response;
            try {
                response = await spotifyRequest({ method: 'get', url, signal }, 'playlist');
            } catch (error) {
                // Older and extended-quota apps can still expose the legacy endpoint.
                if (firstPage && [404, 405].includes(error.status)) {
                    url = `${base}/tracks`;
                    firstPage = false;
                    continue;
                }
                throw error;
            }
            firstPage = false;
            tracks.push(...(response.data.items || [])
                .map((entry) => entry?.item ?? entry?.track)
                .filter((track) => track?.id && track.name && Array.isArray(track.artists)
                    && track.artists.length && !track.is_local && track.is_playable !== false
                    && (!track.type || track.type === 'track')));
            url = response.data.next;
        }
        if (new Set(tracks.map((track) => track.id)).size < 4) {
            throw new Error('Choose a playlist with at least 4 unique, playable songs. In Development Mode, use one you own or collaborate on.');
        }
        return tracks;
    }

    async function enableShuffle({ signal } = {}) {
        await spotifyRequest({
            method: 'put', url: `${API}/me/player/shuffle`, params: { state: true }, signal,
        }, 'player');
    }

    async function playPlaylist(playlistId, { signal } = {}) {
        await spotifyRequest({ method: 'put', url: `${API}/me/player/play`, signal, data: { context_uri: `spotify:playlist:${playlistId}` } }, 'player');
    }

    async function getCurrentlyPlaying({ signal } = {}) {
        const response = await spotifyRequest({ method: 'get', url: `${API}/me/player/currently-playing`, signal }, 'player');
        return response.data || null;
    }

    async function getCurrentTrack() {
        const track = (await getCurrentlyPlaying())?.item;
        return track?.id && track.name && track.artists?.length && (!track.type || track.type === 'track') ? track : null;
    }

    async function getPlaybackState({ signal } = {}) {
        const response = await spotifyRequest({ method: 'get', url: `${API}/me/player`, signal }, 'player');
        return response.data || null;
    }

    async function nextTrack({ signal } = {}) {
        await spotifyRequest({ method: 'post', url: `${API}/me/player/next`, signal }, 'player');
    }

    return { refreshAccessToken, isSpotifyReady, getSpotifyUnavailableReason, getUserPlaylists, loadPlaylist, playPlaylist, getCurrentTrack, getPlaybackState, nextTrack,
        enableShuffle, getCurrentlyPlaying, cancelPendingRequests: () => requestAbort.abort() };
}

module.exports = { createSpotifyClient };
