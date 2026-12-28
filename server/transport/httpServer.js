const http = require('node:http');
const path = require('node:path');
const express = require('express');
const WebSocket = require('ws');
const { isLoopbackHost } = require('./lanAddress');
const { MAX_MESSAGE_BYTES } = require('./messages');

const CLIENT_BUILD = path.join(__dirname, '../../client/build');

/**
 * Serves the built client and health check, and accepts WebSocket upgrades up to the connection limit.
 * @param {{getHealth: () => unknown, getInviteHost: () => string | null, isClosing: () => boolean, maxConnections: number}} options
 */
function createHttpServer({ getHealth, getInviteHost, isClosing, maxConnections }) {
    const app = express();
    app.get('/health', (_req, res) => { res.json(getHealth()); });
    // The host opens Game Hub on localhost, which no other device can reach. Anyone who
    // arrived by another address already has a working link, so the LAN address stays private.
    app.get('/game/invite', (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json({ host: isLoopbackHost(req.hostname) ? getInviteHost() : null });
    });
    app.use('/game', express.static(CLIENT_BUILD));
    app.get('/game/*', (_req, res) => { res.sendFile(path.join(CLIENT_BUILD, 'index.html')); });

    const server = http.createServer(app);
    const wss = new WebSocket.Server({ noServer: true, perMessageDeflate: false, maxPayload: MAX_MESSAGE_BYTES });
    wss.on('error', error => console.error('[ws]', error.message));
    server.on('upgrade', (request, socket, head) => {
        if (isClosing() || wss.clients.size >= maxConnections) {
            socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
            return;
        }
        wss.handleUpgrade(request, socket, head, ws => wss.emit('connection', ws, request));
    });

    /** @param {number} port @param {string} host @returns {Promise<void>} */
    const listen = (port, host) => new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
            server.off('error', reject);
            server.on('error', error => console.error('[server]', error.message));
            const address = server.address();
            console.log(`[server] Listening on http://${host}:${address && typeof address === 'object' ? address.port : port}`);
            resolve();
        });
    });

    async function close() {
        for (const socket of wss.clients) socket.terminate();
        await new Promise(resolve => wss.close(resolve));
        server.closeAllConnections?.();
        if (server.listening) await new Promise(resolve => server.close(resolve));
    }

    return { app, server, wss, listen, close };
}

module.exports = { createHttpServer };
