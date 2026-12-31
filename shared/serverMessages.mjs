import { GAME_STATES, nextChoice, partyGame, partyMode, rushRule, roomMode, COLOUR_NAMES, object, token, number, integer, gameId, username, questionType, colour, matches } from './protocol.mjs';
import { GAME_IDS } from './games.mjs';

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
/** @param {unknown} value @returns {value is 'spotify' | 'trivia'} */
const guessingGame = (value) => spotify(value) || value === 'trivia';
/** @param {unknown} value @returns {value is 'colours'} */
const coloursGame = (value) => value === 'colours';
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
    deltaCents: integer, potCents: count, payoutCents: count, eliminated: boolean, isBanker: boolean,
});
const cardHand = shape({ username, cards: list(text, 1), total: nullable(count), result: text, winner: boolean,
    payoutCents: count }, {});
const cardRound = { required: {
    state, roundId: token, round: count, decks: count, shuffleEvery: count, sinceShuffle: count,
    hands: list(cardHand, 2), current: nullable(username),
    deadlineAt: number, serverSentAt: number, potCents: count,
}, optional: {} };
const partyPlayer = shape({ username, score: integer, active: boolean, locked: boolean,
    result: text, dice: list(count), winner: boolean, payoutCents: count }, {});
/** @param {unknown} value @returns {value is 'aim' | 'roll' | 'result'} */
const golfPhase = (value) => value === 'aim' || value === 'roll' || value === 'result';
/** @param {unknown} value @returns {value is 'rest' | 'holed' | 'water' | 'out'} */
const puttResult = (value) => value === 'rest' || value === 'holed' || value === 'water' || value === 'out';
const golfer = shape({ username, x: number, y: number, putts: count, total: count, card: list(count),
    finished: boolean, holed: boolean, locked: boolean, winner: boolean, payoutCents: count },
{ path: list(number, 3), putt: puttResult });
/** @param {unknown} value @returns {value is 'ready' | 'play' | 'result'} */
const chompPhase = (value) => value === 'ready' || value === 'play' || value === 'result';
/** @param {unknown} value @returns {value is 'power' | 'fruit' | 'ghost' | 'steal' | 'caught'} */
const chompEventKind = (value) => typeof value === 'string' && ['power', 'fruit', 'ghost', 'steal', 'caught'].includes(value);
const chompMover = { x: number, y: number, dir: integer, want: integer, out: count };
// Everything that moves in the maze. Times are milliseconds left.
const chompView = {
    players: list(shape({ ...chompMover, score: count, power: count, safe: count, away: boolean }, {}), 2),
    ghosts: list(shape(chompMover, {})), pellets: text, fruit: boolean, frenzy: boolean,
};
const chompEvent = shape({ kind: chompEventKind, player: count, points: count, x: number, y: number }, { rival: count });
const chompTally = shape({ ghosts: count, steals: count, caught: count }, {});
const chomper = shape({ username, score: count, gained: integer, tally: chompTally, winner: boolean, payoutCents: count }, {});
const diceBid = shape({ username, quantity: count, face: count }, {});
const minesBalance = shape({ username, balanceCents: count, winningsCents: count, passUsed: boolean }, {});
const roundResult = shape({ answer: text }, { detail: text });
const colourStake = shape({ colour, amountCents: count }, {});
const colourBetResult = shape({ stakes: list(colourStake), totalCents: count, payoutCents: count }, {});
const player = shape({ id: count, username: text, isLeader: boolean, isConnected: boolean, state, status: text }, {
    balanceCents: count, entryCents: count, spectating: boolean, vote: gameId, nextVote: nextChoice,
    // Whether the room is still waiting on this player. null means it is not.
    ready: nullable(boolean), scoreboardReady: nullable(boolean),
});
const gameChanges = shape({}, /** @type {Record<import('./games.mjs').GameId, typeof integer>} */ (
    Object.fromEntries(GAME_IDS.map(id => [id, integer]))));
const standing = shape({ username, balanceCents: count, openingCents: count, committedCents: count, byGame: gameChanges }, {});
const room = shape({ mode: nullable(roomMode), running: boolean }, {
    setupName: text, starting: boolean, table: list(standing), standings: list(standing), winner: nullable(username), summary: text,
});
const roundClock = { roundId: token, round: count, total: count,
    roundStartedAt: number, answerDeadlineAt: number, serverSentAt: number };
