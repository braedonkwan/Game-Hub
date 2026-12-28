// @ts-check
const { parseClientMessage } = require('./messages');
const { attachSocketHeartbeat } = require('./wsHeartbeat');
const { createMessageLimiter } = require('./wsLimits');
const { isOpen } = require('./wsTransport');

/**
 * Feeds socket events into the room queue, applying the per-connection limits first.
 * @param {{
 *   wss: import('ws').Server,
 *   room: import('../types.js').Room,
 *   enqueue: import('../types.js').RoomOptions['enqueue'],
 *   limits: import('./wsLimits.js').ServerLimits
 * }} options
 */
function acceptConnections({ wss, room, enqueue, limits }) {
    let nextId = 0;

    wss.on('connection', (ws, request) => {
        const id = nextId++;
        attachSocketHeartbeat(ws);
        enqueue(() => room.members.connect(id, ws));

        const { 'user-agent': userAgent = 'unknown', 'x-forwarded-for': forwardedFor } = request.headers;
        console.log(`[ws] Connected (id: ${id}). Waiting for username. IP=${request.socket.remoteAddress || 'unknown'} UA=${userAgent}`
            + (forwardedFor ? ` XFF=${forwardedFor}` : ''));

        /** @param {string} message */
        const reject = message => room.sendJson(ws, { type: 'protocol_error', message });
        const allowMessage = createMessageLimiter(limits);
        let pendingMessages = 0;

        ws.on('message', (raw, binary) => {
            if (!isOpen(ws)) return;
            if (!allowMessage()) return ws.close(1008, 'Message rate limit exceeded');
            const receivedAt = Date.now();
            const message = parseClientMessage(raw, binary);
            if (!message) return reject('Invalid game message.');
            if (++pendingMessages > limits.maxPendingMessages) return ws.close(1008, 'Too many pending messages');
            enqueue(async () => {
                const client = room.clients.get(id);
                if (client?.ws === ws) await room.handleCommand(client, message, receivedAt);
            }).finally(() => { pendingMessages--; });
        });

        ws.on('error', error => console.error(`[ws] Error (id: ${id}).`, error.message));

        ws.on('close', (code, reason) => {
            enqueue(() => {
                console.log(`[ws] Disconnected (id: ${id}). Code=${code}${reason.length ? ` Reason=${reason}` : ''}`);
                return room.members.disconnect(id);
            });
        });
    });
}

module.exports = { acceptConnections };
