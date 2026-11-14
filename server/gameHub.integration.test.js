const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const net = require('node:net');
const WebSocket = require('ws');
const { createGameHubServer } = require('./gameHub');
const trivia = require('./trivia');
const { validateServerMessage } = require('../shared/serverMessages.mjs');

const playlistId = 'a'.repeat(22);
const tracks = Array.from({ length: 4 }, (_, i) => ({ id: `track-${i}`, name: `Song ${i}`, type: 'track', artists: [{ name: 'Artist' }] }));
const playback = (index = 0) => ({ device: { is_active: true, is_restricted: false }, is_playing: true, context: { uri: `spotify:playlist:${playlistId}` }, item: tracks[index] });
function mockSpotify(overrides = {}) {
    let index = 0;
    return {
        refreshAccessToken: async () => 'test', isSpotifyReady: () => true,
        getSpotifyUnavailableReason: () => '', getUserPlaylists: async () => [{ name: 'Mix', playlistID: playlistId }],
        loadPlaylist: async () => tracks, getPlaybackState: async () => playback(index),
        playPlaylist: async () => { index = 0; }, nextTrack: async () => { index++; },
        ...overrides,
    };
}
async function room(t, options = {}) {
    const hub = createGameHubServer({
        config: { port: 0, host: '127.0.0.1', spotifyConfigured: false },
        spotify: mockSpotify(),
        triviaApi: { ...trivia, getTriviaSetupPayload: async () => trivia.buildTriviaSetupPayload(),
            loadTriviaQuestions: async () => [1, 2].map((i) => ({ question: `Question ${i}`, correctAnswer: 'Yes', incorrectAnswers: ['No'], type: 'boolean' })) },
        timings: { reconnectGraceMs: 250, gameOverDisplayMs: 20, answerTimeoutMs: 1500, playbackTimeoutMs: 50 },
        ...options,
    });
    t.after(() => hub.close());
    await hub.start();
    const port = hub.server.address().port;
    return { hub, port, connect: (name, token) => peer(port, name, token) };
}
async function peer(port, name, token) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages = [];
    const waiters = new Set();
    socket.on('message', (raw) => {
        const message = JSON.parse(raw.toString());
        assert.ok(validateServerMessage(message), 'Every server frame must satisfy the shared JSON contract.');
        messages.push(message);
        for (const check of waiters) check();
    });
    const wait = (predicate) => new Promise((resolve, reject) => {
        const check = () => {
            const index = messages.findIndex(predicate);
            if (index < 0) return;
            clearTimeout(timer); waiters.delete(check); resolve(messages.splice(index, 1)[0]);
        };
        const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`Timed out waiting for message: ${predicate}\nReceived: ${JSON.stringify(messages)}`)); }, 4000);
        waiters.add(check); check();
    });
    await once(socket, 'open');
    const send = (message) => socket.send(JSON.stringify(message));
    if (name === undefined) return { socket, send, wait };
    send({ type: 'set_username', username: name, resumeToken: token || '' });
    const session = await wait((message) => message.type === 'session');
    return { socket, send, wait, session };
}
async function startSpotify(host, maxRounds = 2) {
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'spotify' });
    await host.wait((message) => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds, playlistId, guessSeconds: 10 } });
    return host.wait((message) => message.type === 'spotify_question');
}
const answer = (peer, round, option = round.options[0]) => peer.send({ type: 'answer', roundId: round.roundId, optionId: option.id });
const ready = (peer, round) => peer.send({ type: 'ready', roundId: round.roundId });

test('malformed frames consume the rate limit before parsing', async (t) => {
    const { connect } = await room(t, { config: { port: 0, host: '127.0.0.1', spotifyConfigured: false,
        limits: { messageBurst: 3, messagesPerSecond: 1 } } });
    const guest = await connect();
    const closed = once(guest.socket, 'close');
    for (let index = 0; index < 4; index++) guest.socket.send('{');
    const [code, reason] = await closed;
    assert.equal(code, 1008);
    assert.match(reason.toString(), /rate limit/);
});

