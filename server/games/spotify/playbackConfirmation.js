const CONFIRM_TIMEOUT_MS = 20000;
const CHECK_TIMEOUT_MS = 3000;
// Poll quickly at first, then ease off so a slow song change does not hit Spotify's rate limit.
const FAST_POLL_WINDOW_MS = 3000;
const SLOW_POLL_MS = 1000;
const CHECK_TIMED_OUT = Symbol('playback check timed out');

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

// Resolves to CHECK_TIMED_OUT and cancels the request when one check takes too long.
function readWithTimeout(read, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
        const request = new AbortController();
        const timer = setTimeout(() => { finish(null, CHECK_TIMED_OUT); request.abort(); }, timeoutMs);
        const aborted = () => { finish(new Error('Playback check cancelled.')); request.abort(); };
        function finish(error, value) {
            clearTimeout(timer);
            signal?.removeEventListener('abort', aborted);
            if (error) reject(error); else resolve(value);
        }
        if (signal?.aborted) { aborted(); return; }
        signal?.addEventListener('abort', aborted, { once: true });
        Promise.resolve().then(() => read(request.signal)).then((value) => finish(null, value), finish);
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
    signal, requireShuffle = false, timeoutMs = CONFIRM_TIMEOUT_MS, checkTimeoutMs = CHECK_TIMEOUT_MS,
    pollMs = 250, now = Date.now, pause = wait }) {
    const startedAt = now();
    const deadline = startedAt + timeoutMs;
    const read = (request) => readWithTimeout(request, Math.min(checkTimeoutMs, Math.max(0, deadline - now())), signal);
    const pauseBeforeNextCheck = () => {
        const interval = now() - startedAt < FAST_POLL_WINDOW_MS ? pollMs : Math.max(pollMs, SLOW_POLL_MS);
        return pause(Math.min(interval, Math.max(0, deadline - now())), signal);
    };
    const playlistUri = `spotify:playlist:${playlistId}`;
    let issue = 'Spotify returned no playback state.';
    let checkedCurrentSong = false;
    let reads = 0;
    while (now() < deadline) {
        if (signal?.aborted) throw new Error('Playback check cancelled.');
        const state = await read(readPlayback);
        if (state === CHECK_TIMED_OUT) {
            issue = 'The last playback check did not finish.';
            await pauseBeforeNextCheck();
            continue;
        }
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
            const current = await read(async (requestSignal) => {
                try {
                    return await readCurrentlyPlaying(requestSignal);
                } catch (error) {
                    if (signal?.aborted || error.status === 429 || error.status === 401) throw error;
                    return null;
                }
            });
            if (current && current !== CHECK_TIMED_OUT
                && !getPlaybackIssue({ ...current, device: state.device }, playlistUri, trackIds, previousTrackId)) {
                return current.item;
            }
        }
        await pauseBeforeNextCheck();
    }
    throw playbackTimeout(issue);
}

module.exports = { getPlaybackIssue, requireActiveDevice, waitForPlayback };
