import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  RingGeometry, ShaderMaterial, SRGBColorSpace, TorusGeometry,
} from 'three';
import { BALL_RADIUS, buildWalls, CUP_RADIUS, GATE, gateLiftAt, groundAt, slideAt, tileAt, turnAt, WALL_HEIGHT, WARP_RADIUS, WINDMILL } from '../../../../shared/golf.mjs';

// Course plans use x across and y towards the cup. In the scene y becomes -z and height becomes y.
export const NEON = { pink: '#ff5fa8', blue: '#38b6ff', gold: '#ffc53d', mint: '#2ee6a6', violet: '#a874ff', orange: '#ff8a3c' };
// Safe arrows are single and shortcut arrows are double, so colour is never the only clue.
const ROUTE_COLOURS = { safe: '#eafff6', shortcut: '#ff5fa8' };
const RAIL = 0.14;
const BASE = -0.55;

export const heightAt = (course, x, y) => {
  const tile = tileAt(course, x, y);
  return tile ? groundAt(course, tile, x, y).h : 0;
};

const paint = (size, draw) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d');
  if (pen) draw(pen, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
};

const speckle = (pen, size, colours, count) => {
  for (let i = 0; i < count; i++) {
    pen.fillStyle = colours[i % colours.length];
    pen.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
  }
};

const paintTurf = () => paint(256, (pen, size) => {
  pen.fillStyle = '#0f8f78';
  pen.fillRect(0, 0, size, size);
  pen.fillStyle = '#0c7d6c';
  pen.fillRect(0, 0, size / 2, size / 2);
  pen.fillRect(size / 2, size / 2, size / 2, size / 2);
  speckle(pen, size, ['#1fb394', '#0a6b5e', '#2ee6a6'], 900);
});
const paintSand = () => paint(256, (pen, size) => {
  pen.fillStyle = '#e0a860';
  pen.fillRect(0, 0, size, size);
  pen.strokeStyle = '#c98b45';
  pen.lineWidth = 5;
  for (let y = 16; y < size; y += 32) {
    pen.beginPath();
    for (let x = 0; x <= size; x += 8) pen.lineTo(x, y + Math.sin((x / size) * Math.PI * 4) * 6);
    pen.stroke();
  }
  speckle(pen, size, ['#fff0c4', '#a86c30'], 1400);
});
const paintIce = () => paint(256, (pen, size) => {
  pen.fillStyle = '#a9e4ff';
  pen.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    pen.strokeStyle = i % 3 ? '#d9f5ff' : '#7cc4ea';
    pen.lineWidth = 1 + Math.random() * 2;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + (Math.random() - 0.5) * 110, y + (Math.random() - 0.5) * 110);
    pen.stroke();
  }
});
const paintBoost = () => paint(128, (pen, size) => {
  pen.fillStyle = '#3a1390';
  pen.fillRect(0, 0, size, size);
  pen.strokeStyle = '#ff5fa8';
  pen.lineWidth = 20;
  pen.beginPath();
  pen.moveTo(16, 92);
  pen.lineTo(64, 44);
  pen.lineTo(112, 92);
  pen.stroke();
});
const paintGlow = () => paint(64, (pen, size) => {
  const fade = pen.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.35, 'rgba(255,255,255,.38)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, size, size);
});

let glow;
export const glowTexture = () => (glow ??= paintGlow());

/** Collects triangles into one mesh, so a whole surface costs a single draw. */
const createSheet = () => {
  const positions = [], normals = [], uvs = [], colours = [];
  return {
    quad(corners, { normal, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], shade = [1, 1, 1, 1] } = {}) {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        positions.push(...corners[i]);
        uvs.push(...uv[i]);
        colours.push(shade[i], shade[i], shade[i]);
        if (normal) normals.push(...(Array.isArray(normal[0]) ? normal[i] : normal));
      }
    },
    mesh(material) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
      if (normals.length) geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
      else geometry.computeVertexNormals();
      return new Mesh(geometry, material);
    },
    get empty() { return !positions.length; },
  };
};

