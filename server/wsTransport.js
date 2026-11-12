const WebSocket = require('ws');
const { encodeServerMessage } = require('../shared/serverMessages.mjs');

const isOpen = (ws) => ws?.readyState === WebSocket.OPEN;

const sendJson = (ws, payload) => {
    if (!isOpen(ws)) {
        return false;
    }
    ws.send(encodeServerMessage(payload));
    return true;
};

const sendState = (ws, state) => {
    return sendJson(ws, { type: 'state', state });
};

const updateClientState = (client, state, payload) => {
    client.state = state;
    return payload === undefined
        ? sendState(client.ws, state)
        : sendJson(client.ws, { ...payload, state });
};

module.exports = {
    isOpen,
    sendJson,
    sendState,
    updateClientState,
};
