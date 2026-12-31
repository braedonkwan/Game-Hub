const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const WebSocket = require('ws');
const { GAME_STATES } = require('./constants');
const { createGameHubServer } = require('./gameHub');
const trivia = require('./games/trivia/trivia');
const { validateServerMessage } = require('../shared/serverMessages.mjs');

const playlistId = 'a'.repeat(22);
const tracks = Array.from({ length: 4 }, (_, i) => ({ id: `track-${i}`, name: `Song ${i}`, type: 'track', artists: [{ name: 'Artist' }] }));
const playback = (index = 0) => ({ device: { is_active: true, is_restricted: false }, shuffle_state: true, is_playing: true, context: { uri: `spotify:playlist:${playlistId}` }, item: tracks[index] });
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
function fundedWallet(names, amount) {
    const wallet = require('./room/roomWallet').createRoomWallet();
    for (const name of names) wallet.setBalance(name, amount);
    return wallet;
}

async function room(t, { manualLobby = false, autoReady = true, ...options } = {}) {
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
    let started = manualLobby;
    const table = new Map();
    const everyone = message => {
        for (const client of table.values()) if (client.socket.readyState === WebSocket.OPEN) client.send(message);
    };
    return { hub, port, connect: async (name, token) => {
        const client = await peer(port, name, token);
        if (name === undefined) return client;
        table.set(name, client);
        // Most tests want the whole table to agree. Tests of the voting itself send their own votes.
        client.pick = gameId => everyone({ type: 'vote_game', gameId });
        client.next = choice => everyone({ type: 'vote_next', choice });
        if (autoReady) client.socket.on('message', raw => {
            const { room: view, players } = JSON.parse(raw);
            const me = view?.setupName && players.find(p => p.username === name);
            if (me && !me.isLeader && me.ready === false && !view.starting) client.send({ type: 'set_ready', ready: true });
        });
        if (!started) {
            started = true;
            await client.wait(m => m.state === GAME_STATES.LOBBY);
            client.send({ type: 'choose_mode', mode: 'earn' });
            client.send({ type: 'set_ready', ready: true });
        }
        return client;
    } };
}
async function peer(port, name, token, expectedReply = 'session') {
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
    // Forget earlier messages so the next wait can only match a new one.
    const clear = () => { messages.length = 0; };
    if (name === undefined) return { socket, send, wait, clear };
    send({ type: 'set_username', username: name, resumeToken: token || '' });
    const session = await wait((message) => message.type === 'session' || message.type === 'username_error');
    assert.equal(session.type, expectedReply);
    return { socket, send, wait, clear, session };
}
test('Baccarat allows one draw, keeps totals private, pays the winner and rotates seats', async t => {
    t.mock.method(crypto, 'randomInt', length => length - 1);
    const wallet = fundedWallet(['Host', 'Guest'], 1000);
    const { connect } = await room(t, { wallet });
    const host = await connect('Host');
    const list = await host.wait(m => m.type === 'game_list');
    assert.ok(list.games.some(g => g.id === 'baccarat' && g.available));
    const guest = await connect('Guest');
    host.pick('baccarat');
    await host.wait(m => m.type === 'baccarat_setup');
    host.send({ type: 'start_game', settings: { decks: 1, shuffleEvery: 2, buyInCents: 100 } });
    const table = m => m.type === 'baccarat_round';
    const first = await host.wait(table);
    assert.equal(first.current, 'Host');
    assert.equal(first.hands[0].total, 0);
    assert.equal(first.hands[1].total, null);
    assert.deepEqual(first.hands[1].cards, ['10♣']);
    const draw = turn => ({ type: 'baccarat_move', roundId: turn.roundId, move: 'draw' });
    host.send(draw(first));
    const second = await host.wait(table);
    assert.equal(second.current, 'Guest');
    assert.equal(second.hands[0].total, 9);
    assert.equal(second.hands[0].cards.length, 3);
    host.send(draw(second));
    await host.wait(m => m.type === 'protocol_error');
    guest.send(draw(second));
    const final = await host.wait(table);
    assert.equal(final.state, GAME_STATES.GAME_OVER);
    assert.deepEqual(final.hands.map(h => h.total), [9, 8]);
    assert.deepEqual(final.hands.map(h => h.payoutCents), [200, 0]);
    assert.equal(wallet.balance('Host'), 1100);
    assert.equal(wallet.balance('Guest'), 900);
    await host.wait(m => m.room?.table?.some(p => p.byGame.baccarat === 100));
    host.next('again');
    const next = await host.wait(table);
    assert.equal(next.current, 'Guest');
    assert.equal(next.sinceShuffle, 2);
    guest.send({ type: 'baccarat_move', move: 'stand', roundId: next.roundId });
    const last = await host.wait(table);
    host.send({ type: 'baccarat_move', move: 'stand', roundId: last.roundId });
    await host.wait(m => table(m) && m.state === GAME_STATES.GAME_OVER);
    host.next('settings');
    await host.wait(m => m.type === 'baccarat_setup');
});

test('head-to-head Blackjack requires an opponent and hides first cards from spectators', async t => {
    t.mock.method(crypto, 'randomInt', length => length - 1);
    const { connect } = await room(t);
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    host.pick('blackjack');
    await host.wait(m => m.type === 'blackjack_setup');
    const start = () => host.send({ type: 'start_game', settings: {} });
    start();
    await host.wait(m => m.type === 'blackjack_setup' && m.error);
    await connect('Guest');
    start();
    const snapshot = m => m.type === 'blackjack_round';
    const first = await host.wait(snapshot);
    const spectator = await connect('Observer');
    const view = await spectator.wait(snapshot);
    assert.equal(view.state, GAME_STATES.WAITING);
    assert.ok(view.hands.every(hand => hand.cards.length === 1 && hand.total === null));
    const resumed = await connect('Host', host.session.resumeToken);
    const restored = await resumed.wait(snapshot);
    assert.equal(restored.roundId, first.roundId);
    assert.deepEqual(restored.hands, first.hands);
});

test('Blackjack keeps the hole card private, settles the pot and shuffles on schedule', async t => {
    t.mock.method(crypto, 'randomInt', length => length - 1);
    const wallet = fundedWallet(['Host', 'Guest'], 1000);
    const { connect } = await room(t, { wallet });
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    const guest = await connect('Guest');
    host.pick('blackjack');
    await host.wait(m => m.type === 'blackjack_setup');
    const start = decks => host.send({ type: 'start_game', settings: { decks, shuffleEvery: 2, buyInCents: 100 } });
    start(0);
    await host.wait(m => m.type === 'blackjack_setup' && m.error);
    assert.equal(wallet.balance('Host'), 1000);
    start(1);
    const snapshot = m => m.type === 'blackjack_round';
    const first = await host.wait(snapshot);
    assert.equal(first.current, 'Host');
    assert.deepEqual(first.hands[0].cards, ['K♣', 'J♣']);
    assert.deepEqual(first.hands[1].cards, ['10♣']);
    assert.equal(first.hands[1].total, null);
    const guestView = await guest.wait(snapshot);
    assert.deepEqual(guestView.hands[0].cards, ['J♣']);
    assert.deepEqual(guestView.hands[1].cards, ['Q♣', '10♣']);
    const move = (peer, turn, move) => peer.send({ type: 'blackjack_move', move, roundId: turn.roundId });
    move(guest, first, 'hit');
    await guest.wait(m => m.type === 'protocol_error');
    move(host, first, 'hit');
    // A bust must look like any other hit until its player ends the turn.
    const bust = await host.wait(snapshot);
    assert.equal(bust.current, 'Host');
    assert.equal(bust.state, GAME_STATES.SELECT_ANSWER);
    assert.equal(bust.hands[0].result, 'Bust');
    const bustSeen = await guest.wait(snapshot);
    assert.equal(bustSeen.current, 'Host');
    assert.equal(bustSeen.hands[0].result, '');
    assert.equal(bustSeen.hands[0].total, null);
    move(host, bust, 'hit');
    move(host, bust, 'stand');
    const second = await host.wait(snapshot);
    assert.equal(second.current, 'Guest');
    assert.equal(second.hands[0].result, 'Bust');
    assert.equal(second.hands[0].cards.length, 3, 'A busted hand takes no more cards');
    assert.equal((await guest.wait(snapshot)).hands[0].result, 'Finished');
    move(guest, first, 'stand');
    await guest.wait(m => m.type === 'protocol_error');
    move(guest, second, 'stand');
    const result = await host.wait(snapshot);
    assert.equal(result.state, GAME_STATES.GAME_OVER);
    assert.deepEqual(result.hands[1].cards, guestView.hands[1].cards);
    assert.equal(result.hands[1].winner, true);
    assert.equal(result.hands[1].payoutCents, 200);
    assert.equal(wallet.balance('Guest'), 1100);
    host.next('again');
    const next = await host.wait(snapshot);
    assert.equal(next.sinceShuffle, 2);
    assert.equal(next.current, 'Guest');
    assert.deepEqual(next.hands[1].cards, ['7♣', '5♣']);
    move(guest, next, 'stand');
    move(host, await host.wait(snapshot), 'stand');
    await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
    host.next('again');
    const third = await host.wait(snapshot);
    assert.equal(third.current, 'Host');
    assert.equal(third.round, 3);
    assert.equal(third.sinceShuffle, 1);
    assert.deepEqual(third.hands[0].cards, first.hands[0].cards);
});

