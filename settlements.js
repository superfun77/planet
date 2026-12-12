import * as THREE from "three";

/**
 * City / town / village settlements with window & street lights
 * that turn on when on the planet's night side.
 */

const C = {
  snow: 0xfffaf3,
  cream: 0xf5f0e6,
  cocoa: 0x5c4033,
  cocoaLite: 0x8a6a4b,
  charcoal: 0x2a2430,
  slate: 0x4a5564,
  brick: 0x8e3b3b,
  brickLite: 0xa85a4a,
  pine: 0x1f4d3a,
  pineLite: 0x2d6a4f,
  gold: 0xc9a227,
  cranberry: 0x9b2335,
  ice: 0xc8e7f5,
  warm: 0xffc978,
  warmLite: 0xffe6a8,
  neon: 0xff6b7a,
  aqua: 0x7ec8ff,
  mint: 0x8fd6b5,
};

const geoCache = new Map();
function geo(name, factory) {
  if (geoCache.has(name)) return geoCache.get(name);
  const g = factory();
  geoCache.set(name, g);
  return g;
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    flatShading: opts.flatShading ?? true,
  });
}

function add(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

/** Window / lamp that can glow at night — unique material per mesh. */
function addNightLight(parent, geometry, color, x, y, z, sx, sy, sz, nightMax = 0.9) {
  const m = mat(0x1a1520, {
    roughness: 0.35,
    metalness: 0.15,
    emissive: color,
    emissiveIntensity: 0,
    flatShading: true,
  });
  const mesh = add(parent, geometry, m, x, y, z, sx, sy, sz);
  mesh.userData.nightLight = true;
  mesh.userData.nightMax = nightMax;
  return mesh;
}

function roof(parent, w, d, y, color = C.cranberry) {
  add(
    parent,
    geo("stRoof", () => new THREE.ConeGeometry(1, 1, 4)),
    mat(color, { roughness: 0.65 }),
    0,
    y,
    0,
    w * 0.75,
    0.35 + Math.min(w, d) * 0.25,
    d * 0.75
  );
}

function house(parent, x, z, w, h, d, wallColor, roofColor, seed = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(wallColor), 0, h * 0.5, 0, w, h, d);
  roof(g, w * 1.15, d * 1.15, h + 0.12, roofColor);

  // Door
  add(
    g,
    geo("stDoor", () => new THREE.BoxGeometry(1, 1, 1)),
    mat(C.cocoa),
    0,
    0.14,
    d * 0.51,
    Math.min(0.12, w * 0.28),
    0.28,
    0.04
  );

  // Windows — night lights
  const winGeo = geo("stWin", () => new THREE.BoxGeometry(1, 1, 1));
  const cols = [C.warm, C.warmLite, C.gold];
  const winColor = cols[seed % cols.length];
  const wy = h * 0.55;
  addNightLight(g, winGeo, winColor, -w * 0.28, wy, d * 0.51, 0.1, 0.1, 0.03, 0.95);
  addNightLight(g, winGeo, winColor, w * 0.28, wy, d * 0.51, 0.1, 0.1, 0.03, 0.95);
  if (h > 0.4) {
    addNightLight(g, winGeo, winColor, 0, h * 0.78, d * 0.51, 0.1, 0.08, 0.03, 0.85);
  }
  // Side windows
  addNightLight(g, winGeo, winColor, w * 0.51, wy, 0, 0.03, 0.09, 0.09, 0.8);
  addNightLight(g, winGeo, winColor, -w * 0.51, wy, 0, 0.03, 0.09, 0.09, 0.8);

  // Snow cap
  add(
    g,
    geo("stSnow", () => new THREE.SphereGeometry(1, 6, 5)),
    mat(C.snow, { roughness: 0.92 }),
    0,
    h + 0.22,
    0,
    w * 0.35,
    0.06,
    d * 0.35
  );

  parent.add(g);
  return g;
}

function streetLamp(parent, x, z, tall = 0.42) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  add(g, geo("stPole", () => new THREE.CylinderGeometry(0.015, 0.02, 1, 6)), mat(C.charcoal), 0, tall * 0.5, 0, 1, tall, 1);
  addNightLight(
    g,
    geo("stBulb", () => new THREE.SphereGeometry(1, 6, 5)),
    C.warmLite,
    0,
    tall,
    0,
    0.045,
    0.045,
    0.045,
    1.2
  );
  parent.add(g);
  return g;
}

