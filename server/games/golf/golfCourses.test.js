const test = require('node:test');
const assert = require('node:assert/strict');
const { COURSES } = require('../../../shared/golfCourses.mjs');
const { MAX_SPEED, WARP_RADIUS, aimPath, rollBalls, tileAt } = require('../../../shared/golf.mjs');

const ROLLING_FRICTION = 2.6;
/** Whether a path goes where only this route goes. */
const takes = (path, [x, y]) => path.some((_, i) => i % 3 === 0 && Math.hypot(path[i] - x, path[i + 1] - y) < 1.2);

/** Whether this many putts, each aimed along the line, can reach the cup without straying onto the other route. */
function canFollow(course, line, other, putts) {
    const seen = new Set();
    // A hole in one takes a finer touch, and there is only one putt to search.
    const turns = putts === 1 ? [0, -0.02, 0.02, -0.04, 0.04] : [0, -0.04, 0.04];
    const extras = putts === 1 ? Array.from({ length: 22 }, (_, i) => i * 0.02) : [0.02, 0.07, 0.14, 0.24, 0.34];
    let spots = [{ x: course.tee[0], y: course.tee[1], joined: false }];
    for (let n = 1; n <= putts; n++) {
        const next = [];
        for (const { x, y, joined } of spots) {
            for (const [tx, ty] of line.slice(1)) {
                const distance = Math.hypot(tx - x, ty - y);
                if (distance < 0.5) continue;
                for (const turn of turns) {
                    for (const extra of extras) {
                        const putt = { angle: Math.atan2(tx - x, ty - y) + turn,
                            power: Math.min(1, Math.sqrt(2 * ROLLING_FRICTION * distance) / MAX_SPEED + extra) };
                        const { rolls: [roll] } = rollBalls(course, [{ x, y, putt }], n * 1.7);
                        if (!['rest', 'holed'].includes(roll.result) || takes(roll.path, other[1])) continue;
                        const followed = joined || takes(roll.path, line[1]);
                        if (roll.result === 'holed') {
                            if (followed) return true;
                            continue;
                        }
                        const spot = [Math.round(roll.x), Math.round(roll.y), followed].join();
                        if (n === putts || seen.has(spot)) continue;
                        seen.add(spot);
                        next.push({ x: roll.x, y: roll.y, joined: followed });
                    }
                }
            }
        }
        spots = next;
    }
    return false;
}

for (const course of COURSES) {
    const { safe, shortcut, dare } = course.routes;
    test(course.name + ' has a safe way that takes par', () => assert.ok(canFollow(course, safe, shortcut, course.par)));
    test(course.name + ' has a shortcut that saves a stroke', () => assert.ok(canFollow(course, shortcut, safe, course.par - 1)));
    test(course.name + ' keeps its safe way clear', () => {
        safe.slice(1).forEach(([x, y], i) => {
            const [fromX, fromY] = safe[i];
            for (let clock = 0; clock < 8; clock += 0.5) {
                const line = aimPath(course, { x: fromX, y: fromY }, { angle: Math.atan2(x - fromX, y - fromY), power: 0.5 }, clock, Math.hypot(x - fromX, y - fromY));
                assert.ok(Math.hypot(line.at(-1).x - x, line.at(-1).y - y) < 0.1, `Something stands between ${safe[i]} and ${safe[i + 1]}`);
            }
        });
    });
    test(course.name + ' draws both routes from the fork to the cup', () => {
        assert.ok(dare && tileAt(course, ...course.tee));
        for (const line of [safe, shortcut]) {
            assert.deepEqual(line.at(-1), course.cup);
            line.slice(1).forEach(([bx, by], i) => {
                const [ax, ay] = line[i];
                const warp = course.obstacles.find(o => o.type === 'warp' && o.x === ax && o.y === ay);
                if (warp) {
                    assert.deepEqual([bx, by], [warp.toX, warp.toY]);
                    return;
                }
                for (let part = 0; part <= 1; part += 0.05) {
                    const tile = tileAt(course, ax + (bx - ax) * part, ay + (by - ay) * part);
                    // Nothing on the safe way slows a ball or swallows it.
                    assert.ok(tile && (line === shortcut || tile.kind === 'green'));
                }
            });
        }
    });
}

test('wormholes open and end on dry ground, clear of the safe way', () => {
    for (const course of COURSES) {
        for (const o of course.obstacles.filter(entry => entry.type === 'warp')) {
            for (const [x, y] of [[o.x, o.y], [o.toX, o.toY]]) assert.notEqual((tileAt(course, x, y) ?? { kind: 'water' }).kind, 'water', course.name);
            assert.ok(Math.hypot(o.toX - o.x, o.toY - o.y) > 3, 'The browser spots a wormhole by the size of the jump');
            course.routes.safe.slice(1).forEach(([bx, by], i) => {
                const [ax, ay] = course.routes.safe[i];
                for (let part = 0; part <= 1; part += 0.02) {
                    assert.ok(Math.hypot(ax + (bx - ax) * part - o.x, ay + (by - ay) * part - o.y) > WARP_RADIUS + 0.3, course.name);
                }
            });
        }
    }
});

test('no two tiles overlap', () => {
    for (const { name, tiles } of COURSES) {
        tiles.forEach((a, i) => tiles.slice(0, i).forEach(b => assert.ok(
            Math.min(a.x1, b.x1) <= Math.max(a.x0, b.x0) || Math.min(a.y1, b.y1) <= Math.max(a.y0, b.y0), name)));
    }
});
