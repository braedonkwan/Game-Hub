// Ball physics for Mini Golf. The server decides every putt here and sends the browser the path to replay.

/** @typedef {import('./golfCourses.mjs').Course} Course @typedef {import('./golfCourses.mjs').Tile} Tile */
/** @typedef {{ax: number, ay: number, ah: number, bx: number, by: number, bh: number}} Wall */
/** @typedef {{angle: number, power: number}} Putt Zero points from the tee end to the far end. Positive turns right. */
/** @typedef {'rest' | 'holed' | 'water' | 'out'} PuttResult */
/** @typedef {{x: number, y: number, h: number, vx: number, vy: number, vh: number, grounded: boolean, resting: boolean, result: PuttResult | null}} Ball */
/** @typedef {{result: PuttResult, x: number, y: number, path: number[]}} Roll */
/**
 * One moving or fixed edge for this instant. Moving edges turn about (cx, cy) at `spin` and drift sideways at `vx`.
 * @typedef {{ax: number, ay: number, bx: number, by: number, r: number, vx: number, spin: number, cx: number, cy: number, kick: number}} Edge
 */
/** A solid block for this instant, drifting sideways at `vx`. @typedef {{x: number, y: number, w: number, l: number, cos: number, sin: number, vx: number}} Box */
/** @typedef {{edges: Edge[], boxes: Box[]}} Shapes */

export const BALL_RADIUS = 0.15;
export const CUP_RADIUS = 0.3;
export const WALL_HEIGHT = 0.3;
export const MAX_SPEED = 14;
export const WARP_RADIUS = 0.42;
/** Path points per second. */
export const PATH_RATE = 30;
export const MAX_ROLL_SECONDS = 14;
export const WINDMILL = Object.freeze({ width: 3, depth: 1.1, gap: 1.1, hub: 1.9, blade: 1.8, bladeWidth: 0.34, blades: 4 });
/** `open` is how far a raised gate hangs above the turf. */
export const GATE = Object.freeze({ depth: 0.24, open: 1.1 });

const STEPS_PER_POINT = 8;
const STEP = 1 / (PATH_RATE * STEPS_PER_POINT);
const GRAVITY = 12;
const FRICTION = { green: 2.6, sand: 11, ice: 0.7, boost: 0, water: 0 };
const BOOST = 16;
const WALL_BOUNCE = 0.74;
const LANDING_BOUNCE = 0.35;
const CUP_SPEED = 5.5;
const REST_SPEED = 0.07;
// A ball leaning on a rail across a slope never quite stops. This many still path points settles it.
const SETTLE_POINTS = 12;
const STEP_UP = 0.1;
const OBSTACLE_HEIGHT = 0.6;
/** How fast a solid block pushes out a ball that is inside it or squashed against a rail. */
const EJECT_SPEED = 3;
const AIM_STEP = 0.04;

const EPSILON = 1e-9;

/** @param {Course} course @param {number} x @param {number} y @returns {Tile | undefined} */
export const tileAt = (course, x, y) => course.tiles.find(t => x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1);

/**
 * Height and slope of the ground at a point on a tile.
 * @param {Course} course @param {Tile} tile @param {number} x @param {number} y
 */
export function groundAt(course, tile, x, y) {
    const [near, far] = tile.h;
    let slopeY = (far - near) / (tile.y1 - tile.y0);
    let slopeX = 0;
    let h = near + slopeY * (y - tile.y0);
    for (const m of course.mounds) {
        const dx = x - m.x, dy = y - m.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= m.r) continue;
        h += m.h * (1 + Math.cos(Math.PI * d / m.r)) / 2;
        if (d < EPSILON) continue;
        const slope = -m.h * Math.PI / (2 * m.r) * Math.sin(Math.PI * d / m.r);
        slopeX += slope * dx / d;
        slopeY += slope * dy / d;
    }
    return { h, slopeX, slopeY };
}

