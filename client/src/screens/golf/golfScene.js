import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color,
  ConeGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial,
  RingGeometry, Scene, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from 'three';
import { COURSES } from '../../../../shared/golfCourses.mjs';
import { aimPath, BALL_RADIUS, PATH_RATE } from '../../../../shared/golf.mjs';
import { buildCritter } from '../../components/PlayerCritter';
import { createCritterTexture } from '../../utils/critterTexture';
import { isSameUsername } from '../../utils/username';
import { buildCourseMesh, glowTexture, heightAt, NEON } from './golfCourseMesh';

const SKY = '#1c0a3c';
const TRAIL_POINTS = 26;
const SPARKS = 160;
const AIM_DOTS = 16;
// A change of speed this sharp between path points means the ball hit something.
const KNOCK_SPEED = 1.6;
// No ball rolls this far between path points, so it must have gone through a wormhole.
const WARP_STEP = 2.5;
const HOLE_INTRO_SECONDS = 1.3;
// Slow phones drop to sharper frame rates by giving up pixels first and shadows second.
const QUALITY = [{ pixels: 2, shadows: true }, { pixels: 1.5, shadows: true }, { pixels: 1.1, shadows: false }];
const SLOW_FRAME_MS = 25;
// Remembered between holes and matches so a slow phone only adjusts once.
let quality = 0;

const createSky = () => new Mesh(new SphereGeometry(150, 32, 20), new ShaderMaterial({
  side: BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `precision highp float; varying vec3 way;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
    void main() {
      vec3 d = normalize(way);
      vec3 colour = mix(vec3(.115, .016, .19), vec3(.007, .003, .03), smoothstep(-.05, .55, d.y));
      float cloud = sin(d.x * 5.0 + sin(d.y * 7.0) * 1.5) * sin(d.z * 4.0 + d.x * 3.0);
      colour += smoothstep(.1, 1.0, cloud) * vec3(.0, .035, .08);
      vec3 cell = floor(d * 90.0);
      float star = step(.988, hash(cell)) * smoothstep(.5, .1, length(fract(d * 90.0) - .5));
      gl_FragColor = vec4(colour + star * vec3(.95, .9, 1.0), 1.0);
      #include <colorspace_fragment>
    }`,
}));

