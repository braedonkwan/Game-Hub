// @ts-check
// Assembles the room, its games and the network layer into one server.
const { PORT, HOST, SPOTIFY_CONFIGURED, SPOTIFY_DISABLED, SERVER_LIMITS } = require('./config');
const { CONNECTION_HEARTBEAT_MS, REFRESH_FREQUENCY_MINUTES } = require('./constants');
const { createSpotifyMusicProvider } = require('./games/spotify/musicProvider');
const { buildHealthPayload } = require('./room/health');
const { createRoom } = require('./room/room');
const { createRoomWallet } = require('./room/roomWallet');
const { createTaskQueue } = require('./room/taskQueue');
const { acceptConnections } = require('./transport/connections');
const { createHttpServer } = require('./transport/httpServer');
const { findLanAddress } = require('./transport/lanAddress');
const { startHeartbeat } = require('./transport/wsHeartbeat');
const { resolveServerLimits } = require('./transport/wsLimits');
const { createWsTransport } = require('./transport/wsTransport');

/**
 * @param {{
 *   config?: {port?: number, host?: string, inviteHost?: string, spotifyConfigured?: boolean, spotifyDisabled?: boolean, limits?: Partial<import('./transport/wsLimits.js').ServerLimits>},
 *   spotify?: any,
 *   musicProvider?: import('./types.js').MusicProvider,
 *   triviaApi?: any,
 *   timings?: import('./types.js').Timings,
 *   wallet?: import('./types.js').RoomWallet,
 *   saveSession?: import('./types.js').SaveSession
 * }} [options]
 */
function createGameHubServer({
    config = {},
    spotify = require('./games/spotify/spotify'),
    musicProvider,
    triviaApi = require('./games/trivia/trivia'),
    timings = {},
    wallet = createRoomWallet(),
    saveSession,
} = {}) {
    const spotifyConfigured = config.spotifyConfigured ?? SPOTIFY_CONFIGURED;
    const spotifyDisabled = config.spotifyDisabled ?? SPOTIFY_DISABLED;
    const host = config.host ?? HOST;
    // Looked up on demand because the host may change networks while the server runs.
    const getInviteHost = () => config.inviteHost ?? findLanAddress(host);
    const limits = resolveServerLimits({ ...SERVER_LIMITS, ...config.limits });
    const music = musicProvider ?? createSpotifyMusicProvider(spotify, { playbackTimeoutMs: timings.playbackTimeoutMs });
    let closing = false;
    /** @type {Promise<void> | undefined} */
    let closeInFlight;
    /** @type {ReturnType<typeof setInterval> | undefined} */
    let refreshInterval;

    // Every change to room state runs here, one at a time.
    const queue = createTaskQueue(error => console.error('[room]', error.message));
    /** @type {import('./types.js').RoomOptions['enqueue']} */
    const enqueue = task => queue(async () => { if (!closing) await task(); });

    const room = createRoom({ enqueue, transport: createWsTransport(limits), limits, timings, wallet, saveSession, music, triviaApi });
    const http = createHttpServer({
        maxConnections: limits.maxConnections,
        isClosing: () => closing,
        getInviteHost,
        getHealth: () => buildHealthPayload({
            activeClientCount: [...room.clients.values()].filter(room.isActiveClient).length,
            clientCount: room.clients.size,
            activeGameId: room.game.activeGameId,
            phase: room.game.phase,
            spotifyConfigured,
            spotifyDisabled,
            spotifyReady: music.isReady(),
            spotifyError: music.isReady() ? '' : music.getUnavailableReason(),
        }),
    });
    acceptConnections({ wss: http.wss, room, enqueue, limits });
    const stopHeartbeat = startHeartbeat(http.wss, timings.heartbeatMs ?? CONNECTION_HEARTBEAT_MS);

    function refreshSpotify() {
        room.jobs.run('spotify-auth', () => spotify.refreshAccessToken(5000), room.flow.refreshGameList, {
            scope: 'server',
            fail: (/** @type {Error} */ error) => {
                console.error('[spotify]', error.message);
                room.flow.refreshGameList();
            },
        });
    }

    async function start() {
        await http.listen(config.port ?? PORT, host);
        const inviteHost = getInviteHost();
        const address = http.server.address();
        if (inviteHost && address && typeof address === 'object') {
            console.log(`[server] Invite players on your network: http://${inviteHost}:${address.port}/game`);
        }
        if (!spotifyConfigured || musicProvider || closing) return;
        refreshSpotify();
        refreshInterval = setInterval(refreshSpotify, timings.spotifyRefreshMs ?? REFRESH_FREQUENCY_MINUTES * 60 * 1000);
    }

    function close() {
        closeInFlight ??= (async () => {
            closing = true;
            room.jobs.close();
            spotify.cancelPendingRequests?.();
            stopHeartbeat();
            clearInterval(refreshInterval);
            room.timers.close();
            await http.close();
            // Wait for the task that was already running before dropping its clients.
            await queue(() => {});
            room.members.close();
        })();
        return closeInFlight;
    }

    return { app: http.app, server: http.server, start, close };
}

module.exports = { createGameHubServer };
