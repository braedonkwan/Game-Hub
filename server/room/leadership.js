// @ts-check
const { GAME_STATES } = require('../constants');
const { getActiveLeader, getLeaderCandidates } = require('./playerRoster');

const { LOBBY, SESSION_OVER, SELECT_GAME, SETUP, PLAY_AGAIN } = GAME_STATES;

/** @param {import('../types.js').Room} room @returns {import('../types.js').Leadership} */
function createLeadership(room) {
    const { game, clients } = room;
    const current = () => getActiveLeader(clients, room.isActiveClient);

    // Give the longest-connected candidate the leader's controls for the current phase.
    async function ensure() {
        if (current()) return;
        const [next] = getLeaderCandidates(clients, room.isActiveClient, game.phase).sort(([a], [b]) => a - b);
        if (!next) return;
        const leader = next[1];
        for (const client of clients.values()) client.gameleader = client === leader;
        leader.vote = undefined;
        room.roster.broadcast();

        switch (game.phase) {
            case LOBBY:
            case SESSION_OVER:
            case PLAY_AGAIN:
                room.updateClientState(leader, game.phase);
                break;
            case SELECT_GAME:
                room.flow.sendGameList(leader);
                break;
            case SETUP:
                await room.mode()?.sendSetup(leader);
                break;
        }
    }

    return { current, ensure };
}

module.exports = { createLeadership };
