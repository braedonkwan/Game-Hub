// Eight bots play every game to the end over real sockets.
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const WebSocket = require('ws');
const { GAME_STATES } = require('./constants');
const { createGameHubServer } = require('./gameHub');
const trivia = require('./games/trivia/trivia');
const { createRoomWallet } = require('./room/roomWallet');
const { GAME_IDS, MAX_TABLE_PLAYERS } = require('../shared/games.mjs');
const { COLOUR_NAMES } = require('../shared/protocol.mjs');
const { validateServerMessage } = require('../shared/serverMessages.mjs');

const { SETUP, SELECT_ANSWER, SCOREBOARD, GAME_OVER } = GAME_STATES;
const START_CENTS = 1000;
const playlistId = 'a'.repeat(22);
const tracks = [0, 1, 2, 3].map(i => ({ id: 'track-' + i, name: 'Song ' + i, type: 'track', artists: [{ name: 'Artist' }] }));
const pick = list => list[Math.floor(Math.random() * list.length)];

function mockSpotify() {
    let index = 0;
    return {
        refreshAccessToken: async () => 'test', isSpotifyReady: () => true, getSpotifyUnavailableReason: () => '',
        getUserPlaylists: async () => [{ name: 'Mix', playlistID: playlistId }], loadPlaylist: async () => tracks,
        getPlaybackState: async () => ({ device: { is_active: true, is_restricted: false }, shuffle_state: true,
            is_playing: true, context: { uri: 'spotify:playlist:' + playlistId }, item: tracks[index] }),
        playPlaylist: async () => { index = 0; }, nextTrack: async () => { index++; },
    };
}

// Returns the bot's reply to a snapshot, or nothing when it is not its turn.
function respond(bot, m) {
    const { roundId } = m;
    // Guests ready up as soon as they see a game being set up.
    if (m.type === 'player_list') {
        const me = m.players.find(p => p.username === bot.username);
        return m.room.setupName && !me.isLeader && me.ready === false ? { type: 'set_ready', ready: true, once: m.room.setupName } : undefined;
    }
    if (m.state === SCOREBOARD) return { type: 'ready', roundId };
    if (m.sequence) bot.sequence = m.sequence;
    if (m.state !== SELECT_ANSWER) return;
    const party = move => ({ type: 'party_move', roundId, move });
    switch (m.type) {
        case 'spotify_question':
        case 'trivia_question': return { type: 'answer', roundId, optionId: pick(m.options).id };
        case 'blackjack_round':
        case 'baccarat_round': return { type: m.type.replace('round', 'move'), roundId, move: 'stand' };
        case 'mines_round': return { type: 'mines_pick', roundId,
            index: pick([...Array(m.size ** 2).keys()].filter(i => !m.safe.includes(i))) };
        case 'golf_round': return { type: 'golf_putt', roundId, angle: (bot.index - 4) / 20, power: 0.6 };
        case 'chomp_round': return { type: 'chomp_steer', roundId, heading: bot.index % 4 };
        case 'colours_round': return m.canBet ? { type: 'colours_bet', roundId, bets: { red: '0.50', blue: '0.50' } }
            : { type: 'colours_choice', roundId, colour: pick(COLOUR_NAMES) };
    }
    switch (m.gameId) {
        case 'liars_dice': return m.bid?.quantity >= Math.min(3, m.players.reduce((sum, p) => sum + p.score, 0)) ? party('challenge')
            : { type: 'dice_bid', roundId, quantity: (m.bid?.quantity ?? 0) + 1, face: 3 };
        case 'crash': return party('cash_out');
        case 'rps_royale': return party(pick(['rock', 'paper', 'scissors']));
        case 'in_between': return party(pick(['pass', 'bet1', 'bet2', 'bet3']));
        // Two players drop out each round until the last pair misses together.
        case 'memory_royale': return party(bot.index < m.round * 2 ? '0'.repeat(m.round + 2) : bot.sequence);
        case 'colour_rush': return party(bot.index % 2 ? m[m.rule] : 'red');
    }
}