function treeTiny(parent, x, z) {
  add(parent, geo("stTrunk", () => new THREE.CylinderGeometry(0.02, 0.03, 0.12, 5)), mat(C.cocoa), x, 0.06, z);
  add(parent, geo("stCone", () => new THREE.ConeGeometry(0.1, 0.22, 6)), mat(C.pine), x, 0.2, z);
}

/** 乡村 — scattered cottages + lamps */
export function makeVillage() {
  const g = new THREE.Group();
  g.name = "village";

  // Ground patch
  add(g, geo("stPad", () => new THREE.CylinderGeometry(1, 1, 0.04, 8)), mat(C.pineLite, { roughness: 0.9 }), 0, 0.02, 0, 0.55, 1, 0.55);

  house(g, -0.22, 0.05, 0.28, 0.32, 0.24, C.cream, C.cranberry, 0);
  house(g, 0.2, -0.12, 0.24, 0.28, 0.22, C.brickLite, C.slate, 1);
  house(g, 0.05, 0.22, 0.2, 0.26, 0.18, C.cream, C.pine, 2);

  streetLamp(g, -0.05, -0.2, 0.38);
  streetLamp(g, 0.32, 0.15, 0.36);
  treeTiny(g, -0.35, -0.18);
  treeTiny(g, 0.35, -0.28);
  treeTiny(g, -0.15, 0.32);

  // Small gift / sled hint
  add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(C.cranberry), -0.32, 0.06, 0.18, 0.1, 0.08, 0.1);
  addNightLight(g, geo("stWin", () => new THREE.BoxGeometry(1, 1, 1)), C.gold, -0.32, 0.1, 0.18, 0.04, 0.02, 0.04, 0.7);

  return g;
}

/** 小镇 — denser houses + church / hall */
export function makeTown() {
  const g = new THREE.Group();
  g.name = "town";

  add(g, geo("stPad", () => new THREE.CylinderGeometry(1, 1, 0.05, 10)), mat(C.slate, { roughness: 0.85 }), 0, 0.02, 0, 0.7, 1, 0.7);

  // Plaza ring of houses
  const ring = [
    [-0.32, 0.18, 0.26, 0.34, 0.22, C.cream, C.cranberry],
    [0.3, 0.15, 0.24, 0.3, 0.22, C.brick, C.slate],
    [-0.28, -0.22, 0.22, 0.28, 0.2, C.cream, C.pine],
    [0.26, -0.2, 0.28, 0.36, 0.24, C.brickLite, C.cranberry],
    [0.0, 0.32, 0.3, 0.32, 0.22, C.cream, C.gold],
  ];
  ring.forEach((r, i) => house(g, r[0], r[1], r[2], r[3], r[4], r[5], r[6], i));

  // Little hall / church in center
  add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(C.cream), 0, 0.22, 0, 0.22, 0.44, 0.22);
  add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(C.slate), 0, 0.48, 0, 0.08, 0.28, 0.08);
  addNightLight(g, geo("stWin", () => new THREE.BoxGeometry(1, 1, 1)), C.warm, 0, 0.28, 0.12, 0.08, 0.12, 0.03, 1.0);
  addNightLight(g, geo("stBulb", () => new THREE.SphereGeometry(1, 6, 5)), C.gold, 0, 0.66, 0, 0.04, 0.04, 0.04, 1.3);

  streetLamp(g, -0.12, 0, 0.4);
  streetLamp(g, 0.12, 0, 0.4);
  streetLamp(g, 0, -0.35, 0.38);
  treeTiny(g, -0.42, 0);
  treeTiny(g, 0.42, -0.05);

  return g;
}

