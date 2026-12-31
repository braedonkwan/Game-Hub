// @ts-check
const { createRoomJobs } = require('./roomJobs');
const { createRoomState } = require('./roomState');
const { createRoomSession } = require('./roomSession');
const { createRoomTimers } = require('./roomTimers');
const { createRoomRoster } = require('./roomRoster');
const { createBallots } = require('./ballots');
const { createLeadership } = require('./leadership');
const { createGameFlow } = require('./gameFlow');
const { createMembership } = require('./membership');
const { createCommandHandler } = require('./commands');
const { createGameModes } = require('../games/gameModes');
const { isOpen } = require('../transport/wsTransport');

/**
 * Builds the shared room. Every part receives this object and looks up its siblings when it
 * is called, so parts can refer to each other without depending on construction order.
 * @param {import('../types.js').RoomOptions} options @returns {import('../types.js').Room}
 */
function createRoom({ enqueue, transport, limits, timings, wallet, saveSession, music, triviaApi }) {
    /** @type {import('../types.js').Room['clients']} */
    const clients = new Map();
    const game = createRoomState();
    /** @type {import('../types.js').Room['isActiveClient']} */
    const isActiveClient = client => Boolean(client) && isOpen(client?.ws);

    const room = /** @type {import('../types.js').Room} */ ({
        clients, game, wallet, limits, timings, music,
        sendJson: transport.sendJson,
        updateClientState: transport.updateClientState,
        session: createRoomSession(wallet, saveSession),
        jobs: createRoomJobs({ enqueue }),
        timers: createRoomTimers(enqueue),
        isActiveClient,
        isJoined: client => isActiveClient(client) && Boolean(client.username),
        isParticipant: client => room.isJoined(client) && Boolean(room.mode()?.isEntrant(client)),
        mode: () => game.activeGameId ? room.modes[game.activeGameId] : undefined,
        broadcast(predicate, send) {
            for (const client of clients.values()) if (predicate(client)) send(client);
        },
        reject(client, message) {
            transport.sendJson(client.ws, { type: 'protocol_error', message });
        },
    });
    room.roster = createRoomRoster(room);
    room.leadership = createLeadership(room);
    room.ballots = createBallots(room);
    room.flow = createGameFlow(room);
    room.modes = createGameModes(room, { triviaApi });
    room.members = createMembership(room);
    room.handleCommand = createCommandHandler(room);
    return room;
}

module.exports = { createRoom };
