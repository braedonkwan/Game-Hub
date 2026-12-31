import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, HalfFloatType,
  HemisphereLight, InstancedMesh, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, PointLight, Scene, Shape, SphereGeometry, TetrahedronGeometry, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { crashRisk } from '../../../../shared/crash.mjs';
import { buildCritter } from '../../components/PlayerCritter';
import { createCritterTexture } from '../../utils/critterTexture';
import { isSameUsername } from '../../utils/username';
import {
  createClouds, createEmbers, createFireball, createGiant, createGlow, createGround, createHeatShield, createLaunchSmoke,
  createPlanet, createPlume, createRidges, createShockwave, createSky, createStreaks, createTrailSmoke, feed,
} from './crashEffects';

const CREAM = '#fff1d6', RED = '#ff3f4d', BLUE = '#38b6ff';
const PLANET_RADIUS = 120;
const DEBRIS = 44;
// Where the pad sits below the middle of a parked rocket.
const PAD_DROP = 2.15;
// Slow phones give up sharpness first and the glow second.
const QUALITY = [{ pixels: 2, bloom: true }, { pixels: 1.25, bloom: true }, { pixels: 1, bloom: false }];
const SLOW_FRAME_MS = 26;
// Remembered between flights so a slow phone only adjusts once.
let quality = 0;

const { smoothstep, lerp, clamp } = MathUtils;
/** Height above the pad, in rocket-sized units, after this many seconds of flight. */
const climb = (seconds) => 2.4 * Math.max(0, seconds) ** 2.4;

const createRocket = (critter) => {
  const rocket = new Group();
  const paint = (color, extra) => new MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.12, ...extra });
  const add = (geometry, material, parent = rocket) => {
    const mesh = new Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };
  const lathe = (points) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 56);
  const hull = (y) => 0.63 * Math.sqrt(Math.max(0, 1 - Math.max(0, (y + 0.15) / 2.15) ** 2.3)) * (1 - 0.32 * Math.max(0, (-0.15 - y) / 1.2) ** 2);
  const span = (from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
    const y = lerp(from, to, i / steps);
    return [hull(y), y];
  });
  const cream = paint(CREAM), red = paint(RED), steel = paint('#3a3550', { metalness: 0.85, roughness: 0.35 });
  add(lathe(span(-1.35, 1.02, 30)), cream);
  add(lathe(span(1.02, 2, 26)), red);
  add(lathe([[hull(-0.98) + 0.012, -0.98], [hull(-0.76) + 0.012, -0.76]]), red);
  for (const y of [1.02, -0.6]) add(new TorusGeometry(hull(y) + 0.004, 0.02, 8, 56).rotateX(Math.PI / 2).translate(0, y, 0), steel);
  add(lathe([[0.2, -1.32], [0.27, -1.4], [0.33, -1.56], [0.4, -1.8], [0.36, -1.8], [0.2, -1.45]]), paint('#2a2540', { metalness: 0.9, roughness: 0.3, side: DoubleSide }));
  const bell = add(new CylinderGeometry(0.34, 0.2, 0.3, 32, 1, true).translate(0, -1.6, 0), new MeshBasicMaterial({ color: '#ff9a3c', side: DoubleSide }));

  const outline = new Shape();
  outline.moveTo(0, 0.55);
  outline.bezierCurveTo(0.5, 0.35, 0.72, -0.1, 0.74, -0.95);
  outline.bezierCurveTo(0.5, -0.62, 0.28, -0.5, 0, -0.5);
  const fin = new ExtrudeGeometry(outline, { depth: 0.07, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 4, curveSegments: 20 })
    .translate(0.44, -0.8, -0.035);
  // Offset so that one fin never hides the window.
  for (let i = 0; i < 4; i++) add(fin, red).rotation.y = Math.PI / 4 + (i * Math.PI) / 2;

  const porthole = new Group();
  porthole.position.set(0, 0.42, hull(0.42) - 0.035);
  porthole.rotation.x = -0.09;
  add(new TorusGeometry(0.29, 0.065, 16, 48), paint('#ffc53d', { metalness: 0.6 }), porthole);
  add(new CylinderGeometry(0.29, 0.29, 0.04, 40).rotateX(Math.PI / 2), paint('#0d2c66', { emissive: BLUE, emissiveIntensity: 0.12, roughness: 0.08 }), porthole);
  const pilot = add(new PlaneGeometry(0.4, 0.37).translate(0, 0, 0.045), new MeshBasicMaterial({ map: critter, transparent: true }), porthole);
  rocket.add(porthole);
  return { rocket, bell, pilot };
};