const addTile = (sheet, course, tile) => {
  const curved = course.mounds.some(m => m.x + m.r > tile.x0 && m.x - m.r < tile.x1 && m.y + m.r > tile.y0 && m.y - m.r < tile.y1);
  const size = curved ? 0.2 : 1.5;
  const columns = Math.ceil((tile.x1 - tile.x0) / size), rows = Math.ceil((tile.y1 - tile.y0) / size);
  const point = (column, row) => {
    const x = tile.x0 + ((tile.x1 - tile.x0) * column) / columns, y = tile.y0 + ((tile.y1 - tile.y0) * row) / rows;
    const { h, slopeX, slopeY } = groundAt(course, tile, x, y);
    const length = Math.hypot(slopeX, 1, slopeY);
    return { at: [x, h, -y], uv: [x / 2, y / 2], normal: [-slopeX / length, 1 / length, slopeY / length],
      // Higher ground is painted lighter, which makes gentle slopes readable.
      shade: 0.82 + Math.min(0.9, Math.max(-0.4, h)) * 0.75 };
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const corners = [point(column, row), point(column + 1, row), point(column + 1, row + 1), point(column, row + 1)];
      sheet.quad(corners.map(c => c.at), {
        normal: corners.map(c => c.normal), uv: corners.map(c => c.uv), shade: corners.map(c => c.shade),
      });
    }
  }
};

const addSkirt = (sheet, course, t) => {
  const low = (x, y) => groundAt(course, t, x, y).h;
  const side = (x0, y0, x1, y1) => sheet.quad(
    [[x0, BASE, -y0], [x1, BASE, -y1], [x1, low(x1, y1), -y1], [x0, low(x0, y0), -y0]],
    { shade: [0.25, 0.25, 1, 1] });
  side(t.x0, t.y0, t.x1, t.y0);
  side(t.x1, t.y0, t.x1, t.y1);
  side(t.x1, t.y1, t.x0, t.y1);
  side(t.x0, t.y1, t.x0, t.y0);
};

/** Lights the foot and lip of each ramp so a jump is easy to spot. */
const addRampLines = (sheet, tile) => {
  const [near, far] = tile.h;
  if (near === far) return;
  for (const [y, h] of [[tile.y0, near], [tile.y1 - 0.1, far - ((far - near) * 0.1) / (tile.y1 - tile.y0)]]) {
    const end = h + ((far - near) * 0.1) / (tile.y1 - tile.y0);
    sheet.quad([[tile.x0, h + 0.012, -y], [tile.x1, h + 0.012, -y], [tile.x1, end + 0.012, -(y + 0.1)], [tile.x0, end + 0.012, -(y + 0.1)]]);
  }
};

const distanceToLine = (line, x, y) => Math.min(...line.slice(1).map(([bx, by], i) => {
  const [ax, ay] = line[i], dx = bx - ax, dy = by - ay;
  const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}));

/** Paints arrows along both ways to the cup. Where they join, only the safe arrows carry on. */
const addRoutes = (group, course) => {
  for (const name of ['safe', 'shortcut']) {
    const line = course.routes[name], arrows = createSheet();
    const chevron = (x, y, dx, dy) => {
      const at = (ahead, out) => {
        const px = x + dx * ahead + dy * out, py = y + dy * ahead - dx * out;
        return [px, heightAt(course, px, py) + 0.02, -py];
      };
      for (const way of [-1, 1]) {
        arrows.quad([at(0.16, 0), at(-0.06, 0.24 * way), at(-0.2, 0.24 * way), at(0.02, 0)], { normal: [0, 1, 0] });
      }
    };
    line.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = line[i], length = Math.hypot(bx - ax, by - ay);
      if (course.obstacles.some(o => o.type === 'warp' && o.x === ax && o.y === ay)) return;
      const dx = (bx - ax) / length, dy = (by - ay) / length;
      for (let along = 0.5; along < length - 0.3; along += 1.15) {
        const x = ax + dx * along, y = ay + dy * along;
        if (tileAt(course, x, y)?.kind === 'water' || Math.hypot(x - course.cup[0], y - course.cup[1]) < 0.8) continue;
        if (course.obstacles.some(o => o.type === 'warp' && Math.hypot(x - o.x, y - o.y) < 0.75)) continue;
        if (name === 'shortcut' && distanceToLine(course.routes.safe, x, y) < 0.7) continue;
        chevron(x, y, dx, dy);
        if (name === 'shortcut') chevron(x + dx * 0.24, y + dy * 0.24, dx, dy);
      }
    });
    if (!arrows.empty) group.add(arrows.mesh(new MeshBasicMaterial({
      color: ROUTE_COLOURS[name], transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide,
    })));
  }
};

