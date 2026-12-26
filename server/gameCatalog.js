const SPOTIFY_GAME_ID = 'spotify';
const TRIVIA_GAME_ID = 'trivia';
const COLOURS_GAME_ID = 'colours';

const MINES_GAME_ID = 'mines';

const GAME_CATALOG = [
    {
        id: SPOTIFY_GAME_ID,
        name: 'Spotify Guess the Song',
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
        name: 'Trivia Challenge',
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
        name: 'Colours',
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
        name: 'Mines',
        description: 'Start here to earn money. Safe picks pay $5 each.',
        type: 'game',
        tag: 'Survival',
        badge: 'MI',
        meta: { players: '2+', rounds: 'Last player standing', time: '20s per turn', difficulty: 'Easy' },
        highlights: ['One hidden mine', 'Shared board'],
    },
];

const cloneGameCatalogEntry = (game) => ({
    ...game,
    highlights: Array.isArray(game.highlights) ? [...game.highlights] : [],
    meta: game.meta ? { ...game.meta } : {},
});

const buildGameCatalog = ({
    spotifyAvailable = true,
    spotifyUnavailableReason = '',
} = {}) =>
    GAME_CATALOG.map((game) =>
        game.id === SPOTIFY_GAME_ID && !spotifyAvailable
            ? {
                ...cloneGameCatalogEntry(game),
                available: false,
                unavailableReason:
                    spotifyUnavailableReason || 'Spotify is unavailable.',
            }
            : { ...cloneGameCatalogEntry(game), available: true }
    );

module.exports = {
    buildGameCatalog,
    COLOURS_GAME_ID,
    GAME_CATALOG,
    MINES_GAME_ID,
    SPOTIFY_GAME_ID,
    TRIVIA_GAME_ID,
};
