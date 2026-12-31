const { GAME_NAMES } = require('../../shared/games.mjs');

const SPOTIFY_GAME_ID = 'spotify';
const TRIVIA_GAME_ID = 'trivia';
const COLOURS_GAME_ID = 'colours';

const BACCARAT_GAME_ID = 'baccarat';
const BLACKJACK_GAME_ID = 'blackjack';
const MINES_GAME_ID = 'mines';
const MINES_SURVIVAL_DESCRIPTION = 'Dodge the mine. The last survivor takes the entire pot.';

const PARTY_GAMES = [
    { id: 'liars_dice', name: GAME_NAMES.liars_dice, tag: 'Bluff', badge: 'LD', time: '20s turns',
        description: 'Raise the bid or call a bluff. Keep your last die.' },
    { id: 'crash', name: GAME_NAMES.crash, tag: 'Timing', badge: 'X', time: '15s max',
        description: 'Cash out before the crash. Last safe exit wins.' },
    { id: 'rps_royale', name: GAME_NAMES.rps_royale, tag: 'Survival', badge: 'RPS', time: '12s turns',
        description: 'Lock in your throw and survive the knockout rounds.' },
    { id: 'in_between', name: GAME_NAMES.in_between, tag: 'Cards', badge: 'IB', time: '12s bets',
        description: 'Bet on the middle card. Highest total wins the pot.' },
    { id: 'memory_royale', name: GAME_NAMES.memory_royale, tag: 'Recall', badge: 'MR', time: '12s recall',
        description: 'Recall a longer sequence each round. Last player standing wins.' },
    { id: 'colour_rush', name: GAME_NAMES.colour_rush, tag: 'Speed', badge: 'CR', time: '5s picks',
        description: 'Ink or word? The rule can flip on every prompt. Faster picks score more.' },
];

const GAME_CATALOG = [
    {
        id: SPOTIFY_GAME_ID,
        name: GAME_NAMES.spotify,
        description: 'Name the track. Highest score takes the pot.',
        type: 'game',
        tag: 'Music',
        badge: 'SP',
        meta: {
            players: '2-8',
            rounds: 'Leader set',
            time: '10-20 min',
            difficulty: 'Easy',
        },
        highlights: ['Live Spotify playback', 'Fastest guess wins'],
    },
    {
        id: TRIVIA_GAME_ID,
        name: GAME_NAMES.trivia,
        description: 'Answer quickly. Highest score takes the pot.',
        type: 'game',
        tag: 'Trivia',
        badge: 'TR',
        meta: {
            players: '2-8',
            rounds: '1-20',
            time: '8-15 min',
            difficulty: 'Varies',
        },
        highlights: ['Multiple choice', 'Timed scoring'],
    },
    {
        id: COLOURS_GAME_ID,
        name: GAME_NAMES.colours,
        description: 'Bet against a rotating banker and outlast the table.',
        type: 'game',
        tag: 'Banking',
        badge: 'CO',
        meta: {
            players: '2+',
            rounds: 'Last player standing',
            time: 'Varies',
            difficulty: 'Easy',
        },
        highlights: ['Six-colour betting', 'Rotating banker'],
    },
    {
        id: MINES_GAME_ID,
        name: GAME_NAMES.mines,
        description: 'Start here to earn money. Safe picks pay $5 each.',
        type: 'game',
        tag: 'Survival',
        badge: 'MI',
        meta: { players: '2+', rounds: 'Last player standing', time: '20s per turn', difficulty: 'Easy' },
        highlights: ['One hidden mine', 'Shared board'],
    },
    {
        id: BLACKJACK_GAME_ID, name: GAME_NAMES.blackjack, type: 'game', tag: 'Cards', badge: '21',
        description: 'Beat the other players with the highest hand up to 21.',
        meta: { players: '2-8', rounds: 'Host deals', time: '20s per move', difficulty: 'Easy' },
        highlights: ['Custom shoe', 'Hit or stand'],
    },
    {
        id: BACCARAT_GAME_ID, name: GAME_NAMES.baccarat, type: 'game', tag: 'Cards', badge: '9',
        description: 'Play for nine. Draw once or stand to beat the table.',
        meta: { players: '2-8', rounds: 'Host deals', time: '20s per move', difficulty: 'Easy' },
        highlights: ['Private first card', 'Shared pot'],
    },
    {
        id: 'mini_golf', name: GAME_NAMES.mini_golf, type: 'game', tag: '3D', badge: 'MG',
        description: 'Everyone putts at once in 3D. Fewest strokes takes the pot.',
        meta: { players: '2-8', rounds: '1-9 holes', time: '25s per putt', difficulty: 'Medium' },
        highlights: ['Windmills, ramps and water', 'Ghost balls'],
    },
    {
        id: 'chomp', name: GAME_NAMES.chomp, type: 'game', tag: 'Chase', badge: 'CH',
        description: 'Clear the maze and dodge the ghosts. Power up to steal points.',
        meta: { players: '2-8', rounds: '1-5', time: '60s rounds', difficulty: 'Medium' },
        highlights: ['One shared maze', 'Rob your rivals'],
    },
    ...PARTY_GAMES.map(({ time, ...game }) => ({
        ...game, type: 'game', meta: { players: '2-8', time, difficulty: 'Easy' }, highlights: [],
    })),
];

const cloneGameCatalogEntry = (game) => ({
    ...game,
    highlights: Array.isArray(game.highlights) ? [...game.highlights] : [],
    meta: game.meta ? { ...game.meta } : {},
});

const buildGameCatalog = ({
    spotifyAvailable = true,
    spotifyUnavailableReason = '',
    survival = false,
} = {}) =>
    GAME_CATALOG.map((game) =>
        game.id === SPOTIFY_GAME_ID && !spotifyAvailable
            ? {
                ...cloneGameCatalogEntry(game),
                available: false,
                unavailableReason:
                    spotifyUnavailableReason || 'Spotify is unavailable.',
            }
            : {
                ...cloneGameCatalogEntry(game),
                ...(survival && game.id === MINES_GAME_ID ? { description: MINES_SURVIVAL_DESCRIPTION } : {}),
                available: true,
            }
    );

module.exports = {
    buildGameCatalog,
    COLOURS_GAME_ID,
    GAME_CATALOG,
    SPOTIFY_GAME_ID,
    TRIVIA_GAME_ID,
};
