const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const {
    sendJson,
    sendState,
    updateClientState,
    createWsTransport,
} = require('./wsTransport');

const createSocket = (readyState = WebSocket.OPEN) => ({
    readyState,
    sent: [],
    send(value) {
        this.sent.push(value);
    },
});

test('sendJson and sendState serialize open-socket messages', () => {
    const ws = createSocket();

    assert.equal(sendJson(ws, { type: 'protocol_error', message: 'Try again.' }), true);
    assert.equal(sendState(ws, 4), true);
    assert.deepEqual(ws.sent.map(JSON.parse), [{ type: 'protocol_error', message: 'Try again.' }, { type: 'state', state: 4 }]);
});

test('transport helpers ignore closed sockets', () => {
    const ws = createSocket(WebSocket.CLOSED);

    assert.equal(sendJson(ws, { type: 'test' }), false);
    assert.equal(sendState(ws, 4), false);
    assert.deepEqual(ws.sent, []);
});

test('updateClientState updates local state before sending', () => {
    const client = { state: 1, ws: createSocket() };

    assert.equal(updateClientState(client, 2), true);
    assert.equal(client.state, 2);
    assert.deepEqual(client.ws.sent.map(JSON.parse), [{ type: 'state', state: 2 }]);
});

test('state and data travel together in one validated JSON event', () => {
    const client = { state: 1, ws: createSocket() };
    updateClientState(client, 9, { type: 'game_list', games: [] });
    assert.deepEqual(client.ws.sent.map(JSON.parse), [{ type: 'game_list', games: [], state: 9 }]);
    assert.throws(() => sendJson(client.ws, { type: 'unknown' }), /Invalid server event/);
    assert.throws(() => sendState(client.ws, 999), /Invalid server event/);
});

test('slow clients are terminated before queued output exceeds the configured byte limit', () => {
    const transport = createWsTransport({ maxBufferedBytes: 100 });
    const ws = { ...createSocket(), bufferedAmount: 90, terminate() { this.terminated = true; } };
    assert.equal(transport.sendState(ws, 4), false);
    assert.equal(ws.terminated, true);
    assert.deepEqual(ws.sent, []);
});

test('send failures terminate the failed socket', () => {
    const ws = { ...createSocket(), terminate() { this.terminated = true; }, send(_value, callback) { callback(new Error('Write failed')); } };
    sendState(ws, 4);
    assert.equal(ws.terminated, true);
});
