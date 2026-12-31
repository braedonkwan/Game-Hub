const test = require('node:test');
const assert = require('node:assert/strict');
const { COURSES } = require('../../../shared/golfCourses.mjs');
const { BALL_RADIUS, GATE, MAX_ROLL_SECONDS, MAX_SPEED, WARP_RADIUS, aimPath, buildWalls, gateLiftAt, rollBalls, slideAt, tileAt } = require('../../../shared/golf.mjs');

const named = name => COURSES.find(course => course.name === name);
const putt = (course, angle, power, clock = 0, from = course.tee) => {
    const { seconds, rolls: [roll] } = rollBalls(course, [{ x: from[0], y: from[1], putt: { angle, power } }], clock);
    return { seconds, ...roll };
};
const flat = { name: 'Flat', par: 1, tee: [0, 1], cup: [0, 90], mounds: [], obstacles: [],
    tiles: [{ x0: -5, x1: 5, y0: 0, y1: 100, kind: 'green', h: [0, 0] }] };

test('every ball stops on the course, whatever the putt', () => {
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const course of COURSES) {
        for (let i = 0; i < 60; i++) {
            const roll = putt(course, (random() * 2 - 1) * Math.PI, random(), random() * 20);
            assert.ok(roll.path.length % 3 === 0 && roll.path.every(Number.isFinite));
            assert.ok(roll.seconds < MAX_ROLL_SECONDS, course.name + ' rolled until the time limit');
            assert.ok(tileAt(course, roll.x, roll.y));
            if (roll.result === 'water' || roll.result === 'out') assert.deepEqual([roll.x, roll.y], [...course.tee]);
        }
    }
});

test('a gate never keeps a ball it squashed against the rail', () => {
    let seed = 11;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const course of COURSES) {
        const gates = course.obstacles.filter(o => o.type === 'slider');
        for (let i = 0; gates.length && i < 300; i++) {
            // Drop the ball beside a gate, close to a rail, and let another ball keep the gate moving.
            const gate = gates[i % gates.length], clock = random() * 20;
            const x = (i % 2 ? -1 : 1) * 1.34, y = gate.y + (random() - 0.5) * gate.l;
            const { seconds, rolls: [roll] } = rollBalls(course, [{ x, y }, { ...{ x: 0, y: 1 }, putt: { angle: 0.4, power: 1 } }], clock);
            const left = gate.x + slideAt(gate, clock + seconds) - gate.w / 2;
            const clear = roll.x < left - BALL_RADIUS + 0.01 || roll.x > left + gate.w + BALL_RADIUS - 0.01
                || Math.abs(roll.y - gate.y) > gate.l / 2 + BALL_RADIUS - 0.01;
            assert.ok(clear, `${course.name}: ball left at ${roll.x}, ${roll.y} inside a gate`);
        }
    }
});

test('a ball that starts inside an obstacle can be hit out', () => {
    const gate = { type: 'slider', x: 0, y: 5, w: 1.2, l: 0.5, travel: 0, speed: 1 };
    const course = { ...flat, obstacles: [gate] };
    for (const angle of [0, 1.5, Math.PI]) {
        const roll = putt(course, angle, 0.5, 0, [0.1, 5.1]);
        assert.ok(Math.abs(roll.y - 5) > 0.39 || Math.abs(roll.x) > 0.74, `${roll.x}, ${roll.y}`);
    }
});

test('the aim line bounces the way the ball will', () => {
    const course = named('Bank Shot');
    const line = aimPath(course, { x: 0, y: 1 }, { angle: 0, power: 0.8 }, 0, 12);
    const { path } = putt(course, 0, 0.8);
    // The first bounce sends both off to the right along the same line.
    const end = line.at(-1);
    assert.ok(end.x > 2);
    let nearest = Infinity;
    for (let i = 0; i < path.length; i += 3) nearest = Math.min(nearest, Math.hypot(path[i] - end.x, path[i + 1] - end.y));
    assert.ok(nearest < 0.3, String(nearest));
    assert.ok(line.every((p, i) => !i || p.along > line[i - 1].along));
});

test('power sets the distance and the angle turns right', () => {
    const [soft, hard] = [0.3, 0.6].map(power => putt(flat, 0, power).y - 1);
    // Stopping distance grows with the square of the speed.
    assert.ok(Math.abs(hard / soft - 4) < 0.1, `${soft} and ${hard}`);
    assert.ok(putt(flat, 0.2, 0.4).x > 0.5);
    assert.ok(hard < (0.6 * MAX_SPEED) ** 2);
});

test('sand holds a ball and a wall sends it back', () => {
    const sand = { ...flat, tiles: [{ ...flat.tiles[0], kind: 'sand' }] };
    assert.ok(putt(sand, 0, 0.5).y < putt(flat, 0, 0.5).y / 2);
    assert.ok(putt(flat, Math.PI, 0.5).y > 1.5, 'The ball should bounce off the back rail');
    assert.equal(buildWalls(flat).length, 4);
});

test('a quick ball skips over the cup and a slow one drops', () => {
    const near = { ...flat, cup: [0, 3] };
    assert.equal(putt(near, 0, 0.3).result, 'holed');
    assert.equal(putt(near, 0, 0.9).result, 'rest');
});