test('player capacity rejects new names while permitting an authenticated reconnect', async (t) => {
    const { connect } = await room(t, { config: { port: 0, host: '127.0.0.1', spotifyConfigured: false,
        limits: { maxPlayers: 1, maxConnections: 3 } } });
    const original = await connect('Host');
    const guest = await connect();
    guest.send({ type: 'set_username', username: 'Guest', resumeToken: '' });
    const error = await guest.wait((message) => message.type === 'username_error');
    assert.match(error.message, /room is full/i);
    const resumed = await connect('Host', original.session.resumeToken);
    assert.equal(resumed.session.username, 'Host');
    await resumed.wait((message) => message.type === 'game_list');
});

test('the connection cap rejects extra upgrades before adding a room client', async (t) => {
    const { connect, port } = await room(t, { config: { port: 0, host: '127.0.0.1', spotifyConfigured: false,
        limits: { maxPlayers: 1, maxConnections: 1 } } });
    await connect('Host');
    const extra = new WebSocket(`ws://127.0.0.1:${port}`);
    await assert.rejects(once(extra, 'open'), /503/);
    const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
    assert.equal(health.room.clientCount, 1);
});

test('a failed Trivia start preserves the actionable error and allows retry in the same form', async (t) => {
    const { TriviaError } = require('./triviaErrors');
    let attempts = 0;
    const { connect } = await room(t, { triviaApi: {
        ...trivia, getTriviaSetupPayload: async () => trivia.buildTriviaSetupPayload(),
        loadTriviaQuestions: async () => {
            if (++attempts === 1) throw new TriviaError('rate_limited', 'Trivia is temporarily rate limited. Wait 5 seconds, then try again.', 5000);
            return [{ question: 'Retry worked?', correctAnswer: 'Yes', incorrectAnswers: ['No'], type: 'boolean' }];
        },
    } });
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'trivia' });
    const setup = await host.wait((message) => message.type === 'trivia_setup');
    const start = { type: 'start_game', settings: { maxRounds: 1, type: 'boolean' } };
    host.send(start);
    const rejection = await host.wait((message) => message.type === 'trivia_setup' && message.error);
    assert.match(rejection.error, /rate limited/);
    assert.equal(rejection.setupId, setup.setupId);
    host.send(start);
    await host.wait((message) => message.type === 'trivia_question');
    assert.equal(attempts, 2);
});

test('the song game runs through an injected music provider without Spotify playback calls', async (t) => {
    const calls = [];
    let index = 0;
    const musicProvider = {
        isReady: () => true, getUnavailableReason: () => '',
        getPlaylists: async () => [{ name: 'Licensed test audio', playlistID: playlistId }],
        startPlaylist: async (_id, { signal }) => { signal.throwIfAborted(); calls.push('start'); return { tracks, track: tracks[index = 0] }; },
        advance: async ({ signal }) => { signal.throwIfAborted(); calls.push('advance'); return tracks[++index]; },
    };
    const unexpected = async () => { throw new Error('Unexpected Spotify access'); };
    const { connect } = await room(t, { musicProvider, spotify: mockSpotify({
        getUserPlaylists: unexpected, loadPlaylist: unexpected, getPlaybackState: unexpected,
        playPlaylist: unexpected, nextTrack: unexpected, refreshAccessToken: unexpected,
    }) });
    const host = await connect('Host');
    const first = await startSpotify(host);
    answer(host, first);
    await host.wait((message) => message.type === 'scoreboard');
    ready(host, first);
    const second = await host.wait((message) => message.type === 'spotify_question');
    assert.equal(second.round, 2);
    assert.deepEqual(calls, ['start', 'advance']);
});

