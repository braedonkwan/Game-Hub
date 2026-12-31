// Mini Golf holes, seen from above. x runs left to right and y runs from the tee towards the cup.
// The server rolls balls over these shapes and the browser draws them, so each hole is described once.

/** @typedef {'green' | 'sand' | 'ice' | 'boost' | 'water'} Surface */
/**
 * A flat or sloping rectangle. `h` is its height, or the heights at its near and far ends.
 * @typedef {{x0: number, y0: number, x1: number, y1: number, kind: Surface, h: readonly [number, number]}} Tile
 */
/** A smooth hill, or a hollow when `h` is negative. @typedef {{x: number, y: number, r: number, h: number}} Mound */
/**
 * @typedef {{type: 'block', x: number, y: number, w: number, l: number, turn: number}} Block
 * @typedef {{type: 'bumper', x: number, y: number, r: number}} Bumper
 * @typedef {{type: 'spinner', x: number, y: number, length: number, speed: number}} Spinner
 * @typedef {{type: 'slider', x: number, y: number, w: number, l: number, travel: number, speed: number}} Slider
 * @typedef {{type: 'windmill', x: number, y: number, speed: number}} Windmill
 * @typedef {{type: 'gate', x: number, y: number, w: number, turn: number, closes: number}} Gate Shuts this many seconds after every putt.
 * @typedef {{type: 'warp', x: number, y: number, toX: number, toY: number, turn: number}} Warp A one-way wormhole. Balls leave it heading `turn`, measured like a putt.
 * @typedef {Block | Bumper | Spinner | Slider | Windmill | Gate | Warp} Obstacle
 */
/** @typedef {readonly (readonly [number, number])[]} Line */
/**
 * Every hole forks. The safe way is open and flat, and takes par. The shortcut can save a stroke or cost one.
 * Each line runs from the fork to the cup. Its second point lies where only that route goes.
 * A shortcut may jump from a wormhole's mouth to its far end.
 * @typedef {{safe: Line, shortcut: Line, dare: string}} Routes `dare` names what guards the shortcut.
 */
/**
 * @typedef {{name: string, par: number, tee: readonly [number, number], cup: readonly [number, number],
 *   tiles: readonly Tile[], mounds: readonly Mound[], obstacles: readonly Obstacle[], routes: Routes}} Course
 */

/** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number | [number, number]} [h] @param {Surface} [kind] @returns {Tile} */
const tile = (x0, y0, x1, y1, h = 0, kind = 'green') => ({ x0, y0, x1, y1, kind, h: typeof h === 'number' ? [h, h] : h });

/** @param {number} x @param {number} y @param {number} w @param {number} closes @param {number} [turn] @returns {Gate} */
const gate = (x, y, w, closes, turn = 0) => ({ type: 'gate', x, y, w, turn, closes });

const WATER = -0.35;

