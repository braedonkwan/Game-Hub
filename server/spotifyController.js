const { GAME_STATES } = require('./constants');
const { buildSpotifySetupPayload, validateSpotifySetup } = require('./spotifySetup');
const { applySpotifySetup } = require('./gameSetup');
const { songSelection } = require('./spotifyGame');
const { createSpotifyMusicProvider } = require('./musicProvider');

function createSpotifyController({ game, spotify, musicProvider, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError, playbackTimeoutMs }) {
    const music = musicProvider || createSpotifyMusicProvider(spotify, { playbackTimeoutMs });
    let playlists = [];
    const sendPlaylistList = (client, list = playlists, error) =>
        updateClientState(client, GAME_STATES.SETUP, buildSpotifySetupPayload(list, error));

    function loadPlaylistsForClient(client, error) {
        if (!music.isReady()) {
            sendPlaylistList(client, [], error || music.getUnavailableReason());
            return;
        }
        sendPlaylistList(client, playlists, error);
        jobs.run('spotify-playlists:' + client.id,
            (signal) => music.getPlaylists({ signal }),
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
    /**
     * @param {import('./types.js').ClientPredicate} predicate
     * @param {{onFailure?: (message: string) => void | Promise<void>, round?: number, resetScores?: boolean}} [settings]
     */
    function advanceTrackAndStart(predicate, { onFailure = resetToSetupWithError, ...options } = {}) {
        if (jobs.has('game')) return;
        const tracks = [...game.playlist];
        const playlistId = game.playlistId;
        const lastTrackId = game.lastTrackId;
        const retry = Boolean(game.spotifyAdvanceError);
        jobs.invalidate();
        jobs.run('game', async (signal) => {
            const track = await music.advance({ playlistId, tracks, previousTrackId: lastTrackId, retry, signal });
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
            const { tracks, track } = await music.startPlaylist(validated.playlistId, { signal });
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