const createFloor = () => {
  const floor = new Mesh(new PlaneGeometry(240, 240), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec2 spot; void main() { spot = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; varying vec2 spot; uniform float time;
      void main() {
        vec2 grid = abs(fract(spot / 3.0 + vec2(0.0, -time * .08)) - .5);
        vec2 soft = fwidth(spot / 3.0) * 1.4 + .012;
        float line = max(smoothstep(.5 - soft.x, .5, grid.x), smoothstep(.5 - soft.y, .5, grid.y));
        float fade = smoothstep(95.0, 8.0, length(spot));
        gl_FragColor = vec4(mix(vec3(.05, .02, .16), vec3(.40, .07, .52), line), fade * (.5 + line * .4));
        #include <colorspace_fragment>
      }`,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  return floor;
};

const createScenery = () => {
  const group = new Group();
  const planet = new Mesh(new SphereGeometry(13, 32, 24), new MeshStandardMaterial({ color: '#d8508f', emissive: '#4a1260', emissiveIntensity: 0.5, roughness: 1, fog: false }));
  planet.position.set(-34, 26, -92);
  const ring = new Mesh(new RingGeometry(17, 24, 64), new MeshBasicMaterial({ color: NEON.gold, side: DoubleSide, transparent: true, opacity: 0.5, fog: false }));
  ring.position.copy(planet.position);
  ring.rotation.set(1.25, 0.35, 0);
  group.add(planet, ring);
  // Glowing crystals stand well clear of every fairway.
  const crystals = new InstancedMesh(new ConeGeometry(0.9, 4.2, 5), new MeshStandardMaterial({ roughness: 0.3 }), 34);
  const place = new Object3D();
  const palette = Object.values(NEON);
  for (let i = 0; i < 34; i++) {
    const side = i % 2 ? 1 : -1;
    const scale = 0.7 + ((i * 7) % 10) / 9;
    place.position.set(side * (15 + ((i * 53) % 17)), -4 + 2 * scale, 12 - i * 1.9);
    place.rotation.set(0.12 * side, i, 0.16 * side);
    place.scale.setScalar(scale);
    place.updateMatrix();
    crystals.setMatrixAt(i, place.matrix);
    crystals.setColorAt(i, new Color(palette[i % palette.length]));
  }
  group.add(crystals);
  const spots = new Float32Array(220 * 3);
  for (let i = 0; i < 220; i++) spots.set([((i * 37.7) % 60) - 30, ((i * 13.3) % 14) - 3, 14 - ((i * 23.9) % 66)], i * 3);
  const dust = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(spots, 3)), new PointsMaterial({
    map: glowTexture(), color: '#c9a8ff', size: 0.24, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false,
  }));
  group.add(dust);
  return { group, dust };
};

const createCritterSprite = (name) => new Sprite(new SpriteMaterial({
  map: createCritterTexture(name), transparent: true, depthWrite: false,
}));

const createTrail = (colour, opacity) => {
  const geometry = new BufferGeometry();
  const points = new Float32Array(TRAIL_POINTS * 6), shades = new Float32Array(TRAIL_POINTS * 6), index = [];
  for (let i = 0; i < TRAIL_POINTS; i++) {
    const strength = 1 - i / (TRAIL_POINTS - 1);
    for (const at of [i * 6, i * 6 + 3]) shades.set([colour.r * strength, colour.g * strength, colour.b * strength], at);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  geometry.setAttribute('position', new BufferAttribute(points, 3));
  geometry.setAttribute('color', new BufferAttribute(shades, 3));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
};

const createBall = (name, mine) => {
  const colour = new Color(buildCritter(name).colour);
  const group = new Group();
  const ball = new Mesh(new SphereGeometry(BALL_RADIUS, 24, 18), new MeshStandardMaterial({
    color: mine ? '#ffffff' : colour, emissive: colour, emissiveIntensity: mine ? 0.45 : 0.6, roughness: 0.3,
    // Everyone else is a ghost.
    transparent: !mine, opacity: mine ? 1 : 0.42, depthWrite: mine,
  }));
  ball.position.y = BALL_RADIUS;
  ball.castShadow = mine;
  const halo = new Sprite(new SpriteMaterial({
    map: glowTexture(), color: colour, transparent: true, opacity: mine ? 0.8 : 0.3, blending: AdditiveBlending, depthWrite: false,
  }));
  halo.position.y = BALL_RADIUS;
  halo.scale.setScalar(mine ? 0.95 : 0.7);
  const critter = createCritterSprite(name);
  critter.material.opacity = mine ? 1 : 0.55;
  critter.scale.set(mine ? 0.5 : 0.36, mine ? 0.46 : 0.33, 1);
  group.add(ball, halo, critter);
  return { group, ball, critter, colour, mine, trail: createTrail(colour, mine ? 0.8 : 0.35), history: [], landed: false, knocks: [],
    at: { x: 0, y: 0, h: 0 }, heading: null };
};

/** A ball's place along its recorded path. */
export const samplePath = (path, seconds) => {
  const last = path.length / 3 - 1;
  const at = Math.min(last, Math.max(0, seconds * PATH_RATE));
  const from = Math.floor(at) * 3, to = Math.min(last * 3, from + 3);
  // A wormhole takes no time, so there is nothing to show in between.
  const mix = Math.hypot(path[to] - path[from], path[to + 1] - path[from + 1]) > WARP_STEP ? 0 : at % 1;
  const blend = (offset) => path[from + offset] + (path[to + offset] - path[from + offset]) * mix;
  return { x: blend(0), y: blend(1), h: blend(2), ended: at >= last };
};

/** Finds when a recorded ball bounced, in seconds from the start of its path. */
export const findKnocks = (path) => {
  const knocks = [];
  for (let i = 2; i < path.length / 3; i++) {
    const at = (back, axis) => path[(i - back) * 3 + axis];
    if ([0, 1].some(back => Math.hypot(at(back, 0) - at(back + 1, 0), at(back, 1) - at(back + 1, 1)) > WARP_STEP)) continue;
    const change = Math.hypot(...[0, 1].map(axis => at(0, axis) - 2 * at(1, axis) + at(2, axis))) * PATH_RATE;
    // One bounce can bend the path at two points in a row.
    if (change > KNOCK_SPEED && (i - 1) / PATH_RATE - (knocks.at(-1) ?? -1) > 0.09) knocks.push((i - 1) / PATH_RATE);
  }
  return knocks;
};

const disposeTree = (root) => root.traverse((node) => {
  if (!node.isMesh && !node.isPoints && !node.isSprite) return;
  if (!node.isSprite) node.geometry.dispose();
  for (const material of [node.material].flat()) {
    if (material.map && material.map !== glowTexture()) material.map.dispose();
    material.dispose();
  }
  node.dispose?.();
});

/**
 * Draws Mini Golf into a container. React passes in server snapshots and the aim; the scene does the rest.
 * Throws when the browser cannot create a WebGL context.
 */
export const createGolfScene = (container, { username, reducedMotion = false, onEvent = () => {} }) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.type = PCFShadowMap;
  container.append(renderer.domElement);

  const scene = new Scene();
  scene.fog = new Fog(SKY, 34, 90);
  const camera = new PerspectiveCamera(50, 1, 0.1, 320);
  const sun = new DirectionalLight('#ffe9d2', 1.9);
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const sky = createSky(), floor = createFloor(), scenery = createScenery();
  scene.add(new HemisphereLight('#b9a6ff', '#3a1470', 1.8), sun, sun.target, sky, floor, scenery.group);

  const dots = new InstancedMesh(new CircleGeometry(0.105, 18).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false }), AIM_DOTS);
  dots.frustumCulled = false;
  dots.renderOrder = 2;
  scene.add(dots);

  const sparkSpots = new Float32Array(SPARKS * 3).fill(-50), sparkColours = new Float32Array(SPARKS * 3);
  const sparks = new Points(new BufferGeometry()
    .setAttribute('position', new BufferAttribute(sparkSpots, 3))
    .setAttribute('color', new BufferAttribute(sparkColours, 3)), new PointsMaterial({
    map: glowTexture(), size: 0.26, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const flights = Array.from({ length: SPARKS }, () => ({ life: 0, v: new Vector3() }));
  let nextSpark = 0;

  let data = null, anchor = 0, course = null, mesh = null, overview = false, aim = null, disposed = false;
  let courseKey = '', phaseKey = '', aimKey = '', introUntil = 0, dirtyUntil = 0, frame = 0, request = 0, previous = performance.now();
  let width = 1, height = 1, plan = null;
  /** @type {Map<string, ReturnType<typeof createBall>>} */
  const balls = new Map();
  const eye = new Vector3(), look = new Vector3(), wantEye = new Vector3(), wantLook = new Vector3(), scratch = new Object3D();
  let heading = 0;

  const wake = () => { dirtyUntil = performance.now() + 900; };

  function applyQuality() {
    const { pixels, shadows } = QUALITY[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixels));
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      scene.traverse(node => { if (node.material) [node.material].flat().forEach(material => { material.needsUpdate = true; }); });
    }
    renderer.setSize(width, height, false);
  }

  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    // Tall phone screens keep enough of the fairway in view from side to side.
    const across = Math.tan(MathUtils.degToRad(46) / 2);
    camera.fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(across / camera.aspect)), 42, 72);
    camera.updateProjectionMatrix();
    plan = null;
    applyQuality();
    wake();
  }

  function burst(x, h, y, colours, count, lift) {
    for (let i = 0; i < count; i++) {
      const at = nextSpark++ % SPARKS;
      const turn = Math.random() * Math.PI * 2, push = 0.6 + Math.random() * 1.8;
      sparkSpots.set([x, h, -y], at * 3);
      new Color(colours[i % colours.length]).toArray(sparkColours, at * 3);
      flights[at].life = 0.7 + Math.random() * 0.7;
      flights[at].v.set(Math.cos(turn) * push, lift * (0.6 + Math.random() * 0.7), Math.sin(turn) * push);
    }
    sparks.geometry.attributes.color.needsUpdate = true;
  }

  function openCourse() {
    if (mesh) { scene.remove(mesh.group); disposeTree(mesh.group); }
    course = COURSES[data.course];
    mesh = buildCourseMesh(course, data.course);
    plan = null;
    scene.add(mesh.group);
    const { x0, x1, y0, y1 } = mesh.bounds;
    const midX = (x0 + x1) / 2, midY = (y0 + y1) / 2, reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
    sun.position.set(midX - 9, 17, -midY + 7);
    sun.target.position.set(midX, 0, -midY);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 50 });
    sun.shadow.camera.updateProjectionMatrix();
    heading = 0;
  }

  /** Finds the closest view of the whole hole, looking up the course or across it, whichever fits better. */
  function planOverview() {
    const { x0, x1, y0, y1 } = mesh.bounds;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const middle = new Vector3((x0 + x1) / 2, 0, -(y0 + y1) / 2);
    const probe = camera.clone();
    const point = new Vector3();
    const views = [[0, 1], [-1, 0]].map(([across, along]) => {
      const target = middle.clone();
      for (let distance = 6; ; distance *= 1.04) {
        probe.position.set(target.x + across * distance * 0.44, distance * 0.9, target.z + along * distance * 0.44);
        probe.lookAt(target);
        probe.updateMatrixWorld();
        // Leave room for the hole name above and the button below.
        const fits = corners.every(([x, y]) => {
          point.set(x, 0, -y).project(probe);
          return Math.abs(point.x) < 0.93 && point.y < 0.74 && point.y > -0.84;
        });
        if (fits || distance > 90) return { distance, eye: probe.position.clone(), look: target };
      }
    });
    return views[0].distance <= views[1].distance ? views[0] : views[1];
  }

  function frameOverview() {
    plan ??= planOverview();
    wantEye.copy(plan.eye);
    wantLook.copy(plan.look);
  }

  function frameBall(ball, turn, back, up) {
    const sin = Math.sin(turn), cos = Math.cos(turn);
    const { x, y, h } = ball.at;
    const base = Math.max(h, -0.2);
    wantEye.set(x - sin * back, base + up, -(y - cos * back));
    wantLook.set(x + sin * 3.2, base + 0.35, -(y + cos * 3.2));
  }

  function moveCamera(now, delta, rolling) {
    const own = balls.get('self');
    const self = data.players.find(p => isSameUsername(p.username, username));
    const following = own && self && (rolling ? Boolean(self.path) : !self.finished);
    if (overview || !following || now < introUntil) {
      frameOverview();
    } else if (rolling) {
      if (own.heading !== null) heading += Math.atan2(Math.sin(own.heading - heading), Math.cos(own.heading - heading)) * Math.min(1, delta * 1.6);
      frameBall(own, heading, 5.4, 3.7);
    } else {
      heading = aim?.angle ?? heading;
      frameBall(own, heading, 4.3, 2.7);
    }
    const ease = reducedMotion ? 1 : 1 - Math.exp(-delta * (aim && !rolling ? 7 : 3.4));
    eye.lerp(wantEye, ease);
    look.lerp(wantLook, ease);
    if (eye.distanceToSquared(wantEye) > 0.0004) wake();
    camera.position.copy(eye);
    camera.lookAt(look);
    sky.position.copy(eye);
  }

  function drawAim() {
    const own = balls.get('self');
    dots.visible = Boolean(aim && own && data.phase === 'aim');
    if (!dots.visible) return;
    // Tracing the bounces is only worth doing when the aim or the ball has changed.
    const key = [data.roundId, aim.angle, aim.power].join();
    if (key === aimKey) return;
    aimKey = key;
    const length = 1.2 + aim.power * 8;
    const path = aimPath(course, own.at, aim, data.clock, length + 0.4);
    const colour = new Color().setHSL(0.42 - aim.power * 0.42, 1, 0.55);
    for (let i = 0; i < AIM_DOTS; i++) {
      const along = 0.34 + (length * i) / (AIM_DOTS - 1);
      const point = path.find(p => p.along >= along);
      const { x, y } = point ?? own.at;
      scratch.position.set(x, heightAt(course, x, y) + 0.045, -y);
      scratch.scale.setScalar(point ? 1.1 - (i / AIM_DOTS) * 0.6 : 0);
      scratch.updateMatrix();
      dots.setMatrixAt(i, scratch.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
    dots.material.color.copy(colour);
  }

  function drawTrail(ball) {
    const { history, trail } = ball;
    trail.visible = history.length > 2;
    if (!trail.visible) return;
    const points = trail.geometry.attributes.position;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const p = history[Math.min(i, history.length - 1)], q = history[Math.min(i + 1, history.length - 1)];
      const dx = p.x - q.x, dy = p.y - q.y, length = Math.hypot(dx, dy) || 1;
      const side = 0.13 * (1 - i / TRAIL_POINTS);
      points.setXYZ(i * 2, p.x - (dy / length) * side, p.h + 0.05, -(p.y + (dx / length) * side));
      points.setXYZ(i * 2 + 1, p.x + (dy / length) * side, p.h + 0.05, -(p.y - (dx / length) * side));
    }
    points.needsUpdate = true;
  }

  /** Whether a ball went in one end of a wormhole and came out of the other since the last frame. */
  function throughWarp(from, to) {
    return course.obstacles.some(o => o.type === 'warp' && Math.hypot(to.x - from.x, to.y - from.y) > WARP_STEP
      && Math.hypot(from.x - o.x, from.y - o.y) < 3 && Math.hypot(to.x - o.toX, to.y - o.toY) < 3);
  }

  function moveBalls(elapsed, rolling, delta) {
    data.players.forEach((player, i) => {
      const ball = balls.get(isSameUsername(player.username, username) ? 'self' : player.username);
      const { group } = ball;
      if (rolling && player.path) {
        const at = samplePath(player.path, elapsed);
        const dx = at.x - ball.at.x, dy = at.y - ball.at.y, moved = Math.hypot(dx, dy);
        const warped = elapsed > 0 && throughWarp(ball.at, at);
        if (warped) {
          // Start a new trail instead of drawing one across the gap.
          ball.history.length = 0;
          for (const { x, y } of [ball.at, at]) burst(x, heightAt(course, x, y) + 0.2, y, [NEON.violet, NEON.blue, '#ffffff'], ball.mine ? 26 : 10, 2.6);
          if (ball.mine) onEvent('warp');
        } else if (moved > 0.012) {
          ball.heading = Math.atan2(dx, dy);
          ball.ball.rotateOnWorldAxis(new Vector3(-dy / moved, 0, -dx / moved), moved / BALL_RADIUS);
        }
        Object.assign(ball.at, { x: at.x, y: at.y, h: at.h });
        if (elapsed > 0) {
          ball.history.unshift({ ...ball.at });
          ball.history.length = Math.min(ball.history.length, TRAIL_POINTS + 1);
        }
        while (ball.knocks.length && elapsed >= ball.knocks[0]) {
          const late = elapsed - ball.knocks.shift();
          // A page that joins or wakes mid-roll skips the bounces it missed.
          if (late > 0.25) continue;
          burst(at.x, at.h + BALL_RADIUS, at.y, ['#ffffff', NEON.gold], 7, 1.6);
          onEvent('knock');
        }
        if (at.ended && elapsed > 0 && !ball.landed) {
          ball.landed = true;
          const loud = ball.mine ? 1 : 0.4;
          if (player.putt === 'holed') burst(at.x, at.h + 0.5, at.y, [NEON.gold, NEON.pink, NEON.mint, NEON.blue], 60 * loud, 5);
          if (player.putt === 'water') burst(at.x, at.h + 0.1, at.y, ['#7ce0ff', '#ffffff', '#38b6ff'], 40 * loud, 3.4);
          if (ball.mine) onEvent(player.putt);
        }
        const gone = ball.landed && player.putt !== 'rest';
        group.scale.setScalar(gone ? Math.max(0, group.scale.x - delta * 5) : 1);
        group.visible = group.scale.x > 0;
        if (ball.landed && ball.history.length) ball.history.length = Math.max(0, ball.history.length - 2);
      } else {
        const h = heightAt(course, player.x, player.y);
        Object.assign(ball.at, { x: player.x, y: player.y, h });
        group.scale.setScalar(1);
        group.visible = !player.holed;
        ball.history.length = 0;
      }
      group.position.set(ball.at.x, ball.at.h, -ball.at.y);
      // Critters sharing a tee fan out so nobody hides behind the rest.
      ball.critter.position.set(ball.mine ? 0 : ((i % 4) - 1.5) * 0.2, 0.62 + (ball.mine ? 0 : 0.16 + Math.floor(i / 4) * 0.3), 0);
      // Keep the aim line clear of critters while the player lines up a putt.
      const own = balls.get('self');
      ball.critter.visible = rolling || !aim || !own || Math.hypot(ball.at.x - own.at.x, ball.at.y - own.at.y) > 0.8;
      drawTrail(ball);
    });
  }

  function moveSparks(delta) {
    let alive = false;
    flights.forEach((flight, i) => {
      if (flight.life <= 0) return;
      alive = true;
      flight.life -= delta;
      flight.v.y -= 7 * delta;
      for (const [axis, key] of [[0, 'x'], [1, 'y'], [2, 'z']]) sparkSpots[i * 3 + axis] += flight.v[key] * delta;
      if (flight.life <= 0) sparkSpots[i * 3 + 1] = -50;
    });
    sparks.visible = alive;
    if (!alive) return;
    sparks.geometry.attributes.position.needsUpdate = true;
    wake();
  }

  let slowFrames = 0, timedFrames = 0;
  function watchSpeed(milliseconds) {
    // Ignore gaps from a hidden tab or a hole being built.
    if (milliseconds > 250) return;
    timedFrames++;
    if (milliseconds > SLOW_FRAME_MS) slowFrames++;
    if (timedFrames < 50) return;
    if (slowFrames > 25 && quality < QUALITY.length - 1) {
      quality++;
      applyQuality();
    }
    slowFrames = timedFrames = 0;
  }

  function draw(now) {
    if (disposed) return;
    request = requestAnimationFrame(draw);
    if (!data) return;
    const elapsed = (Date.now() - anchor) / 1000;
    const rolling = data.phase === 'roll';
    const busy = rolling || now < dirtyUntil || now < introUntil;
    // Aiming is mostly still, so a third of the frames keeps the scenery alive and the phone cool.
    if (!busy && ++frame % 3) return;
    const gap = now - previous;
    if (busy) watchSpeed(gap);
    const delta = Math.min(0.1, gap / 1000);
    previous = now;
    const ambient = reducedMotion ? 0 : now / 1000;
    moveBalls(elapsed, rolling, delta);
    const rolled = rolling ? MathUtils.clamp(elapsed, 0, data.seconds ?? 0) : 0;
    mesh.animate(data.clock + rolled, ambient, rolling ? [...balls.values()].map(ball => ball.at) : [], delta, rolled);
    floor.material.uniforms.time.value = ambient;
    scenery.dust.position.y = Math.sin(ambient * 0.3) * 0.6;
    moveCamera(now, delta, rolling);
    drawAim();
    moveSparks(delta);
    renderer.render(scene, camera);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  request = requestAnimationFrame(draw);

  return {
    /** @param {number} receivedAt local time the snapshot arrived, which pairs with its serverSentAt */
    update(next, receivedAt) {
      data = next;
      anchor = receivedAt - (next.serverSentAt - next.startedAt);
      const key = next.hole + ':' + next.course;
      if (key !== courseKey) {
        courseKey = key;
        openCourse();
        frameOverview();
        eye.copy(wantEye);
        look.copy(wantLook);
        introUntil = reducedMotion ? 0 : performance.now() + HOLE_INTRO_SECONDS * 1000;
      }
      // A rematch can seat different players.
      for (const [id, ball] of balls) {
        if (id === 'self' || next.players.some(p => p.username === id)) continue;
        scene.remove(ball.group, ball.trail);
        disposeTree(ball.group);
        disposeTree(ball.trail);
        balls.delete(id);
      }
      for (const { username: name } of next.players) {
        const mine = isSameUsername(name, username), id = mine ? 'self' : name;
        if (balls.has(id)) continue;
        const ball = createBall(name, mine);
        balls.set(id, ball);
        scene.add(ball.group, ball.trail);
      }
      if (next.roundId !== phaseKey) {
        phaseKey = next.roundId;
        for (const ball of balls.values()) Object.assign(ball, { landed: false, heading: null, history: [], knocks: [] });
        const own = next.players.find(p => isSameUsername(p.username, username));
        if (own?.path) balls.get('self').knocks = findKnocks(own.path);
        if (next.phase === 'roll' && next.players.some(p => p.path?.length > 3)) onEvent('putt');
      }
      wake();
    },
    /** @param {{angle: number, power: number} | null} value */
    setAim(value) { aim = value; wake(); },
    /** @param {boolean} value */
    setOverview(value) { overview = value; wake(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
};
