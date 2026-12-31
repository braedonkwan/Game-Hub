const { MAZES } = require('../../../shared/chompMazes.mjs');
const {
    CAUGHT_POINTS, CHOMP_ROUND_SECONDS, FRENZY_SECONDS, FRUIT_POINTS, GHOST_SPEED, GHOST_STYLES, HEADINGS, PELLET_POINTS,
    POWER_POINTS, POWER_SECONDS, STEAL_POINTS, STILL, advance, canLeave, distance, ghostPoints, nextTile, opposite, packPellets, playerSpeed, steer, tileAt, tilePosition,
} = require('../../../shared/chomp.mjs');
const { shuffleArray } = require('../../utils');

const STEP_SECONDS = 0.05;
const TOUCHING = 0.6;
const OUT_SECONDS = 2.5;
const SAFE_SECONDS = 2;
const GHOST_OUT_SECONDS = 4;
const POWER_REGROW_SECONDS = 20;
// Ghosts turn and run from a powered player this close.
const FLEE_TILES = 6;
const FRUIT_TIMES = [15, 35];
const FRUIT_SECONDS = 10;

/** More mouths need more food, so pellets grow back faster at a full table. */
const regrowSeconds = players => Math.max(8, 64 / players);

/**
 * One round in one maze. Scores live on the players and carry over between rounds.
 * @param {{ maze: number, players: any[], randomInt: (length: number) => number, roundSeconds?: number }} options
 */