const createPad = () => {
  const pad = new Group();
  const metal = new MeshStandardMaterial({ color: '#38305c', roughness: 0.6, metalness: 0.5 });
  const lamp = (color) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(2.4) });
  const add = (geometry, material) => pad.add(new Mesh(geometry, material));
  add(new CylinderGeometry(2.3, 2.7, 0.34, 56).translate(0, -0.05, 0), metal);
  add(new TorusGeometry(2.05, 0.035, 8, 72).rotateX(Math.PI / 2).translate(0, 0.14, 0), lamp('#ff5fa8'));
  add(new TorusGeometry(1.1, 0.025, 8, 60).rotateX(Math.PI / 2).translate(0, 0.14, 0), lamp(BLUE));
  // The gantry: four posts, a run of braces and two arms that hold the rocket.
  const beams = [];
  const beam = (x, y, z, w, h, d, turn = 0) => beams.push([x, y, z, w, h, d, turn]);
  for (const x of [-3.15, -2.35]) for (const z of [-1.5, -0.7]) beam(x, 2.7, z, 0.09, 5.5, 0.09);
  for (let i = 0; i < 6; i++) {
    const y = 0.35 + i * 0.95;
    for (const z of [-1.5, -0.7]) {
      beam(-2.75, y, z, 0.8, 0.06, 0.06);
      beam(-2.75, y + 0.47, z, 1.2, 0.045, 0.045, i % 2 ? 0.86 : -0.86);
    }
  }
  beam(-1.55, 3.4, -1.1, 1.7, 0.12, 0.14);
  beam(-1.55, 1.3, -1.1, 1.7, 0.12, 0.14);
  const frame = new InstancedMesh(new BoxGeometry(1, 1, 1), metal, beams.length);
  const place = new Object3D();
  beams.forEach(([x, y, z, w, h, d, turn], i) => {
    place.position.set(x, y, z);
    place.rotation.z = turn;
    place.scale.set(w, h, d);
    place.updateMatrix();
    frame.setMatrixAt(i, place.matrix);
  });
  pad.add(frame);
  const beacon = createGlow(new Color('#ff2b3d').multiplyScalar(3));
  beacon.position.set(-2.75, 5.6, -1.1);
  beacon.scale.setScalar(0.75);
  pad.add(beacon);
  return { pad, beacon };
};

/** A player's escape bubble. */
const createPod = (name, winner = false) => {
  const pod = new Group();
  const colour = new Color(winner ? '#ffc53d' : buildCritter(name).colour);
  const critter = new Mesh(new PlaneGeometry(0.76, 0.7), new MeshBasicMaterial({ map: createCritterTexture(name), transparent: true, depthWrite: false }));
  critter.renderOrder = 9;
  const halo = createGlow(colour), bubble = createGlow(colour.clone().multiplyScalar(1.5), { bubble: true });
  halo.scale.setScalar(1.35);
  feed(halo, { amount: winner ? 0.5 : 0.16 });
  bubble.scale.setScalar(0.66);
  pod.add(halo, bubble, critter);
  return { pod, critter };
};

const disposeTree = (root) => root.traverse((node) => {
  if (!node.isMesh) return;
  node.geometry.dispose();
  node.material.map?.dispose();
  node.material.dispose();
  node.dispose?.();
});

/** A few coloured panels for the hull to reflect. */
const createReflections = (renderer) => {
  const studio = new Scene();
  const panel = (color, strength, position, size) => {
    const mesh = new Mesh(new SphereGeometry(size, 16, 12), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength) }));
    mesh.position.set(...position);
    studio.add(mesh);
  };
  studio.add(new Mesh(new SphereGeometry(40, 16, 12), new MeshBasicMaterial({ color: '#241048', side: DoubleSide })));
  panel('#ffd9b0', 9, [14, 12, 12], 4.5);
  panel('#5a7dff', 7, [-18, 6, 4], 5);
  panel('#ff4f9a', 6, [-6, -14, -12], 6);
  const maker = new PMREMGenerator(renderer);
  const target = maker.fromScene(studio, 0.03);
  maker.dispose();
  disposeTree(studio);
  return target;
};

