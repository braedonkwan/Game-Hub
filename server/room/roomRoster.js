// @ts-check
const { GAME_NAMES } = require('../../shared/games.mjs');
const { GAME_STATES } = require('../constants');
const { buildPlayerListPayload } = require('./playerRoster');

const { SELECT_ANSWER, SELECT_GAME, SETUP, SCOREBOARD, WAITING, GAME_OVER, PLAY_AGAIN, LOBBY, SESSION_OVER } = GAME_STATES;

/** @param {import('../types.js').Room} room @returns {import('../types.js').RoomRoster} */
function createRoomRoster(room) {
    const { game, clients, session, wallet } = room;

    function describe() {
        const mode = room.mode();
        const playing = game.phase === SELECT_ANSWER;
        const roster = buildPlayerListPayload(clients, room.isActiveClient, wallet);

        for (const player of roster.players) {
            // Roster refreshes (including reconnects) must not reveal private moves.
            if (playing && mode?.concealedStatus && player.username && mode.hasPlayer(player.username)) {
                player.state = SELECT_ANSWER;
                if (player.isConnected) player.status = mode.concealedStatus;
            }
            const client = clients.get(player.id);
            const ready = client && room.ballots.status(client);
            if (!client || ready === undefined) continue;
            player.ready = ready;
            if (ready === null) continue;
            const voting = game.phase !== SETUP && game.phase !== LOBBY && game.phase !== SESSION_OVER;
            if (player.isConnected) player.status = voting ? (ready ? 'Voted' : 'Voting') : (ready ? 'Ready' : 'Not ready');
            if (game.phase === SELECT_GAME && ready) player.vote = client.ballot.game;
            if (voting && game.phase !== SELECT_GAME && ready) player.nextVote = client.ballot.next;
        }

        const payload = session.describe(roster, game.pot, name => playing && !mode?.hasPlayer(name));

        if (game.phase === SCOREBOARD) {
            for (const player of roster.players) {
                const client = clients.get(player.id);
                if (!client || !player.isConnected || !player.username) continue;
                // null identifies a viewer who can watch the results without holding up the room.
                player.scoreboardReady = room.isParticipant(client) ? client.state === WAITING : null;
                if (player.scoreboardReady) player.status = 'Ready';
            }
        }
        if (game.phase === SETUP && game.activeGameId) payload.room.setupName = GAME_NAMES[game.activeGameId];
        if ([SETUP, GAME_OVER, PLAY_AGAIN].some(phase => phase === game.phase) && room.jobs.has('game')) payload.room.starting = true;
        return payload;
    }

    return {
        broadcast() {
            const payload = describe();
            room.broadcast(room.isActiveClient, client => room.sendJson(client.ws, payload));
        },
    };
}

module.exports = { createRoomRoster };