/** Walls stand on every tile edge that does not meet another tile. @param {Course} course @returns {Wall[]} */
export function buildWalls(course) {
    /** @type {Wall[]} */
    const walls = [];
    for (const t of course.tiles) {
        /** @type {[keyof Pick<Tile, 'x0' | 'x1'>, keyof Pick<Tile, 'x0' | 'x1'>][]} */
        const sides = [['x0', 'x1'], ['x1', 'x0']];
        for (const [side, facing] of sides) {
            const open = course.tiles.filter(o => o !== t && o[facing] === t[side]).map(o => [o.y0, o.y1]);
            for (const [from, to] of uncovered(t.y0, t.y1, open)) {
                walls.push({ ax: t[side], ay: from, ah: groundAt(course, t, t[side], from).h,
                    bx: t[side], by: to, bh: groundAt(course, t, t[side], to).h });
            }
        }
        /** @type {[keyof Pick<Tile, 'y0' | 'y1'>, keyof Pick<Tile, 'y0' | 'y1'>][]} */
        const ends = [['y0', 'y1'], ['y1', 'y0']];
        for (const [end, facing] of ends) {
            const open = course.tiles.filter(o => o !== t && o[facing] === t[end]).map(o => [o.x0, o.x1]);
            for (const [from, to] of uncovered(t.x0, t.x1, open)) {
                walls.push({ ax: from, ay: t[end], ah: groundAt(course, t, from, t[end]).h,
                    bx: to, by: t[end], bh: groundAt(course, t, to, t[end]).h });
            }
        }
    }
    return walls;
}

/** The parts of a range that none of the other ranges cover. @param {number} from @param {number} to @param {number[][]} ranges */
function uncovered(from, to, ranges) {
    /** @type {[number, number][]} */
    const gaps = [];
    let at = from;
    for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
        if (end <= at || start >= to) continue;
        if (start > at) gaps.push([at, start]);
        at = Math.max(at, end);
    }
    if (at < to) gaps.push([at, to]);
    return gaps;
}

/** Turn of a spinner or windmill, in radians. @param {{speed: number}} obstacle @param {number} seconds */
export const turnAt = (obstacle, seconds) => obstacle.speed * seconds;
/** Sideways offset of a sliding gate. @param {{speed: number, travel: number}} slider @param {number} seconds */
export const slideAt = (slider, seconds) => slider.travel * Math.sin(slider.speed * seconds);
/**
 * Height of a closing gate above the turf. Every gate is up while players aim, starts down with the putt
 * and is too low for a ball after `closes` seconds.
 * @param {{closes: number}} gate @param {number} rolled seconds since the putt
 */
export const gateLiftAt = (gate, rolled) => Math.max(0, GATE.open - (GATE.open - 2 * BALL_RADIUS) * rolled / gate.closes);

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by @param {Partial<Edge>} [motion] @returns {Edge} */
const edge = (ax, ay, bx, by, motion = {}) => ({ ax, ay, bx, by, r: 0, vx: 0, spin: 0, cx: 0, cy: 0, kick: 0, ...motion });

/** @param {number} x @param {number} y @param {number} w @param {number} l @param {number} [turn] @param {number} [vx] @returns {Box} */
const box = (x, y, w, l, turn = 0, vx = 0) => ({ x, y, w, l, cos: Math.cos(turn), sin: Math.sin(turn), vx });

/** Obstacles that never move. @param {Course} course @returns {Shapes} */
function fixedShapes(course) {
    /** @type {Shapes} */
    const shapes = { edges: [], boxes: [] };
    for (const o of course.obstacles) {
        if (o.type === 'block') shapes.boxes.push(box(o.x, o.y, o.w, o.l, o.turn));
        if (o.type === 'bumper') shapes.edges.push(edge(o.x, o.y, o.x, o.y, { r: o.r, kick: 5 }));
        if (o.type === 'windmill') {
            const side = (WINDMILL.width - WINDMILL.gap) / 2;
            const offset = (WINDMILL.gap + side) / 2;
            for (const dx of [-offset, offset]) shapes.boxes.push(box(o.x + dx, o.y, side, WINDMILL.depth));
        }
    }
    return shapes;
}