const roundTiming = { ...roundClock, maxScore: number };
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
    party_setup: { required: { state, gameId: partyGame }, optional: { error: text } },
    party_round: { required: {
        state, gameId: partyGame, roundId: token, round: count, potCents: count, players: list(partyPlayer, 2),
        current: nullable(username), bid: nullable(diceBid), cards: list(text), message: text,
        revealing: boolean, startedAt: number, deadlineAt: number, serverSentAt: number,
    }, optional: { error: text, maxRounds: count, partyMode, sequence: token, ink: colour, word: colour, rule: rushRule,
        // Only sent once the flight is over.
        crashMs: count } },
    golf_setup: { required: { state }, optional: { error: text } },
    golf_round: { required: {
        state, roundId: token, course: count, hole: count, holes: count, pars: list(count, 1), phase: golfPhase, clock: number,
        startedAt: number, deadlineAt: number, serverSentAt: number, potCents: count, players: list(golfer, 2),
    }, optional: { error: text, seconds: number } },
    chomp_setup: { required: { state }, optional: { error: text } },
    chomp_round: { required: {
        state, roundId: token, maze: count, round: count, rounds: count, phase: chompPhase, startedAt: number,
        deadlineAt: number, serverSentAt: number, potCents: count, players: list(chomper, 2), view: shape(chompView, {}),
    }, optional: { error: text } },
    // Sent many times a second between chomp_round events. Players keep their order from the round.
    chomp_frame: { required: { state, roundId: token, ...chompView, events: list(chompEvent) }, optional: {} },
    blackjack_setup: { required: { state }, optional: { error: text } },
    blackjack_round: cardRound,
    baccarat_setup: { required: { state }, optional: { error: text } },
    baccarat_round: cardRound,
    mines_setup: { required: { state, turnSeconds: count }, optional: { error: text } },
    mines_round: { required: {
        state, roundId: token, round: count, size: count, players: list(username), out: list(username),
        current: nullable(username), safe: list(count), hit: nullable(count), winner: nullable(username),
        lastPlayer: nullable(username), automatic: boolean, passed: boolean, deadlineAt: number, serverSentAt: number,
        balances: list(minesBalance), lastLossCents: count, potCents: count,
    }, optional: { error: text } },
    colours_setup: { required: {
        betSecondsDefault: count, betSecondsMin: count, betSecondsMax: count,
    }, optional: { state, error: text, maxRoundsDefault: count, maxRoundsMin: count, maxRoundsMax: count } },
    spotify_question: { required: {
        ...roundTiming, gameId: spotify, options: uniqueOptions(list(spotifyOption, 4)),
    }, optional: { state, error: text, potCents: count } },
    trivia_question: { required: {
        ...roundTiming, question: text, questionType, options: uniqueOptions(list(triviaOption, 2)),
    }, optional: { state, error: text, category: text, difficulty: text, potCents: count } },
    round_waiting: { required: { ...roundClock, gameId: guessingGame },
        optional: { state, lockedAnswer: roundResult, potCents: count } },
    colours_round: { required: {
        gameId: coloursGame, roundId: token, round: count,
        banker: nullable(colourPlayer), bettor: nullable(colourPlayer), colours,
        players: list(colourPlayer), role, canBet: boolean, canChooseColour: boolean, phase,
        balanceCents: nullable(count),
        roundStartedAt: number, betDeadlineAt: number, serverSentAt: number,
        submittedCount: count, eligibleCount: count,
    }, optional: { state, error: text, total: count } },
    scoreboard: { required: { scores: dictionary(score), gameId, roundId: token, round: count, total: nullable(count) },
        optional: { state, roundResult: nullable(roundResult), banker: text, bettor: text,
            nextBanker: nullable(text), nextBettor: nullable(text), bankerRotates: boolean, error: text,
            winningColour: nullable(colour), skipped: boolean, betResult: nullable(colourBetResult) } },
    player_list: { required: { players: list(player) }, optional: { room } },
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
