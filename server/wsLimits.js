// @ts-check
const DEFAULT_LIMITS = Object.freeze({
    maxPlayers: 32,
    maxConnections: 64,
    messagesPerSecond: 20,
    messageBurst: 40,
    maxPendingMessages: 32,
    maxBufferedBytes: 262144,
});
/** @typedef {{ -readonly [K in keyof typeof DEFAULT_LIMITS]: number }} ServerLimits */

/** @param {Partial<ServerLimits>} [overrides] @returns {ServerLimits} */
function resolveServerLimits(overrides = {}) {
    const limits = { ...DEFAULT_LIMITS, ...overrides };
    for (const [key, value] of Object.entries(limits)) {
        if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(`${key} must be a positive integer.`);
    }
    if (limits.maxConnections < limits.maxPlayers) throw new RangeError('maxConnections must be at least maxPlayers.');
    return limits;
}

/** @param {Record<string, string | undefined>} env */
function readServerLimits(env) {
    const names = /** @type {const} */ ({
        maxPlayers: 'MAX_PLAYERS', maxConnections: 'MAX_CONNECTIONS',
        messagesPerSecond: 'WS_MESSAGES_PER_SECOND', messageBurst: 'WS_MESSAGE_BURST',
        maxPendingMessages: 'WS_MAX_PENDING_MESSAGES', maxBufferedBytes: 'WS_MAX_BUFFERED_BYTES',
    });
    /** @type {Partial<ServerLimits>} */
    const overrides = {};
    for (const key of /** @type {(keyof ServerLimits)[]} */ (Object.keys(names))) {
        const value = env[names[key]];
        if (value !== undefined && value.trim() !== '') overrides[key] = Number(value);
    }
    return resolveServerLimits(overrides);
}

/** @param {{messagesPerSecond?: number, messageBurst?: number, now?: () => number}} [options] */
function createMessageLimiter({ messagesPerSecond = DEFAULT_LIMITS.messagesPerSecond, messageBurst = DEFAULT_LIMITS.messageBurst, now = Date.now } = {}) {
    let tokens = messageBurst;
    let lastRefill = now();
    return () => {
        const current = now();
        tokens = Math.min(messageBurst, tokens + Math.max(0, current - lastRefill) * messagesPerSecond / 1000);
        lastRefill = Math.max(current, lastRefill);
        if (tokens < 1) return false;
        tokens--;
        return true;
    };
}

module.exports = { DEFAULT_LIMITS, resolveServerLimits, readServerLimits, createMessageLimiter };