/** Ordered from gentle to hard. @type {readonly Course[]} */
export const COURSES = Object.freeze(/** @type {Course[]} */ ([
    {
        name: 'Lights Out', par: 2, tee: [0, 1], cup: [0, 12],
        tiles: [tile(-1.5, 0, 1.5, 3), tile(-1.5, 3, 4.3, 5), tile(-0.8, 5, 0.8, 9), tile(1.3, 5, 4.3, 9), tile(-1.5, 9, 4.3, 13.1),
            tile(-1.5, 13.1, 1.3, 14, WATER, 'water'), tile(1.3, 13.1, 4.3, 14)],
        mounds: [],
        obstacles: [gate(0, 7.5, 1.6, 1)],
        routes: { dare: 'beat the gate', shortcut: [[0, 3], [0, 7], [0, 12]], safe: [[0.8, 3], [2.6, 7], [3.7, 11.5], [0, 12]] },
    },
    {
        name: 'Bank Shot', par: 2, tee: [0, 1], cup: [7.4, 8.5],
        tiles: [tile(-1.5, 0, 1.5, 7), tile(-1.5, 7, 1.5, 10), tile(1.5, 7, 6, 10), tile(6, 7, 9, 10),
            tile(1.5, 1, 6, 4), tile(6, 1, 9, 4), tile(6, 4, 9, 7)],
        mounds: [],
        obstacles: [{ type: 'block', x: -1.5, y: 10, w: 3, l: 3, turn: Math.PI / 4 }, gate(4, 8.5, 3, 1.5, Math.PI / 2)],
        routes: { dare: 'bank it under the gate', shortcut: [[0, 3], [0, 8], [7.4, 8.5]], safe: [[1.5, 1.4], [4, 2.1], [7.4, 2.8], [7.4, 8.5]] },
    },
    {
        name: 'Double Bank', par: 3, tee: [0, 1], cup: [5.5, 11.7],
        tiles: [tile(-1.5, 0, 1.5, 5.5), tile(-1.5, 5.5, 1.5, 8.5), tile(1.5, 5.5, 4, 6.5, WATER, 'water'), tile(1.5, 6.5, 4, 8.5), tile(4, 5.5, 7, 8.5), tile(4, 8.5, 7, 13), tile(4, 13, 7, 13.8, WATER, 'water'),
            tile(1.5, 1, 7.6, 4), tile(7.6, 1, 10.6, 4), tile(7.6, 4, 10.6, 10.5), tile(7.6, 10.5, 10.6, 13), tile(7, 10.5, 7.6, 13)],
        mounds: [],
        obstacles: [
            { type: 'block', x: -1.5, y: 8.5, w: 3, l: 3, turn: Math.PI / 4 },
            // Thin enough to stay out of the safe way behind it.
            { type: 'block', x: 6.222, y: 6.278, w: 3, l: 0.8, turn: Math.PI / 4 },
            gate(3.4, 7.5, 2, 1.15, Math.PI / 2),
        ],
        routes: { dare: 'bank it twice under the gate', shortcut: [[0, 3], [0, 6.8], [5.2, 7.2], [5.5, 11.7]], safe: [[1.5, 1.8], [5, 2.5], [9.1, 2.5], [9.1, 11.7], [5.5, 11.7]] },
    },
    {
        name: 'Windmill', par: 2, tee: [0, 1], cup: [0, 12.8],
        tiles: [tile(-1.5, 0, 1.5, 3), tile(-4.9, 3, 1.5, 5.5), tile(-1.5, 5.5, 1.5, 10.5), tile(-4.9, 5.5, -1.9, 10.5), tile(-4.9, 10.5, 1.5, 14.3)],
        mounds: [],
        obstacles: [{ type: 'windmill', x: 0, y: 8, speed: 0.9 }],
        routes: { dare: 'time the sails', shortcut: [[0, 3], [0, 8], [0, 12.8]], safe: [[-1, 3], [-3.3, 8], [-4.3, 12.2], [0, 12.8]] },
    },
    {
        name: 'Pinball Alley', par: 3, tee: [0, 1], cup: [1, 14.8],
        // Bumpers knock a loose ball down the drains on either side.
        tiles: [tile(-1.5, 0, 1.5, 3.5), tile(-3, 3.5, 3, 8), tile(-3, 8, -1.5, 11, WATER, 'water'), tile(-1.5, 8, 1.5, 11), tile(1.5, 8, 3, 11, WATER, 'water'), tile(-1.5, 11, 1.5, 16), tile(1.5, 0.5, 3.6, 3), tile(3.6, 0.5, 6.2, 3),
            tile(3.6, 3, 6.2, 13), tile(3.6, 13, 6.2, 16), tile(1.5, 13, 3.6, 16)],
        mounds: [],
        obstacles: [
            { type: 'bumper', x: -0.82, y: 5.6, r: 0.45 },
            { type: 'bumper', x: 0.82, y: 5.6, r: 0.45 },
            { type: 'bumper', x: -2, y: 7.3, r: 0.45 },
            { type: 'bumper', x: 2, y: 7.3, r: 0.45 },
            { type: 'bumper', x: -0.76, y: 9, r: 0.45 },
            { type: 'bumper', x: 0.76, y: 9, r: 0.45 },
        ],
        routes: { dare: 'thread the bumpers', shortcut: [[0, 3], [0, 7.3], [0, 13], [1, 14.8]], safe: [[1.5, 1.3], [4.9, 1.8], [4.9, 14.8], [1, 14.8]] },
    },
    {
        name: 'River Jump', par: 3, tee: [0, 1], cup: [2, 17],
        tiles: [tile(-1.5, 0, 1.5, 5), tile(-1.5, 5, -0.8, 10.4, WATER, 'water'), tile(-0.8, 5, 0.8, 8, [0, 1]), tile(0.8, 5, 1.5, 10.4, WATER, 'water'),
            tile(-0.8, 8, 0.8, 10.4, WATER, 'water'), tile(-1.5, 10.4, 1.5, 18),
            tile(1.5, 0.5, 2.4, 3.5), tile(2.4, 0.5, 5, 3.5), tile(2.4, 3.5, 5, 7), tile(2.4, 7, 5, 8.5, [0, 0.2]), tile(2.4, 8.5, 5, 10.5, 0.2),
            tile(2.4, 10.5, 5, 12, [0.2, 0]), tile(2.4, 12, 5, 15.5), tile(2.4, 15.5, 5, 18), tile(1.5, 15.5, 2.4, 18)],
        mounds: [],
        obstacles: [],
        routes: { dare: 'jump the river', shortcut: [[0, 3], [0, 6.5], [0, 13], [0, 16.8], [2, 17]], safe: [[1.5, 1.6], [3.7, 2], [3.7, 17], [2, 17]] },
    },
    {
        name: 'Wormhole', par: 3, tee: [0, 1], cup: [0.8, 14],
        // The far fairway floats on its own, so only the safe way and the wormhole reach it.
        tiles: [tile(-1.5, 0, 1.5, 7), tile(-1.5, 7, 1.5, 8, WATER, 'water'),
            tile(1.5, 0.5, 3.4, 3), tile(3.4, 0.5, 6, 3), tile(3.4, 3, 6, 12.5), tile(3.4, 12.5, 6, 15), tile(1.5, 12.5, 3.4, 15),
            tile(-1.5, 9, 1.5, 15), tile(-1.5, 15, 1.5, 15.8, WATER, 'water')],
        mounds: [],
        obstacles: [{ type: 'slider', x: 0, y: 3.6, w: 1.2, l: 0.5, travel: 0.85, speed: 1.5 }, { type: 'warp', x: 0.8, y: 6.2, toX: 0, toY: 9.7, turn: 0 }],
        routes: { dare: 'dive into the wormhole', shortcut: [[0, 3], [0.8, 6.2], [0, 9.7], [0.8, 14]], safe: [[1.5, 1.4], [4.7, 1.8], [4.7, 14], [0.8, 14]] },
    },
    {
        name: 'Moon Crater', par: 2, tee: [0, 1], cup: [0, 10.5],
        tiles: [tile(-1.5, 0, 1.5, 4), tile(-3.4, 4, 5, 13.7), tile(-3.4, 13.7, 2, 14.7, WATER, 'water'), tile(2, 13.7, 5, 14.7)],
        // The rim dips on the right, so a ball from there rolls in on the level.
        mounds: [{ x: 0, y: 10.5, r: 3, h: 1.3 }, { x: 0, y: 10.5, r: 1.8, h: -1.45 }, { x: 1.9, y: 10.5, r: 1.3, h: -0.6 }],
        obstacles: [],
        routes: { dare: 'charge over the rim', shortcut: [[0, 3], [0, 8], [0, 10.5]], safe: [[0.8, 3], [2.5, 7], [4, 10.5], [0, 10.5]] },
    },
    {
        name: 'Spin Cycle', par: 3, tee: [0, 1], cup: [0, 12.5],
        tiles: [tile(-1.5, 0, 1.5, 3.5), tile(-2.6, 3.5, 2.6, 9), tile(-1.5, 9, 1.5, 14), tile(-3.3, 0.5, -1.5, 3), tile(-5.9, 0.5, -3.3, 3),
            tile(-5.9, 3, -3.3, 11), tile(-5.9, 11, -3.3, 14), tile(-3.3, 11, -1.5, 14)],
        mounds: [],
        obstacles: [{ type: 'spinner', x: 0, y: 6.25, length: 2.1, speed: 1.5 }],
        routes: { dare: 'slip past the spinner', shortcut: [[0, 3], [0, 6.25], [0, 12.5]], safe: [[-1.5, 1.3], [-4.6, 1.8], [-4.6, 12.5], [0, 12.5]] },
    },
    {
        name: 'Thin Ice', par: 3, tee: [0, 1], cup: [0, 13],
        tiles: [tile(-1.5, 0, 1.5, 3), tile(-1.9, 3, -1.15, 9.5, WATER, 'water'), tile(-1.15, 3, 1.15, 9.5, 0, 'ice'), tile(1.15, 3, 1.9, 9.5, WATER, 'water'),
            tile(-1.5, 9.5, 1.5, 14), tile(-1.5, 14, 1.5, 14.8, WATER, 'water'),
            tile(-3.3, 0.5, -1.5, 2.8), tile(-5.9, 0.5, -3.3, 2.8), tile(-5.9, 2.8, -3.3, 11.5), tile(-5.9, 11.5, -3.3, 14), tile(-3.3, 11.5, -1.5, 14)],
        mounds: [],
        obstacles: [{ type: 'bumper', x: 0, y: 7, r: 0.3 }],
        routes: { dare: 'slide across the ice', shortcut: [[0, 3], [0.72, 7], [0, 13]], safe: [[-1.5, 1.3], [-4.6, 1.8], [-4.6, 13], [0, 13]] },
    },
    {
        name: 'Volcano', par: 2, tee: [0, 1], cup: [-0.4, 10],
        tiles: [tile(-1.5, 0, 5, 5.5), tile(-0.8, 5.5, 0.8, 7.5, [0, 0.9]), tile(-1.5, 7.5, 1.5, 12.2, 0.9),
            tile(-1.5, 12.2, 0.7, 13.5, 0.5, 'water'), tile(0.7, 12.2, 1.5, 13.5, 0.9),
            tile(2, 5.5, 5, 10.5, [0, 0.9]), tile(2, 10.5, 5, 13.5, 0.9), tile(1.5, 10.5, 2, 13.5, 0.9)],
        mounds: [{ x: -0.4, y: 10, r: 1.1, h: -0.2 }],
        obstacles: [],
        routes: { dare: 'charge the steep face', shortcut: [[0, 3], [0, 6.5], [-0.4, 10]], safe: [[1, 3], [3.2, 7.5], [4.3, 12.4], [-0.4, 10]] },
    },
    {
        name: 'Gatekeepers', par: 3, tee: [0, 1], cup: [0.9, 14],
        tiles: [tile(-1.5, 0, 1.5, 14.8), tile(-1.5, 14.8, 0.2, 15.6, WATER, 'water'), tile(0.2, 14.8, 1.5, 15.6), tile(1.5, 0.5, 2.3, 3), tile(2.3, 0.5, 4.9, 3), tile(2.3, 3, 4.9, 12.5), tile(2.3, 12.5, 4.9, 15.6), tile(1.5, 12.5, 2.3, 15.6)],
        mounds: [],
        obstacles: [gate(0, 4.5, 3, 0.55), { type: 'slider', x: 0, y: 7, w: 1.2, l: 0.5, travel: 0.85, speed: 1.7 }, gate(0, 9.5, 3, 1.2)],
        routes: { dare: 'beat both gates', shortcut: [[0, 3], [0, 7], [0, 12], [0.9, 14]], safe: [[1.5, 1.4], [3.6, 1.8], [3.6, 14], [0.9, 14]] },
    },
    {
        name: 'Beach Patrol', par: 2, tee: [0, 1], cup: [0, 13],
        tiles: [tile(-1.5, 0, 1.5, 3), tile(-1.5, 3, 4.3, 5), tile(-1.5, 5, 0.9, 9, 0, 'sand'), tile(1.4, 5, 4.3, 9), tile(-1.5, 9, 4.3, 11.5),
            tile(-1.5, 11.5, 4.3, 14.5)],
        mounds: [],
        obstacles: [{ type: 'slider', x: 0, y: 10.2, w: 1.1, l: 0.5, travel: 0.9, speed: 1.6 }],
        routes: { dare: 'blast across the beach', shortcut: [[0, 3], [0, 7], [0, 13]], safe: [[0.8, 3], [2.7, 7], [3.7, 12], [0, 13]] },
    },
    {
        name: 'Event Horizon', par: 3, tee: [0, 1], cup: [6.4, 12.4],
        tiles: [tile(-1.5, 0, 1.5, 6), tile(-1.5, 6, 1.5, 9), tile(1.5, 6, 3.4, 9), tile(3.4, 6, 4.2, 9, WATER, 'water'),
            tile(1.5, 0.5, 8.4, 3), tile(8.4, 0.5, 11, 3), tile(8.4, 3, 11, 11.5), tile(8.4, 11.5, 11, 14.5), tile(7.8, 11.5, 8.4, 14.5),
            tile(-1.5, 11.5, 3, 14.5, 0, 'ice'), tile(3, 11.5, 7.8, 14.5)],
        mounds: [],
        obstacles: [{ type: 'block', x: -1.5, y: 9, w: 3, l: 3, turn: Math.PI / 4 }, { type: 'warp', x: 2.7, y: 7.5, toX: -0.8, toY: 13.5, turn: Math.PI / 2 }],
        routes: { dare: 'bank it into the wormhole', shortcut: [[0, 3], [0, 7.5], [2.7, 7.5], [-0.8, 13.5], [6.4, 12.4]], safe: [[1.5, 1.5], [9.7, 1.8], [9.7, 12.4], [6.4, 12.4]] },
    },
    {
        name: 'Grand Finale', par: 4, tee: [0, 1], cup: [6.5, 9],
        tiles: [tile(-1.5, 0, 1.5, 3), tile(-1.5, 3, 1.5, 5, 0, 'boost'), tile(-1.5, 5, -0.8, 11, WATER, 'water'), tile(-0.8, 5, 0.8, 7.5, [0, 0.9]),
            tile(0.8, 5, 1.5, 11, WATER, 'water'), tile(-0.8, 7.5, 0.8, 11, WATER, 'water'), tile(-1.5, 11, 1.5, 15), tile(-1.5, 15, 1.5, 18),
            tile(1.5, 15, 5, 18), tile(5, 15, 8, 18), tile(5, 7.5, 8, 15),
            tile(-2.3, 0, -1.5, 3), tile(-5, 0, -2.3, 3), tile(-5, 3, -2.3, 15), tile(-5, 15, -2.3, 18), tile(-2.3, 15, -1.5, 18)],
        mounds: [],
        obstacles: [gate(0, 14, 3, 1.35)],
        routes: { dare: 'jump, then beat the gate', shortcut: [[0, 2.5], [0, 6], [0, 16.5], [6.5, 16.5], [6.5, 9]],
            safe: [[-1.5, 1.2], [-3.65, 1.5], [-3.65, 16.5], [6.5, 16.5], [6.5, 9]] },
    },
]));

export const MAX_HOLES = COURSES.length;
export const DEFAULT_HOLES = 5;
export const MAX_PUTTS = 6;
/** Recorded when a ball is still out after its last putt. */
export const MISSED_HOLE_STROKES = MAX_PUTTS + 1;
export const AIM_SECONDS = 25;