test('an authenticated handoff cancels pending startup and the resumed leader can retry immediately', async (t) => {
    let finishOldLoad;
    let oldSignal;
    let started;
    let loads = 0;
    let plays = 0;
    const loading = new Promise((resolve) => { started = resolve; });
    const { connect } = await room(t, { spotify: mockSpotify({
        loadPlaylist: (_id, { signal }) => {
            if (++loads > 1) return Promise.resolve(tracks);
            oldSignal = signal;
            started();
            return new Promise((resolve) => { finishOldLoad = resolve; });
        },
        playPlaylist: async () => { plays++; },
    }) });
    const original = await connect('Host');
    await original.wait((message) => message.type === 'game_list');
    original.send({ type: 'select_game', gameId: 'spotify' });
    await original.wait((message) => message.type === 'playlist_list');
    const setup = { type: 'start_game', settings: { maxRounds: 1, playlistId, guessSeconds: 10 } };
    original.send(setup);
    await loading;
    const resumed = await connect('Host', original.session.resumeToken);
    await resumed.wait((message) => message.type === 'playlist_list');
    assert.equal(oldSignal.aborted, true);
    resumed.send(setup);
    const round = await resumed.wait((message) => message.type === 'spotify_question');
    assert.equal(round.round, 1);
    finishOldLoad(tracks);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(plays, 1);
});

test('Trivia categories keep the form session ID across refreshes and rejected starts', async (t) => {
    let finishCategories;
    let requests = 0;
    const { connect } = await room(t, { triviaApi: {
        ...trivia,
        getTriviaSetupPayload: async () => {
            if (++requests > 1) return trivia.buildTriviaSetupPayload([], { setupId: 999 });
            return new Promise((resolve) => { finishCategories = resolve; });
        },
    } });
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'trivia' });
    const baseline = await host.wait((message) => message.type === 'trivia_setup');
    finishCategories(trivia.buildTriviaSetupPayload([{ id: 9, name: 'General' }], { setupId: 999 }));
    const catalog = await host.wait((message) => message.type === 'trivia_setup' && message.categories.length > 0);
    assert.equal(catalog.setupId, baseline.setupId);
    host.send({ type: 'start_game', settings: { maxRounds: 0 } });
    const rejection = await host.wait((message) => message.type === 'trivia_setup' && message.error);
    assert.equal(rejection.setupId, baseline.setupId);
});

test('two players complete Spotify rounds without receiving a correct-answer marker; stale answers and duplicate ready messages are rejected', async (t) => {
    const { connect } = await room(t);
    const a = await connect('Host');
    const b = await connect('Guest');
    const first = await startSpotify(a);
    const guestRound = await b.wait((message) => message.type === 'spotify_question');
    assert.deepEqual(first, guestRound);
    assert.equal(first.options.length, 4);
    assert.equal(new Set(first.options.map((option) => option.id)).size, 4);
    assert.doesNotMatch(JSON.stringify(first), /current track|random track|correct|track-0/);
    a.send({ type: 'answer', roundId: first.roundId, optionId: 'forged-option' });
    await a.wait((message) => message.type === 'protocol_error');
    answer(a, first, first.options.find((option) => option.name === 'Song 0'));
    answer(b, first, first.options.find((option) => option.name === 'Song 1'));
    const scores = await a.wait((message) => message.type === 'scoreboard');
    assert.equal(scores.scores[0].roundOutcome.correct, true);
    assert.equal(scores.scores[1].roundOutcome.correct, false);
    ready(a, first); ready(a, first);
    await a.wait((message) => message.type === 'protocol_error');
    ready(b, first);
    const second = await a.wait((message) => message.type === 'spotify_question');
    assert.notEqual(second.roundId, first.roundId);
    assert.equal(second.round, 2);
    await b.wait((message) => message.type === 'spotify_question');
    answer(a, first);
    await a.wait((message) => message.type === 'protocol_error');
    ready(b, first);
    await b.wait((message) => message.type === 'protocol_error');
    answer(a, second); answer(b, second);
    const final = await a.wait((message) => message.type === 'scoreboard' && message.round === 2);
    assert.equal(final.roundResult.answer, 'Song 1');
    ready(a, second); ready(b, second);
    await a.wait((message) => message.type === 'state' && message.state === 8);
    a.send({ type: 'new_game' });
    await a.wait((message) => message.type === 'game_list');
});

