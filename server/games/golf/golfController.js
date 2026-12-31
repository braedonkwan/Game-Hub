const crypto = require('node:crypto');
const { GAME_STATES } = require('../../constants');
const { playerKey, shuffleArray } = require('../../utils');
const { MIN_TABLE_PLAYERS, MAX_TABLE_PLAYERS } = require('../../../shared/games.mjs');
const { AIM_SECONDS, COURSES, DEFAULT_HOLES, MAX_HOLES, MAX_PUTTS, MISSED_HOLE_STROKES } = require('../../../shared/golfCourses.mjs');
const { rollBalls } = require('../../../shared/golf.mjs');
const { createGameController } = require('../gameController');

const { SETUP, SELECT_ANSWER, WAITING, GAME_OVER } = GAME_STATES;
// Gives every browser time to receive the paths before the balls leave.
const LAUNCH_DELAY_MS = 250;

/**
 * Everyone aims at the same time, then every ball rolls at once. Balls never touch each other.
 * The course stands still while players aim, so the windmills and gates on screen are the ones they putt at.
 */
function createGolfController({ game, matchPlayers, openPot, broadcast, broadcastPlayers, isActiveClient,
    clearRoundTimeout, setRoundTimeout, settleGame, checkSessionWinner, updateClientState, resetToSetupWithError, timings = {} }) {
    let match, pot;
    const find = username => match?.players.find(p => playerKey(p.username) === playerKey(username));
    const course = () => COURSES[match.courses[match.hole]];
    const mayPutt = p => game.phase === SELECT_ANSWER && match.phase === 'aim' && p && !p.finished && !p.putt;

    function sendSetup(client, error) {
        updateClientState(client, SETUP, { type: 'golf_setup', ...(error ? { error } : {}) });
    }

    function sync(client, error) {
        if (![SELECT_ANSWER, GAME_OVER].includes(game.phase)) return false;
        const done = game.phase === GAME_OVER;
        updateClientState(client, done ? GAME_OVER : mayPutt(find(client.username)) ? SELECT_ANSWER : WAITING, {
            type: 'golf_round', roundId: game.roundId, course: match.courses[match.hole],
            hole: match.hole + 1, holes: match.courses.length,
            // Only the holes reached so far, so nobody learns what is coming.
            pars: match.courses.slice(0, match.hole + 1).map(index => COURSES[index].par), phase: match.phase, clock: match.clock,
            startedAt: match.startedAt, deadlineAt: match.deadlineAt, serverSentAt: Date.now(), potCents: pot.total,
            ...(match.phase === 'roll' ? { seconds: match.seconds } : {}), ...(error ? { error } : {}),
            players: match.players.map(p => ({
                username: p.username, x: p.x, y: p.y, putts: p.putts, total: p.card.reduce((sum, n) => sum + n, 0),
                card: p.card, finished: p.finished, holed: p.holed, locked: Boolean(p.putt),
                winner: Boolean(p.winner), payoutCents: p.payoutCents ?? 0,
                ...(match.phase === 'roll' && p.roll ? { path: p.roll.path, putt: p.roll.result } : {}),
            })),
        });
        return true;
    }

    function publish() {
        broadcast(c => isActiveClient(c) && c.username, c => sync(c));
        broadcastPlayers();
    }

    function schedule(phase, delay, duration, next) {
        clearRoundTimeout();
        const token = game.roundId = crypto.randomUUID();
        match.phase = phase;
        match.startedAt = Date.now() + delay;
        match.deadlineAt = match.startedAt + duration;
        setRoundTimeout(() => {
            if (game.roundId === token && game.phase === SELECT_ANSWER) next();
        }, delay + duration);
        publish();
    }

    function beginHole() {
        match.clock = crypto.randomInt(20000) / 1000;
        for (const p of match.players) {
            [p.x, p.y] = course().tee;
            Object.assign(p, { putts: 0, finished: false, holed: false, putt: null, roll: null });
        }
        beginAim();
    }

    /** Players who left the room do not hold up the table. */
    const everyoneReady = () => !match.players.some(p => !p.away && !p.finished && !p.putt);

    function beginAim() {
        if (everyoneReady()) return rollPutts();
        schedule('aim', 0, timings.golfAimMs ?? AIM_SECONDS * 1000, rollPutts);
    }

    function rollPutts() {
        const rolling = match.players.filter(p => !p.finished);
        const { seconds, rolls } = rollBalls(course(), rolling, match.clock);
        rolling.forEach((p, i) => { p.roll = rolls[i]; });
        match.seconds = seconds;
        // Nothing moved, so there is nothing to watch.
        if (!seconds) return finishPutts();
        schedule('roll', timings.golfLaunchMs ?? LAUNCH_DELAY_MS, timings.golfRollMs ?? seconds * 1000 + 900, finishPutts);
    }

    function finishPutts() {
        // Obstacles stay where this roll left them.
        match.clock += match.seconds;
        for (const p of match.players) {
            if (p.finished) continue;
            p.putts++;
            p.x = p.roll.x;
            p.y = p.roll.y;
            p.holed = p.roll.result === 'holed';
            p.finished = p.holed || p.putts >= MAX_PUTTS;
            if (p.finished) p.card.push(p.holed ? p.putts : MISSED_HOLE_STROKES);
            p.putt = p.roll = null;
        }
        if (!match.players.every(p => p.finished)) return beginAim();
        if (match.hole + 1 === match.courses.length) return finish();
        schedule('result', 0, timings.golfResultMs ?? 5000, () => {
            match.hole++;
            beginHole();
        });
    }

    function finish() {
        clearRoundTimeout();
        game.roundId = crypto.randomUUID();
        match.phase = 'result';
        const total = p => p.card.reduce((sum, n) => sum + n, 0);
        const best = Math.min(...match.players.map(total));
        const winners = match.players.filter(p => total(p) === best);
        for (const p of winners) {
            p.winner = true;
            p.score = 1; // Winners share the pot equally.
        }
        pot.update(winners, true);
        if (!settleGame('mini_golf')) return;
        game.phase = GAME_OVER;
        publish();
        checkSessionWinner('Mini Golf won by ' + winners.map(p => p.username).join(', ') + '.');
    }

    function start(predicate, holes = DEFAULT_HOLES) {
        if (!Number.isInteger(holes) || holes < 1 || holes > MAX_HOLES) {
            return resetToSetupWithError('Choose 1 to ' + MAX_HOLES + ' holes.');
        }
        const names = matchPlayers(predicate);
        if (names.length < MIN_TABLE_PLAYERS || names.length > MAX_TABLE_PLAYERS) {
            return resetToSetupWithError(`Mini Golf needs ${MIN_TABLE_PLAYERS} to ${MAX_TABLE_PLAYERS} players.`);
        }
        pot = openPot(names);
        if (!pot) return resetToSetupWithError('Check the buy-in and balances.');
        match = {
            // A short match draws random holes and still runs from gentle to hard.
            courses: shuffleArray([...COURSES.keys()], length => crypto.randomInt(length)).slice(0, holes).sort((a, b) => a - b),
            hole: 0, players: names.map(username => ({ username, card: [], away: false })),
        };
        game.phase = SELECT_ANSWER;
        beginHole();
    }

    function handleAnswer(client, command, receivedAt) {
        const p = find(client.username);
        if (command.type !== 'golf_putt' || command.roundId !== game.roundId || !mayPutt(p) || receivedAt >= match.deadlineAt) return;
        p.putt = { angle: command.angle, power: command.power };
        if (everyoneReady()) rollPutts();
        else publish();
    }

    return createGameController({
        answerTypes: ['golf_putt'], usesBuyIn: true, directReplay: true,
        sendSetup, sync, handleAnswer,
        setup: (_, settings, predicate) => start(predicate, settings.maxRounds),
        replay: (_, predicate) => start(predicate, match.courses.length),
        hasPlayer: username => Boolean(find(username)),
        isEntrant: client => Boolean(find(client.username)),
        onJoin(client) {
            const p = find(client.username);
            if (p) p.away = false;
        },
        onRemove(client) {
            const p = find(client.username);
            if (!p || game.phase !== SELECT_ANSWER) return;
            p.away = true;
            if (match.phase === 'aim' && everyoneReady()) rollPutts();
        },
    });
}

module.exports = { createGolfController };
