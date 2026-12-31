// One registry of game IDs, display names and table limits for the server and browser.
// To add a game, start here. The message schemas and types follow from these lists.
export const PARTY_GAME_IDS = Object.freeze(/** @type {const} */ (
    ['liars_dice', 'crash', 'rps_royale', 'in_between', 'memory_royale', 'colour_rush']));
export const GAME_IDS = Object.freeze(/** @type {const} */ (
    ['spotify', 'trivia', 'colours', 'mines', 'blackjack', 'baccarat', 'mini_golf', 'chomp', ...PARTY_GAME_IDS]));

/** @typedef {(typeof PARTY_GAME_IDS)[number]} PartyGameId */
/** @typedef {(typeof GAME_IDS)[number]} GameId */

/** @type {Readonly<Record<GameId, string>>} */
export const GAME_NAMES = Object.freeze({
    spotify: 'Spotify Guess the Song',
    trivia: 'Trivia Challenge',
    colours: 'Colours',
    mines: 'Mines',
    blackjack: 'Blackjack',
    baccarat: 'Baccarat',
    mini_golf: 'Mini Golf',
    chomp: 'Chomp',
    liars_dice: "Liar's Dice",
    crash: 'Crash',
    rps_royale: 'Rock Paper Scissors Royale',
    in_between: 'In Between',
    memory_royale: 'Memory Royale',
    colour_rush: 'Colour Rush',
});

/** @param {unknown} value @returns {value is PartyGameId} */
export const isPartyGameId = value => PARTY_GAME_IDS.some(id => id === value);
/** @param {unknown} value @returns {value is GameId} */
export const isGameId = value => GAME_IDS.some(id => id === value);

// Head-to-head card and party games seat this many players.
export const MIN_TABLE_PLAYERS = 2;
export const MAX_TABLE_PLAYERS = 8;

export const MAX_DECKS = 8;
export const DEFAULT_DECKS = 6;
export const MAX_SHUFFLE_EVERY = 100;
export const DEFAULT_SHUFFLE_EVERY = 5;