test('leader disconnect promotes another player and authenticated reconnect restores the same private round', async (t) => {
    const { connect } = await room(t);
    const a = await connect('Host');
    const b = await connect('Guest');
    const first = await startSpotify(a);
    await b.wait((message) => message.type === 'spotify_question');
    const closed = once(a.socket, 'close'); a.socket.close(); await closed;
    await b.wait((message) => message.type === 'player_list' && message.players.some((player) => player.username === 'Guest' && player.isLeader));
    const resumed = await connect('Host', a.session.resumeToken);
    const round = await resumed.wait((message) => message.type === 'spotify_question');
    assert.equal(round.roundId, first.roundId);
    assert.deepEqual(round.options, first.options);
    assert.doesNotMatch(JSON.stringify(round), /current track|correctOptionId/);
    answer(resumed, round); answer(b, round);
    await resumed.wait((message) => message.type === 'scoreboard');
});

test('deadline expiry scores unanswered players and late answers cannot change the result', async (t) => {
    const { connect } = await room(t, { timings: { answerTimeoutMs: 60, reconnectGraceMs: 100 } });
    const a = await connect('Host');
    const b = await connect('Guest');
    const round = await startSpotify(a);
    const scores = await a.wait((message) => message.type === 'scoreboard');
    assert.equal(scores.scores[0].score, 0);
    assert.equal(scores.scores[1].score, 0);
    answer(a, round);
    await a.wait((message) => message.type === 'protocol_error');
});

test('missing devices and Spotify API failures return setup errors without starting rounds', async (t) => {
    let playCommands = 0;
    const { connect } = await room(t, { spotify: mockSpotify({ getPlaybackState: async () => null, playPlaylist: async () => { playCommands++; } }) });
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'spotify' });
    await host.wait((message) => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds: 2, playlistId, guessSeconds: 10 } });
    const error = await host.wait((message) => message.type === 'playlist_list' && message.error);
    assert.match(error.error, /start playback/);
    assert.equal(playCommands, 0);
    const failed = await room(t, { spotify: mockSpotify({ loadPlaylist: async () => { throw new Error('Spotify API quota exceeded.'); } }) });
    const other = await failed.connect('Host');
    await other.wait((message) => message.type === 'game_list');
    other.send({ type: 'select_game', gameId: 'spotify' });
    await other.wait((message) => message.type === 'playlist_list');
    other.send({ type: 'start_game', settings: { maxRounds: 2, playlistId, guessSeconds: 10 } });
    assert.match((await other.wait((message) => message.type === 'playlist_list' && message.error)).error, /quota/);
});

test('malformed settings, legacy messages and oversized WebSocket frames are rejected', async (t) => {
    const { connect } = await room(t);
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.socket.send('ready');
    await host.wait((message) => message.type === 'protocol_error');
    host.send({ type: 'start_game', settings: { maxRounds: 'ten' } });
    await host.wait((message) => message.type === 'protocol_error');
    const closed = once(host.socket, 'close');
    host.socket.send('x'.repeat(9000));
    assert.equal((await closed)[0], 1009);
});