test('River Jump needs enough speed to clear the water', () => {
    const course = named('River Jump');
    assert.equal(putt(course, 0, 0.6).result, 'water');
    const cleared = putt(course, 0, 0.7);
    assert.ok(cleared.result === 'rest' && cleared.y > 10.4);
    // The bridge on the right is slower but dry.
    assert.ok(putt(course, 0, 0.65, 0, [3.7, 2]).y > 12);
});

test('windmill blades open and shut the doorway', () => {
    const course = named('Windmill');
    const beyond = Array.from({ length: 20 }, (_, i) => putt(course, 0, 0.6, i / 10).y > 8);
    assert.ok(beyond.includes(true) && beyond.includes(false));
});

test('a closing gate lets a quick ball under and stops a slow one, whatever the clock says', () => {
    const gate = { type: 'gate', x: 0, y: 6, w: 10, turn: 0, closes: 1 };
    const course = { ...flat, obstacles: [gate] };
    for (const clock of [0, 7.3, 19]) {
        assert.ok(putt(course, 0, 0.6, clock).y > 6.5);
        const late = putt(course, 0, 0.42, clock);
        assert.ok(late.y < 6 - GATE.depth / 2 - BALL_RADIUS + 0.01, String(late.y));
    }
    assert.ok(putt(flat, 0, 0.42).y > 6.5, 'Only the gate stopped the slow ball');
    assert.equal(gateLiftAt(gate, 0), GATE.open);
    assert.ok(Math.abs(gateLiftAt(gate, gate.closes) - 2 * BALL_RADIUS) < 1e-9 && gateLiftAt(gate, 9) === 0);
    // Gates are up while players aim, so the aim line runs straight through.
    assert.ok(aimPath(course, { x: 0, y: 1 }, { angle: 0, power: 0.5 }, 5, 8).at(-1).y > 8.5);
});

test('a gate pushes out a ball that was resting under it', () => {
    for (const turn of [0, Math.PI / 2]) {
        const gate = { type: 'gate', x: 0, y: 6, w: 3, turn, closes: 0.8 };
        const course = { ...flat, obstacles: [gate] };
        const { rolls: [roll] } = rollBalls(course, [{ x: 0.02, y: 6.02 }, { x: 3, y: 1, putt: { angle: 0, power: 0.6 } }]);
        const off = Math.abs(turn ? roll.x : roll.y - 6);
        assert.ok(roll.result === 'rest' && off > GATE.depth / 2 + BALL_RADIUS - 0.01, String(off));
    }
});

test('ghost balls do not change each other', () => {
    const course = named('Pinball Alley');
    const starts = [0.1, -0.2, 0.3].map(angle => ({ x: 0, y: 1, putt: { angle, power: 0.7 } }));
    const together = rollBalls(course, starts, 3).rolls;
    starts.forEach((start, i) => {
        const [alone] = rollBalls(course, [start], 3).rolls;
        assert.deepEqual(together[i], alone);
    });
});

test('a ball that was not hit stays where it is', () => {
    const { seconds, rolls } = rollBalls(named('Lights Out'), [{ x: 0, y: 1 }]);
    assert.equal(seconds, 0);
    assert.deepEqual(rolls[0], { result: 'rest', x: 0, y: 1, path: [0, 1, 0] });
});

test('a wormhole keeps the speed, turns the ball and shows in the aim line', () => {
    const hole = { type: 'warp', x: 0, y: 3, toX: 0, toY: 20, turn: Math.PI / 2 };
    const course = { ...flat, obstacles: [hole] };
    const through = putt(course, 0, 0.35), plain = putt(flat, 0, 0.35);
    assert.ok(Math.abs(through.y - 20) < 1e-6 && through.x > 1, `${through.x}, ${through.y}`);
    const entered = 3 - WARP_RADIUS - 1;
    assert.ok(Math.abs(entered + through.x - (plain.y - 1)) < 0.1, 'The ball should roll as far as it would have');
    const line = aimPath(course, { x: 0, y: 1 }, { angle: 0, power: 0.5 }, 0, 4);
    assert.ok(line.at(-1).x > 2 && Math.abs(line.at(-1).y - 20) < 1e-6);
});

test('a ball in the air sails over a wormhole', () => {
    const course = { ...flat, obstacles: [{ type: 'warp', x: 0, y: 7, toX: 0, toY: 60, turn: 0 }],
        tiles: [{ x0: -5, x1: 5, y0: 0, y1: 3, kind: 'green', h: [0, 0] }, { x0: -5, x1: 5, y0: 3, y1: 6, kind: 'green', h: [0, 1.5] }, { x0: -5, x1: 5, y0: 6, y1: 100, kind: 'green', h: [0, 0] }] };
    const { path } = putt(course, 0, 1);
    assert.ok(path.every((value, i) => i % 3 !== 1 || !i || Math.abs(value - (path[i - 3] ?? value)) < 1));
});

test('ice carries a ball much further than turf', () => {
    const ice = { ...flat, tiles: [{ ...flat.tiles[0], kind: 'ice' }] };
    assert.ok(putt(ice, 0, 0.3).y - 1 > 3 * (putt(flat, 0, 0.3).y - 1));
});
