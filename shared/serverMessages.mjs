import { GAME_STATES, COLOUR_NAMES, object, token, number, integer, gameId, username, colour, matches } from './protocol.mjs';

/** @typedef {(value: unknown) => boolean} Validator */
/** @param {unknown} value @returns {value is string} */
const text = (value) => typeof value === 'string';
/** @param {unknown} value @returns {value is boolean} */
const boolean = (value) => typeof value === 'boolean';
/** @param {unknown} value @returns {value is import('./types.js').GameState} */
const state = (value) => Object.values(GAME_STATES).some((known) => known === value);
/** @param {unknown} value @returns {value is number} */
const count = (value) => integer(value) && value >= 0;
/** @param {unknown} value @returns {value is string | number} */
const setupId = (value) => token(value) || count(value);

/**
 * @template {Record<string, Validator>} R
 * @template {Record<string, Validator>} O
 * @param {R} required @param {O} optional
 * @returns {(value: unknown) => value is import('./types.js').SchemaValue<R, O>}
 */
const shape = (required, optional) => /** @type {(value: unknown) => value is import('./types.js').SchemaValue<R, O>} */
    ((value) => matches(value, required, optional));
/** @template T @param {(value: unknown) => value is T} validate @param {number} [minimum] @returns {(value: unknown) => value is T[]} */
const list = (validate, minimum = 0) => /** @type {(value: unknown) => value is T[]} */
    ((value) => Array.isArray(value) && value.length >= minimum && value.every(validate));
/** @template T @param {(value: unknown) => value is T} validate @returns {(value: unknown) => value is T | null} */
const nullable = (validate) => (value) => value === null || validate(value);
/** @template T @param {(value: unknown) => value is T} validate @returns {(value: unknown) => value is Record<string, T>} */
const dictionary = (validate) => /** @type {(value: unknown) => value is Record<string, T>} */
    ((value) => object(value) && Object.values(value).every(validate));

const namedOption = shape({ id: text, name: text }, {});
const category = shape({ id: count, name: text }, {});
const game = shape({ id: gameId, name: text }, {
    type: (value) => value === 'game', description: text, tag: text, badge: text,
    meta: dictionary(text), highlights: list(text), available: boolean, unavailableReason: text,
});
const playlist = shape({ name: text, playlistID: token }, {});
const spotifyOption = shape({ id: token, name: text, artists: text }, {});
const triviaOption = shape({ id: token, text }, {});
/** @template {{id: string}} T @param {(value: unknown) => value is T[]} validate @returns {(value: unknown) => value is T[]} */
const uniqueOptions = (validate) => /** @type {(value: unknown) => value is T[]} */
    ((value) => validate(value) && new Set(value.map((entry) => entry.id)).size === value.length);
/** @param {unknown} value @returns {value is 'spotify'} */
const spotify = (value) => value === 'spotify';
/** @param {unknown} value @returns {value is 'colours'} */
const coloursGame = (value) => value === 'colours';
/** @param {unknown} value @returns {value is 'multiple' | 'boolean'} */
const questionType = (value) => value === 'multiple' || value === 'boolean';
/** @param {unknown} value @returns {value is 'betting' | 'banker_choice'} */
const phase = (value) => value === 'betting' || value === 'banker_choice';
/** @param {unknown} value @returns {value is 'banker' | 'eliminated' | 'spectator' | 'submitted' | 'waiting_for_banker' | 'waiting_for_turn' | 'bettor' | 'banker_choosing'} */
const role = (value) => typeof value === 'string' && ['banker', 'eliminated', 'spectator', 'submitted',
    'waiting_for_banker', 'waiting_for_turn', 'bettor', 'banker_choosing'].includes(value);
/** @param {unknown} value @returns {value is import('./types.js').Colour[]} */
const colours = (value) => Array.isArray(value) && value.length === COLOUR_NAMES.length
    && new Set(value).size === COLOUR_NAMES.length && value.every(colour);