test('Trivia uses opaque IDs and completes a multiplayer round', async (t) => {
    const { connect } = await room(t);
    const a = await connect('Host');
    const b = await connect('Guest');
    await a.wait((message) => message.type === 'game_list');
    a.send({ type: 'select_game', gameId: 'trivia' });
    await a.wait((message) => message.type === 'trivia_setup');
    a.send({ type: 'start_game', settings: { maxRounds: 1, guessSeconds: 10, type: 'boolean' } });
    const round = await a.wait((message) => message.type === 'trivia_question');
    assert.doesNotMatch(JSON.stringify(round), /correctAnswer|correctOptionId/);
    answer(a, round, round.options.find((option) => option.text === 'Yes'));
    answer(b, round, round.options.find((option) => option.text === 'No'));
    const scores = await a.wait((message) => message.type === 'scoreboard');
    assert.equal(scores.scores[0].roundOutcome.correct, true);
    assert.equal(scores.scores[1].roundOutcome.correct, false);
});

for (const [hostName, guestName] of [['Host', 'Guest'], ['constructor', '__proto__']]) {
test(`Colours completes a round with ${hostName} and ${guestName}`, async (t) => {
    const { connect } = await room(t);
    const a = await connect(hostName);
    const b = await connect(guestName);
    await a.wait((message) => message.type === 'game_list');
    a.send({ type: 'select_game', gameId: 'colours' });
    await a.wait((message) => message.type === 'colours_setup');
    a.send({ type: 'start_game', settings: { startingCash: '10.00', betSeconds: 10 } });
    const ra = await a.wait((message) => message.type === 'colours_round');
    const rb = await b.wait((message) => message.type === 'colours_round');
    const bettor = ra.canBet ? a : b;
    const banker = ra.canBet ? b : a;
    const round = ra.canBet ? ra : rb;
    bettor.send({ type: 'colours_bet', roundId: round.roundId, bets: { red: '0.50' } });
    const choice = await banker.wait((message) => message.type === 'colours_round' && message.canChooseColour);
    assert.notEqual(choice.roundId, round.roundId);
    banker.send({ type: 'colours_choice', roundId: round.roundId, colour: 'red' });
    await banker.wait((message) => message.type === 'protocol_error');
    banker.send({ type: 'colours_choice', roundId: choice.roundId, colour: 'red' });
    const scoreboard = await banker.wait((message) => message.type === 'scoreboard');
    assert.equal(scoreboard.winningColour, 'red');
    assert.equal(Object.hasOwn(scoreboard.scores, hostName.toLowerCase()), true);
    assert.equal(Object.hasOwn(scoreboard.scores, guestName.toLowerCase()), true);
    const totalCash = Object.values(scoreboard.scores).reduce((sum, player) => sum + player.balanceCents, 0);
    assert.equal(totalCash, 2000);
});
}

test('shutdown closes sockets, cancels pending timers, and releases the listening port', async (t) => {
    const { hub, port, connect } = await room(t);
    const a = await connect('Host');
    await startSpotify(a);
    const closed = once(a.socket, 'close');
    await Promise.all([hub.close(), hub.close()]);
    await closed;
    assert.equal(hub.server.listening, false);
    const replacement = net.createServer();
    await new Promise((resolve, reject) => replacement.once('error', reject).listen(port, '127.0.0.1', resolve));
    await new Promise((resolve) => replacement.close(resolve));
});

test('duplicate setup commands arriving while Spotify is loading cannot start overlapping rounds', async (t) => {
    let finishLoading;
    let playCommands = 0;
    let startedLoading;
    const loading = new Promise((resolve) => { startedLoading = resolve; });
    const { connect } = await room(t, { spotify: mockSpotify({
        loadPlaylist: () => { startedLoading(); return new Promise((resolve) => { finishLoading = resolve; }); },
        playPlaylist: async () => { playCommands++; },
    }) });
    const host = await connect('Host');
    const guest = await connect('Guest');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'spotify' });
    await host.wait((message) => message.type === 'playlist_list');
    const setup = { type: 'start_game', settings: { maxRounds: 2, playlistId, guessSeconds: 10 } };
    host.send(setup);
    await loading;
    host.send(setup);
    guest.send({ type: 'select_game', gameId: 'trivia' });
    finishLoading(tracks);
    const round = await host.wait((message) => message.type === 'spotify_question');
    assert.equal((await guest.wait((message) => message.type === 'spotify_question')).roundId, round.roundId);
    await host.wait((message) => message.type === 'protocol_error');
    await guest.wait((message) => message.type === 'protocol_error');
    assert.equal(playCommands, 1);
});

