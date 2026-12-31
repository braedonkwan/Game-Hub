// @ts-check
const { randomUUID } = require('node:crypto');
const { GAME_STATES, GAME_OVER_DISPLAY_MS } = require('../constants');
const { buildGameCatalog } = require('../games/gameCatalog');
const { resetActiveGameData, resetRoomState, resetRoundState } = require('./gameLifecycle');
const { BUY_IN_ERROR, canBuyIn, createMatchPot } = require('./matchPot');
const { isPostGameClient } = require('./phaseCoordinator');

const { READY, SETUP, WAITING, SCOREBOARD, GAME_OVER, PLAY_AGAIN, SELECT_GAME, SESSION_OVER } = GAME_STATES;

/** Moves the room between choosing, setting up, playing and finishing games. */
/** @param {import('../types.js').Room} room @returns {import('../types.js').GameFlow} */
function createGameFlow(room) {
    const { game, clients, session, wallet, jobs, timers, timings } = room;
    let advancing = false;

    const gameList = () => buildGameCatalog({
        spotifyAvailable: room.music.isReady(),
        spotifyUnavailableReason: room.music.getUnavailableReason(),
        survival: session.survival,
    });
    /** @type {import('../types.js').GameFlow['sendGameList']} */
    const sendGameList = client => {
        room.updateClientState(client, SELECT_GAME, { type: 'game_list', games: gameList() });
    };
    /** @type {import('../types.js').GameFlow['isGameAvailable']} */
    const isGameAvailable = gameId => gameList().some(entry => entry.id === gameId && entry.available);

    /** @type {import('../types.js').GameFlow['showRoomState']} */
    function showRoomState(phase) {
        game.phase = phase;
        room.broadcast(room.isJoined, client => room.updateClientState(client, phase));
        room.roster.broadcast();
    }

    function resetGame({ keepSetup = false } = {}) {
        jobs.invalidate();
        resetActiveGameData(game, timers.clearRound);
        if (!keepSetup) {
            game.setupId = randomUUID();
            room.ballots.clear();
        }
        // Everyone else stays ready while the leader corrects a refused setup.
        for (const client of clients.values()) client.ballot.settings = undefined;
    }

    function resetRoom() {
        jobs.invalidate();
        resetRoomState(game, timers.clearRound);
        session.reset();
    }

    // Sessions and money

    /** @type {import('../types.js').GameFlow['finishSession']} */
    function finishSession(summary, winner) {
        resetGame();
        game.activeGameId = null;
        session.finish(summary, winner);
        showRoomState(SESSION_OVER);
    }

    /** @type {import('../types.js').GameFlow['settleGame']} */
    function settleGame(gameId) {
        if (session.settle(gameId)) return true;
        finishSession('This result could not be verified or saved. The last settled balances have been restored. Check the host server log.');
        return false;
    }

    /** @type {import('../types.js').GameFlow['checkSessionWinner']} */
    function checkSessionWinner(summary) {
        if (!session.running || !session.survival) return;
        const remaining = session.remaining();
        if (remaining.length === 1) finishSession(summary, remaining[0]);
    }

    /** @type {import('../types.js').GameFlow['matchPlayers']} */
    const matchPlayers = predicate => [...clients.values()]
        .filter(client => room.isJoined(client) && predicate(client)
            && (!session.survival || wallet.balance(client.username) > 0))
        .map(client => client.username);

    /** @type {import('../types.js').GameFlow['openPot']} */
    function openPot(names) {
        game.pot = createMatchPot(wallet, names, game.buyInCents);
        return game.pot;
    }

    // Choosing and setting up

    async function returnToGameSelect() {
        resetGame();
        game.activeGameId = null;
        game.phase = SELECT_GAME;
        await room.leadership.ensure();
        room.broadcast(room.isJoined, sendGameList);
        room.roster.broadcast();
    }

    function refreshGameList() {
        if (game.phase !== SELECT_GAME) return;
        for (const client of clients.values()) {
            if (client.ballot.game && !isGameAvailable(client.ballot.game)) client.ballot.game = undefined;
        }
        room.broadcast(room.isJoined, sendGameList);
        room.roster.broadcast();
    }

    /** @param {import('../types.js').ClientRecord | null | undefined} leader @param {string} [error] */
    async function openSetup(leader, error) {
        game.phase = SETUP;
        room.broadcast(client => room.isJoined(client) && !client.gameleader,
            client => room.updateClientState(client, READY));
        if (leader) await room.mode()?.sendSetup(leader, error);
        room.roster.broadcast();
    }

    /** @type {import('../types.js').GameFlow['selectGame']} */
    async function selectGame(gameId) {
        if (!isGameAvailable(gameId)) return refreshGameList();
        resetGame();
        game.activeGameId = gameId;
        await openSetup(room.leadership.current());
    }

    /** @type {import('../types.js').GameFlow['setupAgain']} */
    async function setupAgain(client) {
        resetGame();
        await openSetup(client);
    }

    /** @type {import('../types.js').GameFlow['resetToSetupWithError']} */
    async function resetToSetupWithError(error) {
        resetGame({ keepSetup: true });
        await openSetup(room.leadership.current(), error);
    }

    // Playing

    /** @type {import('../types.js').GameFlow['startGame']} */
    async function startGame(client, settings) {
        const mode = room.mode();
        if (!mode) return;
        if (jobs.has('game')) return room.reject(client, 'The game is already starting. Please wait.');
        game.buyInCents = mode.usesBuyIn ? settings.buyInCents ?? 0 : 0;
        if (session.survival && mode.usesBuyIn && game.buyInCents <= 0) {
            return resetToSetupWithError('Choose a positive buy-in in Last Player Standing.');
        }
        /** @type {import('../types.js').ClientPredicate} */
        const entering = entry => entry.state === READY || entry.state === SETUP;
        if (!canBuyIn(wallet, matchPlayers(entering), game.buyInCents)) return resetToSetupWithError(BUY_IN_ERROR);
        await mode.setup(client, settings, entering);
    }

    /** @type {import('../types.js').GameFlow['replay']} */
    async function replay(client) {
        if (jobs.has('game')) return;
        /** @type {import('../types.js').ClientPredicate} */
        const returning = entry => isPostGameClient(entry) || entry.state === READY;
        if (!canBuyIn(wallet, matchPlayers(returning), game.buyInCents)) return resetToSetupWithError(BUY_IN_ERROR);
        jobs.invalidate();
        room.ballots.clear();
        resetRoundState(game, timers.clearRound);
        try {
            await room.mode()?.replay(client, returning);
        } catch (error) {
            await resetToSetupWithError(error instanceof Error && error.message || 'Unable to restart the game.');
        }
    }

    /** @type {import('../types.js').GameFlow['confirmReady']} */
    async function confirmReady(client) {
        client.state = WAITING;
        client.readyRoundId = game.roundId;
        room.roster.broadcast();
        await advanceFromScoreboard();
    }

    async function advanceFromScoreboard() {
        const mode = room.mode();
        if (game.phase !== SCOREBOARD || advancing || jobs.has('game') || !mode?.canAdvance()) return;
        advancing = true;
        try {
            await mode.advance();
        } catch (error) {
            await resetToSetupWithError(error instanceof Error && error.message || 'Unable to advance the game.');
        } finally {
            advancing = false;
        }
    }

    /** @type {import('../types.js').GameFlow['finishGame']} */
    function finishGame(eligible, sendScoreboard) {
        game.phase = GAME_OVER;
        room.broadcast(eligible, client => sendScoreboard(client, GAME_OVER));
        room.roster.broadcast();
        timers.setRound(() => {
            if (game.phase !== GAME_OVER) return;
            game.phase = PLAY_AGAIN;
            room.broadcast(room.isJoined, client => room.updateClientState(client, PLAY_AGAIN));
            room.roster.broadcast();
        }, timings.gameOverDisplayMs ?? GAME_OVER_DISPLAY_MS);
    }

    return {
        sendGameList, isGameAvailable, refreshGameList, showRoomState, resetRoom,
        finishSession, settleGame, checkSessionWinner, matchPlayers, openPot,
        returnToGameSelect, selectGame, setupAgain, resetToSetupWithError,
        startGame, replay, confirmReady, advanceFromScoreboard, finishGame,
    };
}

module.exports = { createGameFlow };
