const crypto = require('node:crypto');
const { GAME_STATES } = require('../../constants');
const { playerKey, shuffleArray } = require('../../utils');
const { MIN_TABLE_PLAYERS, MAX_TABLE_PLAYERS } = require('../../../shared/games.mjs');
const { MAZES } = require('../../../shared/chompMazes.mjs');
const { CHOMP_ROUND_SECONDS, DEFAULT_CHOMP_ROUNDS, MAX_CHOMP_ROUNDS } = require('../../../shared/chomp.mjs');
const { createGameController } = require('../gameController');
const { createChompWorld } = require('./chompWorld');

const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;
const FRAME_MS = 50;
// A stalled server slows the game down instead of jumping everyone across the maze.
const MAX_STEP_SECONDS = 0.25;
const emptyTally = () => ({ ghosts: 0, steals: 0, caught: 0 });

/** Everyone plays at once. The server runs the maze and streams it, and browsers only send turns. */
function createChompController({ game, matchPlayers, openPot, broadcast, broadcastPlayers, isActiveClient,
    clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner, updateClientState, resetToSetupWithError,
    timings = {}, now = Date.now }) {
    let match, pot;
    const find = username => match?.players.find(p => playerKey(p.username) === playerKey(username));
    const randomInt = length => crypto.randomInt(length);
    const steering = player => game.phase === SELECT_ANSWER && match.phase !== 'result' && Boolean(player);
    const roundMs = timings.chompRoundMs ?? CHOMP_ROUND_SECONDS * 1000;
    const toViewers = send => broadcast(c => isActiveClient(c) && c.username, send);

    function sendSetup(client, error) {
        updateClientState(client, SETUP, { type: 'chomp_setup', ...(error ? { error } : {}) });
    }

    function sync(client) {
        if (![SELECT_ANSWER, GAME_OVER].includes(game.phase)) return false;
        const state = game.phase === GAME_OVER ? GAME_OVER : steering(find(client.username)) ? SELECT_ANSWER : WAITING;
        updateClientState(client, state, {
            type: 'chomp_round', roundId: game.roundId, maze: match.mazes[match.round], round: match.round + 1,
            rounds: match.mazes.length, phase: match.phase, startedAt: match.startedAt, deadlineAt: match.deadlineAt,
            serverSentAt: now(), potCents: pot.total, view: match.world.view(),
            players: match.players.map(p => ({ username: p.username, score: p.score, gained: p.score - p.before, tally: p.tally,
                winner: Boolean(p.winner), payoutCents: p.payoutCents ?? 0 })),
        });
        return true;
    }

    function publish() {
        toViewers(client => sync(client));
        broadcastPlayers();
    }

    function enter(phase, duration) {
        clearRoundTimeout();
        match.phase = phase;
        match.startedAt = now();
        match.deadlineAt = match.startedAt + duration;
        publish();
    }

    function beginRound() {
        // The countdown and the round share an ID, so a turn pressed early still counts.
        game.roundId = crypto.randomUUID();
        for (const p of match.players) p.before = p.score;
        match.world = createChompWorld({ maze: match.mazes[match.round], players: match.players, randomInt, roundSeconds: roundMs / 1000 });
        const readyMs = timings.chompReadyMs ?? 4000;
        enter('ready', readyMs);
        setRoundTimeout(play, readyMs);
    }

    function play() {
        enter('play', roundMs);
        match.steppedAt = match.startedAt;
        setRoundTimeout(runFrame, FRAME_MS);
    }

    /** Counts what each player did over the whole match, for the final table. */
    function keepTally(events) {
        for (const { kind, player, rival } of events) {
            const { tally } = match.players[player];
            if (kind === 'ghost') tally.ghosts++;
            if (kind === 'caught') tally.caught++;
            if (kind !== 'steal') continue;
            tally.steals++;
            match.players[rival].tally.caught++;
        }
    }

    function runFrame() {
        const at = Math.min(now(), match.deadlineAt);
        match.world.step(Math.min((at - match.steppedAt) / 1000, MAX_STEP_SECONDS));
        match.steppedAt = at;
        const events = match.world.takeEvents();
        keepTally(events);
        const frame = { type: 'chomp_frame', roundId: game.roundId, ...match.world.view(), events };
        toViewers(client => updateClientState(client, client.state, frame));
        if (at >= match.deadlineAt) return finishRound();
        setRoundTimeout(runFrame, Math.min(FRAME_MS, match.deadlineAt - at));
    }

    function finishRound() {
        if (match.round + 1 === match.mazes.length) return finish();
        const resultMs = timings.chompResultMs ?? 6000;
        enter('result', resultMs);
        setRoundTimeout(() => {
            match.round++;
            beginRound();
        }, resultMs);
    }

    function finish() {
        clearRoundTimeout();
        match.phase = 'result';
        const best = Math.max(...match.players.map(p => p.score));
        const winners = match.players.filter(p => p.score === best);
        for (const p of winners) p.winner = true;
        pot.update(match.players, true);
        if (!settleGame('chomp')) return;
        game.phase = GAME_OVER;
        publish();
        checkSessionWinner('Chomp won by ' + winners.map(p => p.username).join(', ') + '.');
    }

    function start(predicate, rounds = DEFAULT_CHOMP_ROUNDS) {
        if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_CHOMP_ROUNDS) {
            return resetToSetupWithError(`Choose 1 to ${MAX_CHOMP_ROUNDS} rounds.`);
        }
        const names = matchPlayers(predicate);
        if (names.length < MIN_TABLE_PLAYERS || names.length > MAX_TABLE_PLAYERS) {
            return resetToSetupWithError(`Chomp needs ${MIN_TABLE_PLAYERS} to ${MAX_TABLE_PLAYERS} players.`);
        }
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and balances.');
        match = {
            mazes: shuffleArray([...MAZES.keys()], randomInt).slice(0, rounds), round: 0,
            players: names.map(username => ({ username, score: 0, before: 0, tally: emptyTally(), away: false })),
        };
        game.phase = SELECT_ANSWER;
        beginRound();
    }

    function setAway(client, away) {
        const p = find(client.username);
        if (p && game.phase === SELECT_ANSWER) match.world.setAway(p, away);
    }

    return createGameController({
        answerTypes: ['chomp_steer'], usesBuyIn: true, directReplay: true,
        sendSetup, sync,
        setup: (_, settings, predicate) => start(predicate, settings.maxRounds),
        replay: (_, predicate) => start(predicate, match.mazes.length),
        hasPlayer: username => Boolean(find(username)),
        isEntrant: client => Boolean(find(client.username)),
        handleAnswer(client, command) {
            const p = find(client.username);
            if (command.type === 'chomp_steer' && command.roundId === game.roundId && steering(p)) match.world.steer(p, command.heading);
        },
        onJoin: client => setAway(client, false),
        onDisconnect: client => setAway(client, true),
        onRemove: client => setAway(client, true),
    });
}

module.exports = { createChompController };
