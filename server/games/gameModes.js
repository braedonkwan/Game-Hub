// @ts-check
const { PARTY_GAME_IDS, GAME_NAMES } = require('../../shared/games.mjs');
const { createCardTableController } = require('./cards/cardTableController');
const { createChompController } = require('./chomp/chompController');
const { createColoursController } = require('./colours/coloursController');
const { createGolfController } = require('./golf/golfController');
const { createMinesController } = require('./mines/minesController');
const { createPartyController } = require('./party/partyController');
const { createQuizMatch } = require('./quiz/quizMatch');
const { createSpotifyController } = require('./spotify/spotifyController');
const { createTriviaController } = require('./trivia/triviaController');

/**
 * Builds one controller per game. The room talks to games only through this record.
 * @param {import('../types.js').Room} room @param {{triviaApi: any}} services
 * @returns {import('../types.js').Room['modes']}
 */
function createGameModes(room, { triviaApi }) {
    const { game, clients, wallet, session, jobs, timers, timings, music, flow, roster } = room;
    /** @type {import('../types.js').GameContext} */
    const context = {
        game, clients, wallet, session, jobs, timings,
        isActiveClient: room.isActiveClient,
        isParticipant: room.isParticipant,
        broadcast: room.broadcast,
        broadcastPlayers: roster.broadcast,
        updateClientState: room.updateClientState,
        reject: room.reject,
        setRoundTimeout: timers.setRound,
        clearRoundTimeout: timers.clearRound,
        matchPlayers: flow.matchPlayers,
        openPot: flow.openPot,
        settleGame: flow.settleGame,
        checkSessionWinner: flow.checkSessionWinner,
        resetToSetupWithError: flow.resetToSetupWithError,
        returnToGameSelect: flow.returnToGameSelect,
        advanceFromScoreboard: flow.advanceFromScoreboard,
        finishGame: flow.finishGame,
    };
    const quiz = createQuizMatch(context);
    /** @param {any} rules @param {number} [turnMs] */
    const cardTable = (rules, turnMs) => createCardTableController({ ...context, rules, turnMs });
    const party = /** @type {Record<import('../types.js').PartyGameId, import('../types.js').GameController>} */ (
        Object.fromEntries(PARTY_GAME_IDS.map(id => [id, createPartyController({ ...context, id, name: GAME_NAMES[id] })])));

    return {
        spotify: createSpotifyController({ ...context, quiz, music }),
        trivia: createTriviaController({ ...context, quiz, triviaApi }),
        colours: createColoursController(context),
        mines: createMinesController(context),
        mini_golf: createGolfController(context),
        chomp: createChompController(context),
        blackjack: cardTable(require('./cards/blackjack'), timings.blackjackTurnMs),
        baccarat: cardTable(require('./cards/baccarat'), timings.baccaratTurnMs),
        ...party,
    };
}

module.exports = { createGameModes };
