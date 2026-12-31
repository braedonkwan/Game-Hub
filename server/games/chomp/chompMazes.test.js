const test = require('node:test');
const assert = require('node:assert/strict');
const { MAZES, MAZE_HEIGHT, MAZE_WIDTH } = require('../../../shared/chompMazes.mjs');
const { HEADINGS, MAX_CHOMP_ROUNDS, canLeave, tileAt, tilePosition } = require('../../../shared/chomp.mjs');
const { MAX_TABLE_PLAYERS } = require('../../../shared/games.mjs');

const exits = (maze, tile) => [0, 1, 2, 3].filter(heading => canLeave(maze, ...tilePosition(tile), heading));

function walk(maze, start) {
    const steps = new Map([[start, 0]]);
    for (const [tile, count] of steps) {
        const [x, y] = tilePosition(tile);
        for (const heading of exits(maze, tile)) {
            const next = tileAt(x + HEADINGS[heading][0], y + HEADINGS[heading][1]);
            if (!steps.has(next)) steps.set(next, count + 1);
        }
    }
    return steps;
}

test('there is a different maze for every round of the longest match', () => {
    assert.ok(MAZES.length >= MAX_CHOMP_ROUNDS);
    assert.equal(new Set(MAZES.map(maze => maze.name)).size, MAZES.length);
});

for (const maze of MAZES) {
    const open = maze.open.flatMap((isOpen, tile) => (isOpen ? [tile] : []));

    test(`${maze.name} is fully connected, mirrored and has no dead ends`, () => {
        assert.equal(maze.open.length, MAZE_WIDTH * MAZE_HEIGHT);
        assert.equal(walk(maze, open[0]).size, open.length);
        for (const tile of open) {
            const [x, y] = tilePosition(tile);
            assert.ok(exits(maze, tile).length >= 2, 'Dead end at ' + [x, y]);
            assert.ok(maze.open[tileAt(MAZE_WIDTH - 1 - x, y)]);
        }
    });

    test(`${maze.name} gives every seat a fair start`, () => {
        assert.equal(new Set(maze.starts).size, MAX_TABLE_PLAYERS);
        assert.equal(maze.den.length, 3);
        assert.ok(maze.open[maze.fruit]);
        const toPower = maze.starts.map(start => {
            const steps = walk(maze, start);
            assert.ok(Math.min(...maze.den.map(tile => steps.get(tile))) >= 6, 'Too close to the ghosts');
            return Math.min(...[...maze.power].map(tile => steps.get(tile)));
        });
        assert.equal(new Set(toPower).size, 1, 'Unequal distance to a power pellet: ' + toPower);
        const toFruit = maze.starts.map(start => walk(maze, start).get(maze.fruit));
        for (let pair = 0; pair < toFruit.length; pair += 2) assert.equal(toFruit[pair], toFruit[pair + 1]);
    });
}
