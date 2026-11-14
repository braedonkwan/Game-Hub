// @ts-check
/** @typedef {'no_results' | 'invalid_settings' | 'rate_limited' | 'timeout' | 'network' | 'service' | 'invalid_response'} TriviaErrorCode */

class TriviaError extends Error {
    /** @param {TriviaErrorCode} code @param {string} message @param {number} [retryAfterMs] */
    constructor(code, message, retryAfterMs = 0) {
        super(message);
        this.name = 'TriviaError';
        this.code = code;
        this.retryAfterMs = retryAfterMs;
    }
}

/** @param {unknown} value @param {number} [now] */
function parseRetryAfter(value, now = Date.now()) {
    if (typeof value !== 'string' && typeof value !== 'number') return 5000;
    const seconds = Number(value);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(value)) - now;
    return Number.isFinite(delay) ? Math.max(5000, delay) : 5000;
}

/** @param {number} [retryAfterMs] */
function triviaRateLimitError(retryAfterMs = 5000) {
    return new TriviaError('rate_limited', `Trivia is temporarily rate limited. Wait ${Math.ceil(retryAfterMs / 1000)} seconds, then try again.`, retryAfterMs);
}

module.exports = { TriviaError, parseRetryAfter, triviaRateLimitError };
