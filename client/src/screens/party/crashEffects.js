import {
  AdditiveBlending, BackSide, CylinderGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending,
  PlaneGeometry, ShaderMaterial, SphereGeometry,
} from 'three';

// Everything here is drawn by shaders from a clock, so no particle is ever moved by JavaScript.
const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.3) * .3 + noise(p * 4.3 + 19.1) * .15; }`;
// Matches what the final pass does when bloom is on, so both picture qualities look alike.
const FINISH = `
      #include <tonemapping_fragment>
      #include <colorspace_fragment>`;
const WAY = 'varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const UV = 'varying vec2 spot; void main() { spot = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const uniformsOf = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));

const shaderMesh = (geometry, uniforms, vertexShader, fragmentShader, options = {}) => {
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms: uniformsOf(uniforms), vertexShader, fragmentShader: NOISE + fragmentShader, depthWrite: false, ...options,
  }));
  mesh.frustumCulled = false;
  return mesh;
};

/** Sets several shader inputs at once. */
export const feed = (mesh, values) => {
  for (const key of Object.keys(values)) mesh.material.uniforms[key].value = values[key];
};

/** Dusk over the launch site, fading to a nebula as the rocket leaves the air. */
export const createSky = () => {
  const sky = shaderMesh(new SphereGeometry(320, 32, 24), { time: 0, space: 0, danger: 0 }, WAY, `
    varying vec3 way; uniform float time, space, danger;
    void main() {
      vec3 d = normalize(way);
      vec3 dusk = mix(vec3(1.05, .24, .05), vec3(.5, .035, .15), smoothstep(-.02, .14, d.y));
      dusk = mix(dusk, vec3(.085, .014, .21), smoothstep(.08, .36, d.y));
      dusk = mix(dusk, vec3(.009, .005, .05), smoothstep(.3, .85, d.y));
      dusk = mix(dusk, vec3(.12, .012, .11), smoothstep(-.02, -.3, d.y));
      vec2 q = vec2(atan(d.x, -d.z) * 1.5, d.y * 2.0);
      float bend = fbm(q * 1.3 + time * .012);
      float pink = fbm(q * 1.7 + bend * 1.6 + 3.0), blue = fbm(q * 2.2 - bend * 1.4 + 11.0);
      vec3 deep = vec3(.003, .002, .014) + pow(pink, 5.0) * vec3(1.5, .07, .85) + pow(blue, 5.0) * vec3(.03, .5, 1.5);
      deep = mix(deep, deep * vec3(1.7, .45, .4) + vec3(.045, .001, .003), danger * .8);
      vec2 cell = q * 42.0;
      float pick = hash(floor(cell));
      float star = step(.94, pick) * smoothstep(.03 + .2 * pow(fract(pick * 71.0), 3.0), .0, length(fract(cell) - .5));
      star *= .65 + .35 * sin(time * (1.0 + pick * 3.0) + pick * 90.0);
      vec3 colour = mix(dusk, deep, space) + star * vec3(1.3, 1.2, 1.6) * max(space, smoothstep(.28, .6, d.y) * .7);
      gl_FragColor = vec4(colour, 1.0);${FINISH}
    }`, { side: BackSide });
  sky.renderOrder = -10;
  return sky;
};

/** Ridges around the launch site. The seam sits behind the camera. */
export const createRidges = () => {
  const ridges = shaderMesh(new CylinderGeometry(120, 120, 34, 64, 1, true).translate(0, 15, 0), { fade: 1 }, UV, `
    varying vec2 spot; uniform float fade;
    void main() {
      float x = spot.x * 40.0;
      float far = .2 + fbm(vec2(x * .8, 1.0)) * .55, near = .08 + fbm(vec2(x * 1.5, 9.0)) * .36;
      float inFar = smoothstep(far, far - .012, spot.y), inNear = smoothstep(near, near - .012, spot.y);
      if (inFar + inNear < .01) discard;
      vec3 colour = mix(vec3(.3, .026, .11), vec3(.055, .009, .085), smoothstep(.0, .5, spot.y));
      colour = mix(colour, mix(vec3(.1, .009, .065), vec3(.013, .004, .04), smoothstep(.0, .3, spot.y)), inNear);
      gl_FragColor = vec4(colour, max(inFar, inNear) * fade);${FINISH}
    }`, { transparent: true, side: BackSide });
  ridges.renderOrder = -7;
  return ridges;
};