test('a dealt blackjack or strong Baccarat hand takes a turn like any other', () => {
    const { createCardTableController } = require('./games/cards/cardTableController');
    for (const [rules, label] of [[require('./games/cards/blackjack'), 'Blackjack'], [require('./games/cards/baccarat'), 'Natural']]) {
        const views = {};
        let expire;
        const game = {};
        const names = ['Host', 'Guest'];
        const controller = createCardTableController({
            // Every dealt hand counts as settled, whatever the shoe holds.
            rules: { ...rules, status: () => label }, game, matchPlayers: () => names,
            openPot: () => ({ total: 0, update() {}, refund() {} }), isActiveClient: () => true, broadcastPlayers() {},
            broadcast: (_, send) => names.forEach(username => send({ username })),
            clearRoundTimeout() {}, setRoundTimeout: callback => { expire = callback; },
            settleGame: () => true, checkSessionWinner() {},
            updateClientState: (client, state, payload) => { views[client.username] = { state, ...payload }; },
        });
        controller.setup({ username: 'Host' }, {});
        const { current } = views.Host;
        const other = names.find(name => name !== current);
        const row = (viewer, name) => views[viewer].hands.find(hand => hand.username === name);
        assert.equal(views[current].state, GAME_STATES.SELECT_ANSWER);
        assert.equal(row(current, current).result, label);
        assert.equal(row(other, current).result, '');
        assert.equal(row(current, other).result, '');
        controller.handleAnswer({ username: current }, { type: rules.id + '_move', roundId: game.roundId, move: 'stand' }, Date.now());
        assert.equal(views[other].current, other);
        assert.equal(row(other, current).result, 'Finished');
        expire();
        assert.equal(game.phase, GAME_STATES.GAME_OVER);
    }
});

async function startParty(t, gameId, timings = {}, settings = {}) {
    const wallet = fundedWallet(['Host', 'Guest'], 1000);
    const { connect } = await room(t, { wallet, timings: { partyRevealMs: 10, ...timings } });
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    const guest = await connect('Guest');
    host.pick(gameId);
    await host.wait(m => m.type === 'party_setup' && m.gameId === gameId);
    host.send({ type: 'start_game', settings: { buyInCents: 100, ...settings } });
    const snapshot = m => m.type === 'party_round' && m.gameId === gameId;
    const first = await host.wait(snapshot);
    const play = (peer, turn, move) => peer.send({ type: 'party_move', roundId: turn.roundId, move });
    return { host, guest, connect, wallet, snapshot, first, play };
}

test("Liar's Dice protects rolls, rejects lower bids and pays the last player", async t => {
    // Keep the two seats in joining order and roll only ones.
    t.mock.method(crypto, 'randomInt', length => length === 2 ? 1 : 0);
    const { host, guest, connect, wallet, snapshot, first, play } = await startParty(t, 'liars_dice');
    assert.deepEqual(first.players.map(p => p.dice.length), [5, 0]);
    const watcher = await connect('Observer');
    assert.deepEqual((await watcher.wait(snapshot)).players.map(p => p.dice.length), [0, 0]);
    let turn = first;
    for (let i = 0; i < 5; i++) {
        assert.equal(turn.current, 'Host');
        host.send({ type: 'dice_bid', quantity: 2, face: 6, roundId: turn.roundId });
        const bid = await host.wait(snapshot);
        assert.equal(bid.current, 'Guest');
        if (!i) {
            guest.send({ type: 'dice_bid', quantity: 1, face: 6, roundId: bid.roundId });
            await guest.wait(m => snapshot(m) && m.error);
        }
        play(guest, bid, 'challenge');
        const result = await host.wait(snapshot);
        assert.equal(result.players[0].score, 4 - i);
        assert.equal(result.players[1].dice.length, 5);
        if (i < 4) turn = await host.wait(snapshot);
        else assert.equal(result.state, GAME_STATES.GAME_OVER);
    }
    assert.equal(wallet.balance('Guest'), 1100);
});

test('Royale conceals throws through reconnect, settles once and supports replay', async t => {
    const { host, guest, connect, wallet, snapshot, first, play } = await startParty(t, 'rps_royale');
    host.send({ type: 'answer', optionId: 'wrong-game', roundId: first.roundId });
    await host.wait(m => m.type === 'protocol_error');
    play(host, first, 'rock');
    const pending = await guest.wait(m => snapshot(m) && m.players[0].locked);
    assert.equal(pending.players[0].result, '');
    const resumed = await connect('Host', host.session.resumeToken);
    const restored = await resumed.wait(snapshot);
    assert.equal(restored.players[0].result, 'rock');
    assert.equal(restored.state, GAME_STATES.WAITING);
    play(guest, first, 'scissors');
    const final = await resumed.wait(snapshot);
    assert.equal(final.state, GAME_STATES.GAME_OVER);
    assert.equal(final.players[0].payoutCents, 200);
    assert.equal(wallet.balance('Host'), 1100);
    resumed.next('again');
    const replay = await resumed.wait(snapshot);
    assert.equal(replay.players[0].locked, false);
    play(guest, first, 'rock');
    await guest.wait(m => m.type === 'protocol_error');
});

test('In Between settles a one-round pot and replays with the same limit', async t => {
    const { host, guest, snapshot, first, play } = await startParty(t, 'in_between', {}, { maxRounds: 1 });
    assert.equal(first.maxRounds, 1);
    play(host, first, 'pass');
    play(guest, first, 'pass');
    const final = await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
    assert.deepEqual(final.players.map(p => p.payoutCents), [100, 100]);
    host.next('again');
    const replay = await host.wait(m => snapshot(m) && m.roundId !== first.roundId && m.state === GAME_STATES.SELECT_ANSWER);
    assert.equal(replay.maxRounds, 1);
});

test('In Between conceals the deal and stakes, then splits a five-deal tie', async t => {
    const { host, guest, wallet, snapshot, first, play } = await startParty(t, 'in_between');
    let turn = first;
    for (let i = 1; i <= 5; i++) {
        assert.equal(turn.round, i);
        assert.equal(turn.cards.length, 2);
        play(host, turn, 'bet2');
        const locked = await guest.wait(m => snapshot(m) && m.round === i && !m.revealing && m.players[0].locked);
        assert.equal(locked.players[0].result, '');
        play(guest, turn, 'bet2');
        const reveal = await host.wait(m => snapshot(m) && m.cards.length === 3);
        assert.equal(reveal.players[0].score, reveal.players[1].score);
        if (i < 5) turn = await host.wait(m => snapshot(m) && m.round === i + 1);
        else assert.deepEqual(reveal.players.map(p => p.payoutCents), [100, 100]);
    }
    assert.equal(wallet.balance('Host'), 1000);
});

test('Crash keeps safe exits private when a spectator joins', async t => {
    const { host, connect, snapshot, first, play } = await startParty(t, 'crash',
        { crashCountdownMs: 0, crashFlightMs: 5000 });
    play(host, first, 'cash_out');
    await host.wait(m => snapshot(m) && m.players[0].locked);
    const observer = await connect('Observer');
    const flight = await observer.wait(snapshot);
    assert.equal(flight.players[0].score, 0);
    assert.equal(flight.players[0].locked, false);
    const roster = await observer.wait(m => m.type === 'player_list');
    const [hostPlayer, guestPlayer] = roster.players;
    assert.equal(hostPlayer.status, guestPlayer.status);
    assert.equal(hostPlayer.state, guestPlayer.state);
});

test('Crash hides the cutoff, pays a safe exit and refunds a missed flight', async t => {
    const { host, wallet, snapshot, first, play } = await startParty(t, 'crash',
        { crashCountdownMs: 0, crashFlightMs: 300 });
    assert.equal(first.deadlineAt, 0);
    assert.equal(first.crashMs, undefined);
    play(host, first, 'cash_out');
    const done = m => snapshot(m) && m.state === GAME_STATES.GAME_OVER;
    const final = await host.wait(done);
    assert.deepEqual(final.players.map(p => p.payoutCents), [200, 0]);
    assert.equal(final.crashMs, 300);
    host.next('again');
    const refund = await host.wait(done);
    assert.match(refund.message, /refunded/);
    assert.equal(wallet.balance('Host'), 1100);
    assert.equal(wallet.balance('Guest'), 900);
});

async function startSpotify(host, maxRounds = 2, buyInCents = 0) {
    await host.wait((message) => message.type === 'game_list');
    host.pick('spotify');
    await host.wait((message) => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds, buyInCents, playlistId, guessSeconds: 10 } });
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
    const { TriviaError } = require('./games/trivia/triviaErrors');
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
    host.pick('trivia');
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
    original.pick('spotify');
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
    host.pick('trivia');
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
    a.next('games');
    await a.wait((message) => message.type === 'game_list');
});

test('scoreboard readiness survives a handoff and a new viewer cannot block the next song', async t => {
    const { connect } = await room(t);
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host);
    await guest.wait(message => message.type === 'spotify_question');
    answer(host, first, first.options.find(option => option.name === 'Song 0'));
    answer(guest, first);
    const initial = await host.wait(message => message.type === 'scoreboard');
    ready(host, first);
    const hostReady = message => message.players?.some(player => player.username === 'Host' && player.scoreboardReady);
    const progress = await guest.wait(hostReady);
    assert.equal(progress.players.find(player => player.username === 'Guest').scoreboardReady, false);
    const resumed = await connect('Host', host.session.resumeToken);
    const restored = await resumed.wait(message => message.type === 'scoreboard');
    const hostScore = board => Object.values(board.scores).find(row => row.username === 'Host');
    assert.equal(hostScore(initial).roundOutcome.correct, true);
    assert.deepEqual(hostScore(restored), hostScore(initial));
    await resumed.wait(hostReady);
    const viewer = await connect('Viewer');
    await viewer.wait(message => message.type === 'scoreboard');
    await viewer.wait(message => message.players?.some(player => player.username === 'Viewer' && player.scoreboardReady === null));
    ready(guest, first);
    for (const peer of [resumed, guest, viewer]) {
        const next = await peer.wait(message => message.type === 'spotify_question' && message.round === 2);
        assert.notEqual(next.roundId, first.roundId);
    }
});

