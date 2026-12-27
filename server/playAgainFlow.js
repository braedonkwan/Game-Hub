const { GAME_STATES } = require('./constants');
const { GAME_CATALOG } = require('./gameCatalog');

const POST_GAME_STATES = new Set([
    GAME_STATES.GAME_OVER,
    GAME_STATES.PLAY_AGAIN,
]);

const isPostGameClient = (client) => POST_GAME_STATES.has(client?.state);

const isReplayableGame = (gameId) =>
    GAME_CATALOG.some(game => game.id === gameId);

const canSetupAgain = (client, gameId) =>
    Boolean(client?.gameleader) && isReplayableGame(gameId);

const canStartNewGame = (client) => Boolean(client?.gameleader);

module.exports = {
    canSetupAgain,
    canStartNewGame,
    isPostGameClient,
    isReplayableGame,
};