/** 城市 — taller blocks + denser window lights */
export function makeCity() {
  const g = new THREE.Group();
  g.name = "city";

  add(g, geo("stPad", () => new THREE.CylinderGeometry(1, 1, 0.06, 12)), mat(C.charcoal, { roughness: 0.8 }), 0, 0.025, 0, 0.85, 1, 0.85);

  function tower(x, z, w, h, d, wall, accent) {
    add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(wall), x, h * 0.5, z, w, h, d);
    // Snow / roof cap
    add(g, geo("stBox", () => new THREE.BoxGeometry(1, 1, 1)), mat(C.slate), x, h + 0.04, z, w * 1.05, 0.08, d * 1.05);
    add(g, geo("stSnow", () => new THREE.SphereGeometry(1, 6, 5)), mat(C.snow, { roughness: 0.9 }), x, h + 0.08, z, w * 0.4, 0.05, d * 0.4);

    const winGeo = geo("stWin", () => new THREE.BoxGeometry(1, 1, 1));
    const floors = Math.max(2, Math.floor(h / 0.14));
    for (let f = 0; f < floors; f++) {
      const wy = 0.1 + f * (h / floors);
      const glow = f % 3 === 0 ? C.aqua : f % 3 === 1 ? C.warm : accent;
      addNightLight(g, winGeo, glow, x, wy, z + d * 0.51, w * 0.55, 0.05, 0.03, 0.85 + (f % 2) * 0.2);
      addNightLight(g, winGeo, glow, x + w * 0.51, wy, z, 0.03, 0.05, d * 0.5, 0.75);
      if (f % 2 === 0) {
        addNightLight(g, winGeo, glow, x - w * 0.51, wy, z, 0.03, 0.05, d * 0.45, 0.7);
      }
    }
    // Roof beacon
    addNightLight(
      g,
      geo("stBulb", () => new THREE.SphereGeometry(1, 6, 5)),
      C.neon,
      x,
      h + 0.14,
      z,
      0.035,
      0.035,
      0.035,
      1.4
    );
  }

  tower(-0.28, 0.1, 0.22, 0.72, 0.2, C.slate, C.aqua);
  tower(0.22, -0.08, 0.26, 0.95, 0.24, C.charcoal, C.warm);
  tower(0.05, 0.28, 0.2, 0.55, 0.2, C.brick, C.mint);
  tower(-0.15, -0.28, 0.24, 0.48, 0.22, C.slate, C.warmLite);
  tower(0.35, 0.25, 0.18, 0.62, 0.18, C.charcoal, C.neon);

  // Low podium shops
  house(g, -0.4, -0.15, 0.18, 0.22, 0.16, C.cream, C.cranberry, 0);
  house(g, 0.38, -0.32, 0.16, 0.2, 0.14, C.brickLite, C.gold, 1);

  streetLamp(g, 0, 0, 0.45);
  streetLamp(g, -0.2, 0.35, 0.4);
  streetLamp(g, 0.25, -0.35, 0.4);
  streetLamp(g, -0.45, 0.2, 0.38);

  // Plaza tree
  add(g, geo("stCone", () => new THREE.ConeGeometry(0.12, 0.28, 7)), mat(C.pine), 0.1, 0.2, 0.05);
  addNightLight(g, geo("stBulb", () => new THREE.SphereGeometry(1, 6, 5)), C.gold, 0.1, 0.36, 0.05, 0.03, 0.03, 0.03, 1.1);

  return g;
}

export const SETTLEMENT_CATALOG = [
  {
    id: "village",
    label: "乡村聚落",
    kind: "village",
    biomes: ["temperate", "boreal", "tundra", "beach", "arctic"],
    cells: 4,
    build: makeVillage,
  },
  {
    id: "town",
    label: "小镇",
    kind: "town",
    biomes: ["temperate", "boreal", "tropical", "beach", "tundra"],
    cells: 5,
    build: makeTown,
  },
];

/**
 * Local PointLights for night spill — ONLY settlements (1–2 lights).
 * Props/landmarks stay emissive-only: hundreds of PointLights kill perf
 * even at intensity 0 (still compiled into the shader).
 */
