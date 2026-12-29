const crypto = require('node:crypto');
const { GAME_STATES } = require('../../constants');
const { playerKey, shuffleArray } = require('../../utils');
const { MIN_TABLE_PLAYERS, MAX_TABLE_PLAYERS, MAX_DECKS, DEFAULT_DECKS, MAX_SHUFFLE_EVERY, DEFAULT_SHUFFLE_EVERY } = require('../../../shared/games.mjs');
const { createGameController } = require('../gameController');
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
            hands: hands.map(({ username, cards, result, finished, payoutCents, winner }) => {
                const hidden = !done && playerKey(username) !== playerKey(client.username);
                return {
                    username, cards: hidden ? cards.slice(1) : cards, total: hidden ? null : total(cards),
                    // Opponents learn that a turn ended, never that a hand is settled or why.
                    result: hidden ? (finished ? 'Finished' : '') : result,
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

    // A bust, a 21 or a natural keeps its own label, but its player still ends the turn like anyone else.
    function endTurn(result) {
        current.finished = true;
        current.result ||= result;
        advance();
    }

    function advance() {
        clearRoundTimeout();
        const id = game.roundId = crypto.randomUUID();
        current = hands.find(hand => !hand.finished);
        if (!current) return finish();
        deadlineAt = Date.now() + turnMs;
        setRoundTimeout(() => {
            if (game.roundId !== id) return;
            endTurn('Auto-stand');
        }, turnMs);
        publish();
    }

    function deal(predicate) {
        const entrants = matchPlayers(predicate);
        if (entrants.length < MIN_TABLE_PLAYERS || entrants.length > MAX_TABLE_PLAYERS) {
            return resetToSetupWithError(`${name} needs ${MIN_TABLE_PLAYERS} to ${MAX_TABLE_PLAYERS} players.`);
        }
        // A new shoe draws random seats. Later hands rotate them and put new arrivals at the end.
        const remaining = new Map(entrants.map(name => [playerKey(name), name]));
        const names = [];
        if (shoe.round) {
            for (const hand of [...hands.slice(1), hands[0]]) {
                const key = playerKey(hand.username);
                if (remaining.has(key)) names.push(remaining.get(key));
                remaining.delete(key);
            }
        }
        const unseated = [...remaining.values()];
        names.push(...(shoe.round ? unseated : shuffleArray(unseated, length => crypto.randomInt(length))));
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and player balances.');
        shoe.begin(names.length);
        hands = names.map(username => ({ username, cards: [], result: '', finished: false }));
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
        if (command.move === 'stand') return endTurn('Stand');
        // A settled hand takes no more cards.
        if (current.result) return;
        current.cards.push(shoe.draw());
        current.result = status(current.cards);
        // Every Baccarat draw ends the turn, so moving straight on gives nothing away.
        if (rules.drawEndsTurn) return endTurn('Drew');
        advance();
    }

    const hasPlayer = username => Boolean(hands?.some(hand => playerKey(hand.username) === playerKey(username)));

    return createGameController({
        answerTypes: [id + '_move'], usesBuyIn: true, directReplay: true,
        sendSetup, sync, handleAnswer,
        setup(client, settings, predicate) {
            shoe = createShoe(settings.decks ?? DEFAULT_DECKS, settings.shuffleEvery ?? DEFAULT_SHUFFLE_EVERY);
            if (!shoe) return sendSetup(client, `Choose 1–${MAX_DECKS} decks and 1–${MAX_SHUFFLE_EVERY} turns between shuffles.`);
            return deal(predicate);
        },
        replay: (client, predicate) => deal(predicate),
        hasPlayer,
        // Anyone dealt in stays an entrant. Their hand stands on its own if they leave.
        isEntrant: client => hasPlayer(client.username),
    });
}

module.exports = { createCardTableController };