/** Desert floor that catches the light of the engine. */
export const createGround = () => {
  const ground = shaderMesh(new PlaneGeometry(240, 240).rotateX(-Math.PI / 2), { glow: 0, fade: 1 },
    'varying vec2 spot; void main() { spot = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', `
    varying vec2 spot; uniform float glow, fade;
    void main() {
      float away = length(spot);
      vec3 colour = mix(vec3(.013, .004, .035), vec3(.14, .012, .075), smoothstep(10.0, 100.0, away));
      colour *= .7 + .6 * fbm(spot * .5);
      colour += glow * vec3(1.5, .34, .05) * exp(-away * .24) * (.55 + .6 * fbm(spot * 1.6));
      gl_FragColor = vec4(colour, fade * smoothstep(119.0, 105.0, away));${FINISH}
    }`, { transparent: true });
  ground.renderOrder = -6;
  return ground;
};

const LIT = `varying vec3 normalWay, eyeWay, spot;
  void main() {
    spot = normalize(position); normalWay = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0); eyeWay = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

/** The world left behind: oceans, city lights and a thin glowing atmosphere. */
export const createPlanet = (radius) => {
  const planet = shaderMesh(new SphereGeometry(radius, 128, 96), { time: 0, danger: 0 }, LIT, `
    varying vec3 normalWay, eyeWay, spot; uniform float time, danger;
    void main() {
      float day = smoothstep(-.35, .75, dot(normalWay, normalize(vec3(.75, .55, .1))));
      // Only the top of the globe is ever in view, so a flat map from above avoids a pinched pole.
      vec2 q = spot.xz * 11.0 + vec2(time * .02, time * .05);
      float land = smoothstep(.47, .56, fbm(q)), cloud = smoothstep(.5, .78, fbm(q * vec2(1.4, 2.2) + fbm(q * 2.0) + time * .02));
      vec3 colour = mix(vec3(.006, .025, .13), mix(vec3(.06, .01, .11), vec3(.34, .05, .06), fbm(q * 3.0)), land) * (.1 + day);
      float lamps = step(.86, hash(floor(q * 26.0))) * land * (1.0 - day) * smoothstep(.4, .7, fbm(q * 2.6));
      colour += lamps * vec3(2.2, 1.0, .22) + cloud * vec3(.3, .2, .42) * (.05 + day * .8);
      float rim = pow(1.0 - max(dot(normalWay, eyeWay), 0.0), 3.0);
      colour += rim * mix(vec3(.05, .34, 1.05), vec3(1.1, .08, .06), danger) * (.3 + day);
      gl_FragColor = vec4(colour, 1.0);${FINISH}
    }`, { depthWrite: true });
  const air = shaderMesh(new SphereGeometry(radius * 1.035, 128, 96), { danger: 0 }, LIT, `
    varying vec3 normalWay, eyeWay, spot; uniform float danger;
    void main() {
      float edge = max(-dot(normalWay, eyeWay), 0.0);
      float day = .3 + smoothstep(-.4, .8, dot(normalWay, normalize(vec3(.75, .55, .1))));
      gl_FragColor = vec4(mix(vec3(.04, .28, 1.0), vec3(1.05, .07, .06), danger) * pow(edge * 3.4, 2.4) * day, 1.0);${FINISH}
    }`, { transparent: true, side: BackSide, blending: AdditiveBlending });
  planet.renderOrder = -8;
  air.renderOrder = -9;
  planet.add(air);
  return { planet, air };
};

/** A ringed giant drawn on one flat card, so it always keeps its shape. */
export const createGiant = () => {
  const giant = shaderMesh(new PlaneGeometry(2, 2), { time: 0, haze: 0 }, UV, `
    varying vec2 spot; uniform float time, haze;
    void main() {
      vec2 p = (spot * 2.0 - 1.0) * 2.3;
      float c = cos(.42), s = sin(.42);
      p = mat2(c, s, -s, c) * p;
      float r = length(p), soft = fwidth(r) * 1.5;
      float ball = smoothstep(1.0, 1.0 - soft, r);
      vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
      float light = smoothstep(-.25, .95, dot(n, normalize(vec3(.35, .55, .6))));
      float bands = fbm(vec2(p.y * 5.5 + fbm(p * 2.4 + time * .02) * 1.1, 2.0));
      vec3 colour = mix(vec3(.2, .02, .26), vec3(.9, .2, .13), smoothstep(.25, .7, bands)) * (.03 + light);
      colour += pow(1.0 - n.z, 3.0) * light * vec3(.8, .2, .6);
      vec2 flat_ = vec2(p.x, p.y / .27);
      float at = length(flat_);
      float ring = smoothstep(1.3, 1.36, at) * smoothstep(2.15, 2.05, at) * (.35 + .65 * noise(vec2(at * 17.0, 1.0)));
      ring *= 1.0 - .85 * smoothstep(.03, .0, abs(at - 1.78));
      float front = step(p.y, 0.0);
      float hidden = ball * (1.0 - front);
      float shade = 1.0 - .75 * smoothstep(1.0, .8, abs(p.x + .35)) * (1.0 - front);
      vec4 result = vec4(colour * ball, ball);
      float over = ring * .75 * (1.0 - hidden);
      result = mix(result, vec4(vec3(.85, .42, .26) * shade, 1.0), over);
      gl_FragColor = vec4(mix(result.rgb, vec3(.4, .045, .16) * result.a, haze * .45), result.a * (1.0 - haze * .35));${FINISH}
    }`, { transparent: true, premultipliedAlpha: true });
  giant.renderOrder = -9.5;
  return giant;
};

/** Many camera-facing cards in one draw. `place` is shader code that sets at, size, alpha, tint, heat and stretch. */
const createCards = (count, uniforms, place, fragment, options) => {
  const card = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.index = card.index;
  geometry.attributes = { position: card.attributes.position, uv: card.attributes.uv };
  geometry.instanceCount = count;
  geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
  return shaderMesh(geometry, uniforms, `${NOISE}
    attribute vec4 seed; varying vec2 card, turned; varying vec4 paint; varying float heat, grain;
    ${Object.keys(uniforms).map(key => 'uniform float ' + key + ';').join(' ')}
    void main() {
      vec3 at = vec3(0.0), tint = vec3(1.0);
      vec2 size = vec2(1.0);
      float alpha = 1.0, turn = 0.0; heat = 0.0; grain = seed.w * 40.0;
      ${place}
      vec2 corner = position.xy;
      mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
      turned = spin * corner;
      vec4 view = modelViewMatrix * vec4(at, 1.0);
      view.xy += spin * (corner * size);
      // Cards that nearly touch the lens melt away instead of popping.
      alpha *= smoothstep(.6, 4.0, -view.z);
      card = corner; paint = vec4(tint, alpha);
      gl_Position = alpha > .002 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
    }`, `varying vec2 card, turned; varying vec4 paint; varying float heat, grain;
    ${fragment}`, { transparent: true, ...options });
};

const SMOKE = `
    void main() {
      float puff = fbm(card * 1.7 + grain), alpha = smoothstep(1.0, .2, length(card) + (puff - .5) * 1.1) * smoothstep(1.0, .7, length(card)) * paint.a;
      vec3 colour = paint.rgb * (.55 + .5 * puff + .3 * turned.y) + heat * vec3(1.7, .36, .04) * (1.1 - length(card));
      gl_FragColor = vec4(colour, alpha);${FINISH}
    }`;

/** Clouds roll over the pad at ignition, and a column follows the rocket until the air runs out. */
export const createLaunchSmoke = () => createCards(150, { t: -9, ground: 0, lit: 0 }, `
      float age = t - (seed.x * 3.0 - .8);
      float side = seed.y * 6.2832, push = 1.0 - exp(-max(age, 0.0) * 1.1);
      at = vec3(cos(side) * (.7 + push * (3.0 + seed.z * 6.0)), .25 + push * seed.w * 1.5 + max(age, 0.0) * .22, sin(side) * (.7 + push * (3.0 + seed.z * 6.0)));
      size = vec2(.35 + push * (1.5 + seed.w * 1.3));
      alpha = step(0.0, age) * smoothstep(0.0, .25, age) * smoothstep(4.6, 1.6, age) * (at.z > .4 ? .34 : .8);
      turn = seed.w * 6.28 + age * (seed.x - .5);
      tint = mix(vec3(.13, .035, .16), vec3(.62, .2, .2), seed.w);
      heat = lit * exp(-length(at.xz) * .55) * .9;`, SMOKE);

export const createTrailSmoke = () => createCards(80, { t: 0, speed: 0, amount: 0 }, `
      float age = fract(t * .55 + seed.x);
      at = vec3((seed.y - .5) * (.3 + age * 1.8), -2.6 - age * (3.0 + speed), (seed.z - .5) * (.3 + age * 1.8));
      size = vec2(.28 + age * 1.7);
      alpha = amount * smoothstep(0.0, .1, age) * (1.0 - age) * .6;
      turn = seed.w * 6.28 + age;
      tint = mix(vec3(.6, .22, .24), vec3(.13, .045, .2), age);
      heat = exp(-age * 7.0) * .9;`, SMOKE);

/** Cloud banks between the ground and space. */
export const createClouds = () => createCards(76, { height: 0 }, `
      float side = seed.x * 6.2832, reach = 3.5 + seed.y * seed.y * 34.0;
      at = vec3(cos(side) * reach, 9.0 + seed.z * 50.0 - height, sin(side) * reach - 6.0);
      size = vec2(3.4, 1.7) * (.7 + seed.w * 1.3 + reach * .06);
      alpha = .72 * smoothstep(-46.0, -14.0, at.y) * smoothstep(48.0, 16.0, at.y);
      tint = mix(vec3(.17, .025, .2), vec3(.95, .26, .2), seed.w);`, SMOKE);

/** Light rushing past. It speeds up and turns to embers as the odds get worse. */
export const createStreaks = (count, { near, far, colour, width }) => createCards(count, { travel: 0, speed: 0, amount: 0 }, `
      float side = seed.x * 6.2832, reach = ${near.toFixed(2)} + seed.y * ${(far - near).toFixed(2)};
      at = vec3(cos(side) * reach, mod(seed.z * 44.0 - travel * (.7 + seed.w * .7), 44.0) - 22.0, sin(side) * reach);
      vec2 axis = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
      turn = atan(-axis.x, axis.y);
      size = vec2(${width} * (.5 + seed.w), .05 + speed * .055 * (.6 + seed.w));
      alpha = amount * smoothstep(22.0, 13.0, abs(at.y));
      tint = ${colour};`, `
    void main() {
      float glow = smoothstep(1.0, .0, abs(card.x)) * smoothstep(1.0, .1, abs(card.y));
      gl_FragColor = vec4(paint.rgb * glow * paint.a, 1.0);${FINISH}
    }`, { blending: AdditiveBlending });

/** A card that spins around the rocket's own axis to face the camera. */
const AXIS_CARD = `varying vec2 spot;
  void main() {
    spot = uv;
    vec4 base = modelMatrix * vec4(0.0, position.y, 0.0, 1.0);
    vec3 axis = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
    vec3 side = normalize(cross(axis, cameraPosition - base.xyz));
    gl_Position = projectionMatrix * viewMatrix * vec4(base.xyz + side * position.x, 1.0);
  }`;

export const createPlume = () => {
  const plume = shaderMesh(new PlaneGeometry(4.4, 7.5).translate(0, -3.75, 0), { time: 0, power: 0, space: 0, danger: 0 }, AXIS_CARD, `
    varying vec2 spot; uniform float time, power, space, danger;
    void main() {
      float down = (1.0 - spot.y) / max(power, .02), x = (spot.x - .5) * 4.4;
      if (down > 1.0) discard;
      float wide = mix(.17, .4 + space * .55, pow(down, .7));
      float wave = fbm(vec2(x * 3.4, down * 5.0 - time * 7.0));
      float across = abs(x + (wave - .5) * .7 * down) / wide;
      float flame = smoothstep(1.0, .1, across) * smoothstep(1.0, .15, down + (wave - .5) * .55);
      float core = smoothstep(.5, .0, across) * smoothstep(.62, .0, down);
      core *= .75 + .35 * sin(down * 46.0 - time * 5.0);
      vec3 outer = mix(vec3(1.9, .36, .03), vec3(.6, .06, 1.1), smoothstep(.15, .85, down) * (.3 + space * .6));
      outer = mix(outer, vec3(2.2, .1, .03), danger * .7);
      vec3 colour = outer * flame * (.45 + wave) + core * vec3(2.6, 1.5, .55);
      colour += exp(-abs(x) * 2.4 - down * 3.2) * vec3(.42, .09, .02);
      gl_FragColor = vec4(colour * smoothstep(1.0, .8, abs(spot.x * 2.0 - 1.0)) * min(1.0, power * 2.0), 1.0);${FINISH}
    }`, { transparent: true, blending: AdditiveBlending });
  plume.renderOrder = 3;
  return plume;
};

/** Heat building in front of the nose. */
export const createHeatShield = () => {
  const heat = shaderMesh(new PlaneGeometry(5, 5.6), { time: 0, amount: 0 }, AXIS_CARD, `
    varying vec2 spot; uniform float time, amount;
    void main() {
      vec2 p = vec2((spot.x - .5) * 5.0, (spot.y - .5) * 5.6);
      float front = 2.12 - p.y - p.x * p.x * 2.3;
      float wave = fbm(vec2(p.x * 2.5, p.y * 1.6 + time * 5.0));
      float shell = exp(-abs(front) * 2.6) * (.35 + wave * .5) + .45 * smoothstep(.0, .8, front) * smoothstep(3.4, .4, front) * wave;
      shell *= smoothstep(-2.6, 1.6, p.y) * smoothstep(2.4, 1.2, abs(p.x)) * smoothstep(2.8, 2.1, p.y) * (.5 + wave);
      gl_FragColor = vec4(mix(vec3(1.2, .1, .02), vec3(2.6, .75, .15), shell) * shell * amount, 1.0);${FINISH}
    }`, { transparent: true, blending: AdditiveBlending });
  heat.renderOrder = 4;
  return heat;
};

const SCATTER = `
      float up = seed.x * 2.0 - 1.0, side = seed.y * 6.2832;
      vec3 out_ = vec3(sqrt(1.0 - up * up) * cos(side), up, sqrt(1.0 - up * up) * sin(side));`;

export const createFireball = () => {
  const fireball = createCards(110, { age: -1 }, `${SCATTER}
      float mine = age - seed.z * .32, grow = 1.0 - exp(-max(mine, 0.0) * 2.6);
      at = out_ * (.15 + grow * (1.0 + seed.w * 3.1)) + vec3(0.0, max(mine, 0.0) * .12, 0.0);
      size = vec2(.25 + grow * (1.1 + seed.w * 1.2));
      heat = exp(-max(mine, 0.0) * (.9 + seed.w * 1.1)) * (1.1 - .5 * length(at) / 4.0);
      alpha = step(0.0, mine) * smoothstep(5.5, 1.0, mine);
      turn = seed.w * 6.28 + mine * (seed.x - .5);`, `
    void main() {
      float puff = fbm(card * 1.8 + grain), shape = smoothstep(1.0, .25, length(card) + (puff - .5) * 1.2) * paint.a;
      float hot = clamp(heat * (.55 + puff) + (.25 - length(card) * .3) * heat, 0.0, 1.0);
      vec3 colour = mix(vec3(.022, .007, .035), vec3(.9, .05, .012), smoothstep(.06, .32, hot));
      colour = mix(colour, vec3(1.9, .42, .03), smoothstep(.3, .66, hot));
      colour = mix(colour, vec3(3.0, 1.7, .55), smoothstep(.72, 1.0, hot));
      // Fire adds light and smoke covers it, both in one draw.
      gl_FragColor = vec4(colour * shape * mix(.75, .4, hot), shape * mix(.8, .5, hot));${FINISH}
    }`, { premultipliedAlpha: true, blending: NormalBlending });
  fireball.renderOrder = 6;
  return fireball;
};

export const createEmbers = () => {
  const embers = createCards(260, { age: -1, time: 0 }, `${SCATTER}
      float late = max(age, 0.0), life = 2.0 + seed.z * 9.0;
      at = out_ * (1.0 - exp(-late * (.9 + seed.w))) * (2.5 + seed.w * seed.z * 16.0) + out_ * late * .12;
      size = vec2(.022 + seed.w * .045);
      alpha = step(0.0, age) * smoothstep(life, life * .3, late) * (.6 + .4 * sin(time * (4.0 + seed.x * 9.0) + seed.y * 40.0));
      tint = mix(vec3(4.0, 1.1, .2), vec3(3.6, 2.6, 1.1), seed.w);`, `
    void main() { gl_FragColor = vec4(paint.rgb * smoothstep(1.0, .1, length(card)) * paint.a, 1.0);${FINISH}
    }`, { blending: AdditiveBlending });
  embers.renderOrder = 7;
  return embers;
};

/** One expanding ring lying flat and one flash of light facing the camera. */
export const createShockwave = () => {
  const wave = shaderMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), { age: -1 }, UV, `
    varying vec2 spot; uniform float age;
    void main() {
      float r = length(spot * 2.0 - 1.0);
      float ring = smoothstep(.78, .97, r) * smoothstep(1.0, .97, r) + .12 * smoothstep(.2, .9, r) * smoothstep(1.0, .9, r);
      gl_FragColor = vec4(mix(vec3(2.4, .7, .2), vec3(.3, .4, 1.8), smoothstep(.1, 1.2, age)) * ring * exp(-age * 1.7), 1.0);${FINISH}
    }`, { transparent: true, blending: AdditiveBlending, side: 2 });
  wave.renderOrder = 5;
  return wave;
};

/** A soft light, optionally drawn as a hard-edged shield bubble. */
export const createGlow = (colour, { bubble = false } = {}) => {
  const glow = shaderMesh(new PlaneGeometry(2, 2), { colour, amount: 1 }, `varying vec2 spot;
    void main() {
      spot = uv * 2.0 - 1.0;
      vec4 view = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      view.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
      gl_Position = projectionMatrix * view;
    }`, `varying vec2 spot; uniform vec3 colour; uniform float amount;
    void main() {
      float r = length(spot);
      ${bubble ? `float light = smoothstep(.55, .92, r) * smoothstep(1.0, .94, r) * 1.3 + .1 * step(r, .95);
      light += smoothstep(.17, .0, length((spot - vec2(-.42, .5)) * vec2(1.0, 1.5))) * 1.4;` : 'float light = pow(max(0.0, 1.0 - r), 2.6);'}
      gl_FragColor = vec4(colour * light * amount, 1.0);${FINISH}
    }`, { transparent: true, blending: AdditiveBlending });
  glow.renderOrder = 8;
  return glow;
};