/**
 * Draws a Crash flight into a container from server snapshots.
 * Nothing on screen hints at the crash time or at who has left, because the server never sends either during a flight.
 * Throws when the browser cannot create a WebGL context.
 */
export const createCrashScene = (container, { username, reducedMotion = false }) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  container.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 700);
  const reflections = createReflections(renderer);
  scene.environment = reflections.texture;
  scene.environmentIntensity = 0.5;
  const key = new DirectionalLight('#ffd2a8', 2.3), rim = new DirectionalLight('#6f8cff', 2.2);
  key.position.set(7, 6, 7);
  rim.position.set(-8, 3, -5);
  scene.add(new HemisphereLight('#a78bff', '#ff5f7a', 0.55), key, rim, camera);

  const sky = createSky(), giant = createGiant(), ridges = createRidges(), ground = createGround();
  const { planet, air } = createPlanet(PLANET_RADIUS);
  const { pad, beacon } = createPad();
  const launchSmoke = createLaunchSmoke(), clouds = createClouds();
  const site = new Group();
  site.add(ridges, ground, pad, launchSmoke);
  camera.add(giant);

  // Everything that streams along the rocket's own axis leans with it.
  const craft = new Group();
  const { rocket, bell, pilot } = createRocket(createCritterTexture(username));
  const plume = createPlume(), heat = createHeatShield(), trail = createTrailSmoke();
  const engineGlow = createGlow(new Color('#ff8a3c').multiplyScalar(1.5));
  const engineLight = new PointLight('#ff8a3c', 0, 26, 1.6);
  const streaks = createStreaks(170, { near: 2.6, far: 20, width: '.02', colour: 'mix(vec3(.7, .85, 1.9), vec3(1.7, .8, 1.7), seed.w)' });
  const sparks = createStreaks(90, { near: 0.5, far: 1.5, width: '.012', colour: 'mix(vec3(3.2, .7, .15), vec3(3.4, 2.0, .7), seed.w)' });
  plume.position.y = -1.72;
  engineGlow.position.y = -1.95;
  engineLight.position.y = -2.7;
  const body = new Group();
  // Lights stay on at zero strength. Hiding one would make every lit surface recompile mid-flight.
  body.add(rocket, plume, heat, engineGlow, trail, sparks);
  craft.add(body, streaks, engineLight);

  const blast = new Group();
  const fireball = createFireball(), embers = createEmbers(), wave = createShockwave();
  const flash = createGlow(new Color('#ffe2b0').multiplyScalar(3)), blastLight = new PointLight('#ff9a50', 0, 60, 1.3);
  const debris = new InstancedMesh(new TetrahedronGeometry(0.2, 0), new MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, side: DoubleSide }), DEBRIS);
  debris.frustumCulled = false;
  const chunks = Array.from({ length: DEBRIS }, (_, i) => {
    debris.setColorAt(i, new Color([CREAM, CREAM, RED, '#4b4468'][i % 4]));
    return {
      way: new Vector3().randomDirection().multiplyScalar(2 + Math.random() * 6),
      spin: new Vector3().randomDirection().multiplyScalar(2 + Math.random() * 5),
      size: [0.5 + Math.random(), 0.5 + Math.random() * 1.8, 0.3 + Math.random() * 0.7],
    };
  });
  wave.rotation.set(0.32, 0, -0.24);
  blast.add(fireball, embers, wave, flash, debris);
  blast.visible = false;
  // A hidden pod so that the first escape has nothing left to compile.
  const spare = createPod(username).pod;
  spare.visible = false;
  scene.add(sky, planet, site, clouds, craft, blast, blastLight, spare);

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.5, 0.7, 0.8);
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);

  let data = null, anchor = 0, flightKey = '', podsKey = '', travel = 0, frame = 0, warm = false, disposed = false;
  let request = 0, previous = performance.now(), width = 1, height = 1;
  /** @type {Array<ReturnType<typeof createPod> & {mine: boolean, leftAt: number, slot: number}>} */
  let pods = [];
  const eye = new Vector3(), look = new Vector3(), right = new Vector3(), up = new Vector3(), ahead = new Vector3(), spot = new Vector3();
  const place = new Object3D();

  function applyQuality() {
    const ratio = Math.min(window.devicePixelRatio || 1, QUALITY[quality].pixels);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
  }

  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    // Tall screens widen the lens so escape pods stay in view on both sides.
    camera.fov = clamp(MathUtils.radToDeg(2 * Math.atan(0.3 / camera.aspect)), 42, 62);
    camera.updateProjectionMatrix();
    applyQuality();
  }

  let slowFrames = 0, timedFrames = 0;
  function watchSpeed(milliseconds) {
    if (milliseconds > 250) return;
    timedFrames++;
    if (milliseconds > SLOW_FRAME_MS) slowFrames++;
    if (timedFrames < 45) return;
    if (slowFrames > 22 && quality < QUALITY.length - 1) {
      quality++;
      applyQuality();
    }
    slowFrames = timedFrames = 0;
  }

  /** Low beside the pad at launch, level through the clouds, then high enough to see the world curve away. */
  function moveCamera(t, blastAge, shake, ambient) {
    const lift = smoothstep(t, 0.4, 3.2), orbit = smoothstep(t, 2.6, 7);
    const pull = 1 + 0.3 * (1 - Math.exp(-Math.max(0, blastAge) * 1.5));
    const turn = lerp(lerp(0.5, 0.3, lift), -0.36, orbit) + Math.sin(ambient * 0.13) * 0.05;
    const reach = lerp(lerp(10.4, 11.4, lift), 11.8, orbit) * pull;
    eye.set(Math.sin(turn) * reach, lerp(lerp(-0.95, 0.9, lift), 4.5, orbit) * pull, Math.cos(turn) * reach);
    look.set(0, lerp(lerp(0.75, 0.1, lift), -0.35, orbit), 0);
    const jolt = ambient * 34;
    eye.x += Math.sin(jolt * 1.1) * Math.sin(jolt * 0.37) * shake;
    eye.y += Math.sin(jolt * 1.3 + 2) * Math.sin(jolt * 0.43) * shake;
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, ahead);
    sky.position.copy(eye);

    // The world stays framed below the rocket while it slowly turns underneath.
    const rise = smoothstep(t, 2.8, 8);
    const pitch = MathUtils.degToRad(lerp(-104, -79, rise));
    planet.visible = t > 2.8;
    spot.set(-ahead.x, 0, -ahead.z).normalize().multiplyScalar(Math.cos(pitch) * 170);
    planet.position.copy(eye).add(spot);
    planet.position.y += Math.sin(pitch) * 170;

    const tall = Math.tan(MathUtils.degToRad(camera.fov / 2)) * 200, wide = tall * camera.aspect;
    giant.position.set(Math.min(wide * 0.62, tall * 1.05), tall * lerp(0.5, 0.36, smoothstep(t, 0, 15)), -200);
    giant.scale.setScalar(tall * 0.62);
  }

  function flyRocket(t, gone, danger, shake, ambient) {
    const space = smoothstep(t, 2.4, 6.5);
    const power = t < 0 ? smoothstep(t, -0.8, 0) * 0.3 : lerp(0.45, 1, smoothstep(t, 0, 1.2));
    const flicker = 0.92 + 0.08 * Math.sin(ambient * 41) * Math.sin(ambient * 23);
    // The rocket gets ahead of the camera at liftoff, then the camera catches up.
    const hop = t > 0 ? 1.15 * Math.exp(-(((t - 1.15) / 0.62) ** 2)) : 0;
    const height = climb(t);
    site.position.y = -PAD_DROP - height + hop;
    site.visible = t < 4.6;
    feed(ridges, { fade: 1 - smoothstep(t, 2.6, 4) });
    feed(ground, { glow: power * Math.exp(-height * 0.16) * flicker * (gone ? 0 : 1), fade: 1 - smoothstep(t, 3, 4.4) });
    feed(launchSmoke, { t: reducedMotion ? Math.min(t, 1.4) : t, lit: gone ? 0 : power * Math.exp(-height * 0.2) });
    feed(clouds, { height });
    clouds.visible = t > 0 && t < 5.5;
    feed(beacon, { amount: reducedMotion ? 0.7 : 0.35 + 0.65 * Math.max(0, Math.sin(ambient * 4)) });

    craft.position.y = hop;
    craft.rotation.z = -lerp(0, 0.24, smoothstep(t, 1.5, 6));
    body.visible = !gone;
    body.position.set(Math.sin(ambient * 57) * shake * 0.35, Math.sin(ambient * 0.9) * 0.07 * space, 0);
    rocket.rotation.y = Math.atan2(eye.x, eye.z) * 0.85 + Math.sin(ambient * 0.5) * 0.14 * space;
    rocket.rotation.z = Math.sin(ambient * 1.7) * 0.012 * space;
    feed(plume, { time: ambient, power: power * flicker, space, danger });
    plume.visible = power > 0;
    feed(heat, { time: ambient, amount: smoothstep(danger, 0.12, 1) * 1.15 + 0.35 * smoothstep(t, 1.4, 2.2) * (1 - smoothstep(t, 3, 4.6)) });
    engineGlow.scale.setScalar((1.5 + danger * 0.6) * (0.4 + power * 0.6));
    feed(engineGlow, { amount: power * flicker });
    engineLight.intensity = gone ? 0 : power * flicker * 30;
    bell.material.color.set('#ff9a3c').multiplyScalar(power * 3 + 0.02);

    const speed = gone ? 0.35 : t < 0 ? 0 : 1 + smoothstep(t, 1, 4) * 11 + danger * 17;
    feed(trail, { t: ambient, speed: Math.min(speed, 9), amount: smoothstep(t, 0.5, 1.2) * (1 - space) });
    trail.visible = t > 0.5 && space < 1;
    feed(streaks, { travel, speed: speed * (reducedMotion ? 0.25 : 1), amount: 0.15 * smoothstep(t, 1, 2) + 0.85 * space });
    feed(sparks, { travel: travel * 0.8, speed: speed * 0.32, amount: smoothstep(danger, 0.3, 0.95) });
    sparks.visible = danger > 0.3;
    feed(sky, { time: ambient, space, danger });
    feed(giant, { time: ambient, haze: 1 - space });
    feed(planet, { time: ambient, danger });
    feed(air, { danger });
    return speed;
  }

  function explode(age, ambient) {
    blast.visible = age >= 0;
    if (!blast.visible) return;
    blast.position.y = blastLight.position.y = craft.position.y;
    feed(fireball, { age });
    fireball.visible = age < 6.5;
    feed(embers, { age, time: ambient });
    feed(wave, { age });
    wave.scale.setScalar(0.5 + 17 * (1 - Math.exp(-age * 1.7)));
    wave.visible = age < 4;
    flash.scale.setScalar(5 + age * 16);
    feed(flash, { amount: (reducedMotion ? 0.25 : 0.8) * Math.exp(-age * 7) });
    flash.visible = age < 1.5;
    blastLight.intensity = 160 * Math.exp(-age * 2);
    const drift = 1 - Math.exp(-age * 0.9), spin = 1.6 * (1 - Math.exp(-age * 0.5)) + age * 0.12;
    chunks.forEach(({ way, spin: turn, size }, i) => {
      place.position.copy(way).multiplyScalar(drift * 1.15 + age * 0.015);
      place.rotation.set(turn.x * spin, turn.y * spin, turn.z * spin);
      place.scale.set(...size);
      place.updateMatrix();
      debris.setMatrixAt(i, place.matrix);
    });
    debris.instanceMatrix.needsUpdate = true;
  }

  function movePods(elapsed, blastAge, ambient) {
    const halfWide = Math.tan(MathUtils.degToRad(camera.fov / 2)) * eye.length() * camera.aspect;
    for (const { pod, critter, mine, leftAt, slot } of pods) {
      // Your own bubble leaves when you do. Everyone else's appears with the result.
      const age = Math.max(0, mine ? elapsed - leftAt : blastAge);
      const away = 1 - Math.exp(-age * (mine ? 1.7 : 2.6));
      const bob = Math.sin(ambient * 1.1 + slot * 9);
      const wait = { x: Math.min(2.7, halfWide * 0.6), y: 0.85 };
      const angle = lerp(Math.PI * 0.93, Math.PI * 0.07, slot);
      const rest = { x: Math.cos(angle) * Math.min(5.4, halfWide * 0.66), y: 0.1 + Math.sin(angle) * 2.9 };
      const settle = blastAge < 0 ? 0 : 1 - Math.exp(-blastAge * 2.2);
      const x = lerp(wait.x, rest.x, mine ? settle : 1), y = lerp(wait.y, rest.y, mine ? settle : 1);
      pod.position.set(0, craft.position.y + 0.35, 0).addScaledVector(right, x * away).addScaledVector(up, y * away + bob * 0.09).addScaledVector(ahead, 1.3 * away);
      pod.scale.setScalar(Math.min(1, age * 5));
      pod.visible = age > 0;
      critter.quaternion.copy(camera.quaternion);
      critter.rotateZ(Math.sin(ambient * 0.8 + slot * 5) * 0.2 + (1 - away) * 5);
    }
  }

  function draw(now) {
    if (disposed) return;
    request = requestAnimationFrame(draw);
    if (!data || !warm) return;
    const elapsed = (Date.now() - anchor) / 1000;
    const crashedAt = data.crashMs === undefined ? Infinity : data.crashMs / 1000;
    const blastAge = elapsed - crashedAt;
    // The wreck barely moves once the fire is out, so half the frames will do.
    if (blastAge > 8 && ++frame % 2) return;
    const gap = now - previous;
    previous = now;
    if (blastAge < 8) watchSpeed(gap);
    const delta = Math.min(0.1, gap / 1000);
    const t = Math.min(elapsed, crashedAt), gone = blastAge >= 0;
    const danger = crashRisk(t * 1000) * (gone ? Math.exp(-blastAge * 0.7) : 1);
    const ambient = now / 1000 * (reducedMotion ? 0.25 : 1);
    const rumble = t < -0.8 ? 0 : 0.035 * (1 - smoothstep(t, 1.5, 4)) + 0.075 * danger ** 2;
    const shake = reducedMotion ? 0 : gone ? 0.42 * Math.exp(-blastAge * 2.2) : rumble;
    moveCamera(t, blastAge, shake, ambient);
    travel += delta * flyRocket(t, gone, danger, shake, ambient) * (reducedMotion ? 0.2 : 1);
    explode(blastAge, ambient);
    movePods(elapsed, blastAge, ambient);
    if (QUALITY[quality].bloom) {
      bloom.strength = 0.42 + danger * 0.2;
      composer.render(delta);
    } else renderer.render(scene, camera);
  }

  function seatPods() {
    const mine = p => isSameUsername(p.username, username);
    const done = data.crashMs !== undefined;
    // Others are only listed as safe once the crash has made every exit public.
    const safe = data.players.filter(p => p.score > 0 && (done || (mine(p) && p.locked)));
    const next = safe.map(p => [p.username, p.score, p.winner].join()).join('|') + done;
    if (next === podsKey) return;
    podsKey = next;
    for (const { pod } of pods) { scene.remove(pod); disposeTree(pod); }
    pods = safe.map((p, i) => ({
      ...createPod(p.username, p.winner), mine: mine(p), leftAt: (p.score - 1) / 10, slot: safe.length === 1 ? 0.62 : i / (safe.length - 1),
    }));
    for (const { pod } of pods) scene.add(pod);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  // Compile every effect during the countdown, so neither liftoff nor the crash stutters.
  renderer.setRenderTarget(QUALITY[quality].bloom ? composer.renderTarget1 : null);
  renderer.compileAsync(scene, camera).then(() => { warm = true; });
  renderer.setRenderTarget(null);
  request = requestAnimationFrame(draw);

  return {
    /** @param {number} receivedAt local time the snapshot arrived, which pairs with its serverSentAt */
    update(next, receivedAt) {
      data = next;
      anchor = receivedAt - (next.serverSentAt - next.startedAt);
      const self = next.players.find(p => isSameUsername(p.username, username));
      pilot.visible = Boolean(self) && !self.locked;
      if (String(next.startedAt) !== flightKey) {
        flightKey = String(next.startedAt);
        travel = 0;
      }
      seatPods();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      disposeTree(scene);
      reflections.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
};
