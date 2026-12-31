const test = require('node:test');
const assert = require('node:assert/strict');
const { MAZES } = require('../../../shared/chompMazes.mjs');
const { STILL, canLeave, distance, hasPellet, tilePosition } = require('../../../shared/chomp.mjs');
const { createChompWorld } = require('./chompWorld');

const maze = MAZES[0];

function world(scores = [0, 0], random = () => 0, roundSeconds = 60) {
    const players = scores.map((score, i) => ({ username: 'P' + i, score, away: false }));
    const w = createChompWorld({ maze: 0, players, randomInt: random, roundSeconds });
    // Opens after everybody's protection has run out.
    const settle = () => { w.step(2.1); players.forEach(p => { p.score = scores[players.indexOf(p)]; }); w.takeEvents(); };
    return { w, players, settle, put: (player, tile) => Object.assign(player, Object.fromEntries(['x', 'y'].map((axis, i) => [axis, tilePosition(tile)[i]])), { dir: STILL, want: STILL }) };
}
const powerTile = [...maze.power][0];
/** Eats the pellet on this tile by stepping onto it from next door. */
function stepOnto(w, player, tile) {
    const [x, y] = tilePosition(tile);
    const heading = [0, 1, 2, 3].find(way => canLeave(maze, x, y, way));
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][heading];
    Object.assign(player, { x: x + dx, y: y + dy, dir: STILL, want: STILL });
    w.steer(player, (heading + 2) % 4);
    w.step(0.2);
}

test('two players begin at mirrored starts with protection', () => {
    for (let seed = 0; seed < 8; seed++) {
        const { w } = world([0, 0], length => seed % length);
        const [a, b] = w.view().players;
        assert.equal(a.x + b.x, 20);
        assert.equal(a.y, b.y);
        assert.ok(a.safe > 0 && b.safe > 0);
    }
});

test('a pellet scores once and grows back later', () => {
    const { w, players: [player], put } = world();
    const index = maze.pellets.findIndex(tile => tile === maze.starts[0] || !maze.power.has(tile));
    assert.ok(hasPellet(w.view().pellets, index));
    stepOnto(w, player, maze.pellets[index]);
    assert.equal(player.score, 10);
    assert.ok(!hasPellet(w.view().pellets, index));
    w.setAway(player, true); // Nobody is standing on it.
    put(player, maze.starts[7]);
    for (let i = 0; i < 40; i++) w.step(1);
    assert.ok(hasPellet(w.view().pellets, index));
});

test('ghosts cost up to 100 points and a trip back to a start', () => {
    const { w, players: [rich, poor], settle } = world([250, 40]);
    settle();
    for (const player of [rich, poor]) {
        const ghost = w.view().ghosts[0];
        Object.assign(player, { x: ghost.x, y: ghost.y, dir: STILL, want: STILL });
        w.step(0.01);
    }
    assert.deepEqual([rich.score, poor.score], [150, 0]);
    const caught = w.takeEvents().filter(event => event.kind === 'caught');
    assert.deepEqual(caught.map(event => [event.player, event.points]), [[0, 100], [1, 40]]);
    const [view] = w.view().players;
    assert.ok(view.out > 0 && view.safe > view.out);
    assert.ok(maze.starts.some(tile => distance(rich, { x: tilePosition(tile)[0], y: tilePosition(tile)[1] }) === 0));
});

test('power turns ghosts into points and lets a player rob an unpowered rival', () => {
    const { w, players: [hunter, rival], settle } = world([0, 500]);
    settle();
    stepOnto(w, hunter, powerTile);
    assert.equal(hunter.score, 50);
    assert.ok(w.view().players[0].power > 5000);
    const ghost = w.view().ghosts[0];
    Object.assign(hunter, { x: ghost.x, y: ghost.y, dir: STILL, want: STILL });
    w.step(0.01);
    // Several ghosts can share a tile, and each one counts.
    const eaten = w.takeEvents().filter(event => event.kind === 'ghost');
    assert.ok(eaten.length > 0);
    assert.equal(hunter.score, 50 + eaten.reduce((sum, event) => sum + event.points, 0));
    assert.ok(w.view().ghosts[0].out > 0);

    Object.assign(rival, { x: hunter.x, y: hunter.y, dir: STILL, want: STILL });
    const before = hunter.score;
    w.takeEvents();
    w.step(0.01);
    const steal = w.takeEvents().find(event => event.kind === 'steal');
    assert.deepEqual([steal.player, steal.rival, steal.points], [0, 1, 200]);
    assert.ok(hunter.score >= before + 200);
    assert.equal(rival.score, 300);
    const total = hunter.score + rival.score;
    w.step(0.01); // The rival is gone, so nothing more changes hands.
    assert.equal(rival.score, 300);
    assert.ok(hunter.score + rival.score >= total);
});