test('Spotify replay failures restore setup with an actionable error', async (t) => {
    const { connect } = await room(t, { spotify: mockSpotify({ nextTrack: async () => { throw new Error('Spotify API quota exceeded.'); } }) });
    const host = await connect('Host');
    const round = await startSpotify(host, 1);
    answer(host, round);
    await host.wait((message) => message.type === 'scoreboard');
    ready(host, round);
    await host.wait((message) => message.type === 'state' && message.state === 8);
    host.send({ type: 'play_again' });
    assert.match((await host.wait((message) => message.type === 'playlist_list' && message.error)).error, /quota/);
});

test('shutdown aborts playback confirmation while a round is starting', async (t) => {
    let reads = 0;
    let confirmationStarted;
    const confirming = new Promise((resolve) => { confirmationStarted = resolve; });
    const { hub, connect } = await room(t, { spotify: mockSpotify({ getPlaybackState: async () => {
        reads++;
        if (reads > 1) confirmationStarted();
        return { ...playback(), is_playing: false };
    } }) });
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'spotify' });
    await host.wait((message) => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds: 1, playlistId, guessSeconds: 10 } });
    await confirming;
    await hub.close();
    assert.equal(hub.server.listening, false);
});

test('a stalled Spotify refresh cannot block Trivia answers or deadlines', async (t) => {
    let finishRefresh;
    const { connect } = await room(t, {
        config: { port: 0, host: '127.0.0.1', spotifyConfigured: true },
        timings: { answerTimeoutMs: 200, reconnectGraceMs: 100 },
        spotify: mockSpotify({ refreshAccessToken: () => new Promise((resolve) => { finishRefresh = resolve; }) }),
    });
    const host = await connect('Host');
    await connect('Guest');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'trivia' });
    await host.wait((message) => message.type === 'trivia_setup');
    host.send({ type: 'start_game', settings: { maxRounds: 1, guessSeconds: 10, type: 'boolean' } });
    const round = await host.wait((message) => message.type === 'trivia_question');
    answer(host, round, round.options.find((option) => option.text === 'Yes'));
    const scores = await host.wait((message) => message.type === 'scoreboard');
    assert.equal(scores.scores[0].roundOutcome.correct, true);
    assert.equal(scores.scores[1].roundOutcome.answered, false);
    finishRefresh('test');
});

test('players can join during a slow setup and abandoned requests cannot start playback', async (t) => {
    let finishOldLoad;
    let started;
    let loadCalls = 0;
    let playCalls = 0;
    const loading = new Promise((resolve) => { started = resolve; });
    const { connect } = await room(t, { spotify: mockSpotify({
        loadPlaylist: () => {
            if (++loadCalls > 1) return Promise.resolve(tracks);
            started();
            return new Promise((resolve) => { finishOldLoad = resolve; });
        }, playPlaylist: async () => { playCalls++; },
    }) });
    const host = await connect('Host');
    await host.wait((message) => message.type === 'game_list');
    host.send({ type: 'select_game', gameId: 'spotify' });
    await host.wait((message) => message.type === 'playlist_list');
    const setup = { type: 'start_game', settings: { maxRounds: 1, playlistId, guessSeconds: 10 } };
    host.send(setup);
    await loading;
    const guest = await connect('Guest');
    const closed = once(host.socket, 'close'); host.socket.close(); await closed;
    await guest.wait((message) => message.type === 'playlist_list');
    guest.send(setup);
    await guest.wait((message) => message.type === 'spotify_question');
    finishOldLoad(tracks);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(playCalls, 1);
});