test('a player who missed the replay can answer again after reconnecting', async t => {
    const { connect } = await room(t, { timings: { reconnectGraceMs: 3000, gameOverDisplayMs: 10 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host, 1);
    await guest.wait(m => m.type === 'spotify_question');
    answer(guest, first);
    await guest.wait(m => m.type === 'round_waiting');
    guest.socket.close();
    await host.wait(m => m.players?.some(p => p.username === 'Guest' && !p.isConnected));
    answer(host, first);
    const scores = await host.wait(m => m.type === 'scoreboard');
    assert.equal(scores.scores[1].roundOutcome.answered, true);
    ready(host, scores);
    await host.wait(m => m.state === GAME_STATES.PLAY_AGAIN);
    host.next('again');
    const replay = await host.wait(m => m.type === 'spotify_question');
    const resumed = await connect('Guest', guest.session.resumeToken);
    const restored = await resumed.wait(m => m.roundId === replay.roundId);
    assert.equal(restored.type, 'spotify_question');
    answer(resumed, restored);
    await resumed.wait(m => m.type === 'round_waiting' && m.lockedAnswer);
});

test('the last player disconnecting on the scoreboard does not skip a song', async t => {
    let skips = 0;
    const { connect } = await room(t, {
        timings: { reconnectGraceMs: 3000 },
        spotify: mockSpotify({
            nextTrack: async () => { skips++; },
            getPlaybackState: async () => playback(skips),
        }),
    });
    const host = await connect('Host');
    const first = await startSpotify(host);
    answer(host, first);
    await host.wait(m => m.type === 'scoreboard');
    const closed = once(host.socket, 'close');
    host.socket.close();
    await closed;
    const resumed = await connect('Host', host.session.resumeToken);
    const restored = await resumed.wait(m => m.roundId);
    assert.equal(skips, 0);
    assert.equal(restored.roundId, first.roundId);
    ready(resumed, restored);
    await resumed.wait(m => m.type === 'spotify_question' && m.round === 2);
    assert.equal(skips, 1);
});

test('a pending Spotify advance is cancelled when the last player disconnects', async t => {
    let pending;
    let skips = 0;
    const { connect } = await room(t, {
        timings: { reconnectGraceMs: 3000 },
        spotify: mockSpotify({
            getPlaybackState: async ({ signal }) => {
                if (!pending) return playback(skips);
                const notify = pending;
                pending = null;
                return new Promise(resolve => notify({ signal, resolve }));
            },
            nextTrack: async () => { skips++; },
        }),
    });
    const host = await connect('Host');
    const first = await startSpotify(host);
    answer(host, first);
    await host.wait(m => m.type === 'scoreboard');
    const reading = new Promise(resolve => { pending = resolve; });
    ready(host, first);
    const check = await reading;
    const closed = once(host.socket, 'close');
    host.socket.close();
    await closed;
    const resumed = await connect('Host', host.session.resumeToken);
    const board = await resumed.wait(m => m.type === 'scoreboard');
    check.resolve(playback(0));
    assert.equal(check.signal.aborted, true);
    assert.equal(board.roundId, first.roundId);
    ready(resumed, board);
    await resumed.wait(m => m.type === 'spotify_question' && m.round === 2);
    assert.equal(skips, 1);
});

test('a player disconnected during setup does not get a score in the new game', async t => {
    const { connect } = await room(t, { timings: { reconnectGraceMs: 3000 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    await host.wait(m => m.type === 'game_list');
    host.pick('trivia');
    await host.wait(m => m.type === 'trivia_setup');
    guest.socket.close();
    await host.wait(m => m.players?.some(p => p.username === 'Guest' && !p.isConnected));
    host.send({ type: 'start_game', settings: { maxRounds: 1, type: 'boolean' } });
    const first = await host.wait(m => m.type === 'trivia_question');
    answer(host, first);
    const scores = await host.wait(m => m.type === 'scoreboard');
    assert.deepEqual(Object.values(scores.scores).map(row => row.username), ['Host']);
});

test('a failed settlement write cancels the payout and ends the session at the last saved balances', async t => {
    const wallet = fundedWallet(['Host', 'Guest'], 500);
    const { connect } = await room(t, {
        wallet,
        saveSession(record) {
            if (record.revision > 0) throw new Error('Simulated disk failure');
        },
    });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host, 1, 100);
    answer(guest, first, first.options.find(o => o.name === 'Song 0'));
    answer(host, first, first.options.find(o => o.name !== 'Song 0'));
    for (const player of [host, guest]) {
        const result = await player.wait(m => m.type === 'scoreboard' || m.room?.standings);
        assert.equal(result.type, 'player_list');
        assert.match(result.room.summary, /restored/);
        assert.deepEqual(result.room.standings.map(row => row.balanceCents), [500, 500]);
        assert.ok(result.room.standings.every(row => !Object.keys(row.byGame).length));
    }
});

test('a paid answer and its payout survive expiry of the reconnect window', async t => {
    const wallet = fundedWallet(['Host', 'Guest'], 500);
    const { connect } = await room(t, { wallet, timings: { reconnectGraceMs: 40, answerTimeoutMs: 3000 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host, 1, 100);
    await guest.wait(m => m.type === 'spotify_question');
    answer(guest, first, first.options.find(o => o.name === 'Song 0'));
    await guest.wait(m => m.type === 'round_waiting');
    guest.socket.close();
    await host.wait(m => m.players?.length === 1 && m.players[0].state === GAME_STATES.SELECT_ANSWER);
    answer(host, first, first.options.find(o => o.name !== 'Song 0'));
    const board = await host.wait(m => m.type === 'scoreboard');
    assert.equal(wallet.balance('Guest'), 600);
    assert.equal(wallet.balance('Host'), 400);
    const winner = Object.values(board.scores).find(row => row.username === 'Guest');
    assert.equal(winner.payoutCents, 200);
    assert.equal(winner.roundOutcome.correct, true);
    const resumed = await connect('gUest', guest.session.resumeToken);
    const scores = (await resumed.wait(m => m.type === 'scoreboard')).scores;
    assert.equal(Object.keys(scores).length, 2);
    assert.deepEqual(Object.values(scores).find(row => row.username === 'gUest'), { ...winner, username: 'gUest' });
    host.send({ type: 'end_session' });
    const final = await host.wait(m => m.room?.standings);
    assert.deepEqual(final.room.standings.map(row => row.balanceCents), [600, 400]);
});

test('a disconnected wallet stays reserved until the session is reset', async t => {
    const wallet = fundedWallet(['Guest'], 725);
    const { connect, port } = await room(t, { wallet, timings: { reconnectGraceMs: 40 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    await host.wait(m => m.players?.some(p => p.username === 'Guest'));
    guest.socket.close();
    await host.wait(m => m.players?.length === 1 && m.room?.table?.length === 2);
    const other = await peer(port, 'guest', '', 'username_error');
    assert.match(other.session.message, /reserved/);
    assert.equal(wallet.balance('Guest'), 725);
    host.send({ type: 'end_session' });
    await host.wait(m => m.room?.standings);
    host.send({ type: 'set_ready', ready: true });
    await host.wait(m => m.room?.mode === null && !m.room.running && m.players?.length === 2);
    other.send({ type: 'set_username', username: 'Guest' });
    await other.wait(m => m.type === 'session');
    assert.equal(wallet.balance('Guest'), 0);
});

test('spectators cannot finish a paid round or strand the room when both entrants leave', async t => {
    const wallet = fundedWallet(['Host', 'Guest'], 500);
    const { connect } = await room(t, { wallet, timings: { reconnectGraceMs: 150, answerTimeoutMs: 3000 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    await startSpotify(host, 2, 100);
    const viewer = await connect('Viewer');
    await viewer.wait(m => m.type === 'round_waiting');
    guest.socket.close();
    await host.wait(m => m.players?.some(p => p.username === 'Guest' && !p.isConnected));
    host.socket.close();
    const leader = await viewer.wait(m => m.players?.some(p => p.username === 'Viewer' && p.isLeader));
    const me = leader.players.find(p => p.username === 'Viewer');
    assert.equal(me.state, GAME_STATES.WAITING);
    const result = await viewer.wait(m => m.type === 'game_list' || m.type === 'scoreboard');
    assert.equal(result.type, 'game_list');
    assert.equal(result.state, GAME_STATES.SELECT_GAME);
    assert.equal(wallet.balance('Host'), 500);
    assert.equal(wallet.balance('Guest'), 500);
});

test('a late Spotify update lets Ready resume the new song without skipping twice', async (t) => {
    let skips = 0;
    let index = 0;
    const { connect } = await room(t, { spotify: mockSpotify({
        getPlaybackState: async () => playback(index),
        nextTrack: async () => { skips++; },
    }) });
    const host = await connect('Host');
    const first = await startSpotify(host);
    answer(host, first);
    await host.wait(({ type }) => type === 'scoreboard');
    ready(host, first);
    await host.wait(message => message.type === 'scoreboard' && message.error);
    index = 1;
    ready(host, first);
    const result = await host.wait(message => message.type === 'spotify_question' || message.error);
    assert.equal(skips, 1);
    assert.equal(result.round, 2);
});

test('a Spotify next-track timeout preserves the scores and lets both players retry', async (t) => {
    let skips = 0;
    const { connect } = await room(t, { spotify: mockSpotify({
        getPlaybackState: async () => skips === 2 ? { ...playback(1), context: null } : playback(0),
        nextTrack: async () => { skips++; },
    }) });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host);
    await guest.wait(({ type }) => type === 'spotify_question');
    answer(host, first, first.options.find(({ name }) => name === 'Song 0'));
    answer(guest, first);
    const scores = await host.wait(({ type }) => type === 'scoreboard');
    await guest.wait(({ type }) => type === 'scoreboard');
    const neitherReady = message => message.players?.length === 2 && message.players.every(entry => entry.scoreboardReady === false);
    await host.wait(neitherReady);
    await guest.wait(neitherReady);
    ready(host, first);
    ready(guest, first);

    for (const player of [host, guest]) {
        const retry = await player.wait(({ type, error }) => type === 'scoreboard' && error);
        assert.match(retry.error, /Spotify did not confirm/);
        assert.equal(retry.roundId, first.roundId);
        assert.deepEqual(retry.scores, scores.scores);
        await player.wait(message => message.players?.every(entry => entry.scoreboardReady === true));
        await player.wait(neitherReady);
    }
    assert.equal(skips, 1);
    ready(host, first);
    ready(guest, first);
    for (const player of [host, guest]) {
        const second = await player.wait(({ type }) => type === 'spotify_question');
        assert.equal(second.round, 2);
        assert.notEqual(second.roundId, first.roundId);
    }
    assert.equal(skips, 2);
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

test('waiting players see their own guess and live submissions, including after reconnect', async (t) => {
    const { connect } = await room(t, { timings: { answerTimeoutMs: 5000, reconnectGraceMs: 500 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const last = await connect('Last');
    const round = await startSpotify(host);
    await guest.wait(({ type }) => type === 'spotify_question');
    await last.wait(({ type }) => type === 'spotify_question');
    const wrong = round.options.find(({ name }) => name !== 'Song 0');
    answer(host, round, wrong);
    const waiting = await host.wait(({ type }) => type === 'round_waiting');
    assert.equal(waiting.roundId, round.roundId);
    assert.equal(waiting.answerDeadlineAt, round.answerDeadlineAt);
    assert.deepEqual(waiting.lockedAnswer, { answer: wrong.name, detail: wrong.artists });
    assert.doesNotMatch(JSON.stringify(waiting), /Song 0|correctOptionId/);

    const correct = round.options.find(({ name }) => name === 'Song 0');
    answer(guest, round, correct);
    const progress = await host.wait((message) => message.type === 'player_list' &&
        message.players.some(({ username, status }) => username === 'Guest' && status === 'Submitted'));
    assert.equal(progress.players.find(({ username }) => username === 'Last').status, 'Answering');
    assert.doesNotMatch(JSON.stringify(progress), /Song 0|optionId/);

    const resumed = await connect('Host', host.session.resumeToken);
    const resumedWaiting = await resumed.wait(({ type }) => type === 'round_waiting');
    assert.equal(resumedWaiting.answerDeadlineAt, waiting.answerDeadlineAt);
    assert.deepEqual(resumedWaiting.lockedAnswer, waiting.lockedAnswer);
    answer(last, round, correct);
    await resumed.wait(({ type }) => type === 'scoreboard');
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
    host.pick('spotify');
    await host.wait((message) => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds: 2, playlistId, guessSeconds: 10 } });
    const error = await host.wait((message) => message.type === 'playlist_list' && message.error);
    assert.match(error.error, /start playback/);
    assert.equal(playCommands, 0);
    const failed = await room(t, { spotify: mockSpotify({ loadPlaylist: async () => { throw new Error('Spotify API quota exceeded.'); } }) });
    const other = await failed.connect('Host');
    await other.wait((message) => message.type === 'game_list');
    other.pick('spotify');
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
    a.pick('trivia');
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
    const { connect } = await room(t, { wallet: fundedWallet([hostName, guestName], 1000) });
    const a = await connect(hostName);
    const b = await connect(guestName);
    await a.wait((message) => message.type === 'game_list');
    a.pick('colours');
    await a.wait((message) => message.type === 'colours_setup');
    a.send({ type: 'start_game', settings: { betSeconds: 10 } });
    const ra = await a.wait((message) => message.type === 'colours_round');
    const rb = await b.wait((message) => message.type === 'colours_round');
    const bettor = ra.canBet ? a : b;
    const banker = ra.canBet ? b : a;
    const round = ra.canBet ? ra : rb;
    bettor.send({ type: 'colours_bet', roundId: round.roundId, bets: { red: '3.01', orange: '1.50', yellow: '1.50', green: '2.00' } });
    const rejected = await bettor.wait((message) => message.type === 'colours_round' && message.error);
    assert.match(rejected.error, /banker cannot cover/);
    assert.equal(rejected.roundId, round.roundId);
    bettor.send({ type: 'colours_bet', roundId: round.roundId, bets: { red: '3.00', orange: '1.50', yellow: '1.50', green: '2.00' } });
    const choice = await banker.wait((message) => message.type === 'colours_round' && message.canChooseColour);
    assert.notEqual(choice.roundId, round.roundId);
    assert.equal(choice.submittedCount, 1);
    assert.doesNotMatch(JSON.stringify(choice), /"bets"|"betResult"|"winningColour"/);
    banker.send({ type: 'colours_choice', roundId: round.roundId, colour: 'red' });
    await banker.wait((message) => message.type === 'protocol_error');
    banker.send({ type: 'colours_choice', roundId: choice.roundId, colour: 'red' });
    const scoreboard = await banker.wait((message) => message.type === 'scoreboard');
    assert.equal(scoreboard.winningColour, 'red');
    assert.deepEqual(scoreboard.betResult, {
        stakes: [
            { colour: 'red', amountCents: 300 }, { colour: 'orange', amountCents: 150 },
            { colour: 'yellow', amountCents: 150 }, { colour: 'green', amountCents: 200 },
        ], totalCents: 800, payoutCents: 1800,
    });
    assert.equal(Object.hasOwn(scoreboard.scores, hostName.toLowerCase()), true);
    assert.equal(Object.hasOwn(scoreboard.scores, guestName.toLowerCase()), true);
    const totalCash = Object.values(scoreboard.scores).reduce((sum, player) => sum + player.balanceCents, 0);
    assert.equal(totalCash, 2000);
});
}

test('a locked Colours bet still settles when the bettor disconnects before the banker chooses', async t => {
    const wallet = fundedWallet(['Host', 'Guest'], 1000);
    const { connect } = await room(t, { wallet, timings: { reconnectGraceMs: 30 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    host.pick('colours');
    await host.wait(m => m.type === 'colours_setup');
    host.send({ type: 'start_game', settings: { betSeconds: 10 } });
    const round = await host.wait(m => m.type === 'colours_round');
    const [bettor, banker] = round.canBet ? [host, guest] : [guest, host];
    bettor.send({ type: 'colours_bet', roundId: round.roundId, bets: { red: '1.00' } });
    const choice = await banker.wait(m => m.canChooseColour);
    bettor.socket.close();
    await banker.wait(m => m.players?.some(p => !p.isConnected));
    await new Promise(resolve => setTimeout(resolve, 75));
    banker.send({ type: 'colours_choice', roundId: choice.roundId, colour: 'red' });
    const result = await banker.wait(m => m.type === 'scoreboard');
    assert.equal(result.winningColour, 'red');
    assert.equal(wallet.balance(bettor.session.username), 1500);
    assert.equal(wallet.balance(banker.session.username), 500);
});

test('Colours Quick Match finishes at the bet limit and replays with the same limit', async (t) => {
    const { connect } = await room(t, { wallet: fundedWallet(['Host', 'Guest'], 1000) });
    const host = await connect('Host');
    const guest = await connect('Guest');
    await host.wait(({ type }) => type === 'game_list');
    host.pick('colours');
    await host.wait(({ type }) => type === 'colours_setup');
    host.send({ type: 'start_game', settings: { betSeconds: 5, maxRounds: 2 } });

    let firstBettor;
    for (let turn = 1; turn <= 2; turn += 1) {
        const betting = (message) => message.type === 'colours_round' && message.phase === 'betting' && message.round === turn;
        const hostRound = await host.wait(betting);
        const guestRound = await guest.wait(betting);
        const [bettor, banker] = hostRound.canBet ? [host, guest] : [guest, host];
        if (turn === 1) firstBettor = hostRound.bettor.username;
        assert.equal(hostRound.total, 2);
        bettor.send({ type: 'colours_bet', roundId: guestRound.roundId, bets: { red: turn === 1 ? '1.00' : '0.00' } });
        if (turn === 1) {
            const choice = await banker.wait((message) => message.type === 'colours_round' && message.canChooseColour && message.round === turn);
            banker.send({ type: 'colours_choice', roundId: choice.roundId, colour: 'red' });
        }
        const scoreboard = (message) => message.type === 'scoreboard' && message.state === 6 && message.round === turn;
        const result = await host.wait(scoreboard);
        await guest.wait(scoreboard);
        assert.equal(result.total, 2);
        if (turn === 1) assert.ok(result.nextBettor);
        else {
            assert.equal(result.nextBettor, null);
            assert.equal(result.winningColour, null);
            assert.equal(result.betResult.totalCents, 0);
            assert.ok(Object.values(result.scores).every(row => row.deltaCents === 0));
        }
        ready(host, result);
        await guest.wait(message => message.players?.some(player => player.username === 'Host' && player.scoreboardReady));
        ready(guest, result);
    }

    const final = await host.wait((message) => message.type === 'scoreboard' && message.state === 7);
    assert.equal(final.round, 2);
    assert.equal(final.scores[firstBettor.toLowerCase()].balanceCents, 1500);
    assert.equal(Object.values(final.scores).filter(({ eliminated }) => !eliminated).length, 2);
    await host.wait((message) => message.type === 'state' && message.state === 8);
    host.next('again');
    const replay = await host.wait((message) => message.type === 'colours_round' && message.round === 1 && message.total === 2 && message.roundId !== final.roundId && !message.submittedCount);
    assert.ok(replay.players.every(({ username, balanceCents }) => balanceCents === final.scores[username.toLowerCase()].balanceCents));
});

test('starting a second server reports the busy port and leaves the first room available', async t => {
    const { port, connect } = await room(t);
    const second = spawnSync(process.execPath, [require.resolve('../server.js')], {
        env: { ...process.env, PORT: String(port), IP_ADDRESS: '127.0.0.1', SPOTIFY_DISABLED: 'true' },
        encoding: 'utf8', timeout: 5000,
    });
    assert.equal(second.status, 1);
    assert.doesNotMatch(second.stderr, /Unhandled 'error' event/);
    assert.match(second.stderr, new RegExp(`Port ${port} is already in use`));
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
});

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
    host.pick('spotify');
    await host.wait((message) => message.type === 'playlist_list');
    const setup = { type: 'start_game', settings: { maxRounds: 2, playlistId, guessSeconds: 10 } };
    host.send(setup);
    await loading;
    host.send(setup);
    guest.send({ type: 'vote_game', gameId: 'trivia' });
    finishLoading(tracks);
    const round = await host.wait((message) => message.type === 'spotify_question');
    assert.equal((await guest.wait((message) => message.type === 'spotify_question')).roundId, round.roundId);
    await host.wait((message) => message.type === 'protocol_error');
    await guest.wait((message) => message.type === 'protocol_error');
    assert.equal(playCommands, 1);
});

test('Spotify enables shuffle before starting and restores it on replay', async (t) => {
    let shuffled = false;
    let index = 0;
    const commands = [];
    const { connect } = await room(t, { spotify: mockSpotify({
        getPlaybackState: async () => ({ ...playback(index), shuffle_state: shuffled }),
        enableShuffle: async () => { shuffled = true; commands.push('shuffle'); },
        playPlaylist: async () => { commands.push('play'); },
        nextTrack: async () => { index++; commands.push('next'); },
    }) });
    const host = await connect('Host');
    const round = await startSpotify(host, 1);
    answer(host, round);
    await host.wait(message => message.type === 'scoreboard');
    ready(host, round);
    await host.wait(message => message.state === GAME_STATES.PLAY_AGAIN);
    shuffled = false;
    host.next('again');
    await host.wait(message => message.type === 'spotify_question');
    assert.deepEqual(commands, ['shuffle', 'play', 'shuffle', 'next']);
});

test('Spotify keeps setup open when shuffle stays off', async (t) => {
    const { connect } = await room(t, { spotify: mockSpotify({
        getPlaybackState: async () => ({ ...playback(), shuffle_state: false }),
        enableShuffle: async () => {},
    }) });
    const host = await connect('Host');
    await host.wait(message => message.type === 'game_list');
    host.pick('spotify');
    await host.wait(message => message.type === 'playlist_list');
    host.send({ type: 'start_game', settings: { maxRounds: 1, playlistId, guessSeconds: 10 } });
    const result = await host.wait(message => message.error || message.type === 'spotify_question');
    assert.equal(result.state, GAME_STATES.SETUP);
    assert.match(result.error, /shuffle/i);
});

test('Spotify replay failures restore setup with an actionable error', async (t) => {
    const { connect } = await room(t, { spotify: mockSpotify({ nextTrack: async () => { throw new Error('Spotify API quota exceeded.'); } }) });
    const host = await connect('Host');
    const round = await startSpotify(host, 1);
    answer(host, round);
    await host.wait((message) => message.type === 'scoreboard');
    ready(host, round);
    await host.wait((message) => message.type === 'state' && message.state === 8);
    host.next('again');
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
    host.pick('spotify');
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
    host.pick('trivia');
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
    host.pick('spotify');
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

test('Mines gives each player one pass per match, including across boards and reconnects', async t => {
    t.mock.method(crypto, 'randomInt', length => length - 1);
    const { connect } = await room(t, { timings: { minesRevealMs: 15 } });
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    const guest = await connect('Guest');
    const third = await connect('Third');
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: {} });
    const board = m => m.type === 'mines_round';
    const pass = turn => ({ type: 'mines_pass', roundId: turn.roundId });
    const pick = (turn, index) => ({ type: 'mines_pick', roundId: turn.roundId, index });
    const first = await host.wait(board);
    guest.send(pass(first));
    await guest.wait(m => m.type === 'protocol_error');
    host.send(pick(first, 0));
    const second = await host.wait(board);
    guest.send(pass(second));
    const skipped = await host.wait(board);
    assert.equal(skipped.current, 'Third');
    assert.equal(skipped.passed, true);
    assert.equal(skipped.lastPlayer, 'Guest');
    assert.notEqual(skipped.roundId, second.roundId);
    assert.deepEqual(skipped.safe, [0]);
    assert.equal(skipped.balances.find(p => p.username === 'Guest').passUsed, true);
    assert.equal(skipped.balances.find(p => p.username === 'Host').winningsCents, 500);
    assert.equal(skipped.balances.find(p => p.username === 'Guest').winningsCents, 0);
    third.send(pick(skipped, 15));
    const hit = await host.wait(board);
    assert.equal(hit.hit, 15);
    assert.equal(hit.passed, false);
    const fresh = await host.wait(m => board(m) && m.round === 2);
    assert.equal(fresh.current, 'Host');
    assert.equal(fresh.passed, false);
    host.send(pass(fresh));
    const next = await host.wait(m => board(m) && m.round === 2 && m.passed);
    assert.equal(next.current, 'Guest');
    const resumed = await connect('Guest', guest.session.resumeToken);
    const restored = await resumed.wait(board);
    assert.equal(restored.balances[0].passUsed, true);
    resumed.send(pass(restored));
    const rejected = await resumed.wait(m => board(m) && m.error);
    assert.equal(rejected.roundId, next.roundId);
    assert.equal(rejected.deadlineAt, next.deadlineAt);
    resumed.send(pick(next, 15));
    const result = await host.wait(m => board(m) && m.winner);
    assert.equal(result.winner, 'Host');
    host.next('again');
    const replay = await host.wait(m => board(m) && m.round === 1 && m.current);
    assert.ok(replay.balances.every(p => !p.passUsed));
});

test('Mines shuffles each board, rotates after safe picks and replays with the whole room', async (t) => {
    // Move the first entrant to the back and place the mine on the fourth square.
    t.mock.method(crypto, 'randomInt', (length) => length === 16 ? 3 : 0);
    const { connect } = await room(t, { timings: { minesRevealMs: 15 } });
    const host = await connect('Host');
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    const start = () => host.send({ type: 'start_game', settings: {} });
    start();
    await host.wait(m => m.type === 'mines_setup' && m.error);
    const guest = await connect('Guest');
    const third = await connect('Third');
    const peers = { Host: host, Guest: guest, Third: third };
    start();
    const board = m => m.type === 'mines_round';
    let turn = await host.wait(board);
    assert.deepEqual(turn.players, ['Guest', 'Third', 'Host']);
    const watcher = await connect('Watcher');
    assert.equal((await watcher.wait(board)).state, GAME_STATES.WAITING);
    const pick = (peer, turn, index) =>
        peer.send({ type: 'mines_pick', roundId: turn.roundId, index });
    const balance = (turn, username) => turn.balances.find(player => player.username === username).balanceCents;
    assert.equal(balance(turn, 'Host'), 0);
    pick(host, turn, 0);
    await host.wait(m => m.type === 'protocol_error');
    let finalBalances;
    for (let round = 1; round <= 2; round++) {
        assert.equal(turn.round, round);
        assert.deepEqual(turn.safe, []);
        assert.equal(turn.hit, null);
        for (let i = 0; i < 16; i++) {
            assert.ok(!('mine' in turn));
            const [active, ...others] = turn.players;
            assert.equal(turn.current, active);
            if (i) pick(peers[active], turn, 0);
            pick(peers[active], turn, i);
            const next = await host.wait(board);
            assert.notEqual(next.roundId, turn.roundId);
            assert.equal(next.lastPlayer, active);
            for (const player of turn.balances) {
                const after = next.balances.find(p => p.username === player.username);
                const picking = player.username === active;
                assert.equal(after.balanceCents, player.balanceCents + (next.hit !== null && !picking ? player.winningsCents : 0));
                assert.equal(after.winningsCents, next.hit !== null ? 0 : player.winningsCents + (picking ? 500 : 0));
                if (picking && next.hit !== null) assert.equal(next.lastLossCents, player.winningsCents);
            }
            if (next.hit !== null) {
                assert.equal(next.hit, i);
                assert.deepEqual(next.players, others);
                assert.ok(next.out.includes(active));
                if (round === 1) {
                    turn = await host.wait(board);
                    assert.deepEqual(turn.players, [...others].reverse());
                    assert.equal(turn.current, others[1]);
                } else {
                    assert.equal(next.winner, others[0]);
                    finalBalances = next.balances;
                    watcher.send({ type: 'play_again' });
                    await watcher.wait(m => m.type === 'protocol_error');
                    assert.equal((await watcher.wait(m => m.winner)).winner, others[0]);
                }
                break;
            }
            assert.deepEqual(next.players, [...others, active]);
            assert.deepEqual(next.safe, [...turn.safe, i]);
            turn = next;
        }
    }
    host.next('again');
    const replay = await host.wait(board);
    assert.deepEqual(replay.players, ['Guest', 'Third', 'Watcher', 'Host']);
    for (const player of finalBalances) assert.equal(balance(replay, player.username), player.balanceCents);
    assert.equal(replay.round, 1);
});

test('Mines restores the same turn on resume and auto-picks on timeout', async (t) => {
    const { connect } = await room(t, { timings: { minesTurnMs: 500 } });
    const host = await connect('Host');
    await connect('Guest');
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: {} });
    const first = await host.wait(m => m.type === 'mines_round');
    const resumed = await connect('Host', host.session.resumeToken);
    const restored = await resumed.wait(m => m.type === 'mines_round');
    assert.equal(restored.roundId, first.roundId);
    assert.equal(restored.deadlineAt, first.deadlineAt);
    assert.deepEqual(restored.players, first.players);
    const next = await resumed.wait(m => m.automatic);
    assert.equal(next.lastPlayer, first.current);
    assert.equal(next.lastLossCents, 0);
    assert.equal(next.current || next.winner, first.players[1]);
});

test('Mines advances past a disconnected player after the reconnect window', async (t) => {
    const { connect } = await room(t, { timings: { reconnectGraceMs: 30 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const third = await connect('Third');
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: {} });
    const first = await host.wait(m => m.type === 'mines_round');
    const peers = { Host: host, Guest: guest, Third: third };
    const [firstPicker, nextPicker, lastPicker] = first.players;
    peers[firstPicker].socket.close();
    const next = await peers[nextPicker].wait(m => m.current === nextPicker);
    assert.deepEqual(next.players, [nextPicker, lastPicker]);
    assert.deepEqual(next.out, [firstPicker]);
    peers[lastPicker].socket.close();
    const result = await peers[nextPicker].wait(m => m.winner);
    assert.equal(result.winner, nextPicker);
    assert.equal(result.state, GAME_STATES.GAME_OVER);
});

test('room balances settle winner-take-all pots and carry through all four games', async (t) => {
    const { connect } = await room(t, { wallet: fundedWallet(['Host', 'Guest'], 10000) });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const nextGame = async (result) => {
        ready(host, result);
        ready(guest, result);
        await host.wait(m => m.state === GAME_STATES.PLAY_AGAIN);
        host.next('games');
        await host.wait(m => m.type === 'game_list');
    };
    const music = await startSpotify(host, 1, 725);
    assert.equal(music.potCents, 1450);
    answer(host, music, music.options.find(option => option.name === 'Song 0'));
    answer(guest, music, music.options.find(option => option.name !== 'Song 0'));
    const musicResult = await host.wait(m => m.type === 'scoreboard');
    assert.equal(musicResult.scores[0].balanceCents, 10725);
    assert.equal(musicResult.scores[1].balanceCents, 9275);
    await nextGame(musicResult);

    host.pick('trivia');
    await host.wait(m => m.type === 'trivia_setup');
    host.send({ type: 'start_game', settings: { buyInCents: 600, maxRounds: 1, guessSeconds: 10, type: 'boolean' } });
    const trivia = await host.wait(m => m.type === 'trivia_question');
    assert.equal(trivia.potCents, 1200);
    answer(host, trivia, trivia.options.find(option => option.text === 'No'));
    answer(guest, trivia, trivia.options.find(option => option.text === 'Yes'));
    const triviaResult = await host.wait(m => m.type === 'scoreboard' && m.gameId === 'trivia');
    assert.equal(triviaResult.scores[0].balanceCents, 10125);
    assert.equal(triviaResult.scores[1].balanceCents, 9875);
    assert.equal(triviaResult.scores[1].payoutCents, 1200);
    await nextGame(triviaResult);

    host.pick('colours');
    const setup = await host.wait(m => m.type === 'colours_setup');
    assert.equal(setup.betSecondsDefault, 30);
    host.send({ type: 'start_game', settings: { betSeconds: 10, maxRounds: 1 } });
    const colours = await host.wait(m => m.type === 'colours_round');
    assert.equal(colours.players.find(player => player.username === 'Host').balanceCents, 10125);
    const bettor = colours.canBet ? host : guest;
    const banker = colours.canBet ? guest : host;
    bettor.send({ type: 'colours_bet', roundId: colours.roundId, bets: { red: '1.00' } });
    const choice = await banker.wait(m => m.type === 'colours_round' && m.canChooseColour);
    banker.send({ type: 'colours_choice', roundId: choice.roundId, colour: 'red' });
    const coloursResult = await host.wait(m => m.type === 'scoreboard' && m.gameId === 'colours');
    assert.equal(coloursResult.scores[colours.bettor.username.toLowerCase()].deltaCents, 500);
    const settled = await host.wait(m => m.room?.table?.some(row => row.byGame.colours));
    const hostRow = settled.room.table.find(row => row.username === 'Host');
    assert.deepEqual(hostRow.byGame, { spotify: 725, trivia: -600, colours: bettor === host ? 500 : -500 });
    assert.equal(hostRow.committedCents, 0);
    assert.equal(hostRow.openingCents + Object.values(hostRow.byGame).reduce((sum, n) => sum + n, 0), hostRow.balanceCents);
    // A one-bet limit still gives the second player a turn. They pass.
    ready(host, coloursResult);
    ready(guest, coloursResult);
    const reply = await banker.wait(m => m.type === 'colours_round' && m.canBet);
    banker.send({ type: 'colours_bet', roundId: reply.roundId, bets: {} });
    await nextGame(await host.wait(m => m.type === 'scoreboard' && m.gameId === 'colours' && m.round === 2));

    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: {} });
    const mines = await host.wait(m => m.type === 'mines_round');
    for (const player of mines.balances) {
        assert.equal(player.balanceCents, coloursResult.scores[player.username.toLowerCase()].balanceCents);
    }
});

test('paid matches charge once, exclude late arrivals and split tied scores', async t => {
    const wallet = fundedWallet(['Host', 'Guest'], 500);
    const { connect } = await room(t, { wallet });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const first = await startSpotify(host, 2, 125);
    const late = await connect('Late');
    assert.equal((await late.wait(m => m.type === 'round_waiting')).potCents, 250);
    for (const round of [1, 2]) {
        const question = round === 1 ? first : await host.wait(m => m.type === 'spotify_question');
        assert.equal(wallet.balance('HOST'), 375);
        assert.equal(wallet.balance('Guest'), 375);
        const wrong = question.options.find(o => o.name !== 'Song ' + (round - 1));
        answer(host, question, wrong);
        answer(guest, question, wrong);
        const scores = await host.wait(m => m.type === 'scoreboard');
        assert.equal(Object.keys(scores.scores).length, 2);
        assert.equal(scores.scores[0].balanceCents, round === 1 ? 375 : 500);
        for (const peer of [host, guest, late]) ready(peer, scores);
    }
    assert.equal(wallet.balance('Late'), 0);
    assert.equal(wallet.balance('Guest'), 500);
});

test('a rejected buy-in cannot overdraw any player', async t => {
    const wallet = fundedWallet(['Host'], 500);
    const { connect } = await room(t, { wallet });
    const host = await connect('Host');
    await connect('Guest');
    host.pick('trivia');
    await host.wait(m => m.type === 'trivia_setup');
    host.send({ type: 'start_game', settings: { buyInCents: 100, maxRounds: 1, guessSeconds: 10 } });
    const rejected = await host.wait(m => m.type === 'trivia_setup' && m.error);
    assert.match(rejected.error, /buy-in/);
    assert.equal(wallet.balance('Host'), 500);
    assert.equal(wallet.balance('Guest'), 0);
});

async function survivalRoom(t, amounts, timings = {}) {
    const { connect } = await room(t, { manualLobby: true, timings: { minesRevealMs: 10, gameOverDisplayMs: 25, ...timings } });
    const peers = {};
    for (const name of Object.keys(amounts)) peers[name] = await connect(name);
    const host = peers.Host;
    await host.wait(m => m.state === GAME_STATES.LOBBY);
    host.send({ type: 'choose_mode', mode: 'survival' });
    for (const [name, cents] of Object.entries(amounts)) {
        await peers[name].wait(m => m.room?.mode === 'survival');
        peers[name].send({ type: 'set_entry', cents });
    }
    await host.wait(m => m.players?.length === Object.keys(amounts).length && m.players.every(p => p.entryCents));
    for (const player of Object.values(peers)) player.send({ type: 'set_ready', ready: true });
    await host.wait(m => m.type === 'game_list');
    return { ...peers, connect };
}

test('when all Mines entrants disconnect, cleanup order cannot award the pot', async t => {
    const { Host, Guest, connect } = await survivalRoom(t, { Host: 500, Guest: 725 }, { reconnectGraceMs: 80 });
    Host.pick('mines');
    await Host.wait(m => m.type === 'mines_setup');
    Host.send({ type: 'start_game', settings: { buyInCents: 100 } });
    await Host.wait(m => m.type === 'mines_round');
    const viewer = await connect('Viewer');
    await viewer.wait(m => m.potCents === 200);
    Host.socket.close();
    Guest.socket.close();
    const next = await viewer.wait(m => m.type === 'game_list' || m.winner);
    assert.equal(next.type, 'game_list');
    const refunded = await viewer.wait(m => m.room?.table?.every(row => row.committedCents === 0));
    assert.deepEqual(refunded.room.table.map(row => row.balanceCents), [725, 500]);
});

test('the lobby starts once a mode is chosen, every amount is in and everyone is ready', async t => {
    const { connect } = await room(t, { manualLobby: true });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const reject = async (peer, message) => {
        peer.send(message);
        await peer.wait(m => m.type === 'protocol_error');
    };
    const readyUp = { type: 'set_ready', ready: true };
    await reject(host, { type: 'vote_game', gameId: 'mines' });
    await reject(host, readyUp);
    await reject(guest, { type: 'choose_mode', mode: 'earn' });
    host.send({ type: 'choose_mode', mode: 'survival' });
    host.send({ type: 'set_entry', cents: 1200 });
    host.send(readyUp);
    await reject(guest, readyUp);
    await reject(guest, { type: 'set_entry', cents: 0 });
    guest.send({ type: 'set_entry', cents: 625 });
    const resumed = await connect('Guest', guest.session.resumeToken);
    const lobby = await resumed.wait(m => m.players?.some(p => p.entryCents === 625));
    assert.equal(lobby.room.running, false);
    assert.deepEqual(lobby.players.filter(p => p.username).map(p => p.ready), [true, false]);
    resumed.send(readyUp);
    const roster = await host.wait(m => m.room?.running);
    assert.deepEqual(roster.players.map(p => p.balanceCents), [1200, 625]);
    await reject(resumed, { type: 'set_entry', cents: 99999 });
    await reject(resumed, { type: 'end_session' });
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: { buyInCents: 626 } });
    await host.wait(m => m.type === 'mines_setup' && m.error);
    host.send({ type: 'start_game', settings: { buyInCents: 500 } });
    await host.wait(m => m.type === 'mines_round' && m.potCents === 1000);
    host.send({ type: 'end_session' });
    const final = await resumed.wait(m => m.room?.standings);
    assert.deepEqual(final.room.standings.map(p => p.balanceCents), [1200, 625]);
    assert.equal(final.room.winner, null);
    assert.ok(final.room.standings.every(row => !row.committedCents && !Object.keys(row.byGame).length));
    host.send(readyUp);
    resumed.clear();
    await resumed.wait(m => m.players?.some(p => p.username === 'Host' && p.ready));
    resumed.send(readyUp);
    const reopened = await resumed.wait(m => m.room?.mode === null && m.players.every(p => !p.balanceCents && !p.entryCents));
    assert.equal(reopened.room.running, false);
    assert.ok(reopened.players.every(p => p.ready === false));
});

test('changing the mode clears the ready players and a reconnecting player holds the lobby', async t => {
    const { connect } = await room(t, { manualLobby: true, timings: { reconnectGraceMs: 150 } });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const readiness = (...expected) => m => m.type === 'player_list' && JSON.stringify(m.players.map(p => p.ready)) === JSON.stringify(expected);
    host.send({ type: 'choose_mode', mode: 'survival' });
    host.send({ type: 'set_entry', cents: 100 });
    host.send({ type: 'set_ready', ready: true });
    await guest.wait(readiness(true, false));
    host.send({ type: 'choose_mode', mode: 'earn' });
    await guest.wait(m => m.room?.mode === 'earn' && readiness(false, false)(m));
    guest.socket.close();
    await host.wait(m => m.players?.some(p => !p.isConnected));
    host.clear();
    host.send({ type: 'set_ready', ready: true });
    assert.equal((await host.wait(readiness(true, false))).room.running, false);
    // Once the seat is given up, nobody is left to wait for.
    await host.wait(m => m.type === 'game_list');
});

test('survival Mines eliminates one player per board and pays only the last survivor', async t => {
    const peers = await survivalRoom(t, { Host: 500, Guest: 500, Third: 500 });
    const host = peers.Host;
    const late = await peers.connect('Late');
    host.pick('mines');
    await host.wait(m => m.type === 'mines_setup');
    host.send({ type: 'start_game', settings: { buyInCents: 500 } });
    let turn = await host.wait(m => m.type === 'mines_round');
    assert.equal(turn.potCents, 1500);
    const pending = await late.wait(m => m.room?.table?.every(row => row.committedCents === 500));
    assert.equal(pending.players.filter(player => player.spectating).length, 1);
    assert.ok(pending.players.find(player => player.username === 'Late').spectating);
    assert.equal(turn.players.length, 3);
    while (!turn.winner) {
        assert.ok(turn.balances.every(p => !p.balanceCents && !p.winningsCents));
        if (turn.current) {
            peers[turn.current].send({ type: 'mines_pick', index: turn.safe.length, roundId: turn.roundId });
        }
        turn = await host.wait(m => m.type === 'mines_round');
    }
    assert.equal(turn.round, 2);
    const final = await late.wait(m => m.room?.standings);
    assert.equal(final.room.winner, turn.winner);
    assert.deepEqual(final.room.standings.map(p => p.balanceCents), [1500, 0, 0]);
    assert.deepEqual(final.room.standings.map(p => p.byGame.mines), [1000, -500, -500]);
});

test('survival excludes broke players from subsequent pots and ends on the last payout', async t => {
    const { Host, Guest, Third } = await survivalRoom(t, { Host: 100, Guest: 200, Third: 200 });
    Host.pick('trivia');
    await Host.wait(m => m.type === 'trivia_setup');
    Host.send({ type: 'start_game', settings: { maxRounds: 1, guessSeconds: 10, buyInCents: 100 } });
    const question = await Host.wait(m => m.type === 'trivia_question');
    for (const peer of [Host, Guest, Third]) answer(peer, question, question.options.find(o => o.text === (peer === Guest ? 'Yes' : 'No')));
    const board = await Host.wait(m => m.type === 'scoreboard');
    for (const peer of [Host, Guest, Third]) ready(peer, board);
    await Host.wait(m => m.state === GAME_STATES.PLAY_AGAIN);
    // Host lost everything, so the vote does not wait for them.
    await Host.wait(m => m.type === 'player_list' && m.players.some(p => p.username === 'Host' && p.ready === null)
        && m.players.some(p => p.username === 'Guest' && p.ready === false));
    for (const peer of [Guest, Third]) peer.send({ type: 'vote_next', choice: 'again' });
    await Host.wait(m => m.type === 'round_waiting' && m.potCents === 200 && !m.lockedAnswer);
    const replay = await Guest.wait(m => m.type === 'trivia_question' && m.roundId !== question.roundId);
    assert.notEqual(replay.question, question.question);
    assert.equal(replay.potCents, 200);
    answer(Guest, replay, replay.options.find(o => o.text === 'Yes'));
    answer(Third, replay, replay.options.find(o => o.text === 'No'));
    const result = await Host.wait(m => m.room?.standings);
    assert.equal(result.room.winner, 'Guest');
    assert.equal(result.room.standings[0].balanceCents, 500);
});

test('everyone votes, votes can change until the last one is in, and one is drawn at random', async t => {
    const { connect } = await room(t, { autoReady: false });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const third = await connect('Third');
    await guest.wait(m => m.type === 'game_list' && m.state === GAME_STATES.SELECT_GAME);
    const vote = (name, game) => m => m.type === 'player_list' && m.players.some(p => p.username === name && p.vote === game);
    host.send({ type: 'vote_game', gameId: 'mines' });
    await guest.wait(vote('Host', 'mines'));
    guest.send({ type: 'vote_game', gameId: 'trivia' });
    await host.wait(vote('Guest', 'trivia'));
    const resumed = await connect('Guest', guest.session.resumeToken);
    await resumed.wait(vote('Guest', 'trivia'));
    resumed.send({ type: 'vote_game' });
    await host.wait(vote('Guest', undefined));
    third.send({ type: 'vote_game', gameId: 'mines' });
    const waiting = await host.wait(vote('Third', 'mines'));
    assert.deepEqual(waiting.players.map(p => p.ready).toSorted(), [false, true, true]);
    assert.equal(waiting.room.setupName, undefined);

    const randomInt = t.mock.method(crypto, 'randomInt', length => length - 1);
    resumed.send({ type: 'vote_game', gameId: 'colours' });
    // Every vote is one ticket, so the draw is between three votes and not two games.
    await host.wait(m => m.state === GAME_STATES.SETUP);
    assert.equal(randomInt.mock.calls[0].arguments[0], 3);
    randomInt.mock.restore();
    const drawn = await resumed.wait(m => m.room?.setupName);
    assert.ok(['Mines', 'Colours'].includes(drawn.room.setupName));
    resumed.send({ type: 'vote_game', gameId: 'trivia' });
    await resumed.wait(m => m.type === 'protocol_error');
    resumed.clear();
    host.send({ type: 'new_game' });
    await resumed.wait(m => m.type === 'game_list');
    await resumed.wait(m => m.type === 'player_list' && !m.room.setupName && m.players.every(p => !p.vote && p.ready === false));
});

test('a game waits for the settings and for every player to be ready', async t => {
    const { connect } = await room(t, { autoReady: false });
    const host = await connect('Host');
    const guest = await connect('Guest');
    const third = await connect('Third');
    const readiness = (...expected) => m => m.type === 'player_list' && m.room.setupName && JSON.stringify(m.players.map(p => p.ready)) === JSON.stringify(expected);
    const readyUp = ready => ({ type: 'set_ready', ready });
    const start = settings => ({ type: 'start_game', settings });
    await host.wait(m => m.type === 'game_list');
    host.pick('rps_royale');
    await host.wait(m => m.state === GAME_STATES.SETUP);
    guest.send(readyUp(true));
    await host.wait(readiness(false, true, false));
    guest.send(start({}));
    await guest.wait(m => m.type === 'protocol_error');
    host.send(readyUp(true));
    await host.wait(m => m.type === 'protocol_error' && /settings/.test(m.message));
    host.send(start({}));
    await host.wait(readiness(true, true, false));
    // The leader can reopen the form and a guest can step back until the last player is in.
    host.send(readyUp(false));
    guest.send(readyUp(false));
    await host.wait(readiness(false, false, false));
    guest.send(readyUp(true));
    third.send(readyUp(true));
    await host.wait(readiness(false, true, true));
    // Nobody can pay, so the leader corrects the buy-in while the others stay ready.
    host.send(start({ buyInCents: 100 }));
    await host.wait(m => m.type === 'party_setup' && m.error);
    await host.wait(readiness(false, true, true));
    host.send(start({}));
    await guest.wait(m => m.type === 'party_round');
});

test('the most popular choice decides what comes next, a tie is drawn and a player who leaves is not waited for', async t => {
    const { connect } = await room(t, { timings: { reconnectGraceMs: 5000, partyRevealMs: 5 } });
    const [host, guest, third] = [await connect('Host'), await connect('Guest'), await connect('Third')];
    const peers = [host, guest, third];
    const votes = (...expected) => m => m.type === 'player_list' && JSON.stringify(m.players.map(p => p.nextVote ?? null)) === JSON.stringify(expected);
    const play = async () => {
        const round = await host.wait(m => m.type === 'party_round' && m.state === GAME_STATES.SELECT_ANSWER);
        // One rock beats two scissors, so the first throw ends the match.
        for (const peer of peers) peer.send({ type: 'party_move', roundId: round.roundId, move: peer === host ? 'rock' : 'scissors' });
        await Promise.all(peers.map(peer => peer.wait(m => m.type === 'party_round' && m.state === GAME_STATES.GAME_OVER)));
    };
    const vote = (peer, choice) => peer.send({ type: 'vote_next', choice });
    await host.wait(m => m.type === 'game_list');
    host.pick('rps_royale');
    await host.wait(m => m.state === GAME_STATES.SETUP);
    vote(host, 'again');
    await host.wait(m => m.type === 'protocol_error');
    host.send({ type: 'start_game', settings: {} });
    await play();
    host.send({ type: 'new_game' });
    await host.wait(m => m.type === 'protocol_error');
    vote(host, 'games');
    vote(guest, 'again');
    await third.wait(votes('games', 'again', null));
    // The leader is outvoted.
    vote(third, 'again');
    await play();
    vote(host, 'games');
    vote(guest, 'settings');
    await third.wait(votes('games', 'settings', null));
    host.clear();
    const randomInt = t.mock.method(crypto, 'randomInt', length => length - 1);
    third.socket.close();
    await host.wait(m => m.state === GAME_STATES.SETUP);
    assert.equal(randomInt.mock.calls[0].arguments[0], 2);
});

test('Memory Royale hides the sequence, grows it and eliminates a miss', async t => {
    const { host, guest, snapshot, first, play } = await startParty(t, 'memory_royale',
        { memoryPreviewMs: 80 }, { partyMode: 'alphanumeric' });
    assert.match(first.sequence, /^[0-9A-Z]{3}$/);
    assert.equal(first.state, GAME_STATES.WAITING);
    const recall = await host.wait(m => snapshot(m) && m.state === GAME_STATES.SELECT_ANSWER);
    assert.equal(recall.sequence, undefined);
    play(host, recall, first.sequence);
    const pending = await guest.wait(m => snapshot(m) && m.players[0].locked);
    assert.equal(pending.players[0].result, '');
    play(guest, recall, first.sequence);
    const next = await host.wait(m => snapshot(m) && m.round === 2);
    assert.equal(next.sequence.length, 4);
    const second = await host.wait(m => snapshot(m) && m.state === GAME_STATES.SELECT_ANSWER);
    play(host, second, next.sequence);
    play(guest, second, next.sequence === '0000' ? '1111' : '0000');
    const final = await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
    assert.equal(final.players[0].payoutCents, 200);
    assert.equal(final.players[1].active, false);
});

test('Memory Royale pays only the closest player when everyone left misses', async t => {
    t.mock.method(crypto, 'randomInt', () => 0);
    const { host, guest, wallet, snapshot, play } = await startParty(t, 'memory_royale', { memoryPreviewMs: 20 });
    const recall = await host.wait(m => snapshot(m) && m.state === GAME_STATES.SELECT_ANSWER);
    play(host, recall, '011');
    play(guest, recall, '001');
    const final = await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
    assert.deepEqual(final.players.map(p => p.payoutCents), [0, 200]);
    assert.deepEqual(final.players.map(p => p.winner), [false, true]);
    assert.equal(wallet.balance('Host'), 900);
    assert.equal(wallet.balance('Guest'), 1100);
});

test('card games draw the first seat at random', async t => {
    t.mock.method(crypto, 'randomInt', () => 0);
    const { connect } = await room(t);
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    await connect('Guest');
    host.pick('blackjack');
    await host.wait(m => m.type === 'blackjack_setup');
    host.send({ type: 'start_game', settings: {} });
    const first = await host.wait(m => m.type === 'blackjack_round');
    assert.deepEqual(first.hands.map(h => h.username), ['Guest', 'Host']);
});

for (const partyMode of ['flip', 'ink', 'word']) {
    test('Colour Rush scores ' + partyMode + ' and keeps settings on replay', async t => {
        const { host, guest, snapshot, first, play } = await startParty(t, 'colour_rush', { rushReadyMs: 50 },
            { partyMode, maxRounds: 1 });
        assert.equal(first.state, GAME_STATES.WAITING);
        assert.equal(first.word, undefined);
        assert.equal(first.ink, undefined);
        assert.equal(first.rule, undefined);
        const turn = await host.wait(m => snapshot(m) && m.state === GAME_STATES.SELECT_ANSWER);
        assert.equal(turn.round, 1);
        if (partyMode !== 'flip') assert.equal(turn.rule, partyMode);
        const answer = turn[turn.rule];
        play(host, turn, answer);
        play(guest, turn, answer === 'red' ? 'green' : 'red');
        const final = await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
        assert.ok(final.players[0].score > 0 && final.players[0].score <= 1000);
        assert.equal(final.players[1].score, -250);
        assert.equal(final.players[0].payoutCents, 200);
        host.next('again');
        const replay = await host.wait(snapshot);
        assert.equal(replay.partyMode, partyMode);
        assert.equal(replay.maxRounds, 1);
    });
}

for (const [gameId, roundType] of [['rps_royale', 'party_round'], ['blackjack', 'blackjack_round']]) {
    test(`a departing visitor or player does not cancel a ${gameId} match that others are still playing`, async t => {
        const { connect } = await room(t, { timings: { reconnectGraceMs: 40, partyTurnMs: 5000, blackjackTurnMs: 5000 } });
        const host = await connect('Host');
        await host.wait(m => m.type === 'game_list');
        await connect('Guest');
        const third = await connect('Third');
        host.pick(gameId);
        await host.wait(m => m.state === GAME_STATES.SETUP);
        host.send({ type: 'start_game', settings: {} });
        await host.wait(m => m.type === roundType);

        const visitor = await connect();
        await host.wait(m => m.type === 'player_list' && m.players.length === 4);
        host.clear();
        visitor.socket.close();
        third.socket.close();
        await host.wait(m => m.type === 'player_list' && m.players.length === 2);
        // A command that is always refused marks the point where any cancellation would have arrived.
        host.send({ type: 'set_username', username: 'Host', resumeToken: '' });
        const next = await host.wait(m => m.type === 'game_list' || m.type === 'protocol_error');
        assert.equal(next.type, 'protocol_error');
    });
}

test('a match is refunded and closed once nobody who entered it remains', async t => {
    const { host, guest, connect, wallet } = await startParty(t, 'rps_royale', { reconnectGraceMs: 40, partyTurnMs: 5000 });
    assert.equal(wallet.balance('Host'), 900);
    const viewer = await connect('Viewer');
    host.socket.close();
    guest.socket.close();
    await viewer.wait(m => m.type === 'game_list');
    assert.equal(wallet.balance('Host'), 1000);
    assert.equal(wallet.balance('Guest'), 1000);
});

test('a failed Colours start leaves an unnamed visitor able to join', async t => {
    const { connect, port } = await room(t);
    const host = await connect('Host');
    await host.wait(m => m.type === 'game_list');
    const visitor = await peer(port);
    host.pick('colours');
    await host.wait(m => m.type === 'colours_setup');
    host.send({ type: 'start_game', settings: {} });
    const failed = await host.wait(m => m.type === 'colours_setup' && m.error);
    assert.match(failed.error, /positive balance/);
    visitor.send({ type: 'set_username', username: 'Late', resumeToken: '' });
    const reply = await visitor.wait(m => m.type === 'session' || m.type === 'protocol_error');
    assert.equal(reply.type, 'session');
});

test('guests see which game is being set up after the leader reopens the settings', async t => {
    const { host, guest, first, play, snapshot } = await startParty(t, 'rps_royale');
    play(host, first, 'rock');
    play(guest, first, 'paper');
    await host.wait(m => snapshot(m) && m.state === GAME_STATES.GAME_OVER);
    await guest.wait(m => m.type === 'player_list' && m.players.some(p => p.status === 'Voting'));
    guest.clear();
    host.next('settings');
    const list = await guest.wait(m => m.type === 'player_list' && m.room.setupName);
    assert.equal(list.room.setupName, 'Rock Paper Scissors Royale');
    assert.ok(list.players.every(p => p.status !== 'Voting'));
});

test('a late categories or playlist response keeps the reason a start was rejected', async t => {
    const pending = [];
    const later = value => () => new Promise(resolve => pending.push(() => resolve(value)));
    const { connect } = await room(t, {
        spotify: mockSpotify({ getUserPlaylists: later([{ name: 'Mix', playlistID: playlistId }]) }),
        triviaApi: { ...trivia, getTriviaSetupPayload: later(trivia.buildTriviaSetupPayload([{ id: 9, name: 'General' }])) },
    });
    const host = await connect('Host');
    for (const [gameId, type, list] of [['trivia', 'trivia_setup', 'categories'], ['spotify', 'playlist_list', 'playlists']]) {
        await host.wait(m => m.type === 'game_list');
        host.pick(gameId);
        await host.wait(m => m.type === type);
        host.send({ type: 'start_game', settings: { maxRounds: 9999, playlistId } });
        const rejected = await host.wait(m => m.type === type && m.error);
        pending.shift()();
        const loaded = await host.wait(m => m.type === type && m[list].some(entry => entry.name === 'General' || entry.name === 'Mix'));
        assert.equal(loaded.error, rejected.error);
        host.send({ type: 'new_game' });
    }
});