/**
 * Every obstacle where it stands after this many seconds.
 * @param {Course} course @param {Shapes} fixed @param {number} seconds @param {number} rolled seconds since this putt @returns {Shapes}
 */
function shapesAt(course, fixed, seconds, rolled) {
    /** @type {Shapes} */
    const shapes = { edges: [...fixed.edges], boxes: [...fixed.boxes] };
    const { edges, boxes } = shapes;
    for (const o of course.obstacles) {
        if (o.type === 'spinner') {
            const turn = turnAt(o, seconds);
            const dx = Math.cos(turn) * o.length, dy = Math.sin(turn) * o.length;
            edges.push(edge(o.x - dx, o.y - dy, o.x + dx, o.y + dy, { r: 0.12, spin: o.speed, cx: o.x, cy: o.y }));
        } else if (o.type === 'slider') {
            boxes.push(box(o.x + slideAt(o, seconds), o.y, o.w, o.l, 0, o.travel * o.speed * Math.cos(o.speed * seconds)));
        } else if (o.type === 'gate') {
            if (gateLiftAt(o, rolled) <= 2 * BALL_RADIUS) boxes.push(box(o.x, o.y, o.w, GATE.depth, o.turn));
        } else if (o.type === 'windmill') {
            // A blade blocks the doorway only while its tip is low enough to touch a ball.
            const quarter = 2 * Math.PI / WINDMILL.blades;
            const turn = turnAt(o, seconds);
            const swing = turn - quarter * Math.round(turn / quarter);
            if (WINDMILL.blade * Math.cos(swing) < WINDMILL.hub - 2 * BALL_RADIUS) continue;
            const drop = WINDMILL.hub - BALL_RADIUS;
            const x = o.x + drop * Math.tan(swing);
            const y = o.y - WINDMILL.depth / 2 - 0.2;
            edges.push(edge(x - WINDMILL.bladeWidth / 2, y, x + WINDMILL.bladeWidth / 2, y,
                { vx: drop * o.speed / Math.cos(swing) ** 2 }));
        }
    }
    return shapes;
}

/** Sends a ball that rolls into a wormhole out of the far end at the same speed. @param {Course} course @param {Ball} ball @returns {boolean} */
function warp(course, ball) {
    for (const o of course.obstacles) {
        if (o.type !== 'warp' || (ball.x - o.x) ** 2 + (ball.y - o.y) ** 2 >= WARP_RADIUS ** 2) continue;
        const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        ball.x = o.toX;
        ball.y = o.toY;
        ball.h = heightAt(course, o.toX, o.toY) ?? 0;
        ball.vx = Math.sin(o.turn) * speed;
        ball.vy = Math.cos(o.turn) * speed;
        ball.vh = 0;
        return true;
    }
    return false;
}

/** Bounces the ball off a surface facing (nx, ny) that moves at (sx, sy). @param {Ball} ball @param {number} nx @param {number} ny @param {number} [sx] @param {number} [sy] @param {number} [kick] */
function bounce(ball, nx, ny, sx = 0, sy = 0, kick = 0) {
    const approach = (ball.vx - sx) * nx + (ball.vy - sy) * ny;
    if (approach >= 0) return;
    const push = Math.max(-approach * (1 + WALL_BOUNCE), kick - approach);
    ball.vx += push * nx;
    ball.vy += push * ny;
}

/** Pushes the ball off an edge and bounces it. @param {Ball} ball @param {Edge} e */
function collide(ball, e) {
    const lx = e.bx - e.ax, ly = e.by - e.ay;
    const length = lx * lx + ly * ly;
    const along = length ? Math.min(1, Math.max(0, ((ball.x - e.ax) * lx + (ball.y - e.ay) * ly) / length)) : 0;
    const px = e.ax + along * lx, py = e.ay + along * ly;
    const dx = ball.x - px, dy = ball.y - py;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const reach = BALL_RADIUS + e.r;
    if (distance >= reach || distance < EPSILON) return;
    const nx = dx / distance, ny = dy / distance;
    ball.x = px + nx * reach;
    ball.y = py + ny * reach;
    bounce(ball, nx, ny, e.vx - e.spin * (py - e.cy), e.spin * (px - e.cx), e.kick);
}

