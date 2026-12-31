const test = require('node:test');
const assert = require('node:assert/strict');
const { parseClientMessage, MAX_MESSAGE_BYTES } = require('./transport/messages');
const { commandDefinitions, encodeCommand } = require('../shared/protocol.mjs');

test('every command built by the client satisfies the server contract', async () => {
    const client = await import('../shared/clientMessages.mjs');
    const messages = [
        client.buildUsernameMessage({ username: 'Player', resumeToken: 'session-token' }),
        client.buildVoteMessage('mines'), client.buildVoteMessage(),
        client.buildStartGameMessage({ maxRounds: 5, playlistId: 'a'.repeat(22), guessSeconds: 30 }),
        client.buildStartGameMessage({ category: 'any', difficulty: 'medium', type: 'multiple' }),
        client.buildStartGameMessage({ betSeconds: 30 }),
        client.buildGuessMessage({ id: 'opaque', name: 'Never transmitted' }, 'round'),
        client.buildTriviaAnswerMessage('opaque', 'round'), client.buildReadyMessage('round'),
        client.buildColoursBetMessage({ red: '0.50', blue: '' }, 'bet-phase'),
        client.buildColoursChoiceMessage('red', 'choice-phase'),
        client.buildDiceBid(2, 5, 'turn'), client.buildPartyMove('cash_out', 'flight'),
        client.buildBaccaratMove('draw', 'hand'), client.buildGolfPutt(-0.5, 0.7, 'putt'),
        client.buildChompSteer(3, 'maze'),
        client.buildBlackjackMove('hit', 'hand'),
        client.buildMinesPassMessage('pass-turn'),
        client.buildMinesPickMessage(0, 'mine-turn'),
        client.buildModeMessage('earn'), client.buildEntryMessage(1200),
        client.buildSetReadyMessage(true), client.END_SESSION,
        client.buildNextVoteMessage('again'), client.NEW_GAME_MESSAGE,
    ];
    const covered = new Set();
    for (const encoded of messages) {
        const message = JSON.parse(encoded);
        covered.add(message.type);
        assert.deepEqual(parseClientMessage(Buffer.from(encoded)), message);
        assert.equal(parseClientMessage(Buffer.from(encoded), true), null);
        assert.equal(parseClientMessage(Buffer.from(JSON.stringify({ ...message, unexpected: true }))), null);
        const schema = commandDefinitions[message.type];
        for (const field of Object.keys(schema.required)) {
            const incomplete = { ...message };
            delete incomplete[field];
            assert.equal(parseClientMessage(Buffer.from(JSON.stringify(incomplete))), null);
        }
    }
    assert.deepEqual([...covered].sort(), Object.keys(commandDefinitions).sort());
});

test('client and server reject malformed, stale-shaped and oversized commands consistently', () => {
    for (const [type, fields] of [
        ['baccarat_move', { roundId: 'hand', move: 'hit' }],
        ['answer', { roundId: '', optionId: 'opaque' }], ['ready', {}],
        ['start_game', { settings: { maxRounds: '5' } }],
        ['start_game', { settings: { difficulty: 'impossible' } }],
        ['vote_next', { choice: 'quit' }], ['set_ready', { ready: 1 }],
        ['colours_choice', { roundId: 'round', colour: 'pink' }],
        ['set_username', { username: '🎵'.repeat(24) }],
    ]) {
        assert.throws(() => encodeCommand(type, fields), TypeError);
        assert.equal(parseClientMessage(Buffer.from(JSON.stringify({ type, ...fields }))), null);
    }
    assert.equal(parseClientMessage(Buffer.alloc(MAX_MESSAGE_BYTES + 1)), null);
});
