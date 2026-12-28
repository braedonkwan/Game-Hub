// @ts-check
const WebSocket = require('ws');
const { encodeServerMessage } = require('../../shared/serverMessages.mjs');
const { DEFAULT_LIMITS } = require('./wsLimits');

/** @param {import('ws') | null | undefined} ws */
const isOpen = (ws) => ws?.readyState === WebSocket.OPEN;

/** @param {{maxBufferedBytes?: number}} [options] */
function createWsTransport({ maxBufferedBytes = DEFAULT_LIMITS.maxBufferedBytes } = {}) {
    /** @param {import('ws')} ws @param {import('../../shared/types.js').ServerMessage} payload */
    const sendJson = (ws, payload) => {
        if (!isOpen(ws)) return false;
        const encoded = encodeServerMessage(payload);
        if ((ws.bufferedAmount || 0) + Buffer.byteLength(encoded) > maxBufferedBytes) {
            // Terminate immediately: a peer that cannot drain must not retain room broadcasts.
            ws.terminate();
            return false;
        }
        ws.send(encoded, (error) => { if (error) ws.terminate(); });
        return true;
    };
    /** @param {import('ws')} ws @param {import('../../shared/types.js').GameState} state */
    const sendState = (ws, state) => sendJson(ws, { type: 'state', state });
    /** @param {import('../types.js').ClientRecord} client @param {import('../../shared/types.js').GameState} state @param {Extract<import('../../shared/types.js').ServerMessage, {state?: import('../../shared/types.js').GameState}>} [payload] */
    const updateClientState = (client, state, payload) => {
        client.state = state;
        return payload === undefined
            ? sendState(client.ws, state)
            : sendJson(client.ws, { ...payload, state });
    };
    return { isOpen, sendJson, sendState, updateClientState };
}

module.exports = {
    ...createWsTransport(),
    createWsTransport,
};
