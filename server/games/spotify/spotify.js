const path = require('node:path');
const { CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, SPOTIFY_CONFIGURED, SPOTIFY_DISABLED } = require('../../config');
const { createSpotifyClient } = require('./spotifyClient');
const { updateEnvFile } = require('./envFile');

module.exports = createSpotifyClient({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    configured: SPOTIFY_CONFIGURED,
    disabled: SPOTIFY_DISABLED,
    saveRefreshToken: (token) => updateEnvFile(path.join(__dirname, '../../../.env'), { REFRESH_TOKEN: token }),
});
