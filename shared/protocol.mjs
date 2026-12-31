import { isGameId, isPartyGameId } from './games.mjs';

// Runtime schemas shared by browser builders and server validation. Types in
// types.ts are inferred from these predicates, rather than maintained twice.
export const MAX_MESSAGE_BYTES = 8192;
export const MAX_USERNAME_LENGTH = 24;
export const MAX_ENTRY_CENTS = 99999999999;
export const GAME_STATES = Object.freeze({
    SET_USERNAME: 1, READY: 2, SETUP: 3, SELECT_ANSWER: 4, WAITING: 5,
    SCOREBOARD: 6, GAME_OVER: 7, PLAY_AGAIN: 8, SELECT_GAME: 9, LOBBY: 10, SESSION_OVER: 11,
});
export const COLOUR_NAMES = Object.freeze(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
export const ROOM_STARTING_BALANCE_CENTS = 0;
export const DEFAULT_GAP_ROUNDS = 5;
export const MAX_GAP_ROUNDS = 20;
export const MAX_DICE_EACH = 5;
export const RUSH_MISS_POINTS = 250;
export const MINES_REWARD_CENTS = 500;
export const COLOURS_GROSS_PAYOUT_MULTIPLIER = 6;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value @returns {value is string} */
const token = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
/** @param {unknown} value @returns {value is number} */
const number = (value) => typeof value === 'number' && Number.isFinite(value);
/** @param {unknown} value @returns {value is number} */
const integer = (value) => number(value) && Number.isInteger(value);
/** @param {unknown} value @returns {value is string} */
const username = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_USERNAME_LENGTH;
/** @param {unknown} value @returns {value is string} */
const resumeToken = (value) => value === '' || token(value);
/** @param {unknown} value @returns {value is string} */
const playlistId = (value) => typeof value === 'string' && /^[a-zA-Z0-9]{22}$/.test(value);
/** @param {unknown} value @returns {value is string | number} */
const category = (value) => value === 'any' || ((typeof value === 'string' || number(value))
    && String(value).trim() !== '' && integer(Number(value)) && Number(value) >= 9 && Number(value) <= 32);
/** @param {unknown} value @returns {value is 'any' | 'easy' | 'medium' | 'hard'} */
const difficulty = (value) => value === 'any' || value === 'easy' || value === 'medium' || value === 'hard';
/** @param {unknown} value @returns {value is 'multiple' | 'boolean'} */
const questionType = (value) => value === 'multiple' || value === 'boolean';
/** @param {unknown} value @returns {value is 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple'} */
const colour = (value) => typeof value === 'string' && COLOUR_NAMES.includes(value);
/** @param {unknown} value @returns {value is number | string} */
const bet = (value) => number(value) || (typeof value === 'string' && value.length <= 12 && /^(\d+(\.\d{0,2})?)?$/.test(value));
/** @param {unknown} value @returns {value is Partial<Record<import('./types.js').Colour, number | string>>} */
const bets = (value) => object(value) && Object.entries(value).every(([key, amount]) => colour(key) && bet(amount));

/** @param {unknown} value @returns {value is 'earn' | 'survival'} */
export const roomMode = value => value === 'earn' || value === 'survival';

export const RUSH_COLOURS = Object.freeze(['red', 'blue', 'green', 'yellow']);
export const RUSH_MS = 5000;
/** What a Colour Rush prompt asks for. @param {unknown} value @returns {value is 'ink' | 'word'} */
export const rushRule = value => value === 'ink' || value === 'word';
/** @param {unknown} value @returns {value is 'numbers' | 'alphanumeric' | 'flip' | 'ink' | 'word'} */
export const partyMode = value => value === 'numbers' || value === 'alphanumeric' || value === 'flip' || rushRule(value);

export const setupFields = Object.freeze({
    decks: integer, shuffleEvery: integer, buyInCents: integer, maxRounds: integer, playlistId, guessSeconds: integer, category, difficulty,
    partyMode, diceEach: integer, type: questionType, betSeconds: integer,
});
/** @typedef {(value: unknown) => boolean} Validator */
/** @param {unknown} value @param {Record<string, Validator>} required @param {Record<string, Validator>} [optional] */
function matches(value, required, optional = {}) {
    if (!object(value)) return false;
    return Object.keys(value).every((key) => Object.hasOwn(required, key) || Object.hasOwn(optional, key))
        && Object.entries(required).every(([key, validate]) => Object.hasOwn(value, key) && validate(value[key]))
        && Object.entries(optional).every(([key, validate]) => !Object.hasOwn(value, key) || validate(value[key]));
}
/** @param {unknown} value @returns {value is import('./types.js').GameSettings} */
const settings = (value) => matches(value, {}, setupFields);
/** @param {unknown} value @returns {value is 'hit' | 'stand'} */
const move = value => value === 'hit' || value === 'stand';

/** @param {unknown} value @returns {value is 'draw' | 'stand'} */
const baccaratMove = value => value === 'draw' || value === 'stand';

/** @param {unknown} value @returns {value is string} */
const partyMove = value => typeof value === 'string' &&
    (/^[A-Z0-9]{3,22}$/.test(value) || RUSH_COLOURS.includes(value) ||
    ['challenge', 'cash_out', 'rock', 'paper', 'scissors', 'pass', 'bet1', 'bet2', 'bet3'].includes(value));
/** @param {unknown} value @returns {value is number} */
const puttAngle = value => number(value) && Math.abs(value) <= Math.PI;
/** @param {unknown} value @returns {value is number} */
const puttPower = value => number(value) && value > 0 && value <= 1;
/** Up, right, down or left. */
/** @param {unknown} value @returns {value is number} */
const heading = value => integer(value) && value >= 0 && value <= 3;
/** @param {unknown} value @returns {value is number} */
const face = value => integer(value) && value >= 1 && value <= 6;
/** @param {unknown} value @returns {value is number} */
const quantity = value => integer(value) && value >= 1 && value <= 40;

/** @param {unknown} value @returns {value is boolean} */
const flag = value => typeof value === 'boolean';
/** What to do after a game: the same again, new settings, or another game. */
/** @param {unknown} value @returns {value is 'again' | 'settings' | 'games'} */
const nextChoice = value => value === 'again' || value === 'settings' || value === 'games';

export const commandDefinitions = Object.freeze({
    set_username: { required: { username }, optional: { resumeToken } },
    choose_mode: { required: { mode: roomMode }, optional: {} },
    set_entry: { required: { cents: integer }, optional: {} },
    set_ready: { required: { ready: flag }, optional: {} },
    end_session: { required: {}, optional: {} },
    vote_game: { required: {}, optional: { gameId: isGameId } },
    vote_next: { required: { choice: nextChoice }, optional: {} },
    start_game: { required: { settings }, optional: {} },
    answer: { required: { roundId: token, optionId: token }, optional: {} },
    party_move: { required: { roundId: token, move: partyMove }, optional: {} },
    dice_bid: { required: { roundId: token, quantity, face }, optional: {} },
    baccarat_move: { required: { roundId: token, move: baccaratMove }, optional: {} },
    blackjack_move: { required: { roundId: token, move }, optional: {} },
    golf_putt: { required: { roundId: token, angle: puttAngle, power: puttPower }, optional: {} },
    chomp_steer: { required: { roundId: token, heading }, optional: {} },
    mines_pass: { required: { roundId: token }, optional: {} },
    mines_pick: { required: {
        roundId: token, index: integer,
    }, optional: {} },
    ready: { required: { roundId: token }, optional: {} },
    colours_bet: { required: { roundId: token, bets }, optional: {} },
    colours_choice: { required: { roundId: token, colour }, optional: {} },
    new_game: { required: {}, optional: {} },
});

/** @param {unknown} value @returns {import('./types.js').ClientMessage | null} */
export function validateClientMessage(value) {
    if (!object(value) || typeof value.type !== 'string' || !Object.hasOwn(commandDefinitions, value.type)) return null;
    const type = /** @type {keyof typeof commandDefinitions} */ (value.type);
    const schema = commandDefinitions[type];
    return matches(value, { type: (candidate) => candidate === type, ...schema.required }, schema.optional)
        ? /** @type {import('./types.js').ClientMessage} */ (value) : null;
}

/**
 * @template {keyof typeof commandDefinitions} T
 * @param {T} type
 * @param {Omit<Extract<import('./types.js').ClientMessage, {type: T}>, 'type'>} fields
 */
export function encodeCommand(type, fields) {
    const message = { ...fields, type };
    if (!validateClientMessage(message)) throw new TypeError('Invalid ' + type + ' message.');
    const encoded = JSON.stringify(message);
    if (new TextEncoder().encode(encoded).length > MAX_MESSAGE_BYTES) throw new TypeError('Game message is too large.');
    return encoded;
}

// Reuse the same primitives and exact-field matching for server events.
export { nextChoice, object, token, number, integer, isGameId as gameId, isPartyGameId as partyGame, username, questionType, colour, matches };