function createChompWorld({ maze: mazeIndex, players, randomInt, roundSeconds = CHOMP_ROUND_SECONDS }) {
    const maze = MAZES[mazeIndex];
    const pelletIndex = new Map(maze.pellets.map((tile, index) => [tile, index]));
    /** When each eaten pellet grows back, or 0 while it is there. */
    const regrowAt = maze.pellets.map(() => 0);
    const regrow = regrowSeconds(players.length);
    let time = 0, turnOrder = 0, events = [], fruitEaten = 0;

    // A mirrored pair of starts is filled before the next pair, so two players begin level.
    const pairs = shuffleArray([0, 2, 4, 6], randomInt);
    const starts = pairs.flatMap(pair => shuffleArray([pair, pair + 1], randomInt)).map(index => maze.starts[index]);
    const seats = shuffleArray([...players], randomInt);
    const ghosts = GHOST_STYLES.map((style, index) => ({ style, home: maze.den[index % maze.den.length] }));

    const openings = (x, y) => [0, 1, 2, 3].filter(heading => canLeave(maze, x, y, heading));
    const inMaze = player => !player.away && player.outUntil <= time;
    const powered = player => player.powerUntil > time;
    const inFrenzy = () => time >= roundSeconds - FRENZY_SECONDS;
    const isSafe = player => player.safeUntil > time;
    const closest = (from, list) => list.reduce((best, entry) =>
        (!best || distance(from, entry) < distance(from, best) ? entry : best), null);

    function note(kind, player, points, rival) {
        events.push({ kind, player: players.indexOf(player), points, x: player.x, y: player.y,
            ...(rival ? { rival: players.indexOf(rival) } : {}) });
    }

    function place(player, tile, delay) {
        [player.x, player.y] = tilePosition(tile);
        Object.assign(player, { dir: STILL, want: STILL, powerUntil: 0, streak: 0, outUntil: time + delay, safeUntil: time + delay + SAFE_SECONDS });
    }

    /** Sends a player back to the start furthest from danger. */
    function respawn(player, delay) {
        const threats = [...ghosts.filter(ghost => ghost.outUntil <= time), ...players.filter(p => p !== player && inMaze(p) && powered(p))];
        const danger = tile => {
            const [x, y] = tilePosition(tile);
            return Math.min(...threats.map(threat => distance({ x, y }, threat)));
        };
        place(player, starts.reduce((best, tile) => (danger(tile) > danger(best) ? tile : best)), delay);
    }

    /** Ghosts choose one tile ahead, so every browser knows the turn before it happens. */
    function plan(ghost) {
        const [x, y] = nextTile(ghost);
        const exits = openings(x, y).filter(heading => heading !== opposite(ghost.dir));
        const after = heading => ({ x: x + HEADINGS[heading][0], y: y + HEADINGS[heading][1] });
        const towards = (target, sign) => exits.reduce((best, heading) =>
            (sign * distance(after(heading), target) < sign * distance(after(best), target) ? heading : best));

        const hunter = closest(ghost, players.filter(p => inMaze(p) && powered(p)));
        const prey = players.filter(p => inMaze(p) && !powered(p) && !isSafe(p));
        if (hunter && distance(ghost, hunter) < FLEE_TILES) ghost.want = towards(hunter, -1);
        else if (ghost.style === 'wander' || !prey.length) ghost.want = exits[randomInt(exits.length)];
        else {
            const near = closest(ghost, prey);
            const best = Math.max(...prey.map(p => p.score));
            const target = ghost.style === 'leader' ? closest(ghost, prey.filter(p => p.score === best)) : near;
            const [dx, dy] = ghost.style === 'ambush' && near.dir !== STILL ? HEADINGS[near.dir] : [0, 0];
            ghost.want = towards({ x: target.x + dx * 4, y: target.y + dy * 4 }, 1);
        }
    }

    function release(ghost, delay) {
        [ghost.x, ghost.y] = tilePosition(ghost.home);
        ghost.outUntil = time + delay;
        const exits = openings(ghost.x, ghost.y);
        ghost.dir = ghost.want = exits[randomInt(exits.length)];
        plan(ghost);
    }

    function eat(player) {
        const tile = tileAt(player.x, player.y);
        const index = pelletIndex.get(tile);
        if (tile === maze.fruit && fruitShown()) {
            fruitEaten = FRUIT_TIMES.findLastIndex(start => time >= start) + 1;
            player.score += FRUIT_POINTS;
            note('fruit', player, FRUIT_POINTS);
        }
        if (index === undefined || regrowAt[index]) return;
        const isPower = maze.power.has(tile);
        regrowAt[index] = time + (isPower ? POWER_REGROW_SECONDS : regrow);
        player.score += isPower ? POWER_POINTS : PELLET_POINTS * (inFrenzy() ? 2 : 1);
        if (!isPower) return;
        player.powerUntil = time + POWER_SECONDS;
        player.streak = 0;
        note('power', player, POWER_POINTS);
        for (const ghost of ghosts) {
            if (ghost.outUntil > time || distance(ghost, player) >= FLEE_TILES) continue;
            steer(maze, ghost, opposite(ghost.dir));
            plan(ghost);
        }
    }

    const fruitShown = () => FRUIT_TIMES.some((start, index) => index >= fruitEaten && time >= start && time < start + FRUIT_SECONDS);

    function touch() {
        for (const player of players) {
            for (const ghost of ghosts) {
                if (!inMaze(player) || ghost.outUntil > time || distance(player, ghost) >= TOUCHING) continue;
                if (powered(player)) {
                    const points = ghostPoints(player.streak++);
                    player.score += points;
                    note('ghost', player, points);
                    release(ghost, GHOST_OUT_SECONDS);
                } else if (!isSafe(player)) {
                    const lost = Math.min(CAUGHT_POINTS, player.score);
                    player.score -= lost;
                    note('caught', player, lost);
                    respawn(player, OUT_SECONDS);
                }
            }
        }
        for (const hunter of players) {
            for (const rival of players) {
                if (hunter === rival || !inMaze(hunter) || !inMaze(rival) || !powered(hunter) || powered(rival) || isSafe(rival)
                    || distance(hunter, rival) >= TOUCHING) continue;
                const stolen = Math.min(STEAL_POINTS, rival.score);
                hunter.score += stolen;
                rival.score -= stolen;
                note('steal', hunter, stolen, rival);
                respawn(rival, OUT_SECONDS);
            }
        }
    }

    function tick(seconds) {
        time += seconds;
        for (let i = 0; i < regrowAt.length; i++) {
            if (!regrowAt[i] || regrowAt[i] > time) continue;
            const [x, y] = tilePosition(maze.pellets[i]);
            // Nothing grows back under a waiting mouth.
            if (!players.some(p => inMaze(p) && distance(p, { x, y }) < 1.5)) regrowAt[i] = 0;
        }
        // Whoever moves first wins a shared pellet, so take turns at going first.
        turnOrder = (turnOrder + 1) % players.length;
        for (let i = 0; i < players.length; i++) {
            const player = players[(i + turnOrder) % players.length];
            if (inMaze(player)) advance(maze, player, playerSpeed(powered(player)) * seconds, () => eat(player));
        }
        for (const ghost of ghosts) {
            if (ghost.outUntil <= time) advance(maze, ghost, GHOST_SPEED * seconds, () => plan(ghost));
        }
        touch();
    }

    const left = until => Math.max(0, Math.round((until - time) * 1000));
    const round = value => Math.round(value * 1000) / 1000;
    const mover = ({ x, y, dir, want, outUntil }) => ({ x: round(x), y: round(y), dir, want, out: left(outUntil) });

    seats.forEach((player, index) => place(player, starts[index], 0));
    for (const ghost of ghosts) release(ghost, 0);

    return {
        steer(player, heading) {
            // A player waiting to return can line up a first move.
            if (!player.away) steer(maze, player, heading);
        },
        /** Lifts a disconnected player out of the maze so nothing can catch them. */
        setAway(player, away) {
            if (player.away === away) return;
            player.away = away;
            if (!away) respawn(player, 0);
        },
        step(seconds) {
            const ticks = Math.ceil(seconds / STEP_SECONDS);
            for (let i = 0; i < ticks; i++) tick(seconds / ticks);
        },
        view: () => ({
            players: players.map(p => ({ ...mover(p), score: p.score, power: left(p.powerUntil), safe: left(p.safeUntil), away: p.away })),
            ghosts: ghosts.map(mover),
            pellets: packPellets(regrowAt.map(due => !due)),
            fruit: fruitShown(),
            frenzy: inFrenzy(),
        }),
        /** What happened since the last call, for score popups and sounds. */
        takeEvents() {
            const taken = events.map(event => ({ ...event, x: round(event.x), y: round(event.y) }));
            events = [];
            return taken;
        },
    };
}

module.exports = { createChompWorld };