/** The ball's place in a block's own axes, and how far it is outside each pair of faces. @param {Ball} ball @param {Box} b */
function placeIn(ball, b) {
    const dx = ball.x - b.x, dy = ball.y - b.y;
    const u = dx * b.cos + dy * b.sin, v = dy * b.cos - dx * b.sin;
    return { u, v, du: Math.abs(u) - b.w / 2, dv: Math.abs(v) - b.l / 2 };
}

/** Keeps the ball outside a solid block. @param {Course} course @param {Ball} ball @param {Box} b */
function collideBox(course, ball, b) {
    const { u, v, du, dv } = placeIn(ball, b);
    if (du >= BALL_RADIUS || dv >= BALL_RADIUS) return;
    if (du <= 0 && dv <= 0) {
        // Only a squashed ball or one that dropped in from above gets here. Slide it out of the
        // nearest face that opens onto the course, never through a rail.
        const faces = [[1, 0, b.w / 2 - u], [-1, 0, b.w / 2 + u], [0, 1, b.l / 2 - v], [0, -1, b.l / 2 + v]]
            .map(([fu, fv, depth]) => ({ nx: fu * b.cos - fv * b.sin, ny: fu * b.sin + fv * b.cos, depth }))
            .sort((p, q) => p.depth - q.depth);
        const { nx, ny } = faces.find(f => tileAt(course, ball.x + f.nx * (f.depth + BALL_RADIUS), ball.y + f.ny * (f.depth + BALL_RADIUS))) ?? faces[0];
        ball.x += nx * EJECT_SPEED * STEP;
        ball.y += ny * EJECT_SPEED * STEP;
        ball.vx = nx * EJECT_SPEED;
        ball.vy = ny * EJECT_SPEED;
        return;
    }
    const outU = Math.max(0, du) * Math.sign(u), outV = Math.max(0, dv) * Math.sign(v);
    const distance = Math.sqrt(outU * outU + outV * outV);
    if (distance >= BALL_RADIUS) return;
    const nx = (outU * b.cos - outV * b.sin) / distance, ny = (outU * b.sin + outV * b.cos) / distance;
    ball.x += nx * (BALL_RADIUS - distance);
    ball.y += ny * (BALL_RADIUS - distance);
    bounce(ball, nx, ny, b.vx);
}

/** Slides a ball squashed between a moving gate and a rail along the rail to the gate's nearer end. @param {Ball} ball @param {Box} b */
function squeeze(ball, b) {
    const { v, du, dv } = placeIn(ball, b);
    if (du > BALL_RADIUS - 1e-3 || dv > 0) return;
    const way = v < 0 ? -1 : 1;
    ball.y += way * EJECT_SPEED * STEP;
    ball.vy = way * EJECT_SPEED;
    ball.resting = false;
}

/** @param {Ball} ball @param {Wall} w */
function collideWall(ball, w) {
    const lx = w.bx - w.ax, ly = w.by - w.ay;
    const along = Math.min(1, Math.max(0, ((ball.x - w.ax) * lx + (ball.y - w.ay) * ly) / (lx * lx + ly * ly)));
    if (ball.h > w.ah + along * (w.bh - w.ah) + WALL_HEIGHT) return;
    collide(ball, edge(w.ax, w.ay, w.bx, w.by));
}

/** @param {Course} course @param {number} x @param {number} y */
const heightAt = (course, x, y) => {
    const tile = tileAt(course, x, y);
    return tile && groundAt(course, tile, x, y).h;
};

