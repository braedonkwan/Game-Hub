const { validateClientMessage, MAX_MESSAGE_BYTES } = require('../../shared/protocol.mjs');

function parseClientMessage(raw, binary = false) {
    if (binary || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) return null;
    try { return validateClientMessage(JSON.parse(raw.toString())); }
    catch { return null; }
}

module.exports = { parseClientMessage, MAX_MESSAGE_BYTES };
