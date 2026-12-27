const { randomUUID } = require('node:crypto');
const { GAME_STATES } = require('./constants');
const { playerKey } = require('./utils');
const { createShoe } = require('./cardShoe');
const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;

function createCardTableController({ rules, game, matchPlayers, openPot, broadcast, broadcastPlayers,
    isActiveClient, clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner,
    updateClientState, resetToSetupWithError, turnMs = 20000 }) {
    const { id, name, total, status, showdown } = rules;
    let shoe, hands, pot, current, deadlineAt;

    function sendSetup(client, error) {
        updateClientState(client, SETUP, { type: id + '_setup', ...(error ? { error } : {}) });
    }

    function sync(client) {
        if (![SELECT_ANSWER, GAME_OVER].includes(game.phase)) return false;
        const done = game.phase === GAME_OVER;
        const mine = playerKey(client.username) === playerKey(current?.username);
        updateClientState(client, done ? GAME_OVER : mine ? SELECT_ANSWER : WAITING, {
            type: id + '_round', roundId: game.roundId, round: shoe.round, decks: shoe.decks,
            shuffleEvery: shoe.shuffleEvery, sinceShuffle: shoe.sinceShuffle,
            current: current?.username ?? null,
            deadlineAt, serverSentAt: Date.now(), potCents: pot.total,
            hands: hands.map(({ username, cards, result, payoutCents, winner }) => {
                const hidden = !done && playerKey(username) !== playerKey(client.username);
                return {
                    username, cards: hidden ? cards.slice(1) : cards, total: hidden ? null : total(cards),
                    result: hidden && result ? 'Finished' : result,
                    winner: Boolean(winner), payoutCents: payoutCents ?? 0,
                };
            }),
        });
        return true;
    }

    function publish() {
        broadcast(c => isActiveClient(c) && c.username, sync);
        broadcastPlayers();
    }

    function finish() {
        const winners = showdown(hands, pot);
        for (const hand of hands) shoe.discard(hand.cards);
        if (!settleGame(id)) return;
        game.phase = GAME_OVER;
        deadlineAt = 0;
        publish();
        checkSessionWinner(name + ' winners: ' + winners.map(h => h.username).join(', ') + '.');
    }

    function advance() {
        clearRoundTimeout();
        const id = game.roundId = randomUUID();
        current = hands.find(hand => !hand.result);
        if (!current) return finish();
        deadlineAt = Date.now() + turnMs;
        setRoundTimeout(() => {
            if (game.roundId !== id) return;
            current.result = 'Auto-stand';
            advance();
        }, turnMs);
        publish();
    }

    function deal(predicate) {
        const entrants = matchPlayers(predicate);
        if (entrants.length < 2 || entrants.length > 8) return resetToSetupWithError(name + ' needs 2 to 8 players.');
        // Preserve seat order across reconnects and put new arrivals at the end.
        const remaining = new Map(entrants.map(name => [playerKey(name), name]));
        const names = [];
        if (shoe.round) {
            for (const hand of [...hands.slice(1), hands[0]]) {
                const key = playerKey(hand.username);
                if (remaining.has(key)) names.push(remaining.get(key));
                remaining.delete(key);
            }
        }
        names.push(...remaining.values());
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and player balances.');
        shoe.begin(names.length);
        hands = names.map(username => ({ username, cards: [], result: '' }));
        for (let i = 0; i < 2; i++) {
            for (const hand of hands) hand.cards.push(shoe.draw());
        }
        for (const hand of hands) {
            hand.result = status(hand.cards);
        }
        game.phase = SELECT_ANSWER;
        advance();
    }

    function handleAnswer(client, command, receivedAt) {
        if (command.type !== id + '_move' || game.phase !== SELECT_ANSWER ||
            command.roundId !== game.roundId || receivedAt >= deadlineAt ||
            playerKey(current.username) !== playerKey(client.username)) return;
        if (command.move === 'stand') current.result = 'Stand';
        else {
            current.cards.push(shoe.draw());
            current.result = status(current.cards);
        }
        advance();
    }

    return {
        answerTypes: [id + '_move'], usesBuyIn: true, directReplay: true,
        sendSetup, sync, handleAnswer,
        setup(client, settings, predicate) {
            shoe = createShoe(settings.decks ?? 6, settings.shuffleEvery ?? 5);
            if (!shoe) return sendSetup(client, 'Choose 1–8 decks and 1–100 turns between shuffles.');
            return deal(predicate);
        },
        replay: (client, predicate) => deal(predicate),
        hasPlayer: name => hands?.some(hand => playerKey(hand.username) === playerKey(name)),
        canAdvance: () => false,
        advance() {}, onJoin() {}, onDisconnect() {}, onRemove() {},
    };
}

module.exports = { createCardTableController };