async function seatTable(t, count) {
    const wallet = createRoomWallet();
    const hub = createGameHubServer({
        wallet, config: { port: 0, host: '127.0.0.1', spotifyConfigured: false }, spotify: mockSpotify(),
        triviaApi: { ...trivia, getTriviaSetupPayload: async () => trivia.buildTriviaSetupPayload(),
            loadTriviaQuestions: async () => [1, 2].map(i => ({ question: 'Question ' + i, correctAnswer: 'Yes', incorrectAnswers: ['No'], type: 'boolean' })) },
        timings: { gameOverDisplayMs: 20, playbackTimeoutMs: 50, partyRevealMs: 5, rushReadyMs: 5, memoryPreviewMs: 40,
            crashCountdownMs: 0, crashFlightMs: 400, minesRevealMs: 5,
            golfLaunchMs: 0, golfRollMs: 5, golfResultMs: 5,
            chompReadyMs: 5, chompRoundMs: 300, chompResultMs: 5 },
    });
    t.after(() => hub.close());
    await hub.start();
    const bots = [];
    for (let index = 0; index < count; index++) {
        const username = 'Player' + (index + 1);
        wallet.setBalance(username, START_CENTS);
        const socket = new WebSocket('ws://127.0.0.1:' + hub.server.address().port);
        const bot = { index, username, seen: [], waiters: new Set(), replied: new Set(),
            send: message => socket.send(JSON.stringify(message)) };
        bot.wait = (label, matches) => new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(username + ' never saw ' + label + '. Last: ' + JSON.stringify(bot.seen.slice(-3)))), 10000);
            const check = m => { if (matches(m)) { clearTimeout(timer); bot.waiters.delete(check); resolve(m); } };
            bot.waiters.add(check);
            bot.seen.forEach(check);
        });
        socket.on('message', raw => {
            const m = JSON.parse(raw);
            assert.ok(validateServerMessage(m), 'Invalid server frame: ' + raw);
            bot.seen.push(m);
            for (const check of bot.waiters) check(m);
            const reply = respond(bot, m);
            if (!reply) return;
            const { once: only, ...command } = reply;
            const key = reply.type + (only ?? reply.roundId);
            if (bot.replied.has(key)) return;
            bot.replied.add(key);
            bot.send(command);
        });
        await once(socket, 'open');
        bot.send({ type: 'set_username', username, resumeToken: '' });
        await bot.wait('a session', m => m.type === 'session');
        bots.push(bot);
    }
    const [host] = bots;
    await host.wait('a full lobby', m => m.type === 'player_list' && m.players.length === count);
    host.send({ type: 'choose_mode', mode: 'earn' });
    await Promise.all(bots.map(bot => bot.wait('the mode', m => m.room?.mode === 'earn')));
    for (const bot of bots) bot.send({ type: 'set_ready', ready: true });
    await Promise.all(bots.map(bot => bot.wait('the games', m => m.type === 'game_list')));
    return { bots, host, wallet };
}

const settings = {
    spotify: { playlistId, maxRounds: 2, guessSeconds: 30, buyInCents: 100 },
    trivia: { maxRounds: 2, guessSeconds: 30, category: 'any', difficulty: 'any', type: 'boolean', buyInCents: 100 },
    colours: { betSeconds: 30, maxRounds: 10 },
    mines: {},
    mini_golf: { maxRounds: 2, buyInCents: 100 },
    chomp: { maxRounds: 2, buyInCents: 100 },
    liars_dice: { diceEach: 2, buyInCents: 100 },
    in_between: { maxRounds: 2, buyInCents: 100 },
    colour_rush: { maxRounds: 2, buyInCents: 100 },
};

for (const gameId of GAME_IDS) {
    test(`${gameId} plays to the end with a full table of ${MAX_TABLE_PLAYERS}`, async t => {
        const { bots, host, wallet } = await seatTable(t, MAX_TABLE_PLAYERS);
        for (const bot of bots) bot.send({ type: 'vote_game', gameId });
        await host.wait('setup', m => m.state === SETUP);
        host.send({ type: 'start_game', settings: settings[gameId] ?? { buyInCents: 100 } });
        const finals = await Promise.all(bots.map(bot => bot.wait('the result', m => m.state === GAME_OVER)));
        for (const final of finals) {
            const rows = final.players ?? final.hands ?? Object.values(final.scores);
            const names = gameId === 'mines' ? [...final.players, ...final.out] : rows.map(row => row.username);
            assert.deepEqual(names.toSorted(), bots.map(bot => bot.username).toSorted());
        }
        const total = bots.reduce((sum, bot) => sum + wallet.balance(bot.username), 0);
        if (gameId === 'mines') assert.ok(finals[0].winner);
        else assert.equal(total, MAX_TABLE_PLAYERS * START_CENTS, 'Money must be conserved');
        assert.ok(bots.every(bot => !bot.seen.some(m => m.error)), 'No bot should be refused');
        if (gameId === 'colours') assert.equal(finals[0].total, 16);
    });
}

test('table games turn away a ninth player and refuse an unplayable dice count', async t => {
    const { bots, host } = await seatTable(t, MAX_TABLE_PLAYERS + 1);
    for (const bot of bots) bot.send({ type: 'vote_game', gameId: 'liars_dice' });
    await host.wait('setup', m => m.type === 'party_setup');
    host.send({ type: 'start_game', settings: { diceEach: 6 } });
    await host.wait('the dice limit', m => /1 to 5 dice/.test(m.error));
    host.send({ type: 'start_game', settings: {} });
    await host.wait('the seat limit', m => /2 to 8 players/.test(m.error));
});