test('two powered players leave each other alone', () => {
    const { w, players: [a, b], settle } = world([500, 500]);
    settle();
    const [first, second] = [...maze.power];
    stepOnto(w, a, first);
    stepOnto(w, b, second);
    Object.assign(b, { x: a.x, y: a.y, dir: STILL, want: STILL });
    w.takeEvents();
    w.step(0.01);
    assert.ok(!w.takeEvents().some(event => event.kind === 'steal'));
});

test('a disconnected player cannot be caught and returns with protection', () => {
    const { w, players: [player], settle } = world([300, 0]);
    settle();
    w.setAway(player, true);
    const ghost = w.view().ghosts[0];
    Object.assign(player, { x: ghost.x, y: ghost.y });
    w.step(0.01);
    assert.equal(player.score, 300);
    w.setAway(player, false);
    const [view] = w.view().players;
    assert.deepEqual([view.away, view.out], [false, 0]);
    assert.ok(view.safe > 0);
});

test('cherries come and go twice and can only be eaten once each time', () => {
    const { w, players: [player] } = world();
    w.setAway(player, true);
    const shown = [];
    w.step(0.5);
    for (let second = 0; second < 60; second++) {
        w.step(1);
        shown.push(w.view().fruit);
    }
    assert.equal(shown.filter(Boolean).length, 20);
    const other = world();
    other.w.setAway(other.players[1], true);
    for (let i = 0; i < 16; i++) other.w.step(1);
    assert.ok(other.w.view().fruit);
    other.players[0].outUntil = 0;
    stepOnto(other.w, other.players[0], maze.fruit);
    assert.ok(other.w.takeEvents().some(event => event.kind === 'fruit' && event.points === 300));
    assert.equal(other.w.view().fruit, false);
});

test('a long random round never leaves the corridors or goes below zero', () => {
    let seed = 1;
    const random = length => (seed = (seed * 48271) % 2147483647) % length;
    for (let index = 0; index < MAZES.length; index++) {
        const players = Array.from({ length: 8 }, (_, i) => ({ username: 'P' + i, score: 0, away: false }));
        const w = createChompWorld({ maze: index, players, randomInt: random });
        for (let i = 0; i < 1200; i++) {
            w.steer(players[random(8)], random(4));
            w.step(0.05);
            const { players: rows, ghosts } = w.view();
            for (const { x, y } of [...rows, ...ghosts]) {
                for (const tile of [[Math.floor(x), Math.floor(y)], [Math.ceil(x), Math.ceil(y)]]) {
                    assert.ok(MAZES[index].open[tile[1] * 21 + (tile[0] + 21) % 21], `${MAZES[index].name}: ${x}, ${y}`);
                }
            }
            assert.ok(ghosts.every(ghost => ghost.dir !== STILL), 'A ghost got stuck');
            assert.ok(rows.every(row => row.score >= 0));
        }
    }
});

test('ghosts in a row are worth more until the next big pellet', () => {
    const { w, players: [player], settle } = world();
    settle();
    const eatGhost = () => {
        const ghost = w.view().ghosts.find(entry => !entry.out);
        Object.assign(player, { x: ghost.x, y: ghost.y, dir: STILL, want: STILL });
        w.step(0.01);
    };
    const points = () => w.takeEvents().filter(event => event.kind === 'ghost' && event.player === 0).map(event => event.points);
    stepOnto(w, player, powerTile);
    while (w.view().ghosts.some(ghost => !ghost.out)) eatGhost();
    assert.deepEqual(points(), [200, 300, 400, 500]);
    w.step(4.1);
    stepOnto(w, player, [...maze.power][1]);
    eatGhost();
    assert.equal(points()[0], 200);
});

test('small pellets count double at the end of the round', () => {
    const { w, players: [player] } = world([0, 0], () => 0, 11.5);
    const [first, second] = maze.pellets.filter(tile => !maze.power.has(tile) && tile !== maze.fruit);
    stepOnto(w, player, first);
    assert.deepEqual([w.view().frenzy, player.score], [false, 10]);
    w.setAway(player, true);
    w.step(2);
    w.setAway(player, false);
    player.score = 0;
    assert.equal(w.view().frenzy, true);
    // Halfway in, so the only pellet reached is the one stepped onto.
    stepOnto(w, player, second);
    assert.equal(player.score, 20);
});