const addRails = (group, course, colour) => {
  const body = createSheet(), light = createSheet(), halo = createSheet();
  for (const w of buildWalls(course)) {
    const length = Math.hypot(w.bx - w.ax, w.by - w.ay);
    const dx = (w.bx - w.ax) / length, dy = (w.by - w.ay) / length;
    const midX = (w.ax + w.bx) / 2, midY = (w.ay + w.by) / 2;
    // The rail sits outside the turf, with its inner face where balls bounce.
    const flip = tileAt(course, midX - dy * 0.05, midY + dx * 0.05) ? 1 : -1;
    const ox = dy * flip, oy = -dx * flip;
    const reach = (x, y, way) => (tileAt(course, x + (way * dx + ox) * 0.07, y + (way * dy + oy) * 0.07) ? 0 : RAIL * way);
    const a = reach(w.ax, w.ay, -1), b = reach(w.bx, w.by, 1);
    const ends = [[w.ax + dx * a, w.ay + dy * a, w.ah], [w.bx + dx * b, w.by + dy * b, w.bh]];
    const at = (end, out, up) => [ends[end][0] + ox * out, up === null ? BASE : ends[end][2] + up, -(ends[end][1] + oy * out)];
    const top = WALL_HEIGHT;
    body.quad([at(0, 0, -0.05), at(1, 0, -0.05), at(1, 0, top), at(0, 0, top)]);
    body.quad([at(0, RAIL, null), at(1, RAIL, null), at(1, RAIL, top), at(0, RAIL, top)]);
    body.quad([at(0, 0, null), at(0, RAIL, null), at(0, RAIL, top), at(0, 0, top)]);
    body.quad([at(1, 0, null), at(1, RAIL, null), at(1, RAIL, top), at(1, 0, top)]);
    light.quad([at(0, 0, top), at(1, 0, top), at(1, RAIL, top), at(0, RAIL, top)]);
    halo.quad([at(0, -0.32, top + 0.02), at(1, -0.32, top + 0.02), at(1, RAIL + 0.32, top + 0.02), at(0, RAIL + 0.32, top + 0.02)],
      { uv: [[0.5, 0], [0.5, 0], [0.5, 1], [0.5, 1]] });
  }
  const rail = body.mesh(new MeshStandardMaterial({ color: '#3a2186', roughness: 0.6, side: DoubleSide }));
  rail.castShadow = rail.receiveShadow = true;
  group.add(rail, light.mesh(new MeshBasicMaterial({ color: colour, side: DoubleSide })), halo.mesh(new MeshBasicMaterial({
    map: glowTexture(), color: colour, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  })));
};

