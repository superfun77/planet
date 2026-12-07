import * as THREE from "three";

/**
 * Festive critters that wander freely on the planet surface.
 * Low-poly, few meshes, no PointLights — keep it light.
 */

const C = {
  cranberry: 0x9b2335,
  berry: 0xd62839,
  pine: 0x1f4d3a,
  pineLite: 0x2d6a4f,
  cream: 0xf7f1e6,
  snow: 0xfffdf8,
  gold: 0xc9a227,
  goldLite: 0xf0d56a,
  cocoa: 0x5c4033,
  cocoaLite: 0x8a6a4b,
  charcoal: 0x2a2430,
  ink: 0x1a1520,
  carrot: 0xe8893a,
  fox: 0xe07a3d,
  blush: 0xf0a6b8,
  ice: 0xc8e7f5,
  mint: 0x8fd6b5,
};

const geoCache = new Map();
const matCache = new Map();

function geo(name, factory) {
  if (geoCache.has(name)) return geoCache.get(name);
  const g = factory();
  geoCache.set(name, g);
  return g;
}

function mat(color, opts = {}) {
  const key = `${color}|${opts.roughness ?? 0.55}|${opts.metalness ?? 0.08}|${opts.emissive ?? 0}|${opts.ei ?? 0}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.ei ?? 0,
    flatShading: true,
  });
  matCache.set(key, m);
  return m;
}

function add(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

// Shared chunky primitives — detail comes from stacking, not segments
const LP = {
  ball: () => geo("lpBall", () => new THREE.SphereGeometry(0.1, 6, 5)),
  cone: () => geo("lpCone", () => new THREE.ConeGeometry(0.1, 0.16, 5)),
  box: () => geo("lpBox", () => new THREE.BoxGeometry(0.1, 0.1, 0.1)),
  cyl: () => geo("lpCyl", () => new THREE.CylinderGeometry(0.05, 0.05, 0.1, 5)),
  ico: () => geo("lpIco", () => new THREE.OctahedronGeometry(0.08, 0)),
};

function eyes(parent, y, z, spacing = 0.04, scale = 1) {
  [-1, 1].forEach((s) => {
    add(parent, LP.ball(), mat(C.snow, { roughness: 0.7 }), s * spacing, y, z, 0.22 * scale, 0.22 * scale, 0.18 * scale);
    add(parent, LP.ball(), mat(C.ink), s * spacing * 1.05, y + 0.002, z + 0.016 * scale, 0.11 * scale, 0.11 * scale, 0.11 * scale);
    add(parent, LP.ball(), mat(C.blush), s * (spacing + 0.025), y - 0.018, z + 0.006, 0.16 * scale, 0.12 * scale, 0.1 * scale);
  });
}

function santaHat(parent, y = 0.28, scale = 1) {
  const hat = new THREE.Group();
  hat.position.y = y;
  hat.scale.setScalar(scale);
  add(hat, LP.ball(), mat(C.snow, { roughness: 0.9 }), 0, 0.02, 0, 0.7, 0.22, 0.7);
  const cone = add(hat, LP.cone(), mat(C.cranberry), 0.01, 0.08, 0, 0.55, 0.7, 0.55);
  cone.rotation.z = 0.35;
  add(hat, LP.ball(), mat(C.snow, { roughness: 0.9 }), 0.07, 0.14, 0, 0.28, 0.28, 0.28);
  // tiny gift tag on hat
  add(hat, LP.box(), mat(C.gold, { metalness: 0.5, emissive: C.gold, ei: 0.15 }), -0.04, 0.05, 0.04, 0.2, 0.12, 0.05);
  parent.add(hat);
  return hat;
}

function festiveScarf(parent, y = 0.16, scale = 1) {
  const scarf = new THREE.Group();
  scarf.position.y = y;
  scarf.scale.setScalar(scale);
  add(scarf, LP.ball(), mat(C.cranberry), 0, 0, 0, 0.85, 0.22, 0.85);
  const t1 = add(scarf, LP.box(), mat(C.pineLite), 0.04, -0.07, 0.06, 0.35, 1.1, 0.2);
  t1.rotation.z = 0.25;
  const t2 = add(scarf, LP.box(), mat(C.cranberry), 0.07, -0.06, 0.05, 0.35, 1.0, 0.2);
  t2.rotation.z = 0.05;
  // fringe ticks
  for (let f = 0; f < 3; f++) {
    add(scarf, LP.box(), mat(C.gold, { metalness: 0.4 }), 0.03 + f * 0.015, -0.13, 0.06, 0.08, 0.25, 0.08);
  }
  add(scarf, LP.ico(), mat(C.gold, { metalness: 0.65, emissive: C.gold, ei: 0.25 }), 0.04, -0.14, 0.06, 0.2, 0.2, 0.2);
  parent.add(scarf);
  return scarf;
}

function tinyGift(parent, x, y, z, s = 1) {
  add(parent, LP.box(), mat(C.cranberry), x, y, z, 0.55 * s, 0.45 * s, 0.55 * s);
  add(parent, LP.box(), mat(C.gold, { metalness: 0.5 }), x, y, z, 0.15 * s, 0.5 * s, 0.58 * s);
  add(parent, LP.ball(), mat(C.goldLite, { metalness: 0.5, emissive: C.gold, ei: 0.2 }), x, y + 0.035 * s, z, 0.18 * s, 0.12 * s, 0.18 * s);
}

function hollyBits(parent, x, y, z) {
  add(parent, LP.box(), mat(C.pineLite), x, y, z, 0.35, 0.12, 0.2);
  add(parent, LP.ball(), mat(C.berry, { emissive: C.berry, ei: 0.3 }), x + 0.02, y + 0.01, z + 0.02, 0.14, 0.14, 0.14);
  add(parent, LP.ball(), mat(C.berry, { emissive: C.berry, ei: 0.25 }), x - 0.015, y + 0.005, z + 0.015, 0.11, 0.11, 0.11);
}

function makeWanderPenguin() {
  const g = new THREE.Group();
  g.name = "wanderPenguin";
  add(g, LP.ball(), mat(C.charcoal), 0, 0.14, 0, 1.1, 1.25, 1);
  add(g, LP.ball(), mat(C.cream), 0, 0.14, 0.055, 0.75, 1.05, 0.45);
  add(g, LP.ball(), mat(C.charcoal), 0, 0.3, 0.01, 0.8, 0.8, 0.8);
  const beak = add(g, LP.cone(), mat(C.carrot), 0, 0.28, 0.09, 0.22, 0.32, 0.22);
  beak.rotation.x = Math.PI / 2;
  eyes(g, 0.32, 0.06, 0.032, 0.85);
  [-1, 1].forEach((s) => {
    const flip = add(g, LP.ball(), mat(C.charcoal), s * 0.12, 0.15, 0, 0.35, 1.0, 0.55);
    flip.rotation.z = s * 0.45;
  });
  add(g, LP.box(), mat(C.carrot), 0, 0.02, 0.03, 1.2, 0.25, 0.7);
  festiveScarf(g, 0.23, 0.85);
  santaHat(g, 0.36, 0.85);
  tinyGift(g, -0.1, 0.04, 0.08, 0.7);
  hollyBits(g, 0.08, 0.34, 0.05);
  return g;
}

function makeWanderFox() {
  const g = new THREE.Group();
  g.name = "wanderFox";
  add(g, LP.ball(), mat(C.fox), 0, 0.12, 0, 1.1, 0.95, 1);
  add(g, LP.ball(), mat(C.fox), 0, 0.26, 0.04, 0.8, 0.8, 0.8);
  add(g, LP.ball(), mat(C.cream), 0, 0.23, 0.11, 0.4, 0.32, 0.5);
  add(g, LP.ball(), mat(C.ink), 0, 0.235, 0.155, 0.15, 0.15, 0.15);
  eyes(g, 0.28, 0.09, 0.03, 0.8);
  [-1, 1].forEach((s) => {
    const ear = add(g, LP.cone(), mat(C.fox), s * 0.055, 0.35, 0, 0.32, 0.48, 0.32);
    ear.rotation.z = s * 0.28;
    add(g, LP.cone(), mat(C.blush), s * 0.055, 0.335, 0.012, 0.16, 0.28, 0.16);
  });
  const tail = add(g, LP.ball(), mat(C.fox), 0.02, 0.11, -0.12, 0.55, 0.55, 1.1);
  tail.rotation.x = 0.35;
  add(g, LP.ball(), mat(C.cream), 0.02, 0.13, -0.2, 0.3, 0.3, 0.3);
  hollyBits(g, 0.07, 0.38, 0.02);
  festiveScarf(g, 0.18, 0.75);
  add(g, LP.ico(), mat(C.gold, { metalness: 0.6, emissive: C.gold, ei: 0.2 }), -0.08, 0.2, 0.08, 0.18, 0.18, 0.18);
  tinyGift(g, 0.1, 0.04, -0.02, 0.55);
  return g;
}

function makeWanderSeal() {
  const g = new THREE.Group();
  g.name = "wanderSeal";
  add(g, LP.ball(), mat(C.cream), 0, 0.09, 0, 1.45, 0.85, 1.05);
  add(g, LP.ball(), mat(C.cream), 0.1, 0.13, 0.05, 0.7, 0.7, 0.7);
  eyes(g, 0.15, 0.1, 0.025, 0.75);
  // candy cane beads
  for (let i = 0; i < 4; i++) {
    add(g, LP.ball(), mat(i % 2 ? C.cranberry : C.snow), 0.14 + i * 0.02, 0.12, 0.08 + i * 0.01, 0.2, 0.2, 0.2);
  }
  [-1, 1].forEach((s) => {
    const flip = add(g, LP.ball(), mat(C.snow, { roughness: 0.88 }), s * 0.02, 0.06, s * 0.1, 1.0, 0.3, 0.6);
    flip.rotation.y = s * 0.4;
  });
  add(g, LP.ball(), mat(C.blush), -0.06, 0.12, 0.08, 0.22, 0.16, 0.14);
  santaHat(g, 0.2, 0.65);
  add(g, LP.ico(), mat(C.gold, { metalness: 0.7, emissive: C.gold, ei: 0.25 }), 0.1, 0.08, 0.12, 0.2, 0.2, 0.2);
  hollyBits(g, -0.08, 0.14, 0.06);
  return g;
}

function makeWanderBunny() {
  const g = new THREE.Group();
  g.name = "wanderBunny";
  add(g, LP.ball(), mat(C.snow, { roughness: 0.88 }), 0, 0.12, 0, 1.05, 1.15, 0.95);
  add(g, LP.ball(), mat(C.snow, { roughness: 0.88 }), 0, 0.27, 0.02, 0.75, 0.75, 0.75);
  eyes(g, 0.28, 0.07, 0.03, 0.8);
  [-1, 1].forEach((s) => {
    add(g, LP.ball(), mat(C.snow, { roughness: 0.88 }), s * 0.04, 0.4, -0.01, 0.22, 0.55, 0.14);
    add(g, LP.ball(), mat(C.blush), s * 0.04, 0.4, 0.005, 0.12, 0.4, 0.08);
    add(g, LP.ball(), mat(C.cranberry), s * 0.1, 0.26, 0, 0.38, 0.38, 0.38);
  });
  add(g, LP.box(), mat(C.gold, { metalness: 0.5 }), 0, 0.26, 0, 1.0, 0.08, 0.12);
  add(g, LP.ball(), mat(C.cranberry), 0, 0.2, 0.09, 0.4, 0.18, 0.18);
  add(g, LP.ico(), mat(C.goldLite, { metalness: 0.5, emissive: C.gold, ei: 0.15 }), 0, 0.2, 0.1, 0.16, 0.16, 0.16);
  const carrot = add(g, LP.cone(), mat(C.carrot), 0.09, 0.1, 0.08, 0.2, 0.45, 0.2);
  carrot.rotation.z = -1.0;
  carrot.rotation.x = 0.3;
  add(g, LP.box(), mat(C.pine), 0.1, 0.14, 0.08, 0.12, 0.2, 0.08);
  add(g, LP.ball(), mat(C.snow, { roughness: 0.9 }), 0, 0.1, -0.1, 0.35, 0.35, 0.35);
  tinyGift(g, -0.1, 0.04, 0.06, 0.6);
  return g;
}

function makeWanderDeer() {
  const g = new THREE.Group();
  g.name = "wanderDeer";
  add(g, LP.ball(), mat(C.cocoaLite), 0, 0.13, 0, 1.2, 0.95, 0.9);
  add(g, LP.ball(), mat(C.cocoaLite), 0, 0.26, 0.07, 0.7, 0.7, 0.7);
  add(g, LP.ball(), mat(C.cocoa), 0, 0.23, 0.13, 0.35, 0.3, 0.45);
  add(g, LP.ball(), mat(C.berry, { emissive: C.berry, ei: 0.65 }), 0, 0.225, 0.16, 0.24, 0.24, 0.24);
  eyes(g, 0.28, 0.1, 0.028, 0.75);
  [-1, 1].forEach((s) => {
    const ant = new THREE.Group();
    ant.position.set(s * 0.04, 0.33, 0.04);
    add(ant, LP.cyl(), mat(C.cocoa), 0, 0.04, 0, 0.16, 0.9, 0.16);
    const br = add(ant, LP.cyl(), mat(C.cocoa), s * 0.025, 0.07, 0, 0.12, 0.5, 0.12);
    br.rotation.z = s * 0.85;
    add(ant, LP.ico(), mat(C.gold, { metalness: 0.6, emissive: C.gold, ei: 0.25 }), 0, 0.09, 0, 0.15, 0.15, 0.15);
    add(ant, LP.ico(), mat(C.goldLite, { metalness: 0.5, emissive: C.gold, ei: 0.2 }), s * 0.04, 0.1, 0, 0.1, 0.1, 0.1);
    g.add(ant);
  });
  [-1, 1].forEach((s) => {
    add(g, LP.cyl(), mat(C.cocoa), s * 0.05, 0.04, 0.03, 0.35, 0.8, 0.35);
  });
  festiveScarf(g, 0.2, 0.8);
  tinyGift(g, 0.1, 0.05, -0.06, 0.55);
  hollyBits(g, -0.06, 0.3, 0.08);
  return g;
}

function makeWanderOwl() {
  const g = new THREE.Group();
  g.name = "wanderOwl";
  add(g, LP.ball(), mat(C.cocoaLite), 0, 0.13, 0, 1.1, 1.2, 0.9);
  add(g, LP.ball(), mat(C.cream), 0, 0.11, 0.05, 0.7, 0.9, 0.45);
  [-1, 1].forEach((s) => {
    add(g, LP.ball(), mat(C.cream), s * 0.045, 0.18, 0.07, 0.4, 0.4, 0.35);
    add(g, LP.ball(), mat(C.ink), s * 0.045, 0.18, 0.1, 0.18, 0.18, 0.18);
    add(g, LP.ball(), mat(C.snow), s * 0.038, 0.19, 0.11, 0.08, 0.08, 0.08);
  });
  const beak = add(g, LP.cone(), mat(C.carrot), 0, 0.145, 0.1, 0.18, 0.22, 0.18);
  beak.rotation.x = Math.PI / 2;
  hollyBits(g, 0, 0.28, 0.02);
  hollyBits(g, 0.05, 0.27, 0.01);
  [-1, 1].forEach((s) => {
    const wing = add(g, LP.ball(), mat(C.cocoa), s * 0.1, 0.13, -0.02, 0.4, 0.85, 0.55);
    wing.rotation.z = s * 0.5;
  });
  add(g, LP.box(), mat(C.carrot), 0, 0.02, 0.03, 0.8, 0.2, 0.5);
  add(g, LP.ico(), mat(C.gold, { metalness: 0.55, emissive: C.gold, ei: 0.2 }), 0, 0.22, 0.08, 0.14, 0.14, 0.14);
  tinyGift(g, -0.09, 0.04, 0.05, 0.5);
  return g;
}

const SPECIES = [
  { id: "penguin", build: makeWanderPenguin, speed: 0.22, gait: "waddle" },
  { id: "fox", build: makeWanderFox, speed: 0.32, gait: "trot" },
  { id: "seal", build: makeWanderSeal, speed: 0.18, gait: "slide" },
  { id: "bunny", build: makeWanderBunny, speed: 0.28, gait: "hop" },
  { id: "deer", build: makeWanderDeer, speed: 0.26, gait: "trot" },
  { id: "owl", build: makeWanderOwl, speed: 0.2, gait: "hop" },
];

/** Global speed scale vs previous baseline. */
const SPEED_SCALE = 0.8;

function makeRng(seed) {
  let s = (seed * 10000) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qLean = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _tmp = new THREE.Vector3();
const _desired = new THREE.Vector3();

function projectTangent(v, normal, out = v) {
  out.copy(v).addScaledVector(normal, -v.dot(normal));
  if (out.lengthSq() < 1e-10) return null;
  return out.normalize();
}

/**
 * Face +Z along `forward`, +Y along surface normal.
 * Optional lean (radians) around forward for waddle.
 */
function orientOnSphere(obj, normal, forward, lean = 0) {
  _up.copy(normal).normalize();
  if (!projectTangent(forward, _up, _fwd)) {
    _fwd.set(1, 0, 0);
    projectTangent(_fwd, _up, _fwd);
  }
  _right.crossVectors(_up, _fwd).normalize();
  _fwd.crossVectors(_right, _up).normalize();
  _m.makeBasis(_right, _up, _fwd);
  _q.setFromRotationMatrix(_m);
  if (lean) {
    _qLean.setFromAxisAngle(_fwd, lean);
    _q.multiply(_qLean);
  }
  obj.quaternion.copy(_q);
}

/**
 * Walk `arc` radians on the sphere: rotate position & heading together
 * (parallel transport) so facing stays stable.
 */
function stepOnSphere(normal, heading, arc) {
  if (Math.abs(arc) < 1e-8) return;
  _axis.crossVectors(normal, heading);
  if (_axis.lengthSq() < 1e-10) return;
  _axis.normalize();
  normal.applyAxisAngle(_axis, arc);
  heading.applyAxisAngle(_axis, arc);
  projectTangent(heading, normal, heading);
}

/** Smoothly rotate heading toward desired tangent direction. */
function steerHeading(heading, normal, desired, maxRad) {
  if (!projectTangent(desired, normal, _desired)) return;
  const dot = Math.max(-1, Math.min(1, heading.dot(_desired)));
  const ang = Math.acos(dot);
  if (ang < 1e-4) {
    heading.copy(_desired);
    return;
  }
  const t = Math.min(1, maxRad / ang);
  // Slerp-like blend in tangent plane via axis rotation
  _axis.crossVectors(heading, _desired);
  if (_axis.lengthSq() < 1e-10) {
    // nearly opposite — pick any turn axis
    _axis.crossVectors(normal, heading);
  }
  _axis.normalize();
  heading.applyAxisAngle(_axis, ang * t);
  projectTangent(heading, normal, heading);
}

function randomTangent(normal, rng) {
  const a = rng() * Math.PI * 2;
  const t1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(normal.dot(t1)) > 0.9) t1.set(0, 0, 1);
  const t2 = new THREE.Vector3().crossVectors(normal, t1).normalize();
  t1.crossVectors(t2, normal).normalize();
  return t1.multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)).normalize();
}

/**
 * @param {object} opts
 * @param {number} opts.planetRadius
 * @param {Array} opts.faceSlots
 * @param {THREE.Vector3} [opts.keepOutAxis]
 * @param {number} [opts.count]
 */
export function createWanderers({
  planetRadius = 1.15,
  faceSlots = [],
  keepOutAxis = null,
  keepOutCos = 0.86,
  count = 14,
  seed = 77,
  scale = 1,
} = {}) {
  const root = new THREE.Group();
  root.name = "wanderers";
  const rng = makeRng(seed);

  const landSlots = faceSlots.filter(
    (s) => s.land !== false && s.biome !== "ocean"
  );
  const spawnPool = landSlots.length ? landSlots : faceSlots;
  if (!spawnPool.length) return root;

  const agents = [];
  const animalScale = (planetRadius / 1.15) * 0.72 * scale;

  for (let i = 0; i < count; i++) {
    const spec = SPECIES[Math.floor(rng() * SPECIES.length)];
    const slot = spawnPool[Math.floor(rng() * spawnPool.length)];
    let normal = slot.normal.clone().normalize();

    if (keepOutAxis && normal.dot(keepOutAxis) > keepOutCos) {
      // nudge away from mega tree
      normal.addScaledVector(keepOutAxis, -0.5).normalize();
    }

    const mesh = spec.build();
    mesh.scale.setScalar(animalScale * (0.85 + rng() * 0.35));

    const heading = randomTangent(normal, rng);
    const elev = planetRadius * (1.01 + (slot.elevation || 0) * 0.3);
    const baseSpeed = spec.speed * planetRadius * SPEED_SCALE * (0.85 + rng() * 0.3);

    const agent = {
      mesh,
      normal,
      heading,
      goal: heading.clone(), // steering target (tangent)
      elev,
      speed: baseSpeed,
      turnTimer: 2 + rng() * 4,
      gait: spec.gait,
      phase: rng() * Math.PI * 2,
      idleTimer: rng() * 2,
      kind: spec.id,
      // visual smoothing
      lean: 0,
      bob: 0,
    };

    orientOnSphere(mesh, normal, heading, 0);
    mesh.position.copy(normal).multiplyScalar(elev);
    root.add(mesh);
    agents.push(agent);
  }

  root.userData.agents = agents;
  root.userData.planetRadius = planetRadius;
  root.userData.keepOutAxis = keepOutAxis ? keepOutAxis.clone() : null;
  root.userData.keepOutCos = keepOutCos;
  root.userData.landNormals = landSlots.map((s) => s.normal.clone());
  return root;
}

export function updateWanderers(root, dt, elapsed) {
  if (!root?.userData?.agents) return;
  const { agents, keepOutAxis, keepOutCos, landNormals } = root.userData;
  const step = Math.min(0.05, Math.max(0, dt));
  if (step <= 0) return;

  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    a.turnTimer -= step;
    a.idleTimer -= step;

    const moving = a.idleTimer <= 0;

    // Pick a new wander goal occasionally (smooth steer, no snap turns)
    if (a.turnTimer <= 0) {
      const yaw = (Math.random() - 0.5) * 1.1; // ±~63°
      a.goal.copy(a.heading).applyAxisAngle(a.normal, yaw);
      projectTangent(a.goal, a.normal, a.goal);
      a.turnTimer = 2.5 + Math.random() * 4.5;
      if (Math.random() > 0.78) {
        a.idleTimer = 0.8 + Math.random() * 1.8;
      }
    }

    // Avoid mega-tree: bias goal downhill from axis
    if (keepOutAxis && a.normal.dot(keepOutAxis) > keepOutCos - 0.06) {
      _tmp.copy(a.normal).addScaledVector(keepOutAxis, -1);
      if (projectTangent(_tmp, a.normal, _tmp)) {
        a.goal.lerp(_tmp, 0.55);
        projectTangent(a.goal, a.normal, a.goal);
      }
    }

    // Gentle land preference (sparse)
    if (landNormals?.length && moving && (i + Math.floor(elapsed)) % 5 === 0) {
      let best = -2;
      let bestN = null;
      for (let k = 0; k < landNormals.length; k += 11) {
        const d = a.normal.dot(landNormals[k]);
        if (d > best) {
          best = d;
          bestN = landNormals[k];
        }
      }
      if (bestN && best < 0.9) {
        _tmp.copy(bestN).addScaledVector(a.normal, -bestN.dot(a.normal));
        if (projectTangent(_tmp, a.normal, _tmp)) {
          a.goal.lerp(_tmp, 0.12);
          projectTangent(a.goal, a.normal, a.goal);
        }
      }
    }

    // Steer heading toward goal
    const turnRate = moving ? 1.6 : 0.55; // rad/s
    steerHeading(a.heading, a.normal, a.goal, turnRate * step);

    // Idle: soft head sway via goal only
    if (!moving) {
      const sway = Math.sin(elapsed * 1.1 + i * 0.7) * 0.35;
      _tmp.copy(a.heading).applyAxisAngle(a.normal, sway);
      projectTangent(_tmp, a.normal, a.goal);
    }

    // Advance on sphere with parallel transport
    let speedNow = 0;
    if (moving) {
      // Ease in/out near idle edges
      const ease = Math.min(1, Math.max(0, -a.idleTimer + 0.25) + 0.75);
      speedNow = a.speed * ease;
      const arc = (speedNow * step) / a.elev;
      stepOnSphere(a.normal, a.heading, arc);
      // Keep goal transported with the same rotation so it doesn't fight heading
      if (_axis.lengthSq() > 0) {
        a.goal.applyAxisAngle(_axis, arc);
        projectTangent(a.goal, a.normal, a.goal);
      }
    } else {
      // Still re-orthonormalize after any steer
      projectTangent(a.heading, a.normal, a.heading);
      projectTangent(a.goal, a.normal, a.goal);
    }

    // ——— Gait (subtle, smoothed) ———
    const gaitHz =
      a.gait === "hop" ? 2.2 : a.gait === "waddle" ? 1.8 : a.gait === "slide" ? 1.0 : 2.0;
    if (moving && speedNow > 0.01) {
      a.phase += step * Math.PI * 2 * gaitHz * (0.7 + speedNow / (a.speed + 1e-6) * 0.3);
    } else {
      // Settle phase toward rest
      a.phase *= 1 - Math.min(1, step * 2);
    }

    let bobTarget = 0;
    let leanTarget = 0;
    const s = Math.sin(a.phase);
    if (a.gait === "hop") {
      bobTarget = Math.max(0, s) * a.elev * 0.022;
    } else if (a.gait === "waddle") {
      leanTarget = s * 0.1;
      bobTarget = Math.abs(s) * a.elev * 0.005;
    } else if (a.gait === "slide") {
      bobTarget = s * a.elev * 0.003;
      leanTarget = s * 0.04;
    } else {
      bobTarget = Math.abs(s) * a.elev * 0.007;
      leanTarget = s * 0.05;
    }
    if (!moving) {
      bobTarget = 0;
      leanTarget = 0;
    }

    // Critically-damped-ish blend
    const k = 1 - Math.exp(-10 * step);
    a.bob += (bobTarget - a.bob) * k;
    a.lean += (leanTarget - a.lean) * k;

    a.mesh.position.copy(a.normal).multiplyScalar(a.elev + a.bob);
    orientOnSphere(a.mesh, a.normal, a.heading, a.lean);
  }
}

export const WANDERER_CATALOG = [
  { id: "penguin", label: "圣诞企鹅" },
  { id: "fox", label: "浆果狐狸" },
  { id: "seal", label: "拐杖糖海豹" },
  { id: "bunny", label: "耳罩兔子" },
  { id: "deer", label: "红鼻子驯鹿" },
  { id: "owl", label: "冬青猫头鹰" },
];