const colourPlayer = shape({ username, balanceCents: count }, {
    deltaCents: integer, eliminated: boolean, isBanker: boolean, submitted: boolean,
});
const outcome = shape({ answered: boolean, correct: boolean }, { answerTimeMs: number });
const score = shape({ username, score: number }, {
    streak: count, delta: number, roundOutcome: outcome, balanceCents: count,
    deltaCents: integer, eliminated: boolean, isBanker: boolean,
});
const roundResult = shape({ answer: text }, { detail: text });
const player = shape({ id: count, username: text, isLeader: boolean, isConnected: boolean, state, status: text }, {});
const roundTiming = { roundId: token, round: count, total: count,
    roundStartedAt: number, answerDeadlineAt: number, serverSentAt: number, maxScore: number };
const setupBounds = { maxRoundsDefault: count, maxRoundsMin: count, maxRoundsMax: count,
    guessSecondsDefault: count, guessSecondsMin: count, guessSecondsMax: count };

// Every field that crosses the wire is declared here, including nested option
// fields. Correct-answer markers and other private game data are not allowed.
export const serverEventDefinitions = Object.freeze({
    state: { required: { state }, optional: {} },
    session: { required: { username, resumeToken: token }, optional: {} },
    username_error: { required: { message: text }, optional: {} },
    protocol_error: { required: { message: text }, optional: {} },
    game_list: { required: { games: list(game) }, optional: { state } },
    playlist_list: { required: { playlists: list(playlist) }, optional: { state, error: text, ...setupBounds } },
    trivia_setup: { required: { categories: list(category), setupId }, optional: {
        state, error: text, ...setupBounds, difficulties: list(namedOption), types: list(namedOption),
        defaultCategory: text, defaultDifficulty: text, defaultType: questionType,
    } },
    colours_setup: { required: {
        startingCashDefault: text, startingCashMin: text, startingCashMax: text,
        betSecondsDefault: count, betSecondsMin: count, betSecondsMax: count,
    }, optional: { state, error: text } },
    spotify_question: { required: {
        ...roundTiming, gameId: spotify, options: uniqueOptions(list(spotifyOption, 4)),
    }, optional: { state, error: text } },
    trivia_question: { required: {
        ...roundTiming, question: text, questionType, options: uniqueOptions(list(triviaOption, 2)),
    }, optional: { state, error: text, category: text, difficulty: text } },
    colours_round: { required: {
        gameId: coloursGame, roundId: token, round: count,
        banker: nullable(colourPlayer), bettor: nullable(colourPlayer), colours,
        players: list(colourPlayer), role, canBet: boolean, canChooseColour: boolean, phase,
        balanceCents: nullable(count), perColourMaxCents: count, totalMaxCents: count,
        roundStartedAt: number, betDeadlineAt: number, serverSentAt: number,
        submittedCount: count, eligibleCount: count,
    }, optional: { state, error: text } },
    scoreboard: { required: { scores: dictionary(score), gameId, roundId: token, round: count, total: nullable(count) },
        optional: { state, roundResult: nullable(roundResult), banker: text, bettor: text,
            nextBanker: nullable(text), nextBettor: nullable(text), bankerRotates: boolean,
            winningColour: nullable(colour), skipped: boolean } },
    player_list: { required: { players: list(player) }, optional: {} },
});

/** @param {unknown} value @returns {import('./types.js').ServerMessage | null} */
export function validateServerMessage(value) {
    if (!object(value) || typeof value.type !== 'string' || !Object.hasOwn(serverEventDefinitions, value.type)) return null;
    const type = /** @type {keyof typeof serverEventDefinitions} */ (value.type);
    const schema = serverEventDefinitions[type];
    return matches(value, { type: (candidate) => candidate === type, ...schema.required }, schema.optional)
        ? /** @type {import('./types.js').ServerMessage} */ (value) : null;
}

/** @param {unknown} value */
export function encodeServerMessage(value) {
    // Validate the serialized form: optional undefined properties do not cross
    // JSON, while non-finite numbers become null and must fail validation.
    const encoded = JSON.stringify(value);
    if (!encoded || !validateServerMessage(JSON.parse(encoded))) {
        throw new TypeError('Invalid server event: ' + (object(value) ? String(value.type) : 'unknown'));
    }
    return encoded;
}
