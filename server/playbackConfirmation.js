function playbackTimeout(detail) {
    return new Error(`Spotify did not confirm the expected song in time. ${detail} Resume the selected playlist on the host device and try again.`);
}

const wait = (ms, signal) => new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms);
    function done() { signal?.removeEventListener('abort', aborted); resolve(); }
    function aborted() { clearTimeout(timer); signal?.removeEventListener('abort', aborted); reject(new Error('Playback check cancelled.')); }
    if (signal?.aborted) aborted();
    else signal?.addEventListener('abort', aborted, { once: true });
});

function requireActiveDevice(state) {
    if (!state?.device?.is_active) throw new Error('Open Spotify on the host device and start playback before starting the game.');
    if (state.device.is_restricted) throw new Error('This Spotify device cannot be controlled. Choose another device.');
}

function readBeforeDeadline(readPlayback, remainingMs, signal) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(playbackTimeout('The last playback check did not finish.')), remainingMs);
        const aborted = () => finish(new Error('Playback check cancelled.'));
        function finish(error, value) {
            clearTimeout(timer);
            signal?.removeEventListener('abort', aborted);
            if (error) reject(error); else resolve(value);
        }
        if (signal?.aborted) { aborted(); return; }
        signal?.addEventListener('abort', aborted, { once: true });
        Promise.resolve().then(readPlayback).then((value) => finish(null, value), finish);
    });
}

function getPlaybackIssue(state, playlistUri, trackIds, previousTrackId) {
    if (!state?.device?.is_active) return 'Spotify reported no active device.';
    if (state.device.is_restricted) return 'Spotify reported that the active device cannot be controlled.';
    if (!state.is_playing) return 'Spotify reported that playback was paused or stopped.';
    const context = state.context?.uri;
    if (context && context !== playlistUri) return 'Spotify reported a different playlist or playback source.';
    if (!context && !previousTrackId) return 'Spotify did not identify the playing playlist.';
    if (state.item?.type !== 'track' || !state.item.id) return 'Spotify did not report a playable song.';
    if (!trackIds.has(state.item.id)) return 'Spotify reported a song outside the selected playlist.';
    if (state.item.id === previousTrackId) return 'Spotify kept reporting the previous song.';
    return '';
}

async function waitForPlayback({ readPlayback, readCurrentlyPlaying, playlistId, trackIds, previousTrackId,
    signal, requireShuffle = false, timeoutMs = 8000, pollMs = 250, now = Date.now, pause = wait }) {
    const deadline = now() + timeoutMs;
    const playlistUri = `spotify:playlist:${playlistId}`;
    let issue = 'Spotify returned no playback state.';
    let checkedCurrentSong = false;
    let reads = 0;
    while (now() < deadline) {
        if (signal?.aborted) throw new Error('Playback check cancelled.');
        const state = await readBeforeDeadline(readPlayback, deadline - now(), signal);
        // An advance can identify a new playlist track from its ID when Spotify omits the context.
        issue = getPlaybackIssue(state, playlistUri, trackIds, previousTrackId);
        const shuffleReady = !requireShuffle || state?.shuffle_state === true;
        if (!issue && shuffleReady) return state.item;
        if (!shuffleReady && state?.device?.is_active) issue = 'Turn on Shuffle in Spotify on the host device.';
        reads++;
        // The player endpoint can lag behind the song reported by currently-playing.
        if (shuffleReady && readCurrentlyPlaying && !checkedCurrentSong && reads >= 2 && previousTrackId
            && state?.item?.id === previousTrackId && state.device?.is_active && !state.device.is_restricted) {
            checkedCurrentSong = true;
            const current = await readBeforeDeadline(async () => {
                try {
                    return await readCurrentlyPlaying();
                } catch (error) {
                    if (signal?.aborted || error.status === 429 || error.status === 401) throw error;
                    return null;
                }
            }, deadline - now(), signal);
            if (current && !getPlaybackIssue({ ...current, device: state.device }, playlistUri, trackIds, previousTrackId)) {
                return current.item;
            }
        }
        await pause(Math.min(pollMs, Math.max(0, deadline - now())), signal);
    }
    throw playbackTimeout(issue);
}

module.exports = { getPlaybackIssue, requireActiveDevice, waitForPlayback };
