// @ts-check
const { GAME_STATES } = require('./constants');

/** @param {{id: number, ws: import('ws'), state?: import('../shared/types.js').GameState}} options @returns {import('./types.js').ClientRecord} */
const createClientRecord = ({ id, ws, state = GAME_STATES.SET_USERNAME }) => ({
    id,
    ws,
    state,
    username: '',
    resumeToken: '',
    answer: null,
    answerTime: 0,
    gameleader: false,
    disconnectedAt: null,
    reconnectCleanup: null,
});

/** @param {import('./types.js').ClientRecord} client @param {(timer: ReturnType<typeof setTimeout>) => void} [clearTimeoutFn] */
const cancelReconnectCleanup = (client, clearTimeoutFn = clearTimeout) => {
    if (!client?.reconnectCleanup) {
        return false;
    }
    clearTimeoutFn(client.reconnectCleanup);
    client.reconnectCleanup = null;
    return true;
};

/** @param {import('./types.js').ClientRecord} client @param {number} [now] */
const markClientDisconnected = (client, now = Date.now()) => {
    if (!client) {
        return null;
    }
    client.disconnectedAt = now;
    return client.disconnectedAt;
};

/** @param {{clients: Map<number, import('./types.js').ClientRecord>, clientID: number, client: import('./types.js').ClientRecord, scoreboard?: import('./types.js').RoomState['scoreboard']}} options */
const removeDisconnectedClient = ({ clients, clientID, client, scoreboard }) => {
    if (!clients || clients.get(clientID) !== client) {
        return { removed: false, roomEmpty: false };
    }

    clients.delete(clientID);
    if (scoreboard?.[clientID]) {
        delete scoreboard[clientID];
    }

    return {
        removed: true,
        roomEmpty: clients.size === 0,
    };
};

module.exports = {
    cancelReconnectCleanup,
    createClientRecord,
    markClientDisconnected,
    removeDisconnectedClient,
};
