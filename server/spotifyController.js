const { GAME_STATES } = require('./constants');
const { buildSpotifySetupPayload, validateSpotifySetup } = require('./spotifySetup');
const { applySpotifySetup } = require('./gameSetup');
const { songSelection } = require('./spotifyGame');
const { getPlaybackIssue, requireActiveDevice, waitForPlayback } = require('./playbackConfirmation');

function createSpotifyController({ game, spotify, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError, playbackTimeoutMs }) {
    let playlists = [];
    const sendPlaylistList = (client, list = playlists, error) =>
        updateClientState(client, GAME_STATES.SETUP, buildSpotifySetupPayload(list, error));

    function loadPlaylistsForClient(client, error) {
        if (!spotify.isSpotifyReady()) {
            sendPlaylistList(client, [], error || spotify.getSpotifyUnavailableReason());
            return;
        }
        sendPlaylistList(client, playlists, error);
        jobs.run('spotify-playlists:' + client.id,
            (signal) => spotify.getUserPlaylists({ signal }),
            (result) => { playlists = result; sendPlaylistList(client, playlists, error); },
            { guard: () => canSendSetup(client, 'spotify'),
                fail: (failure) => sendPlaylistList(client, playlists, error || failure.message) });
    }

    async function prepareRound(tracks, track, signal) {
        signal.throwIfAborted();
        return { ...(await songSelection(tracks, track)), trackId: track.id };
    }
    function commitRound(round, predicate, options = {}) {
        game.correctOptionId = round.correctOptionId;
        game.currentTrack = round.currentTrack;
        game.lastTrackId = round.trackId;
        if (options.round !== undefined) game.rounds = options.round;
        startSelectionPhase(predicate, round.payload, options);
    }
    async function ensureShuffle(state, signal) {
        if (state.shuffle_state === true) return;
        try {
            await spotify.enableShuffle({ signal });
        } catch (error) {
            signal.throwIfAborted();
            throw new Error(`Could not enable Spotify shuffle. ${error.message}`);
        }
        signal.throwIfAborted();
    }

    const confirm = (playlistId, tracks, previousTrackId, signal) => waitForPlayback({
        readPlayback: () => spotify.getPlaybackState({ signal }), playlistId, requireShuffle: true,
        readCurrentlyPlaying: spotify.getCurrentlyPlaying && (() => spotify.getCurrentlyPlaying({ signal })),
        trackIds: new Set(tracks.map((track) => track.id)), previousTrackId,
        signal, timeoutMs: playbackTimeoutMs,
    });

    function advanceTrackAndStart(predicate, { onFailure = resetToSetupWithError, ...options } = {}) {
        if (jobs.has('game')) return;
        const tracks = [...game.playlist];
        const playlistId = game.playlistId;
        const lastTrackId = game.lastTrackId;
        jobs.invalidate();
        jobs.run('game', async (signal) => {
            const before = await spotify.getPlaybackState({ signal });
            signal.throwIfAborted();
            requireActiveDevice(before);
            await ensureShuffle(before, signal);
            if (game.spotifyAdvanceError) {
                const trackIds = new Set(tracks.map(track => track.id));
                if (!getPlaybackIssue(before, `spotify:playlist:${playlistId}`, trackIds, lastTrackId)) {
                    const track = before.shuffle_state === true ? before.item : await confirm(playlistId, tracks, lastTrackId, signal);
                    return prepareRound(tracks, track, signal);
                }
            }
            await spotify.nextTrack({ signal });
            signal.throwIfAborted();
            const track = await confirm(playlistId, tracks, before.item?.id || lastTrackId, signal);
            return prepareRound(tracks, track, signal);
        }, (round) => commitRound(round, predicate, options), {
            fail: (error) => onFailure(error.message || 'Unable to advance the Spotify round.'),
        });
    }

    function setup(client, settings, predicate) {
        const validated = validateSpotifySetup(settings);
        if (!validated.ok) { sendPlaylistList(client, playlists, validated.error); return; }
        if (jobs.has('game')) return;
        jobs.invalidate();
        jobs.run('game', async (signal) => {
            const state = await spotify.getPlaybackState({ signal });
            signal.throwIfAborted();
            requireActiveDevice(state);
            const tracks = await spotify.loadPlaylist(validated.playlistId, { signal });
            signal.throwIfAborted();
            await ensureShuffle(state, signal);
            await spotify.playPlaylist(validated.playlistId, { signal });
            signal.throwIfAborted();
            const track = await confirm(validated.playlistId, tracks, undefined, signal);
            return { tracks, round: await prepareRound(tracks, track, signal) };
        }, ({ tracks, round }) => {
            applySpotifySetup(game, validated);
            game.playlist = tracks;
            game.playlistId = validated.playlistId;
            commitRound(round, predicate, { resetScores: true });
        }, { guard: () => canSendSetup(client, 'spotify'),
            fail: (error) => resetToSetupWithError(error.message || 'Unable to start the Spotify game.') });
    }
    return { setup, sendPlaylistList, loadPlaylistsForClient, advanceTrackAndStart };
}

module.exports = { createSpotifyController };
