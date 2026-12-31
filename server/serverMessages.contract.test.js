const test = require('node:test');
const assert = require('node:assert/strict');
const { serverEventDefinitions, encodeServerMessage, validateServerMessage } = require('../shared/serverMessages.mjs');
const { buildGameCatalog } = require('./games/gameCatalog');
const { buildSpotifySetupPayload } = require('./games/spotify/spotifySetup');
const { buildTriviaSetupPayload, buildTriviaPayload, createTriviaState } = require('./games/trivia/trivia');
const { addRoundMetadata, buildRoundWaitingPayload, buildScoreboardPayload } = require('./games/quiz/roundPayload');
const { songSelection } = require('./games/spotify/spotifyGame');
const { createRoomWallet } = require('./room/roomWallet');
const { createMinesController } = require('./games/mines/minesController');
const { createColoursController } = require('./games/colours/coloursController');
const { createColoursState, buildColoursSetupPayload } = require('./games/colours/colours');
const { buildPlayerListPayload } = require('./room/playerRoster');
const { updateClientState } = require('./transport/wsTransport');

async function fixtures() {
    const roundInfo = { round: 1, roundId: 'contract-round', total: 2,
        roundStartedAt: 1000, answerDeadlineAt: 31000, serverSentAt: 1000 };
    const tracks = Array.from({ length: 4 }, (_, i) => ({ id: `track-${i}`, name: `Song ${i}`, artists: [{ name: 'Artist' }] }));
    const spotify = await songSelection(tracks, tracks[0]);
    const trivia = createTriviaState({ questions: [{ question: 'Ready?', type: 'boolean',
        correctAnswer: 'Yes', incorrectAnswers: ['No'], category: 'General', difficulty: 'easy' }] });
    const events = [];
    const wallet = createRoomWallet();
    const clients = new Map(['constructor', '__proto__'].map((username, id) => [id, {
        id, username, gameleader: id === 0, state: 2,
        ws: { readyState: 1, send: (frame) => events.push(JSON.parse(frame)) },
    }]));
    const names = [...clients.values()].map(({ username }) => username);
    for (const username of names) wallet.setBalance(username, 10000);
    let deadline;
    const context = {
        clients, wallet, timings: {}, session: { survival: false }, isActiveClient: () => true, updateClientState,
        matchPlayers: () => names, settleGame: () => true, checkSessionWinner() {}, broadcastPlayers() {},
        broadcast: (predicate, send) => clients.forEach((client) => { if (predicate(client)) send(client); }),
        clearRoundTimeout() {}, setRoundTimeout: (task) => { deadline = task; },
    };
    const game = { activeGameId: 'colours', colours: createColoursState() };
    const colours = createColoursController({ ...context, game });
    colours.sendSetup(clients.get(0));
    colours.setup(clients.get(0), {});
    const bettor = [...clients.values()].find(({ username }) => username === game.colours.bettorKey);
    colours.handleAnswer(bettor, { type: 'colours_bet', bets: { red: '1.00' } }, Date.now());
    deadline(); // The banker's turn runs out, which settles the round.
    const mines = createMinesController({ ...context, game: {} });
    mines.sendSetup(clients.get(0));
    mines.setup(clients.get(0), {});
    const table = rules => require('./games/cards/cardTableController').createCardTableController({
        rules,
        game: {}, matchPlayers: () => ['Host', 'Guest'], openPot: () => ({ total: 0, update() {} }),
        broadcast: (_, send) => send(clients.get(0)), broadcastPlayers() {},
        clearRoundTimeout() {}, setRoundTimeout() {}, settleGame: () => true, checkSessionWinner() {},
        updateClientState,
    });
    for (const rules of [require('./games/cards/blackjack'), require('./games/cards/baccarat')]) {
        const controller = table(rules);
        controller.sendSetup(clients.get(0));
        controller.setup(clients.get(0), {});
    }
    const golf = require('./games/golf/golfController').createGolfController({ ...context, game: {}, openPot: () => ({ total: 0 }) });
    golf.sendSetup(clients.get(0));
    golf.setup(clients.get(0), {});
    deadline(); // Nobody putted, so every ball stays on the tee.
    const chomp = require('./games/chomp/chompController').createChompController({ ...context, game: {}, openPot: () => ({ total: 0 }) });
    chomp.sendSetup(clients.get(0));
    chomp.setup(clients.get(0), {});
    deadline(); // The countdown ends.
    deadline(); // The first frame of play.
    const party = require('./games/party/partyController').createPartyController({
        id: 'liars_dice', name: "Liar's Dice", game: {}, matchPlayers: () => ['Host', 'Guest'],
        openPot: () => ({ total: 0 }), broadcast: (_, send) => send(clients.get(0)), broadcastPlayers() {},
        clearRoundTimeout() {}, setRoundTimeout() {}, updateClientState,
    });
    party.sendSetup(clients.get(0));
    party.setup(clients.get(0), {});
    return [
        { type: 'state', state: 4 }, { type: 'session', username: 'Host', resumeToken: 'opaque-session' },
        { type: 'username_error', message: 'Name is already in use.' },
        { type: 'protocol_error', message: 'Please retry.' },
        { type: 'game_list', games: buildGameCatalog() },
        buildSpotifySetupPayload([{ name: 'Mix', playlistID: 'a'.repeat(22) }]),
        buildTriviaSetupPayload([{ id: 9, name: 'General' }], { setupId: 'form-session' }),
        buildColoursSetupPayload(),
        addRoundMetadata(spotify.payload, roundInfo),
        addRoundMetadata(buildTriviaPayload({ trivia, round: 1, total: 2 }), roundInfo),
        buildRoundWaitingPayload({ gameId: 'spotify', roundInfo,
            selection: spotify.payload, answer: spotify.payload.options[0].id }),
        buildScoreboardPayload({ activeGameId: 'trivia', round: 1, roundId: roundInfo.roundId, maxRounds: 2,
            scoreboard: { 0: { username: 'Host', score: 1000 } }, trivia }),
        buildPlayerListPayload(clients, () => true),
        ...events,
    ];
}

