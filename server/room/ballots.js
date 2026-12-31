// @ts-check
const crypto = require('node:crypto');
const { GAME_STATES } = require('../constants');

const { LOBBY, SESSION_OVER, SELECT_GAME, SETUP, GAME_OVER, PLAY_AGAIN } = GAME_STATES;

/** @template T @param {T[]} list @returns {T} */
const draw = list => list[crypto.randomInt(list.length)];

/**
 * The room moves on together. Between rounds everyone votes or readies up, and the last one in triggers the next step.
 * The leader only chooses the mode and each game's settings.
 * @param {import('../types.js').Room} room @returns {import('../types.js').Ballots}
 */
function createBallots(room) {
    const { game, clients, session, wallet, jobs } = room;
    /** @typedef {import('../types.js').ClientRecord} Client */

    /** Whether the room is waiting on this player. @param {Client} client */
    function counts(client) {
        if (!client.username) return false;
        // Starting without a player who is reconnecting could shut them out of the whole session.
        if (game.phase === LOBBY) return true;
        if (!room.isActiveClient(client)) return false;
        const inPlay = !session.survival || wallet.balance(client.username) > 0;
        switch (game.phase) {
            case SESSION_OVER: return true;
            case SELECT_GAME:
            case PLAY_AGAIN: return inPlay;
            case SETUP: return inPlay || client.gameleader;
            case GAME_OVER: return inPlay && client.state === GAME_OVER && Boolean(room.mode()?.directReplay);
        }
        return false;
    }

    /** @param {Client} client */
    function isIn({ gameleader, ballot }) {
        switch (game.phase) {
            case SELECT_GAME: return Boolean(ballot.game);
            case GAME_OVER:
            case PLAY_AGAIN: return Boolean(ballot.next);
            // Sending the settings is how the leader readies up.
            case SETUP: return Boolean(gameleader ? ballot.settings : ballot.ready);
        }
        return Boolean(ballot.ready);
    }

    function clear() {
        for (const client of clients.values()) client.ballot = {};
    }

    /** @param {string[]} names */
    async function startSession(names) {
        // The last hint on screen already asks for a second player.
        if (session.survival && names.length < 2) return;
        const error = session.start(names);
        if (error) {
            clear();
            room.broadcast(room.isJoined, client => room.reject(client, error));
            return room.roster.broadcast();
        }
        for (const mode of Object.values(room.modes)) mode.onSessionStart();
        await room.flow.returnToGameSelect();
    }

    /** @param {Client} leader @param {import('../../shared/types.js').GameSettings} settings */
    async function startGame(leader, settings) {
        await room.flow.startGame(leader, settings);
        // The game refused the settings and showed the leader why.
        if (game.phase === SETUP && !jobs.has('game')) leader.ballot.settings = undefined;
        room.roster.broadcast();
    }

    /** The most popular choice wins. A tie is drawn at random. @param {Client[]} voters */
    async function moveOn(voters) {
        const votes = voters.map(client => client.ballot.next);
        /** @param {typeof votes[number]} choice */
        const tally = choice => votes.filter(vote => vote === choice).length;
        const most = Math.max(...votes.map(tally));
        const choice = draw([...new Set(votes)].filter(vote => tally(vote) === most));
        if (choice === 'games') return room.flow.returnToGameSelect();
        const leader = room.leadership.current();
        if (!leader) return;
        if (choice === 'settings') return room.flow.setupAgain(leader);
        await room.flow.replay(leader);
        room.roster.broadcast();
    }

    /** @type {import('../types.js').Ballots['settle']} */
    async function settle() {
        if (jobs.has('game')) return;
        const voters = [...clients.values()].filter(counts);
        if (!voters.some(room.isActiveClient) || !voters.every(isIn)) return;
        switch (game.phase) {
            case LOBBY: return startSession(voters.map(client => client.username));
            case SESSION_OVER:
                session.reset();
                clear();
                return room.flow.showRoomState(LOBBY);
            case SELECT_GAME:
                // One vote is drawn, so a game with more votes has a better chance.
                return room.flow.selectGame(/** @type {import('../types.js').GameId} */ (draw(voters).ballot.game));
            case SETUP: {
                const leader = room.leadership.current();
                return leader?.ballot.settings && startGame(leader, leader.ballot.settings);
            }
            case GAME_OVER:
            case PLAY_AGAIN: return moveOn(voters);
        }
    }

    return {
        counts, clear, settle,
        status(client) {
            if (![LOBBY, SESSION_OVER, SELECT_GAME, SETUP, GAME_OVER, PLAY_AGAIN].some(phase => phase === game.phase)) return undefined;
            return counts(client) ? isIn(client) : null;
        },
        async cast(client, choice) {
            Object.assign(client.ballot, choice);
            room.roster.broadcast();
            await settle();
        },
    };
}

module.exports = { createBallots };
