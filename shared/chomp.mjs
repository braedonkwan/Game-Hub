// Movement for Chomp. The server runs it to decide the game. The browser runs the same code between
// updates, so your own turns show at once and everyone else keeps moving smoothly.
import { MAZE_HEIGHT, MAZE_WIDTH } from './chompMazes.mjs';

/** @typedef {import('./chompMazes.mjs').Maze} Maze */
/**
 * dir is where it is heading. want is the turn it takes at the next opening.
 * @typedef {{ x: number, y: number, dir: number, want: number }} Mover
 */

export const DEFAULT_CHOMP_ROUNDS = 3;
export const MAX_CHOMP_ROUNDS = 5;
export const CHOMP_ROUND_SECONDS = 60;

export const PELLET_POINTS = 10;
export const POWER_POINTS = 50;
/** Each ghost in a row on one big pellet is worth more. @param {number} streak ghosts already eaten */
export const ghostPoints = streak => 200 + 100 * Math.min(streak, 3);
export const FRUIT_POINTS = 300;
export const STEAL_POINTS = 200;
export const CAUGHT_POINTS = 100;
export const POWER_SECONDS = 6;
/** Small pellets are worth double for this long at the end of a round. */
export const FRENZY_SECONDS = 10;
/** How each ghost picks its way, in the order they are sent. The leader's ghost has horns. */
export const GHOST_STYLES = Object.freeze(/** @type {const} */ (['leader', 'nearest', 'ambush', 'wander']));

export const GHOST_SPEED = 5.2;
/** Tiles per second. Power makes you just fast enough to run a rival down. @param {boolean} powered */
export const playerSpeed = powered => (powered ? 7.2 : 6);

export const STILL = -1;
// Up, right, down and left. Opposite headings are two apart.
export const HEADINGS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);
/** @param {number} heading */
export const opposite = heading => (heading + 2) % 4;

const EPSILON = 1e-6;
// A turn pressed just after an opening still counts, which forgives fingers and the network.
const LATE_TURN = 0.4;

/** @param {number} x @param {number} y */
export const tileAt = (x, y) => y * MAZE_WIDTH + (x + MAZE_WIDTH) % MAZE_WIDTH;
/** @param {number} tile @returns {[number, number]} */
export const tilePosition = tile => [tile % MAZE_WIDTH, Math.floor(tile / MAZE_WIDTH)];

/** Distance across the maze, where the tunnel joins the left and right edges. @param {number} from @param {number} to */
export const across = (from, to) => {
    const gap = to - from;
    return gap - MAZE_WIDTH * Math.round(gap / MAZE_WIDTH);
};
/** @param {{x: number, y: number}} a @param {{x: number, y: number}} b */
export const distance = (a, b) => Math.hypot(across(a.x, b.x), a.y - b.y);

/** Whether a mover on this tile can leave in that direction. @param {Maze} maze @param {number} x @param {number} y @param {number} heading */
export const canLeave = (maze, x, y, heading) => {
    const [dx, dy] = HEADINGS[heading];
    return y + dy >= 0 && y + dy < MAZE_HEIGHT && maze.open[tileAt(x + dx, y + dy)];
};

/** @param {Mover} mover */
const onCentre = mover => Number.isInteger(mover.x) && Number.isInteger(mover.y);

/** The tile a moving critter reaches next. @param {Mover} mover @returns {[number, number]} */
export function nextTile({ x, y, dir }) {
    const [dx, dy] = HEADINGS[dir];
    /** @param {number} at @param {number} step */
    const next = (at, step) => (step > 0 ? Math.floor(at + EPSILON) + 1 : step < 0 ? Math.ceil(at - EPSILON) - 1 : at);
    return [next(x, dx), next(y, dy)];
}

/** Takes the wanted turn if there is an opening, or stops at a wall. @param {Maze} maze @param {Mover} mover */
function turn(maze, mover) {
    if (mover.want !== STILL && canLeave(maze, mover.x, mover.y, mover.want)) mover.dir = mover.want;
    else if (mover.dir !== STILL && !canLeave(maze, mover.x, mover.y, mover.dir)) mover.dir = STILL;
}

/**
 * Moves along the corridors. onTile runs at each tile centre, after any turn there.
 * @param {Maze} maze @param {Mover} mover @param {number} length @param {() => void} [onTile]
 */
export function advance(maze, mover, length, onTile) {
    if (onCentre(mover)) turn(maze, mover);
    let left = length;
    while (mover.dir !== STILL && left > EPSILON) {
        const [dx, dy] = HEADINGS[mover.dir];
        const [x, y] = nextTile(mover);
        const gap = Math.abs(x - mover.x) + Math.abs(y - mover.y);
        if (left < gap - EPSILON) {
            mover.x += dx * left;
            mover.y += dy * left;
            return;
        }
        mover.x = (x + MAZE_WIDTH) % MAZE_WIDTH;
        mover.y = y;
        left -= gap;
        turn(maze, mover);
        onTile?.();
    }
}

/** Reverses at once, or saves the turn for the next opening. @param {Maze} maze @param {Mover} mover @param {number} heading */
export function steer(maze, mover, heading) {
    mover.want = heading;
    if (mover.dir === STILL || heading === mover.dir || onCentre(mover)) return;
    if (heading === opposite(mover.dir)) {
        mover.dir = heading;
        return;
    }
    const [ahead, below] = nextTile(mover);
    const [dx, dy] = HEADINGS[mover.dir];
    const x = ahead - dx, y = below - dy;
    const past = Math.abs(mover.x - x) + Math.abs(mover.y - y);
    if (past > LATE_TURN || !canLeave(maze, x, y, heading)) return;
    const [turnX, turnY] = HEADINGS[heading];
    mover.x = x + turnX * past;
    mover.y = y + turnY * past;
    mover.dir = heading;
}

/** One bit per pellet, in maze order. @param {boolean[]} present */
export function packPellets(present) {
    let packed = '';
    for (let i = 0; i < present.length; i += 4) {
        packed += [0, 1, 2, 3].reduce((bits, bit) => bits | Number(present[i + bit] ?? false) << bit, 0).toString(16);
    }
    return packed;
}
/** @param {string} packed @param {number} index */
export const hasPellet = (packed, index) => Boolean(parseInt(packed[index >> 2], 16) >> (index & 3) & 1);
