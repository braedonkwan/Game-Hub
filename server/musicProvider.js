// @ts-check
const { requireActiveDevice, waitForPlayback } = require('./playbackConfirmation');

/**
 * Spotify's device and playback confirmation rules stay in this adapter.
 * A different provider can supply the same playlist/track operations to the game.
 * @param {{
 *   isSpotifyReady(): boolean,
 *   getSpotifyUnavailableReason(): string,
 *   getUserPlaylists(options: {signal: AbortSignal}): Promise<{name: string, playlistID: string}[]>,
 *   loadPlaylist(id: string, options: {signal: AbortSignal}): Promise<import('./types.js').Track[]>,
 *   getPlaybackState(options: {signal: AbortSignal}): Promise<SpotifyPlayback | null>,
 *   playPlaylist(id: string, options: {signal: AbortSignal}): Promise<unknown>,
 *   nextTrack(options: {signal: AbortSignal}): Promise<unknown>
 * }} spotify
 * @param {{playbackTimeoutMs?: number}} [options]
 * @returns {import('./types.js').MusicProvider}
 */
function createSpotifyMusicProvider(spotify, { playbackTimeoutMs } = {}) {
    /** @param {string} playlistId @param {import('./types.js').Track[]} tracks @param {string | undefined} previousTrackId @param {AbortSignal} signal */
    const confirm = (playlistId, tracks, previousTrackId, signal) => waitForPlayback({
        readPlayback: () => spotify.getPlaybackState({ signal }), playlistId,
        trackIds: new Set(tracks.map((track) => track.id)), previousTrackId,
        signal, timeoutMs: playbackTimeoutMs,
    });
    return {
        isReady: () => spotify.isSpotifyReady(),
        getUnavailableReason: () => spotify.getSpotifyUnavailableReason(),
        getPlaylists: (options) => spotify.getUserPlaylists(options),
        async startPlaylist(playlistId, { signal }) {
            const state = await spotify.getPlaybackState({ signal });
            signal.throwIfAborted();
            requireActiveDevice(state);
            const tracks = await spotify.loadPlaylist(playlistId, { signal });
            signal.throwIfAborted();
            await spotify.playPlaylist(playlistId, { signal });
            signal.throwIfAborted();
            return { tracks, track: await confirm(playlistId, tracks, undefined, signal) };
        },
        async advance({ playlistId, tracks, previousTrackId, signal }) {
            const before = await spotify.getPlaybackState({ signal });
            signal.throwIfAborted();
            requireActiveDevice(before);
            await spotify.nextTrack({ signal });
            signal.throwIfAborted();
            return confirm(playlistId, tracks, before?.item?.id || previousTrackId, signal);
        },
    };
}

/** @typedef {{device?: {is_active?: boolean, is_restricted?: boolean}, is_playing?: boolean, context?: {uri?: string}, item?: import('./types.js').Track}} SpotifyPlayback */

module.exports = { createSpotifyMusicProvider };
