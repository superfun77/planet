import * as THREE from "three";

/**
 * Multi-cell landmarks — bigger, prettier hero props.
 * Authored around ~1 unit tall / ~0.7–1.0 unit wide; scaled by footprint in cells.
 */

const C = {
  cranberry: 0x9b2335,
  berry: 0xc62828,
  pine: 0x1f4d3a,
  pineLite: 0x2d6a4f,
  pineDeep: 0x163d2e,
  cream: 0xf5f0e6,
  snow: 0xfffaf3,
  gold: 0xc9a227,
  goldLite: 0xe6c35c,
  cocoa: 0x5c4033,
  cocoaLite: 0x8a6a4b,
  charcoal: 0x2a2430,
  icing: 0xfff8ee,
  ginger: 0xb57a3c,
  carrot: 0xe07a3d,
  ice: 0xc8e7f5,
  iceDeep: 0x8ec4de,
  ribbon: 0xd4a017,
};

const matCache = new Map();
const geoCache = new Map();

function mat(color, opts = {}) {
  const {
    roughness = 0.5,
    metalness = 0.08,
    emissive = 0x000000,
    emissiveIntensity = 0,
  } = opts;
  const key = `${color}|${roughness}|${metalness}|${emissive}|${emissiveIntensity}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
  matCache.set(key, m);
  return m;
}

function geo(name, factory) {
  if (geoCache.has(name)) return geoCache.get(name);
  const g = factory();
  geoCache.set(name, g);
  return g;
}

function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function leaf(parent, material, w, h, x, y, z, rx, ry, rz) {
  const g = geo(`lmLeaf-${w}-${h}`, () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -h * 0.5);
    shape.quadraticCurveTo(w * 0.55, -h * 0.05, 0, h * 0.5);
    shape.quadraticCurveTo(-w * 0.55, -h * 0.05, 0, -h * 0.5);
    return new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false });
  });
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** 巨型圣诞树 — 约占 6–8 格 */
export function makeGrandFir() {
  const g = new THREE.Group();
  g.name = "grandFir";

  addMesh(g, geo("gfPot", () => new THREE.CylinderGeometry(0.18, 0.14, 0.16, 12)), mat(C.cranberry), 0, 0.08, 0);
  const gfRim = addMesh(g, geo("gfRim", () => new THREE.TorusGeometry(0.185, 0.02, 8, 20)), mat(C.gold, { metalness: 0.65, roughness: 0.3 }), 0, 0.16, 0);
  gfRim.rotation.x = Math.PI / 2;

  addMesh(g, geo("gfTrunk", () => new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8)), mat(C.cocoa), 0, 0.24, 0);

  const layers = [
    { y: 0.42, r: 0.42, h: 0.28, c: C.pineDeep },
    { y: 0.58, r: 0.34, h: 0.26, c: C.pine },
    { y: 0.72, r: 0.26, h: 0.24, c: C.pineLite },
    { y: 0.84, r: 0.18, h: 0.2, c: C.pine },
  ];
  layers.forEach((L, i) => {
    addMesh(g, geo(`gfL${i}`, () => new THREE.ConeGeometry(L.r, L.h, 12)), mat(L.c), 0, L.y, 0);
    // snow dust
    addMesh(
      g,
      geo("gfSnow", () => new THREE.SphereGeometry(0.04, 8, 8)),
      mat(C.snow, { roughness: 0.9 }),
      0,
      L.y + L.h * 0.28,
      0,
      L.r * 5.5,
      0.45,
      L.r * 5.5
    );
  });

  const baubles = [C.cranberry, C.gold, C.cream, C.berry, C.goldLite, C.ice];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
    const tier = i % 4;
    const y = 0.4 + tier * 0.12;
    const r = 0.28 - tier * 0.05;
    addMesh(
      g,
      geo("gfBauble", () => new THREE.SphereGeometry(0.035, 10, 10)),
      mat(baubles[i % baubles.length], {
        metalness: 0.55,
        roughness: 0.25,
        emissive: baubles[i % baubles.length],
        emissiveIntensity: 0.12,
      }),
      Math.cos(a) * r,
      y,
      Math.sin(a) * r
    );
  }

  const star = addMesh(
    g,
    geo("gfStar", () => new THREE.OctahedronGeometry(0.08, 0)),
    mat(C.gold, { metalness: 0.8, roughness: 0.22, emissive: C.gold, emissiveIntensity: 0.35 }),
    0,
    0.98,
    0
  );
  star.rotation.y = Math.PI / 4;
  addMesh(g, geo("gfStar2", () => new THREE.OctahedronGeometry(0.055, 0)), mat(C.goldLite, { metalness: 0.75, roughness: 0.25 }), 0, 0.98, 0);

  // gift pile at base
  [[-0.22, 0.06, 0.1, C.cranberry], [0.2, 0.05, 0.12, C.cream], [0.05, 0.05, -0.2, C.berry]].forEach((b, i) => {
    addMesh(g, geo(`gfGift${i}`, () => new THREE.BoxGeometry(0.12, 0.09, 0.12)), mat(b[3]), b[0], b[1], b[2]);
    addMesh(g, geo("gfRib", () => new THREE.BoxGeometry(0.03, 0.095, 0.125)), mat(C.gold, { metalness: 0.5 }), b[0], b[1], b[2]);
  });

  return g;
}

/** 姜饼小屋 — 约占 5–6 格 */
export function makeGingerCottage() {
  const g = new THREE.Group();
  g.name = "gingerCottage";

  addMesh(g, geo("gcBody", () => new THREE.BoxGeometry(0.7, 0.42, 0.55)), mat(C.ginger, { roughness: 0.7 }), 0, 0.24, 0);
  addMesh(g, geo("gcIcing", () => new THREE.BoxGeometry(0.72, 0.04, 0.57)), mat(C.icing, { roughness: 0.65 }), 0, 0.44, 0);

  const roof = addMesh(g, geo("gcRoof", () => new THREE.ConeGeometry(0.55, 0.38, 4)), mat(C.cranberry), 0, 0.64, 0);
  roof.rotation.y = Math.PI / 4;
  addMesh(g, geo("gcSnowRoof", () => new THREE.ConeGeometry(0.4, 0.12, 4)), mat(C.snow, { roughness: 0.9 }), 0, 0.78, 0).rotation.y = Math.PI / 4;

  addMesh(g, geo("gcDoor", () => new THREE.BoxGeometry(0.14, 0.22, 0.04)), mat(C.cocoa), 0, 0.18, 0.28);
  addMesh(g, geo("gcKnob", () => new THREE.SphereGeometry(0.02, 8, 8)), mat(C.gold, { metalness: 0.6 }), 0.04, 0.18, 0.31);

  [-1, 1].forEach((s) => {
    addMesh(g, geo("gcWin", () => new THREE.BoxGeometry(0.12, 0.12, 0.03)), mat(C.ice, { emissive: C.ice, emissiveIntensity: 0.2 }), s * 0.22, 0.28, 0.28);
    addMesh(g, geo("gcWinF", () => new THREE.BoxGeometry(0.14, 0.02, 0.02)), mat(C.icing), s * 0.22, 0.35, 0.29);
  });

  // gumdrop roof trim
  for (let i = 0; i < 10; i++) {
    const t = (i / 9) * 2 - 1;
    addMesh(
      g,
      geo("gcGum", () => new THREE.SphereGeometry(0.03, 8, 8)),
      mat([C.berry, C.gold, C.cream, C.pineLite][i % 4], { roughness: 0.35 }),
      t * 0.32,
      0.52 + Math.abs(t) * 0.08,
      0.2
    );
  }

  addMesh(g, geo("gcChim", () => new THREE.BoxGeometry(0.1, 0.22, 0.1)), mat(C.cocoaLite), 0.18, 0.72, -0.05);
  addMesh(g, geo("gcSmoke", () => new THREE.SphereGeometry(0.05, 8, 8)), mat(C.snow, { roughness: 1 }), 0.18, 0.88, -0.05, 1.2, 0.7, 1.2);

  // candy cane posts
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 6; i++) {
      addMesh(
        g,
        geo("gcCane", () => new THREE.SphereGeometry(0.025, 6, 6)),
        mat(i % 2 ? C.cranberry : C.snow),
        s * 0.4,
        0.06 + i * 0.05,
        0.32
      );
    }
  });

  return g;
}

/** 驯鹿雪橇组 — 约占 6–7 格 */
export function makeSleighTeam() {
  const g = new THREE.Group();
  g.name = "sleighTeam";

  // sleigh body
  addMesh(g, geo("slBody", () => new THREE.BoxGeometry(0.55, 0.16, 0.28)), mat(C.cranberry), 0, 0.18, 0);
  addMesh(g, geo("slTrim", () => new THREE.BoxGeometry(0.57, 0.03, 0.3)), mat(C.gold, { metalness: 0.55 }), 0, 0.27, 0);
  addMesh(g, geo("slSeat", () => new THREE.BoxGeometry(0.25, 0.12, 0.22)), mat(C.cocoa), -0.08, 0.3, 0);

  // runners
  [-1, 1].forEach((s) => {
    addMesh(g, geo("slRun", () => new THREE.BoxGeometry(0.65, 0.03, 0.04)), mat(C.gold, { metalness: 0.6 }), 0, 0.05, s * 0.12);
    addMesh(g, geo("slCurl", () => new THREE.TorusGeometry(0.06, 0.015, 6, 12, Math.PI)), mat(C.gold, { metalness: 0.6 }), 0.3, 0.08, s * 0.12).rotation.y = Math.PI / 2;
  });

  // gift bags
  addMesh(g, geo("slBag", () => new THREE.SphereGeometry(0.12, 10, 10)), mat(C.berry), 0.18, 0.28, 0, 1.1, 0.85, 1);
  addMesh(g, geo("slBag2", () => new THREE.SphereGeometry(0.08, 8, 8)), mat(C.gold, { metalness: 0.4 }), 0.28, 0.24, 0.08);

  // lead reindeer
  const deer = new THREE.Group();
  addMesh(deer, geo("rdBody", () => new THREE.SphereGeometry(0.12, 10, 10)), mat(C.cocoaLite), 0, 0.2, 0, 1.3, 0.9, 0.85);
  addMesh(deer, geo("rdHead", () => new THREE.SphereGeometry(0.08, 10, 10)), mat(C.cocoaLite), 0.14, 0.3, 0);
  addMesh(deer, geo("rdNose", () => new THREE.SphereGeometry(0.03, 8, 8)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.55 }), 0.22, 0.28, 0);
  [-1, 1].forEach((s) => {
    const ant = new THREE.Group();
    addMesh(ant, geo("rdAnt", () => new THREE.CylinderGeometry(0.012, 0.016, 0.14, 5)), mat(C.cocoa), 0, 0.07, 0);
    addMesh(ant, geo("rdBr", () => new THREE.CylinderGeometry(0.01, 0.012, 0.08, 5)), mat(C.cocoa), s * 0.03, 0.1, 0).rotation.z = s * 0.8;
    ant.position.set(0.12, 0.36, s * 0.04);
    deer.add(ant);
  });
  deer.position.set(0.55, 0, 0);
  g.add(deer);

  // harness line
  addMesh(g, geo("slLine", () => new THREE.CylinderGeometry(0.008, 0.008, 0.35, 5)), mat(C.gold, { metalness: 0.4 }), 0.3, 0.2, 0).rotation.z = Math.PI / 2;

  return g;
}

/** 冰晶城堡 — 约占 5–7 格（极地） */
export function makeIceCastle() {
  const g = new THREE.Group();
  g.name = "iceCastle";

  const iceMat = mat(C.ice, { roughness: 0.25, metalness: 0.35, emissive: C.ice, emissiveIntensity: 0.08 });
  const iceDeep = mat(C.iceDeep, { roughness: 0.3, metalness: 0.3 });

  addMesh(g, geo("icBase", () => new THREE.CylinderGeometry(0.4, 0.45, 0.12, 8)), iceDeep, 0, 0.06, 0);
  addMesh(g, geo("icKeep", () => new THREE.BoxGeometry(0.35, 0.45, 0.35)), iceMat, 0, 0.35, 0);

  [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]].forEach((p, i) => {
    addMesh(g, geo(`icT${i}`, () => new THREE.CylinderGeometry(0.08, 0.09, 0.5, 8)), iceMat, p[0], 0.3, p[1]);
    addMesh(g, geo(`icSp${i}`, () => new THREE.ConeGeometry(0.1, 0.18, 8)), mat(C.snow, { roughness: 0.8 }), p[0], 0.62, p[1]);
  });

  addMesh(g, geo("icDoor", () => new THREE.BoxGeometry(0.12, 0.2, 0.04)), mat(C.gold, { metalness: 0.55, emissive: C.gold, emissiveIntensity: 0.15 }), 0, 0.22, 0.18);
  addMesh(g, geo("icCrown", () => new THREE.ConeGeometry(0.16, 0.22, 5)), mat(C.goldLite, { metalness: 0.7, roughness: 0.28 }), 0, 0.68, 0);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(g, geo("icCrystal", () => new THREE.OctahedronGeometry(0.04, 0)), mat(C.ice, { metalness: 0.5, roughness: 0.2 }), Math.cos(a) * 0.42, 0.14, Math.sin(a) * 0.42);
  }

  return g;
}

/** 礼物塔 — 约占 4–5 格 */
export function makeGiftTower() {
  const g = new THREE.Group();
  g.name = "giftTower";

  const stack = [
    { y: 0.1, s: 0.45, c: C.cranberry },
    { y: 0.28, s: 0.36, c: C.cream },
    { y: 0.44, s: 0.28, c: C.berry },
    { y: 0.58, s: 0.2, c: C.pineLite },
  ];
  stack.forEach((b, i) => {
    addMesh(g, geo(`gt${i}`, () => new THREE.BoxGeometry(1, 0.16, 1)), mat(b.c), 0, b.y, 0, b.s, 1, b.s);
    addMesh(g, geo(`gtR${i}`, () => new THREE.BoxGeometry(0.08, 0.17, 1.02)), mat(C.gold, { metalness: 0.55 }), 0, b.y, 0, 1, 1, b.s);
    addMesh(g, geo(`gtR2${i}`, () => new THREE.BoxGeometry(1.02, 0.17, 0.08)), mat(C.gold, { metalness: 0.55 }), 0, b.y, 0, b.s, 1, 1);
  });

  [-1, 1].forEach((s) => {
    addMesh(g, geo("gtBow", () => new THREE.SphereGeometry(0.08, 10, 10)), mat(C.gold, { metalness: 0.6 }), s * 0.1, 0.72, 0, 1.3, 0.7, 0.5);
  });
  addMesh(g, geo("gtKnot", () => new THREE.SphereGeometry(0.06, 10, 10)), mat(C.goldLite, { metalness: 0.65, emissive: C.gold, emissiveIntensity: 0.15 }), 0, 0.74, 0);

  addMesh(g, geo("gtStar", () => new THREE.OctahedronGeometry(0.07, 0)), mat(C.gold, { metalness: 0.75, emissive: C.gold, emissiveIntensity: 0.25 }), 0, 0.88, 0);

  return g;
}

/** 糖果拱门 — 约占 5–6 格 */
export function makeCandyArch() {
  const g = new THREE.Group();
  g.name = "candyArch";

  for (let side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      addMesh(
        g,
        geo("caPillar", () => new THREE.SphereGeometry(0.06, 8, 8)),
        mat(i % 2 ? C.cranberry : C.snow),
        side * 0.35,
        0.08 + i * 0.08,
        0
      );
    }
  }

  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const a = Math.PI * t;
    const x = Math.cos(a) * 0.35;
    const y = 0.88 + Math.sin(a) * 0.28;
    addMesh(
      g,
      geo("caArch", () => new THREE.SphereGeometry(0.055, 8, 8)),
      mat(i % 2 ? C.cranberry : C.cream),
      x,
      y,
      0
    );
  }

  addMesh(g, geo("caStar", () => new THREE.OctahedronGeometry(0.07, 0)), mat(C.gold, { metalness: 0.7, emissive: C.gold, emissiveIntensity: 0.3 }), 0, 1.2, 0);

  // peppermint base discs
  [-1, 1].forEach((s) => {
    addMesh(g, geo("caBase", () => new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16)), mat(C.cream), s * 0.35, 0.02, 0);
  });

  return g;
}

/** 热带灯树亭 — 约占 5 格 */
export function makeFestiveGazebo() {
  const g = new THREE.Group();
  g.name = "festiveGazebo";

  addMesh(g, geo("gzFloor", () => new THREE.CylinderGeometry(0.4, 0.42, 0.06, 8)), mat(C.cocoaLite), 0, 0.03, 0);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(g, geo("gzPost", () => new THREE.CylinderGeometry(0.025, 0.03, 0.55, 6)), mat(C.cream), Math.cos(a) * 0.32, 0.32, Math.sin(a) * 0.32);
  }

  addMesh(g, geo("gzRoof", () => new THREE.ConeGeometry(0.48, 0.28, 8)), mat(C.cranberry), 0, 0.72, 0);
  addMesh(g, geo("gzRoofTip", () => new THREE.ConeGeometry(0.12, 0.12, 8)), mat(C.gold, { metalness: 0.6 }), 0, 0.9, 0);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    leaf(g, mat(C.pineLite), 0.1, 0.22, Math.cos(a) * 0.2, 0.62, Math.sin(a) * 0.2, -1.0, a, 0);
  }

  const lights = [C.gold, C.berry, C.cream, C.ice];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(
      g,
      geo("gzLight", () => new THREE.SphereGeometry(0.03, 8, 8)),
      mat(lights[i % 4], { emissive: lights[i % 4], emissiveIntensity: 0.35, metalness: 0.3 }),
      Math.cos(a) * 0.3,
      0.5,
      Math.sin(a) * 0.3
    );
  }

  return g;
}

/** 和好长椅 — 吵架后的道歉：槲寄生、花束、道歉信、并排坐着的两人 */
export function makeSorryBench() {
  const g = new THREE.Group();
  g.name = "sorryBench";

  // bench
  addMesh(g, geo("sbSeat", () => new THREE.BoxGeometry(0.55, 0.05, 0.2)), mat(C.cocoaLite), 0, 0.18, 0);
  addMesh(g, geo("sbBack", () => new THREE.BoxGeometry(0.55, 0.18, 0.04)), mat(C.cocoa), 0, 0.28, -0.08);
  [-1, 1].forEach((s) => {
    addMesh(g, geo("sbLeg", () => new THREE.BoxGeometry(0.04, 0.18, 0.04)), mat(C.cocoa), s * 0.22, 0.09, 0.06);
    addMesh(g, geo("sbLeg2", () => new THREE.BoxGeometry(0.04, 0.18, 0.04)), mat(C.cocoa), s * 0.22, 0.09, -0.06);
  });

  function sitter(x, coat, lean) {
    const p = new THREE.Group();
    addMesh(p, geo("sbBody", () => new THREE.SphereGeometry(0.07, 8, 8)), mat(coat), 0, 0.08, 0.02, 0.95, 1.1, 0.85);
    addMesh(p, geo("sbHead", () => new THREE.SphereGeometry(0.045, 8, 8)), mat(C.cream), 0, 0.18, 0.03);
    addMesh(p, geo("sbScarf", () => new THREE.TorusGeometry(0.04, 0.012, 6, 12)), mat(C.gold), 0, 0.14, 0.03).rotation.x =
      Math.PI / 2.2;
    p.position.set(x, 0.22, 0.02);
    p.rotation.z = lean;
    g.add(p);
  }
  sitter(-0.12, C.pine, 0.12);
  sitter(0.12, C.cranberry, -0.12);
  // hands meeting
  addMesh(g, geo("sbHands", () => new THREE.SphereGeometry(0.025, 6, 6)), mat(C.cream), 0, 0.28, 0.08, 1.5, 0.55, 0.7);

  // mistletoe arch above
  addMesh(g, geo("sbArch", () => new THREE.TorusGeometry(0.22, 0.018, 6, 18, Math.PI)), mat(C.pineLite), 0, 0.55, -0.02).rotation.set(
    Math.PI,
    0,
    0
  );
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 4) * Math.PI;
    addMesh(
      g,
      geo("sbBerry", () => new THREE.SphereGeometry(0.015, 6, 6)),
      mat(C.snow),
      Math.cos(a) * 0.2,
      0.55 + Math.sin(a) * 0.2,
      0
    );
  }

  // apology letter + bouquet on the side
  addMesh(g, geo("sbLetter", () => new THREE.BoxGeometry(0.08, 0.015, 0.06)), mat(C.cream), -0.28, 0.22, 0.08);
  addMesh(g, geo("sbSeal", () => new THREE.SphereGeometry(0.015, 6, 6)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.25 }), -0.28, 0.24, 0.08);
  addMesh(g, geo("sbWrap", () => new THREE.ConeGeometry(0.04, 0.1, 6)), mat(C.icing), 0.3, 0.28, 0.05);
  addMesh(g, geo("sbRose", () => new THREE.SphereGeometry(0.025, 6, 6)), mat(C.berry), 0.3, 0.34, 0.05);

  // mended heart pedestal behind
  addMesh(g, geo("sbHeartL", () => new THREE.SphereGeometry(0.04, 8, 8)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.2 }), -0.03, 0.48, -0.16);
  addMesh(g, geo("sbHeartR", () => new THREE.SphereGeometry(0.04, 8, 8)), mat(C.cranberry, { emissive: C.cranberry, emissiveIntensity: 0.18 }), 0.03, 0.48, -0.16);
  addMesh(g, geo("sbSeam", () => new THREE.BoxGeometry(0.01, 0.1, 0.03)), mat(C.goldLite, { metalness: 0.65, emissive: C.goldLite, emissiveIntensity: 0.3 }), 0, 0.46, -0.14);

  return g;
}

export const LANDMARK_CATALOG = [
  {
    id: "grandFir",
    label: "巨型圣诞树",
    biomes: ["boreal", "temperate", "tundra"],
    cells: 7,
    build: makeGrandFir,
  },
  {
    id: "gingerCottage",
    label: "姜饼小屋",
    biomes: ["temperate", "boreal", "beach"],
    cells: 6,
    build: makeGingerCottage,
  },
  {
    id: "sleighTeam",
    label: "驯鹿雪橇",
    biomes: ["arctic", "tundra", "boreal"],
    cells: 7,
    build: makeSleighTeam,
  },
  {
    id: "iceCastle",
    label: "冰晶城堡",
    biomes: ["arctic", "tundra"],
    cells: 6,
    build: makeIceCastle,
  },
  {
    id: "giftTower",
    label: "礼物塔",
    biomes: ["temperate", "tropical", "beach", "boreal"],
    cells: 5,
    build: makeGiftTower,
  },
  {
    id: "candyArch",
    label: "糖果拱门",
    biomes: ["beach", "temperate", "tropical"],
    cells: 6,
    build: makeCandyArch,
  },
  {
    id: "festiveGazebo",
    label: "节日灯亭",
    biomes: ["tropical", "beach"],
    cells: 5,
    build: makeFestiveGazebo,
  },
];