export function attachAreaGlow(parent, kind = "prop", scale = 1) {
  const lights = [];
  // Small props / landmarks: no real lights
  if (kind === "prop" || kind === "landmark") return lights;

  const warm = 0xffc978;
  const addPl = (x, y, z, color, maxIntensity, distance) => {
    const pl = new THREE.PointLight(color, 0, distance, 2);
    pl.position.set(x, y, z);
    pl.visible = false;
    parent.add(pl);
    lights.push({ light: pl, maxIntensity });
  };

  if (kind === "town") {
    const d = 2.0 * scale;
    addPl(0, 0.48 * scale, 0, warm, 2.35, d);
    addPl(0.18 * scale, 0.4 * scale, -0.12 * scale, 0xffb070, 1.15, d * 0.85);
    addPl(-0.14 * scale, 0.36 * scale, 0.1 * scale, 0xff88aa, 0.85, d * 0.7);
    addPl(0.05 * scale, 0.55 * scale, 0.16 * scale, 0x88e0ff, 0.7, d * 0.6);
  } else {
    // village — warmer twin spill + candy accent
    addPl(0, 0.42 * scale, 0, warm, 1.85, 1.65 * scale);
    addPl(0.12 * scale, 0.34 * scale, 0.08 * scale, 0xffd0a0, 0.8, 1.2 * scale);
    addPl(-0.1 * scale, 0.38 * scale, -0.06 * scale, 0xff77aa, 0.55, 1.0 * scale);
  }

  return lights;
}

/**
 * Bind designed lights on a prop/landmark/settlement instance.
 * Clones emissive / tagged materials so each placement toggles independently.
 */
export function bindNightLights(root) {
  const mats = [];
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const src = obj.material;
    const tagged = !!obj.userData?.nightLight;
    const e = src.emissive;
    const hasEmissive =
      (src.emissiveIntensity ?? 0) > 0.001 &&
      e &&
      e.r + e.g + e.b > 0.001;
    if (!tagged && !hasEmissive) return;

    obj.material = src.clone();
    const nightMax =
      obj.userData.nightMax ??
      (hasEmissive ? src.emissiveIntensity : 0.9);
    obj.material.emissiveIntensity = 0;
    obj.userData.nightLight = true;
    obj.userData.nightMax = nightMax;
    mats.push({ mat: obj.material, nightMax });
  });
  return mats;
}

/** @deprecated alias — use bindNightLights */
export function collectNightLights(root) {
  return bindNightLights(root);
}

const _n = new THREE.Vector3();

function nightFactor(dayDot) {
  // Flashier Noël: keep a base twinkle even on the day side
  if (dayDot >= 0.55) return 0.28;
  if (dayDot >= 0.15) {
    const edge = (0.55 - dayDot) / 0.4;
    return 0.28 + edge * edge * (3 - 2 * edge) * 0.45;
  }
  let night = Math.min(1, (0.15 - dayDot) / 0.32);
  night = night * night * (3 - 2 * night);
  return 0.55 + night * 0.45;
}

/**
 * Turn designed lights on when surface faces away from the sun.
 * Also ramps local PointLights so night glow spills onto surroundings.
 */
export function updateNightLights(decorRoot, sunWorldDir, planetQuat) {
  if (!sunWorldDir) return;
  const list =
    decorRoot?.userData?.nightActors ||
    decorRoot?.userData?.settlements;
  if (!list?.length) return;

  // Throttle material updates — night factor changes slowly with planet spin
  const frame = (decorRoot.userData._nightFrame =
    (decorRoot.userData._nightFrame || 0) + 1);
  if (frame % 2 !== 0) return;

  const t = performance.now() * 0.003;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const mats = s.nightLights;
    const points = s.pointLights;

    _n.copy(s.normal).applyQuaternion(planetQuat).normalize();
    const night = nightFactor(_n.dot(sunWorldDir));
    const twinkle = 0.82 + Math.sin(t * 2.4 + i * 1.7) * 0.18;
    const spark = 0.9 + Math.sin(t * 5.1 + i * 2.3) * 0.1;
    const glow = night * twinkle * spark;
    const lit = glow > 0.02;

    if (mats?.length) {
      for (let k = 0; k < mats.length; k++) {
        const { mat: m, nightMax } = mats[k];
        m.emissiveIntensity = glow * nightMax;
      }
    }

    if (points?.length) {
      for (let k = 0; k < points.length; k++) {
        const { light, maxIntensity } = points[k];
        if (!lit) {
          light.intensity = 0;
          light.visible = false;
        } else {
          light.visible = true;
          light.intensity = glow * maxIntensity;
        }
      }
    }
  }
}

/** @deprecated alias */
export function updateSettlementLights(decorRoot, sunWorldDir, planetQuat) {
  return updateNightLights(decorRoot, sunWorldDir, planetQuat);
}