/** @param {Course} course @param {Ball} ball @param {readonly Wall[]} walls @param {Shapes} shapes */
function step(course, ball, walls, { edges, boxes }) {
    const tile = tileAt(course, ball.x, ball.y);
    if (!tile) {
        // Over the rail. Let it fall for a moment so the browser can show it.
        ball.vh -= GRAVITY * STEP;
        ball.h += ball.vh * STEP;
        ball.x += ball.vx * STEP;
        ball.y += ball.vy * STEP;
        if (ball.h < -2) ball.result = 'out';
        return;
    }
    // A ball in the air sails over a wormhole.
    if (ball.grounded && warp(course, ball)) return;
    const ground = groundAt(course, tile, ball.x, ball.y);
    if (ball.grounded) {
        if (tile.kind === 'boost') ball.vy = Math.min(MAX_SPEED, ball.vy + BOOST * STEP);
        const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        const pull = GRAVITY * Math.sqrt(ground.slopeX ** 2 + ground.slopeY ** 2);
        const grip = FRICTION[tile.kind];
        ball.resting = speed < REST_SPEED && pull <= grip;
        if (ball.resting) {
            ball.vx = ball.vy = 0;
        } else {
            ball.vx -= GRAVITY * ground.slopeX * STEP;
            ball.vy -= GRAVITY * ground.slopeY * STEP;
            const moving = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
            const kept = moving > EPSILON ? Math.max(0, moving - grip * STEP) / moving : 0;
            ball.vx *= kept;
            ball.vy *= kept;
        }
        const dx = ball.x - course.cup[0], dy = ball.y - course.cup[1];
        const off = Math.sqrt(dx * dx + dy * dy) / CUP_RADIUS;
        // A slow ball drops from the rim. A quick one has to cross the middle.
        if (off < 1 && speed < CUP_SPEED * (1 - off * 0.55)) {
            ball.x = course.cup[0];
            ball.y = course.cup[1];
            ball.h = ground.h - 2 * BALL_RADIUS;
            ball.result = 'holed';
            return;
        }
        ball.vh = ball.vx * ground.slopeX + ball.vy * ground.slopeY;
    }

    const fromX = ball.x, fromY = ball.y;
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    const falling = ball.h + ball.vh * STEP - GRAVITY * STEP * STEP / 2;
    // The side of a higher tile stops the ball like a wall.
    if ((heightAt(course, ball.x, ball.y) ?? -Infinity) > falling + STEP_UP) {
        const blockedX = (heightAt(course, ball.x, fromY) ?? -Infinity) > falling + STEP_UP;
        if (blockedX) { ball.x = fromX; ball.vx *= -WALL_BOUNCE; }
        else { ball.y = fromY; ball.vy *= -WALL_BOUNCE; }
    }
    const low = ball.h < ground.h + OBSTACLE_HEIGHT;
    if (low) {
        for (const e of edges) collide(ball, e);
        for (const b of boxes) collideBox(course, ball, b);
    }
    // Walls have the last word so a gate can never push a ball through one.
    for (const wall of walls) collideWall(ball, wall);
    if (low) for (const b of boxes) if (b.vx) squeeze(ball, b);

    const next = tileAt(course, ball.x, ball.y);
    if (!next) { ball.grounded = false; return; }
    const below = groundAt(course, next, ball.x, ball.y);
    if (falling > below.h + 1e-4) {
        ball.grounded = false;
        ball.vh -= GRAVITY * STEP;
        ball.h = falling;
        return;
    }
    if (next.kind === 'water') {
        ball.h = below.h;
        ball.result = 'water';
        return;
    }
    const slope = ball.vx * below.slopeX + ball.vy * below.slopeY;
    const impact = ball.vh - slope;
    ball.h = below.h;
    ball.grounded = ball.grounded || impact > -1.5;
    ball.vh = ball.grounded ? slope : slope - impact * LANDING_BOUNCE;
}

/**
 * Where a putt heads, bouncing off rails and obstacles as they stand now. Slopes and friction are left for the player to judge.
 * @param {Course} course @param {{x: number, y: number}} from @param {Putt} putt @param {number} clock @param {number} length how far to look ahead
 * @returns {{x: number, y: number, along: number}[]} points a short, even distance apart
 */
