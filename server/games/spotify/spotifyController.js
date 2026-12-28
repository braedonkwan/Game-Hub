const { GAME_STATES } = require('../../constants');
const { buildSpotifySetupPayload, validateSpotifySetup } = require('./spotifySetup');
const { applySpotifySetup } = require('../quiz/gameSetup');
const { songSelection } = require('./spotifyGame');

function createSpotifyController({ game, clients, jobs, quiz, music, isActiveClient, updateClientState, resetToSetupWithError }) {
    let playlists = [];
    // Kept so a playlist response that arrives late cannot erase the reason a start failed.
    let setupError;
    const canSendSetup = client => clients.get(client.id) === client && isActiveClient(client) && client.gameleader
        && game.activeGameId === 'spotify' && game.phase === GAME_STATES.SETUP;
    const sendPlaylists = (client, error = setupError) =>
        updateClientState(client, GAME_STATES.SETUP, buildSpotifySetupPayload(playlists, error));

    function loadPlaylistsForClient(client, error) {
        if (!music.isReady()) {
            playlists = [];
            sendPlaylists(client, error || music.getUnavailableReason());
            return;
        }
        setupError = error;
        sendPlaylists(client);
        jobs.run('spotify-playlists:' + client.id,
            (signal) => music.getPlaylists({ signal }),
            (result) => { playlists = result; sendPlaylists(client); },
            { guard: () => canSendSetup(client),
                fail: (failure) => sendPlaylists(client, setupError || failure.message) });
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
        return quiz.startRound(predicate, round.payload, options);
    }
    /**
     * @param {import('../../types.js').ClientPredicate} predicate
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
        if (!validated.ok) {
            setupError = validated.error;
            sendPlaylists(client);
            return;
        }
        if (jobs.has('game')) return;
        jobs.invalidate();
        jobs.run('game', async (signal) => {
            const { tracks, track } = await music.startPlaylist(validated.playlistId, { signal });
            return { tracks, round: await prepareRound(tracks, track, signal) };
        }, ({ tracks, round }) => {
            applySpotifySetup(game, validated);
            game.playlist = tracks;
            game.playlistId = validated.playlistId;
            return commitRound(round, predicate, { resetScores: true });
        }, { guard: () => canSendSetup(client),
            fail: (error) => resetToSetupWithError(error.message || 'Unable to start the Spotify game.') });
    }
    return quiz.createController({
        sendSetup: loadPlaylistsForClient,
        setup,
        advance() {
            if (quiz.finishIfOver()) return;
            advanceTrackAndStart(client => [GAME_STATES.WAITING, GAME_STATES.SCOREBOARD].includes(client.state),
                { round: game.rounds + 1, onFailure: quiz.reopenScoreboard });
        },
        cancelAdvance() {
            jobs.invalidate();
            quiz.reopenScoreboard('All players disconnected while the next song was loading.');
        },
        replay: (_client, predicate) => advanceTrackAndStart(predicate, { resetScores: true }),
    });
}

module.exports = { createSpotifyController };
