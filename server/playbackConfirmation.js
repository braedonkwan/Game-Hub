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
        const timer = setTimeout(() => finish(new Error('Spotify did not confirm the expected song in time.')), remainingMs);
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

async function waitForPlayback({ readPlayback, playlistId, trackIds, previousTrackId, signal, timeoutMs = 8000, pollMs = 250, now = Date.now, pause = wait }) {
    const deadline = now() + timeoutMs;
    while (now() < deadline) {
        if (signal?.aborted) throw new Error('Playback check cancelled.');
        const state = await readBeforeDeadline(readPlayback, deadline - now(), signal);
        const item = state?.item;
        if (state?.device?.is_active && !state.device.is_restricted && state.is_playing
            && state.context?.uri === `spotify:playlist:${playlistId}`
            && item?.type === 'track' && trackIds.has(item.id)
            && (!previousTrackId || item.id !== previousTrackId)) return item;
        await pause(Math.min(pollMs, Math.max(0, deadline - now())), signal);
    }
    throw new Error('Spotify did not confirm the expected song in time. Resume the selected playlist on the host device and try again.');
}

module.exports = { requireActiveDevice, waitForPlayback };