export function aimPath(course, from, putt, clock, length) {
    const walls = buildWalls(course);
    const { edges, boxes } = shapesAt(course, fixedShapes(course), clock, 0);
    // The course stands still while players aim.
    const still = { edges: edges.map(e => ({ ...e, vx: 0, spin: 0 })), boxes: boxes.map(b => ({ ...b, vx: 0 })) };
    const speed = Math.max(0.05, putt.power) * MAX_SPEED;
    /** @type {Ball} */
    const ball = { x: from.x, y: from.y, h: heightAt(course, from.x, from.y) ?? 0, vh: 0, grounded: true, resting: false, result: null,
        vx: Math.sin(putt.angle) * speed, vy: Math.cos(putt.angle) * speed };
    const points = [{ x: ball.x, y: ball.y, along: 0 }];
    for (let along = AIM_STEP; along <= length; along += AIM_STEP) {
        const pace = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        if (pace < EPSILON) break;
        ball.x += ball.vx / pace * AIM_STEP;
        ball.y += ball.vy / pace * AIM_STEP;
        for (const e of still.edges) collide(ball, e);
        for (const b of still.boxes) collideBox(course, ball, b);
        for (const wall of walls) collideWall(ball, wall);
        const h = heightAt(course, ball.x, ball.y);
        // Stop at the side of a higher tile.
        if (h === undefined || h > ball.h + STEP_UP) break;
        ball.h = h;
        warp(course, ball);
        points.push({ x: ball.x, y: ball.y, along });
    }
    return points;
}

/** @param {number} value */
const round = value => Math.round(value * 1000) / 1000;

/**
 * Rolls every ball together until they all stop. Balls pass through each other.
 * `path` lists x, y and height for each point, ending when that ball does.
 * @param {Course} course @param {{x: number, y: number, putt?: Putt | null}[]} starts
 * @param {number} [clock] seconds the course has already been moving
 * @returns {{seconds: number, rolls: Roll[]}}
 */
export function rollBalls(course, starts, clock = 0) {
    const walls = buildWalls(course);
    const fixed = fixedShapes(course);
    const balls = starts.map(({ x, y, putt }) => {
        const speed = putt ? Math.min(1, Math.max(0, putt.power)) * MAX_SPEED : 0;
        return /** @type {Ball} */ ({ x, y, h: heightAt(course, x, y) ?? 0, vh: 0, grounded: true, resting: !putt, result: null,
            vx: putt ? Math.sin(putt.angle) * speed : 0, vy: putt ? Math.cos(putt.angle) * speed : 0 });
    });
    const paths = balls.map(ball => [round(ball.x), round(ball.y), round(ball.h)]);
    const still = balls.map(() => 0);
    let points = 0;
    while (points < MAX_ROLL_SECONDS * PATH_RATE
        && balls.some((ball, i) => !ball.result && still[i] < SETTLE_POINTS && (!ball.resting || ball.vx || ball.vy))) {
        const before = balls.map(ball => [ball.x, ball.y]);
        for (let i = 0; i < STEPS_PER_POINT; i++) {
            const rolled = points / PATH_RATE + i * STEP;
            const shapes = shapesAt(course, fixed, clock + rolled, rolled);
            for (const ball of balls) if (!ball.result) step(course, ball, walls, shapes);
        }
        points++;
        balls.forEach((ball, i) => {
            const path = paths[i];
            const moved = Math.abs(ball.x - before[i][0]) + Math.abs(ball.y - before[i][1]);
            still[i] = ball.grounded && moved < 0.002 ? still[i] + 1 : 0;
            // Stop recording once the ball is finished. Until then keep every point so paths share one clock.
            if (!ball.result || path.length === points * 3) path.push(round(ball.x), round(ball.y), round(ball.h));
        });
    }
    return {
        seconds: points / PATH_RATE,
        rolls: balls.map((ball, i) => {
            const path = paths[i];
            while (path.length > 3 && [1, 2, 3].every(n => path[path.length - n] === path[path.length - n - 3])) path.length -= 3;
            const lost = ball.result === 'water' || ball.result === 'out' || (!ball.result && !tileAt(course, ball.x, ball.y));
            return {
                result: ball.result ?? (lost ? 'out' : 'rest'),
                // A lost ball goes back to where it was hit from.
                x: lost ? starts[i].x : ball.x, y: lost ? starts[i].y : ball.y, path,
            };
        }),
    };
}