const createWater = () => new ShaderMaterial({
  uniforms: { time: { value: 0 } },
  vertexShader: 'varying vec2 spot; void main() { spot = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `precision highp float; varying vec2 spot; uniform float time;
    void main() {
      float wave = sin(spot.x * 3.1 + time * 1.3 + sin(spot.y * 2.3 - time)) + sin(spot.y * 4.7 - time * 1.7 + sin(spot.x * 3.7 + time * .6));
      float crest = smoothstep(1.15, 1.75, wave);
      vec3 colour = mix(vec3(.01, .10, .36), vec3(.02, .34, .72), wave * .25 + .5) + crest * vec3(.35, .75, .8);
      gl_FragColor = vec4(colour, 1.0);
      #include <colorspace_fragment>
    }`,
});

/** Cuts a polygon down to a rectangle. */
const clip = (polygon, tile) => {
  const sides = [p => p[0] - tile.x0, p => tile.x1 - p[0], p => p[1] - tile.y0, p => tile.y1 - p[1]];
  return sides.reduce((points, inside) => points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], a = inside(p), b = inside(q);
    const cross = (a < 0) === (b < 0) ? [] : [[p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]];
    return a < 0 ? cross : [p, ...cross];
  }), polygon);
};

const addBlock = (group, course, o) => {
  const cos = Math.cos(o.turn), sin = Math.sin(o.turn);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const dx = (sx * o.w) / 2, dy = (sy * o.l) / 2;
    return [o.x + dx * cos - dy * sin, o.y + dx * sin + dy * cos];
  });
  const sides = createSheet(), top = createSheet();
  for (const tile of course.tiles) {
    const points = clip(corners, tile);
    if (points.length < 3) continue;
    const lift = ([x, y], up) => [x, heightAt(course, x, y) + up, -y];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      sides.quad([lift(p, 0), lift(q, 0), lift(q, 0.45), lift(p, 0.45)], { shade: [0.6, 0.6, 1.3, 1.3] });
      if (i && i < points.length - 1) top.quad([lift(points[0], 0.45), lift(p, 0.45), lift(q, 0.45), lift(q, 0.45)]);
    });
  }
  if (sides.empty) return;
  const box = sides.mesh(new MeshStandardMaterial({ color: '#7b3cff', roughness: 0.5, side: DoubleSide, vertexColors: true }));
  box.castShadow = true;
  group.add(box, top.mesh(new MeshBasicMaterial({ color: '#c9a8ff', side: DoubleSide })));
};

const solid = (geometry, colour, extra) => {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: colour, roughness: 0.45, ...extra }));
  mesh.castShadow = true;
  return mesh;
};
const lit = (geometry, colour) => new Mesh(geometry, new MeshBasicMaterial({ color: colour }));

const addBumper = (group, course, o) => {
  const bumper = new Group();
  const post = solid(new CylinderGeometry(o.r * 0.82, o.r * 0.82, 0.42, 28), '#fff4dc');
  post.position.y = 0.21;
  const ring = lit(new TorusGeometry(o.r * 0.86, 0.09, 10, 32), NEON.pink);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.26;
  const cap = solid(new CylinderGeometry(o.r * 0.6, o.r * 0.82, 0.14, 28), NEON.gold, { emissive: NEON.orange, emissiveIntensity: 0.5 });
  cap.position.y = 0.49;
  bumper.add(post, ring, cap);
  bumper.position.set(o.x, heightAt(course, o.x, o.y), -o.y);
  group.add(bumper);
  let hit = 0;
  return (seconds, balls, delta) => {
    hit = balls.some(b => Math.hypot(b.x - o.x, b.y - o.y) < o.r + 0.24) ? 1 : Math.max(0, hit - delta * 4);
    bumper.scale.set(1 + hit * 0.16, 1, 1 + hit * 0.16);
    ring.material.color.set(hit > 0.3 ? '#ffffff' : NEON.pink);
  };
};

const addSpinner = (group, course, o) => {
  const spinner = new Group();
  const hub = solid(new CylinderGeometry(0.24, 0.3, 0.5, 20), NEON.gold, { emissive: NEON.orange, emissiveIntensity: 0.35 });
  hub.position.y = 0.25;
  const arm = solid(new BoxGeometry(o.length * 2, 0.24, 0.24), NEON.pink, { emissive: NEON.pink, emissiveIntensity: 0.55 });
  arm.position.y = 0.24;
  spinner.add(hub, arm);
  spinner.position.set(o.x, heightAt(course, o.x, o.y), -o.y);
  group.add(spinner);
  return seconds => { spinner.rotation.y = turnAt(o, seconds); };
};

const addSlider = (group, course, o) => {
  const h = heightAt(course, o.x, o.y);
  const track = lit(new BoxGeometry(o.travel * 2 + o.w, 0.012, 0.08), '#6f45e0');
  track.position.set(o.x, h + 0.008, -o.y);
  const gate = new Group();
  const box = solid(new BoxGeometry(o.w, 0.5, o.l), '#ff8a3c', { emissive: '#ff5d2c', emissiveIntensity: 0.25 });
  box.position.y = 0.25;
  const stripe = lit(new BoxGeometry(o.w + 0.02, 0.09, o.l + 0.02), '#fff0a8');
  stripe.position.y = 0.36;
  gate.add(box, stripe);
  group.add(track, gate);
  return seconds => gate.position.set(o.x + slideAt(o, seconds), h, -o.y);
};

const addGate = (group, course, o) => {
  const frame = new Group(), door = new Group();
  const height = GATE.open + 0.5;
  for (const way of [-1, 1]) {
    const post = solid(new BoxGeometry(0.16, height, 0.3), '#5a34d6');
    post.position.set(way * (o.w / 2 + 0.08), height / 2, 0);
    frame.add(post);
  }
  const lamp = lit(new BoxGeometry(o.w + 0.32, 0.1, 0.16), NEON.mint);
  lamp.position.y = height;
  const bars = Math.max(3, Math.round(o.w / 0.3));
  for (let i = 0; i < bars; i++) {
    const bar = solid(new BoxGeometry(0.07, 0.42, 0.07), '#fff4dc');
    bar.position.set(((i + 0.5) / bars - 0.5) * o.w, 0.21, 0);
    door.add(bar);
  }
  for (const y of [0.05, 0.38]) {
    const beam = solid(new BoxGeometry(o.w, 0.08, GATE.depth), NEON.orange, { emissive: '#ff5d2c', emissiveIntensity: 0.4 });
    beam.position.y = y;
    door.add(beam);
  }
  frame.add(lamp, door);
  frame.position.set(o.x, heightAt(course, o.x, o.y), -o.y);
  frame.rotation.y = o.turn;
  group.add(frame);
  let lift = GATE.open;
  return (seconds, balls, delta, rolled) => {
    const target = gateLiftAt(o, rolled);
    // It drops exactly with the putt and winds back up once the balls have stopped.
    lift = target < lift ? target : Math.min(target, lift + delta * 2);
    door.position.y = lift;
    lamp.material.color.set(target <= 2 * BALL_RADIUS ? '#ff3b5c' : rolled > 0 ? NEON.gold : NEON.mint);
  };
};

/** Two ends of a wormhole. The mouth swirls inwards and the far end points the way balls leave. */
const addWarp = (group, course, o) => {
  const swirls = [[o.x, o.y, 1], [o.toX, o.toY, -1]].map(([x, y, way]) => {
    const end = new Group();
    const swirl = new Mesh(new CircleGeometry(WARP_RADIUS, 40).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { time: { value: 0 }, way: { value: way } },
      vertexShader: 'varying vec2 spot; void main() { spot = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 spot; uniform float time; uniform float way;
        void main() {
          float r = length(spot), turn = atan(spot.y, spot.x);
          float arm = smoothstep(.15, .9, sin(turn * 3.0 + r * 9.0 + time * 4.0 * way) * .5 + .5);
          vec3 edge = way > 0.0 ? vec3(.62, .25, 1.0) : vec3(.1, .75, 1.0);
          gl_FragColor = vec4(mix(vec3(.01, .0, .04), edge, arm * smoothstep(.05, .95, r)), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    swirl.position.y = 0.024;
    const colour = way > 0 ? NEON.violet : NEON.blue;
    const rim = lit(new TorusGeometry(WARP_RADIUS, 0.045, 8, 40), colour);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.03;
    const beam = new Mesh(new CylinderGeometry(WARP_RADIUS * 1.25, WARP_RADIUS * 0.95, 1.1, 32, 1, true), new MeshBasicMaterial({
      color: colour, transparent: true, opacity: 0.16, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    }));
    beam.position.y = 0.55;
    end.add(swirl, rim, beam);
    end.position.set(x, heightAt(course, x, y), -y);
    group.add(end);
    return swirl.material.uniforms.time;
  });
  const pointer = createSheet();
  const dx = Math.sin(o.turn), dy = Math.cos(o.turn);
  const at = (ahead, out) => {
    const x = o.toX + dx * ahead + dy * out, y = o.toY + dy * ahead - dx * out;
    return [x, heightAt(course, x, y) + 0.03, -y];
  };
  for (const start of [0.62, 0.86]) {
    for (const way of [-1, 1]) {
      pointer.quad([at(start + 0.16, 0), at(start - 0.06, 0.26 * way), at(start - 0.2, 0.26 * way), at(start + 0.02, 0)], { normal: [0, 1, 0] });
    }
  }
  group.add(pointer.mesh(new MeshBasicMaterial({ color: NEON.blue, side: DoubleSide })));
  return (seconds, balls, delta, rolled, ambient) => { for (const time of swirls) time.value = ambient; };
};

const addWindmill = (group, course, o) => {
  const mill = new Group();
  const { width, depth, gap, hub, blade, bladeWidth, blades } = WINDMILL;
  const side = (width - gap) / 2;
  const walls = '#5a34d6';
  for (const way of [-1, 1]) {
    const foot = solid(new BoxGeometry(side, 0.95, depth), walls);
    foot.position.set((way * (gap + side)) / 2, 0.475, 0);
    const trim = lit(new BoxGeometry(0.05, 0.95, 0.05), NEON.gold);
    trim.position.set((way * gap) / 2, 0.475, depth / 2);
    mill.add(foot, trim);
  }
  const lintel = solid(new BoxGeometry(width, 0.16, depth), '#7c5cf5');
  lintel.position.y = 1;
  const sill = lit(new BoxGeometry(gap, 0.05, 0.05), NEON.gold);
  sill.position.set(0, 0.93, depth / 2);
  const tower = solid(new CylinderGeometry(0.5, 0.95, 1.5, 8), walls);
  tower.position.y = 1.8;
  const roof = solid(new ConeGeometry(0.72, 0.75, 8), NEON.pink, { emissive: NEON.pink, emissiveIntensity: 0.3 });
  roof.position.y = 2.9;
  const sails = new Group();
  sails.position.set(0, hub, depth / 2 + 0.2);
  for (let i = 0; i < blades; i++) {
    const arm = new Group();
    const sail = solid(new BoxGeometry(bladeWidth, blade - 0.25, 0.05), '#fff4dc', { emissive: NEON.blue, emissiveIntensity: 0.45 });
    sail.position.y = -(blade + 0.25) / 2;
    const edge = lit(new BoxGeometry(0.05, blade - 0.05, 0.07), NEON.blue);
    edge.position.set(-bladeWidth / 2, -blade / 2, 0);
    arm.add(sail, edge);
    arm.rotation.z = (i * 2 * Math.PI) / blades;
    sails.add(arm);
  }
  const axle = solid(new CylinderGeometry(0.15, 0.15, 0.5, 16), NEON.gold);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0, hub, depth / 2 + 0.1);
  mill.add(lintel, sill, tower, roof, sails, axle);
  mill.position.set(o.x, heightAt(course, o.x, o.y), -o.y);
  group.add(mill);
  return seconds => { sails.rotation.z = turnAt(o, seconds); };
};

const addCup = (group, course) => {
  const [x, y] = course.cup;
  const cup = new Group();
  cup.position.set(x, heightAt(course, x, y), -y);
  const hole = lit(new CylinderGeometry(CUP_RADIUS, CUP_RADIUS, 0.02, 32), '#05020f');
  const rim = lit(new RingGeometry(CUP_RADIUS, CUP_RADIUS + 0.06, 40), NEON.gold);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.018;
  const beam = new Mesh(new CylinderGeometry(CUP_RADIUS * 0.9, CUP_RADIUS * 0.9, 5, 24, 1, true), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: 'varying float up; void main() { up = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'precision mediump float; varying float up; void main() { gl_FragColor = vec4(1.0, .72, .22, pow(1.0 - up, 2.2) * .34); }',
  }));
  beam.position.y = 2.5;
  const pole = solid(new CylinderGeometry(0.022, 0.022, 1.7, 8), '#fff4dc');
  pole.position.y = 0.85;
  const flag = new Mesh(new PlaneGeometry(0.72, 0.42, 10, 1).translate(0.36, 0, 0),
    new MeshBasicMaterial({ color: NEON.pink, side: DoubleSide }));
  flag.position.y = 1.47;
  cup.add(hole, rim, beam, pole, flag);
  group.add(cup);
  const rest = Float32Array.from(flag.geometry.attributes.position.array);
  return (ambient) => {
    const points = flag.geometry.attributes.position;
    for (let i = 0; i < points.count; i++) points.setZ(i, Math.sin(ambient * 5 - rest[i * 3] * 7) * 0.09 * rest[i * 3] * 1.6);
    points.needsUpdate = true;
  };
};

/**
 * Builds everything on one hole. `animate` places the moving parts.
 * @returns {{group: Group, bounds: {x0: number, x1: number, y0: number, y1: number},
 *   animate: (seconds: number, ambient: number, balls: {x: number, y: number}[], delta: number, rolled: number) => void}}
 * `rolled` counts seconds since the putt, which is what closes gates.
 */
export const buildCourseMesh = (course, index) => {
  const group = new Group();
  const turf = createSheet(), sand = createSheet(), ice = createSheet(), boost = createSheet(), water = createSheet(), skirt = createSheet(), lines = createSheet();
  const sheets = { green: turf, sand, ice, boost, water };
  for (const tile of course.tiles) {
    addTile(sheets[tile.kind], course, tile);
    addSkirt(skirt, course, tile);
    addRampLines(lines, tile);
  }
  const ground = (sheet, material) => {
    if (sheet.empty) return;
    const mesh = sheet.mesh(material);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  ground(turf, new MeshStandardMaterial({ map: paintTurf(), roughness: 0.95, vertexColors: true }));
  ground(sand, new MeshStandardMaterial({ map: paintSand(), roughness: 1 }));
  ground(ice, new MeshStandardMaterial({ map: paintIce(), roughness: 0.18, emissive: '#1d5f8c', emissiveIntensity: 0.35 }));
  const chevrons = paintBoost();
  ground(boost, new MeshBasicMaterial({ map: chevrons }));
  const waves = createWater();
  ground(water, waves);
  ground(lines, new MeshBasicMaterial({ color: NEON.gold }));
  group.add(skirt.mesh(new MeshStandardMaterial({ color: '#2a1668', roughness: 0.9, side: DoubleSide, vertexColors: true })));
  const rails = Object.values(NEON);
  addRoutes(group, course);
  addRails(group, course, new Color([rails[1], rails[0], rails[4], rails[2], rails[1]][index % 5]));

  const build = { block: addBlock, bumper: addBumper, spinner: addSpinner, slider: addSlider, gate: addGate, warp: addWarp, windmill: addWindmill };
  const movers = course.obstacles.map(o => build[o.type](group, course, o)).filter(Boolean);
  const waveFlag = addCup(group, course);

  const span = (pick, best) => Math.max(...course.tiles.map(t => t[pick] * best)) * best;
  return {
    group,
    bounds: { x0: span('x0', -1), x1: span('x1', 1), y0: span('y0', -1), y1: span('y1', 1) },
    animate(seconds, ambient, balls, delta, rolled) {
      for (const move of movers) move(seconds, balls, delta, rolled, ambient);
      waves.uniforms.time.value = ambient;
      chevrons.offset.y = -((ambient * 1.4) % 1);
      waveFlag(ambient);
    },
  };
};
