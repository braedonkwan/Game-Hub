const { GAME_STATES } = require('../constants');
const { getStateName } = require('./gameStateLabels');

/**
 * @param {{
 *   activeClientCount?: number, activeGameId?: import('../types.js').GameId | null, clientCount?: number,
 *   phase?: import('../../shared/types.js').GameState, spotifyConfigured?: boolean, spotifyDisabled?: boolean,
 *   spotifyReady?: boolean, spotifyError?: string, timestamp?: string
 * }} [options]
 */
const buildHealthPayload = ({
    activeClientCount = 0,
    activeGameId = null,
    clientCount = 0,
    phase = GAME_STATES.SET_USERNAME,
    spotifyConfigured = false,
    spotifyDisabled = false,
    spotifyReady = false,
    spotifyError = '',
    timestamp = new Date().toISOString(),
} = {}) => ({
    ok: true,
    timestamp,
    room: {
        activeGameId,
        phase,
        phaseName: getStateName(phase),
        clientCount,
        activeClientCount,
    },
    spotify: {
        configured: Boolean(spotifyConfigured),
        disabled: Boolean(spotifyDisabled),
        ready: Boolean(spotifyReady),
        ...(spotifyError ? { error: spotifyError } : {}),
    },
});

module.exports = {
    buildHealthPayload,
};