test('every server event produced by the game factories satisfies the browser contract', async () => {
    const { parseSocketMessage } = await import('../client/src/utils/connection.js');
    const covered = new Set();
    for (const event of await fixtures()) {
        const encoded = encodeServerMessage(event);
        const wire = JSON.parse(encoded);
        covered.add(wire.type);
        assert.deepEqual(parseSocketMessage(encoded), wire);
        for (const field of Object.keys(serverEventDefinitions[wire.type].required)) {
            const incomplete = { ...wire };
            delete incomplete[field];
            assert.equal(parseSocketMessage(JSON.stringify(incomplete)), null);
            assert.throws(() => encodeServerMessage(incomplete), TypeError);
        }
        const unexpected = { ...wire, unexpected: true };
        assert.equal(parseSocketMessage(JSON.stringify(unexpected)), null);
        assert.throws(() => encodeServerMessage(unexpected), TypeError);
    }
    assert.deepEqual([...covered].sort(), Object.keys(serverEventDefinitions).sort());
});

test('round waiting rejects other players’ answers and correctness flags', async () => {
    const event = (await fixtures()).find(({ type }) => type === 'round_waiting');
    assert.equal(validateServerMessage({ ...event, answers: ['Song 0'] }), null);
    assert.equal(validateServerMessage({ ...event, lockedAnswer: { ...event.lockedAnswer, correct: true } }), null);
});

test('question schemas reject leaked answer fields, malformed options and missing round IDs', async () => {
    const questions = (await fixtures()).filter((event) => ['spotify_question', 'trivia_question'].includes(event.type));
    for (const question of questions) {
        for (const invalid of [
            { ...question, correctOptionId: question.options[0].id },
            { ...question, currentTrack: question.options[0] },
            { ...question, options: question.options.map((option) => ({ ...option, correct: true })) },
            { ...question, options: question.options.map(() => question.options[0]) },
            { ...question, roundId: '' }, { ...question, state: 999 },
        ]) {
            assert.equal(validateServerMessage(invalid), null);
            assert.throws(() => encodeServerMessage(invalid), TypeError);
        }
    }
});

test('legacy strings, unknown events and invalid numeric fields cannot cross the server transport', () => {
    for (const invalid of ['state 4', null, [], { type: 'unknown' },
        { type: 'state', state: '4' }, { type: 'state', state: NaN },
        { type: 'player_list', players: [{ username: 'Host' }] }]) {
        assert.equal(validateServerMessage(invalid), null);
        assert.throws(() => encodeServerMessage(invalid), TypeError);
    }
});
