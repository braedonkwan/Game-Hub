const test = require('node:test');
const assert = require('node:assert/strict');
const { MAZES } = require('../../../shared/chompMazes.mjs');
const { STILL, across, advance, hasPellet, packPellets, steer } = require('../../../shared/chomp.mjs');

// Crosswind: row 9 runs from x 1 to 9 and column 1 joins rows 7 to 9.
const maze = MAZES[0];
const [UP, RIGHT, DOWN, LEFT] = [0, 1, 2, 3];
const mover = (x, y, dir = STILL, want = dir) => ({ x, y, dir, want });
const near = (actual, x, y, dir) => {
    assert.ok(Math.abs(actual.x - x) < 1e-6 && Math.abs(actual.y - y) < 1e-6, JSON.stringify(actual));
    assert.equal(actual.dir, dir);
};

test('a mover visits each tile centre once and stops at a wall', () => {
    const m = mover(1, 9, RIGHT), visited = [];
    advance(maze, m, 2.5, () => visited.push(m.x));
    near(m, 3.5, 9, RIGHT);
    assert.deepEqual(visited, [2, 3]);
    advance(maze, m, 100, () => visited.push(m.x));
    near(m, 9, 9, STILL);
    assert.deepEqual(visited, [2, 3, 4, 5, 6, 7, 8, 9]);
});

test('many small steps cover the same ground as one large one', () => {
    const whole = mover(1, 7, DOWN, RIGHT), split = mover(1, 7, DOWN, RIGHT);
    advance(maze, whole, 6.5);
    for (let i = 0; i < 65; i++) advance(maze, split, 0.1);
    near(split, whole.x, whole.y, whole.dir);
    assert.ok(whole.x > 1);
});

test('an early turn waits for the opening and a reversal is immediate', () => {
    const early = mover(3.4, 9, LEFT);
    steer(maze, early, UP);
    near(early, 3.4, 9, LEFT);
    advance(maze, early, 1);
    near(early, 3, 8.4, UP);
    const back = mover(3.4, 9, LEFT);
    steer(maze, back, RIGHT);
    near(back, 3.4, 9, RIGHT);
});

test('a slightly late turn still counts, but a very late one waits', () => {
    const late = mover(2.7, 9, LEFT);
    steer(maze, late, UP);
    near(late, 3, 8.7, UP);
    const missed = mover(2.4, 9, LEFT);
    steer(maze, missed, UP);
    near(missed, 2.4, 9, LEFT);
});

test('the tunnel joins both sides', () => {
    // Long Way Round has its tunnel in row 5.
    const m = mover(0, 5, LEFT);
    advance(MAZES[1], m, 1.5);
    near(m, 19.5, 5, LEFT);
    steer(MAZES[1], m, RIGHT);
    advance(MAZES[1], m, 2);
    near(m, 0.5, 5, RIGHT);
    assert.equal(across(0.5, 20.5), -1);
    assert.equal(across(20.5, 0.5), 1);
});

test('pellets survive packing', () => {
    const present = maze.pellets.map((_, i) => i % 3 === 0 || i % 7 === 0);
    const packed = packPellets(present);
    assert.deepEqual(maze.pellets.map((_, i) => hasPellet(packed, i)), present);
});
