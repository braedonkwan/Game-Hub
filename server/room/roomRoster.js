// @ts-check
const { GAME_NAMES } = require('../../shared/games.mjs');
const { GAME_STATES } = require('../constants');
const { buildPlayerListPayload } = require('./playerRoster');

const { SELECT_ANSWER, SELECT_GAME, SETUP, SCOREBOARD, WAITING } = GAME_STATES;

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
            const vote = clients.get(player.id)?.vote;
            if (game.phase === SELECT_GAME && vote && player.isConnected && !player.isLeader) player.vote = vote;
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
