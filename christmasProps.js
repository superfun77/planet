import * as THREE from "three";
import {
  BIOME_ECOLOGY,
  makeClusterCenters,
  clusterSpawnChance,
} from "./planetBiomes.js";
import { LANDMARK_CATALOG } from "./landmarks.js?v=20261212u";
import {
  SETTLEMENT_CATALOG,
  bindNightLights,
  attachAreaGlow,
} from "./settlements.js?v=20261212u";

export { LANDMARK_CATALOG, SETTLEMENT_CATALOG };

/**
 * Christmas planet props — “积木结构 + 配饰细节”
 *
 * 设计原则：
 * - 主体不超过 3–4 个球体/锥体/胶囊
 * - 细节靠围巾、帽子、浆果、条纹、金星等小零件堆叠
 * - 共享几何与材质，批量铺到每个面上
 *
 * 图鉴：
 * 动物  scarfPenguin / berryFox / hollyOwl / candySeal / redNoseDeer / earmuffBunny
 * 植物  baubleFir / poinsettiaPot / hollyTuft / mistletoeDrop / snowyMushroom / gingerWreath
 */

const C = {
  cranberry: 0x9b2335,
  berry: 0xc62828,
  pine: 0x1f4d3a,
  pineLite: 0x2d6a4f,
  cream: 0xf5f0e6,
  snow: 0xfffaf3,
  gold: 0xc9a227,
  goldLite: 0xe6c35c,
  cocoa: 0x5c4033,
  cocoaLite: 0x8a6a4b,
  charcoal: 0x2a2430,
  blush: 0xe8a0a0,
  carrot: 0xe07a3d,
  icing: 0xfff8ee,
  ginger: 0xb57a3c,
  // ocean palette
  deepSea: 0x1a4a5c,
  sea: 0x3a7a8c,
  foam: 0xd8f0f5,
  ice: 0xb8dce8,
  iceDeep: 0x7eb8d0,
  pearl: 0xfff5e8,
  aqua: 0x5ec8d8,
  teal: 0x2a8a7a,
};

const matCache = new Map();
const geoCache = new Map();

function mat(color, { roughness = 0.55, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0 } = {}) {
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

function mesh(geometry, material) {
  return new THREE.Mesh(geometry, material);
}

function add(parent, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function leafShape(material, w = 0.12, h = 0.18) {
  const g = geo(`leaf-${w}-${h}`, () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -h * 0.5);
    shape.quadraticCurveTo(w * 0.55, -h * 0.1, 0, h * 0.5);
    shape.quadraticCurveTo(-w * 0.55, -h * 0.1, 0, -h * 0.5);
    return new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
  });
  const m = mesh(g, material);
  m.position.z = -0.01;
  return m;
}

function santaHat(scale = 1) {
  const g = new THREE.Group();
  const brim = mesh(
    geo("hatBrim", () => new THREE.TorusGeometry(0.09, 0.028, 8, 16)),
    mat(C.cream, { roughness: 0.85 })
  );
  brim.rotation.x = Math.PI / 2;
  brim.position.y = 0.02;
  g.add(brim);

  const cone = mesh(
    geo("hatCone", () => new THREE.ConeGeometry(0.09, 0.16, 10)),
    mat(C.cranberry)
  );
  cone.position.y = 0.1;
  cone.rotation.z = 0.18;
  g.add(cone);

  const pom = mesh(
    geo("hatPom", () => new THREE.SphereGeometry(0.035, 10, 10)),
    mat(C.snow, { roughness: 0.9 })
  );
  pom.position.set(0.05, 0.19, 0);
  g.add(pom);
  g.scale.setScalar(scale);
  return g;
}

function stripedScarf() {
  const g = new THREE.Group();
  const band = mesh(
    geo("scarfBand", () => new THREE.TorusGeometry(0.11, 0.022, 8, 18)),
    mat(C.cranberry)
  );
  band.rotation.x = Math.PI / 2.4;
  g.add(band);

  for (let i = 0; i < 2; i++) {
    const tail = mesh(
      geo("scarfTail", () => new THREE.BoxGeometry(0.04, 0.14, 0.02)),
      mat(i === 0 ? C.cranberry : C.pineLite)
    );
    tail.position.set(0.04 + i * 0.045, -0.1, 0.08);
    tail.rotation.z = 0.2 - i * 0.15;
    g.add(tail);

    // fringe ticks
    for (let f = 0; f < 3; f++) {
      const tick = mesh(
        geo("fringe", () => new THREE.BoxGeometry(0.008, 0.03, 0.008)),
        mat(C.gold, { metalness: 0.4, roughness: 0.35 })
      );
      tick.position.set(0.03 + i * 0.045 + (f - 1) * 0.012, -0.18, 0.08);
      g.add(tick);
    }
  }
  return g;
}

function eyes(spacing = 0.055) {
  const g = new THREE.Group();
  [-1, 1].forEach((s) => {
    const white = mesh(geo("eyeW", () => new THREE.SphereGeometry(0.025, 8, 8)), mat(C.snow));
    white.position.set(s * spacing, 0, 0.08);
    g.add(white);
    const pupil = mesh(geo("eyeP", () => new THREE.SphereGeometry(0.012, 8, 8)), mat(C.charcoal));
    pupil.position.set(s * spacing, -0.002, 0.1);
    g.add(pupil);
  });
  return g;
}

function berries(count = 3) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const b = mesh(geo("berry", () => new THREE.SphereGeometry(0.022, 8, 8)), mat(C.berry, { roughness: 0.35 }));
    const a = (i / count) * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.02, 0);
    g.add(b);
  }
  return g;
}

/** 围巾企鹅 — 黑白积木身体 + 条纹围巾 + 小圣诞帽 */
export function makeScarfPenguin() {
  const g = new THREE.Group();
  g.name = "scarfPenguin";

  const body = mesh(geo("pengBody", () => new THREE.SphereGeometry(0.16, 14, 14)), mat(C.charcoal));
  body.scale.set(1, 1.15, 0.9);
  add(g, body, 0, 0.16, 0);

  const belly = mesh(geo("pengBelly", () => new THREE.SphereGeometry(0.11, 12, 12)), mat(C.cream));
  belly.scale.set(0.85, 1, 0.5);
  add(g, belly, 0, 0.15, 0.08);

  const head = mesh(geo("pengHead", () => new THREE.SphereGeometry(0.11, 12, 12)), mat(C.charcoal));
  add(g, head, 0, 0.38, 0);

  const beak = mesh(geo("beak", () => new THREE.ConeGeometry(0.03, 0.06, 6)), mat(C.carrot));
  beak.rotation.x = Math.PI / 2;
  add(g, beak, 0, 0.36, 0.11);

  const eyeG = eyes(0.04);
  eyeG.position.set(0, 0.4, 0.06);
  g.add(eyeG);

  [-1, 1].forEach((s) => {
    const flip = mesh(geo("flipper", () => new THREE.SphereGeometry(0.05, 8, 8)), mat(C.charcoal));
    flip.scale.set(0.45, 1.1, 0.7);
    flip.position.set(s * 0.15, 0.18, 0);
    flip.rotation.z = s * 0.4;
    g.add(flip);
  });

  const feet = mesh(geo("feet", () => new THREE.BoxGeometry(0.14, 0.03, 0.08)), mat(C.carrot));
  add(g, feet, 0, 0.02, 0.03);

  const scarf = stripedScarf();
  scarf.position.y = 0.28;
  scarf.scale.setScalar(0.85);
  g.add(scarf);

  const hat = santaHat(0.7);
  hat.position.set(0.02, 0.48, 0);
  g.add(hat);

  return g;
}

/** 浆果狐狸 — 圆润坐姿 + 耳尖浆果 + 金铃铛 */
export function makeBerryFox() {
  const g = new THREE.Group();
  g.name = "berryFox";

  const body = mesh(geo("foxBody", () => new THREE.SphereGeometry(0.14, 12, 12)), mat(C.carrot));
  body.scale.set(1.05, 0.95, 0.9);
  add(g, body, 0, 0.14, 0);

  const head = mesh(geo("foxHead", () => new THREE.SphereGeometry(0.11, 12, 12)), mat(C.carrot));
  add(g, head, 0, 0.32, 0.04);

  const snout = mesh(geo("snout", () => new THREE.SphereGeometry(0.05, 10, 10)), mat(C.cream));
  snout.scale.set(0.9, 0.75, 1.1);
  add(g, snout, 0, 0.28, 0.12);

  const nose = mesh(geo("nose", () => new THREE.SphereGeometry(0.018, 8, 8)), mat(C.charcoal));
  add(g, nose, 0, 0.29, 0.17);

  [-1, 1].forEach((s) => {
    const ear = mesh(geo("foxEar", () => new THREE.ConeGeometry(0.045, 0.09, 6)), mat(C.carrot));
    ear.position.set(s * 0.07, 0.42, 0);
    ear.rotation.z = s * 0.25;
    g.add(ear);
    const inner = mesh(geo("earIn", () => new THREE.ConeGeometry(0.022, 0.05, 5)), mat(C.blush));
    inner.position.set(s * 0.07, 0.4, 0.01);
    inner.rotation.z = s * 0.25;
    g.add(inner);
  });

  const cheekL = mesh(geo("cheek", () => new THREE.SphereGeometry(0.03, 8, 8)), mat(C.cream));
  cheekL.scale.set(0.7, 0.7, 0.5);
  add(g, cheekL, -0.07, 0.3, 0.08);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.07;
  g.add(cheekR);

  const eyeG = eyes(0.035);
  eyeG.position.set(0, 0.34, 0.08);
  eyeG.scale.setScalar(0.85);
  g.add(eyeG);

  const tail = mesh(geo("tail", () => new THREE.SphereGeometry(0.07, 10, 10)), mat(C.carrot));
  tail.scale.set(0.7, 0.7, 1.4);
  tail.position.set(0.12, 0.12, -0.1);
  tail.rotation.y = 0.5;
  g.add(tail);
  const tip = mesh(geo("tailTip", () => new THREE.SphereGeometry(0.035, 8, 8)), mat(C.cream));
  tip.position.set(0.18, 0.14, -0.16);
  g.add(tip);

  const holly = leafShape(mat(C.pineLite), 0.08, 0.1);
  holly.position.set(0.05, 0.46, 0.02);
  holly.rotation.z = 0.4;
  g.add(holly);
  const b = berries(3);
  b.position.set(0.05, 0.48, 0.04);
  b.scale.setScalar(0.7);
  g.add(b);

  const bell = mesh(geo("bell", () => new THREE.SphereGeometry(0.025, 8, 8)), mat(C.gold, { metalness: 0.7, roughness: 0.3 }));
  add(g, bell, 0, 0.2, 0.14);

  return g;
}

/** 冬青猫头鹰 — 大圆眼 + 耳羽冬青叶 */
export function makeHollyOwl() {
  const g = new THREE.Group();
  g.name = "hollyOwl";

  const body = mesh(geo("owlBody", () => new THREE.SphereGeometry(0.15, 12, 12)), mat(C.cocoaLite));
  body.scale.set(1, 1.15, 0.85);
  add(g, body, 0, 0.16, 0);

  const belly = mesh(geo("owlBelly", () => new THREE.SphereGeometry(0.09, 10, 10)), mat(C.cream));
  belly.scale.set(0.9, 1.1, 0.45);
  add(g, belly, 0, 0.14, 0.08);

  [-1, 1].forEach((s) => {
    const wing = mesh(geo("wing", () => new THREE.SphereGeometry(0.07, 10, 10)), mat(C.cocoa));
    wing.scale.set(0.45, 1.1, 0.7);
    wing.position.set(s * 0.13, 0.15, 0);
    wing.rotation.z = s * 0.35;
    g.add(wing);
  });

  [-1, 1].forEach((s) => {
    const eyeRing = mesh(geo("eyeRing", () => new THREE.SphereGeometry(0.05, 10, 10)), mat(C.cream));
    eyeRing.scale.set(1, 1, 0.4);
    eyeRing.position.set(s * 0.055, 0.34, 0.09);
    g.add(eyeRing);
    const pupil = mesh(geo("owlPupil", () => new THREE.SphereGeometry(0.022, 8, 8)), mat(C.charcoal));
    pupil.position.set(s * 0.055, 0.34, 0.12);
    g.add(pupil);
    const glint = mesh(geo("glint", () => new THREE.SphereGeometry(0.008, 6, 6)), mat(C.snow));
    glint.position.set(s * 0.045, 0.35, 0.135);
    g.add(glint);
  });

  const beak = mesh(geo("owlBeak", () => new THREE.ConeGeometry(0.025, 0.04, 5)), mat(C.gold, { metalness: 0.4 }));
  beak.rotation.x = Math.PI / 2;
  add(g, beak, 0, 0.3, 0.13);

  [-1, 1].forEach((s) => {
    const tuft = leafShape(mat(C.pine), 0.06, 0.1);
    tuft.position.set(s * 0.08, 0.44, 0);
    tuft.rotation.z = s * 0.5;
    g.add(tuft);
  });
  const b = berries(2);
  b.position.set(0, 0.46, 0.02);
  b.scale.setScalar(0.65);
  g.add(b);

  const scarf = mesh(
    geo("owlScarf", () => new THREE.TorusGeometry(0.1, 0.018, 6, 14)),
    mat(C.cranberry)
  );
  scarf.rotation.x = Math.PI / 2.2;
  scarf.position.y = 0.24;
  g.add(scarf);

  return g;
}

/** 拐杖糖海豹 — 胖胶囊身体 + 拐杖糖 */
export function makeCandySeal() {
  const g = new THREE.Group();
  g.name = "candySeal";

  const body = mesh(geo("sealBody", () => new THREE.SphereGeometry(0.14, 12, 12)), mat(C.cream));
  body.scale.set(1.3, 0.85, 0.95);
  add(g, body, 0, 0.12, 0);

  const head = mesh(geo("sealHead", () => new THREE.SphereGeometry(0.09, 12, 12)), mat(C.cream));
  add(g, head, 0, 0.22, 0.12);

  const nose = mesh(geo("sealNose", () => new THREE.SphereGeometry(0.02, 8, 8)), mat(C.charcoal));
  add(g, nose, 0, 0.22, 0.2);

  const eyeG = eyes(0.03);
  eyeG.scale.setScalar(0.75);
  eyeG.position.set(0, 0.25, 0.15);
  g.add(eyeG);

  [-1, 1].forEach((s) => {
    const flip = mesh(geo("sealFlip", () => new THREE.SphereGeometry(0.05, 8, 8)), mat(0xd9d0c4));
    flip.scale.set(0.4, 0.9, 1.2);
    flip.position.set(s * 0.14, 0.08, 0.02);
    flip.rotation.z = s * 0.5;
    g.add(flip);
  });

  // candy cane from stacked stripe beads
  const cane = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const bead = mesh(
      geo("caneBead", () => new THREE.SphereGeometry(0.018, 6, 6)),
      mat(i % 2 === 0 ? C.cranberry : C.snow)
    );
    const bend = t > 0.65 ? (t - 0.65) * 2.2 : 0;
    bead.position.set(Math.sin(bend) * 0.08, 0.05 + t * 0.2, 0.08 + (1 - Math.cos(bend)) * 0.08);
    cane.add(bead);
  }
  cane.position.set(0.1, 0.08, 0);
  g.add(cane);

  const hat = santaHat(0.55);
  hat.position.set(0.02, 0.32, 0.1);
  g.add(hat);

  return g;
}

/** 红鼻子驯鹿 — V 形树枝角 + 红鼻 + 围巾 */
export function makeRedNoseDeer() {
  const g = new THREE.Group();
  g.name = "redNoseDeer";

  const body = mesh(geo("deerBody", () => new THREE.SphereGeometry(0.13, 12, 12)), mat(C.cocoaLite));
  body.scale.set(1.1, 0.9, 0.85);
  add(g, body, 0, 0.14, 0);

  const head = mesh(geo("deerHead", () => new THREE.SphereGeometry(0.09, 12, 12)), mat(C.cocoaLite));
  add(g, head, 0, 0.3, 0.06);

  const snout = mesh(geo("deerSnout", () => new THREE.SphereGeometry(0.045, 10, 10)), mat(C.cocoa));
  snout.scale.set(0.85, 0.7, 1.15);
  add(g, snout, 0, 0.27, 0.13);

  const nose = mesh(
    geo("redNose", () => new THREE.SphereGeometry(0.028, 10, 10)),
    mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.35, roughness: 0.3 })
  );
  nose.userData.nightLight = true;
  nose.userData.nightMax = 0.7;
  add(g, nose, 0, 0.27, 0.18);

  const eyeG = eyes(0.03);
  eyeG.scale.setScalar(0.7);
  eyeG.position.set(0, 0.33, 0.1);
  g.add(eyeG);

  [-1, 1].forEach((s) => {
    const antler = new THREE.Group();
    const main = mesh(geo("antMain", () => new THREE.CylinderGeometry(0.01, 0.014, 0.12, 5)), mat(C.cocoa));
    main.position.y = 0.06;
    antler.add(main);
    const branch = mesh(geo("antBr", () => new THREE.CylinderGeometry(0.008, 0.01, 0.07, 5)), mat(C.cocoa));
    branch.position.set(s * 0.03, 0.08, 0);
    branch.rotation.z = s * 0.7;
    antler.add(branch);
    const tip = mesh(geo("antTip", () => new THREE.SphereGeometry(0.015, 6, 6)), mat(C.gold, { metalness: 0.5 }));
    tip.position.set(0, 0.12, 0);
    antler.add(tip);
    antler.position.set(s * 0.05, 0.38, 0);
    antler.rotation.z = s * 0.2;
    g.add(antler);
  });

  const scarf = stripedScarf();
  scarf.scale.setScalar(0.7);
  scarf.position.y = 0.22;
  g.add(scarf);

  return g;
}

/** 耳罩兔子 — 长耳 + 毛绒耳罩 + 胡萝卜 */
export function makeEarmuffBunny() {
  const g = new THREE.Group();
  g.name = "earmuffBunny";

  const body = mesh(geo("bunBody", () => new THREE.SphereGeometry(0.14, 12, 12)), mat(C.snow, { roughness: 0.8 }));
  body.scale.set(1, 1.05, 0.9);
  add(g, body, 0, 0.14, 0);

  const head = mesh(geo("bunHead", () => new THREE.SphereGeometry(0.11, 12, 12)), mat(C.snow, { roughness: 0.8 }));
  add(g, head, 0, 0.34, 0);

  [-1, 1].forEach((s) => {
    const ear = mesh(geo("bunEar", () => new THREE.CapsuleGeometry(0.03, 0.12, 4, 8)), mat(C.snow, { roughness: 0.85 }));
    ear.position.set(s * 0.06, 0.5, -0.02);
    ear.rotation.z = s * 0.15;
    g.add(ear);
    const inner = mesh(geo("bunInner", () => new THREE.CapsuleGeometry(0.015, 0.08, 3, 6)), mat(C.blush));
    inner.position.set(s * 0.06, 0.5, 0);
    inner.rotation.z = s * 0.15;
    g.add(inner);
  });

  // earmuffs
  const arch = mesh(
    geo("muffArch", () => new THREE.TorusGeometry(0.1, 0.012, 6, 14, Math.PI)),
    mat(C.cranberry)
  );
  arch.rotation.z = Math.PI / 2;
  arch.rotation.y = Math.PI / 2;
  arch.position.y = 0.36;
  g.add(arch);
  [-1, 1].forEach((s) => {
    const puff = mesh(geo("muff", () => new THREE.SphereGeometry(0.04, 10, 10)), mat(C.cranberry));
    puff.position.set(s * 0.11, 0.34, 0);
    g.add(puff);
  });

  const eyeG = eyes(0.035);
  eyeG.scale.setScalar(0.8);
  eyeG.position.set(0, 0.36, 0.08);
  g.add(eyeG);

  const nose = mesh(geo("bunNose", () => new THREE.SphereGeometry(0.015, 6, 6)), mat(C.blush));
  add(g, nose, 0, 0.33, 0.11);

  const carrot = mesh(geo("carrot", () => new THREE.ConeGeometry(0.025, 0.1, 6)), mat(C.carrot));
  carrot.rotation.x = Math.PI;
  carrot.position.set(0.1, 0.12, 0.1);
  g.add(carrot);
  const tops = mesh(geo("carrotTop", () => new THREE.SphereGeometry(0.02, 6, 6)), mat(C.pineLite));
  tops.scale.set(1, 1.4, 1);
  tops.position.set(0.1, 0.18, 0.1);
  g.add(tops);

  return g;
}

/** 挂球冷杉 — 三层锥树 + 彩球 + 金星 */
export function makeBaubleFir() {
  const g = new THREE.Group();
  g.name = "baubleFir";

  const pot = mesh(geo("firPot", () => new THREE.CylinderGeometry(0.06, 0.05, 0.06, 8)), mat(C.cranberry));
  add(g, pot, 0, 0.03, 0);
  const rim = mesh(geo("firRim", () => new THREE.TorusGeometry(0.062, 0.01, 6, 12)), mat(C.gold, { metalness: 0.55 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.06;
  g.add(rim);

  const layers = [
    { y: 0.14, r: 0.14, h: 0.12, c: C.pine },
    { y: 0.24, r: 0.11, h: 0.11, c: C.pineLite },
    { y: 0.33, r: 0.08, h: 0.1, c: C.pine },
  ];
  layers.forEach((L, i) => {
    const cone = mesh(geo(`fir${i}`, () => new THREE.ConeGeometry(L.r, L.h, 8)), mat(L.c));
    cone.position.y = L.y;
    g.add(cone);
    // snow tip
    const snow = mesh(geo("firSnow", () => new THREE.SphereGeometry(0.02, 6, 6)), mat(C.snow, { roughness: 0.9 }));
    snow.position.y = L.y + L.h * 0.35;
    snow.scale.set(L.r * 4, 0.6, L.r * 4);
    g.add(snow);
  });

  const baubleColors = [C.cranberry, C.gold, C.cream, C.berry];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const y = 0.14 + (i % 3) * 0.08;
    const r = 0.1 - (i % 3) * 0.02;
    const b = mesh(
      geo("bauble", () => new THREE.SphereGeometry(0.022, 8, 8)),
      mat(baubleColors[i % 4], { metalness: 0.45, roughness: 0.25 })
    );
    b.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    g.add(b);
  }

  const star = mesh(geo("star", () => new THREE.OctahedronGeometry(0.04, 0)), mat(C.gold, { metalness: 0.7, roughness: 0.25, emissive: C.gold, emissiveIntensity: 0.2 }));
  star.userData.nightLight = true;
  star.userData.nightMax = 0.55;
  star.position.y = 0.42;
  star.rotation.y = Math.PI / 4;
  g.add(star);

  return g;
}

/** 一品红盆栽 — 花盆 + 放射花瓣积木 */
export function makePoinsettiaPot() {
  const g = new THREE.Group();
  g.name = "poinsettiaPot";

  const pot = mesh(geo("poiPot", () => new THREE.CylinderGeometry(0.08, 0.06, 0.1, 10)), mat(C.cream));
  add(g, pot, 0, 0.05, 0);
  const band = mesh(geo("poiBand", () => new THREE.CylinderGeometry(0.082, 0.082, 0.02, 10)), mat(C.gold, { metalness: 0.5 }));
  add(g, band, 0, 0.06, 0);
  const soil = mesh(geo("soil", () => new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10)), mat(C.cocoa));
  add(g, soil, 0, 0.1, 0);

  for (let i = 0; i < 8; i++) {
    const petal = leafShape(mat(i % 2 ? C.cranberry : C.berry), 0.07, 0.14);
    const a = (i / 8) * Math.PI * 2;
    petal.position.set(Math.cos(a) * 0.04, 0.18, Math.sin(a) * 0.04);
    petal.rotation.x = -0.9;
    petal.rotation.z = a;
    petal.scale.setScalar(0.85 + (i % 3) * 0.08);
    g.add(petal);
  }

  for (let i = 0; i < 5; i++) {
    const center = mesh(geo("poiC", () => new THREE.SphereGeometry(0.015, 6, 6)), mat(C.gold, { metalness: 0.4 }));
    const a = (i / 5) * Math.PI * 2;
    center.position.set(Math.cos(a) * 0.02, 0.2, Math.sin(a) * 0.02);
    g.add(center);
  }

  // snow rim crumbs
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    const s = mesh(geo("potSnow", () => new THREE.SphereGeometry(0.015, 5, 5)), mat(C.snow, { roughness: 0.95 }));
    s.position.set(Math.cos(a) * 0.075, 0.11, Math.sin(a) * 0.075);
    s.scale.set(1.2, 0.5, 1.2);
    g.add(s);
  }

  return g;
}

/** 冬青丛 — 三叶 + 浆果簇，无花盆也可贴面 */
export function makeHollyTuft() {
  const g = new THREE.Group();
  g.name = "hollyTuft";

  const mound = mesh(geo("hollyMound", () => new THREE.SphereGeometry(0.08, 10, 10)), mat(C.pine));
  mound.scale.set(1.3, 0.55, 1.3);
  add(g, mound, 0, 0.04, 0);

  for (let i = 0; i < 5; i++) {
    const leaf = leafShape(mat(i % 2 ? C.pine : C.pineLite), 0.09, 0.14);
    const a = (i / 5) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.05, 0.1, Math.sin(a) * 0.05);
    leaf.rotation.x = -0.6;
    leaf.rotation.y = a;
    leaf.rotation.z = (i - 2) * 0.15;
    g.add(leaf);
  }

  const b = berries(4);
  b.position.set(0, 0.14, 0);
  g.add(b);

  const bow = mesh(geo("bow", () => new THREE.TorusGeometry(0.03, 0.01, 6, 10)), mat(C.gold, { metalness: 0.55 }));
  bow.position.set(0.06, 0.08, 0.06);
  bow.rotation.y = 0.5;
  g.add(bow);

  return g;
}

/** 槲寄生垂饰 — 绿球簇 + 白果 + 红缎带 */
export function makeMistletoeDrop() {
  const g = new THREE.Group();
  g.name = "mistletoeDrop";

  const ribbon = mesh(geo("ribbon", () => new THREE.TorusGeometry(0.04, 0.012, 6, 12)), mat(C.cranberry));
  ribbon.position.y = 0.28;
  g.add(ribbon);

  const knot = mesh(geo("knot", () => new THREE.SphereGeometry(0.025, 8, 8)), mat(C.cranberry));
  knot.position.y = 0.24;
  g.add(knot);

  for (let i = 0; i < 7; i++) {
    const leaf = mesh(geo("mistLeaf", () => new THREE.SphereGeometry(0.05, 8, 8)), mat(C.pineLite));
    leaf.scale.set(1.2, 0.35, 0.7);
    const a = (i / 7) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.05, 0.14, Math.sin(a) * 0.05);
    leaf.rotation.z = a;
    leaf.rotation.x = 0.4;
    g.add(leaf);
  }

  for (let i = 0; i < 6; i++) {
    const berry = mesh(geo("whiteBerry", () => new THREE.SphereGeometry(0.018, 6, 6)), mat(C.snow));
    const a = (i / 6) * Math.PI * 2 + 0.3;
    berry.position.set(Math.cos(a) * 0.035, 0.1 + (i % 2) * 0.03, Math.sin(a) * 0.035);
    g.add(berry);
  }

  return g;
}

/** 雪顶蘑菇 — 红伞白点 + 底圈小花环 */
export function makeSnowyMushroom() {
  const g = new THREE.Group();
  g.name = "snowyMushroom";

  const stem = mesh(geo("stem", () => new THREE.CylinderGeometry(0.04, 0.055, 0.12, 10)), mat(C.cream));
  add(g, stem, 0, 0.08, 0);

  const cap = mesh(geo("cap", () => new THREE.SphereGeometry(0.12, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2)), mat(C.cranberry));
  cap.scale.set(1, 0.7, 1);
  add(g, cap, 0, 0.14, 0);

  const snowCap = mesh(geo("snowCap", () => new THREE.SphereGeometry(0.06, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat(C.snow, { roughness: 0.9 }));
  snowCap.scale.set(1, 0.5, 1);
  add(g, snowCap, 0, 0.2, 0);

  for (let i = 0; i < 7; i++) {
    const dot = mesh(geo("capDot", () => new THREE.SphereGeometry(0.015, 6, 6)), mat(C.snow));
    const a = (i / 7) * Math.PI * 2;
    const r = 0.05 + (i % 3) * 0.015;
    dot.position.set(Math.cos(a) * r, 0.16 + (i % 2) * 0.02, Math.sin(a) * r);
    g.add(dot);
  }

  for (let i = 0; i < 6; i++) {
    const leaf = leafShape(mat(C.pineLite), 0.05, 0.08);
    const a = (i / 6) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.07, 0.03, Math.sin(a) * 0.07);
    leaf.rotation.x = -1.1;
    leaf.rotation.y = a;
    leaf.scale.setScalar(0.7);
    g.add(leaf);
  }
  const b = berries(3);
  b.scale.setScalar(0.55);
  b.position.set(0.05, 0.04, 0.05);
  g.add(b);

  return g;
}

/** 节日棕榈 — 热带积木树干 + 放射叶 + 小彩灯 */
export function makeFestivePalm() {
  const g = new THREE.Group();
  g.name = "festivePalm";

  const trunk = mesh(
    geo("palmTrunk", () => new THREE.CylinderGeometry(0.03, 0.045, 0.28, 8)),
    mat(C.cocoaLite)
  );
  add(g, trunk, 0, 0.14, 0);

  for (let i = 0; i < 7; i++) {
    const leaf = leafShape(mat(i % 2 ? C.pineLite : C.pine), 0.08, 0.2);
    const a = (i / 7) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.04, 0.3, Math.sin(a) * 0.04);
    leaf.rotation.x = -1.05;
    leaf.rotation.z = a;
    leaf.scale.setScalar(0.95);
    g.add(leaf);
  }

  const lights = [C.cranberry, C.gold, C.cream, C.berry];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bulb = mesh(
      geo("palmBulb", () => new THREE.SphereGeometry(0.018, 6, 6)),
      mat(lights[i % 4], { metalness: 0.35, roughness: 0.25, emissive: lights[i % 4], emissiveIntensity: 0.15 })
    );
    bulb.userData.nightLight = true;
    bulb.userData.nightMax = 0.55;
    bulb.position.set(Math.cos(a) * 0.1, 0.26, Math.sin(a) * 0.1);
    g.add(bulb);
  }

  const star = mesh(
    geo("palmStar", () => new THREE.OctahedronGeometry(0.03, 0)),
    mat(C.gold, { metalness: 0.65, roughness: 0.25 })
  );
  star.position.y = 0.36;
  g.add(star);

  return g;
}

/** 圣诞冰山 — 浮冰 + 小树 + 金星 */
export function makeFestiveIceberg() {
  const g = new THREE.Group();
  g.name = "festiveIceberg";

  add(g, mesh(geo("ibgBase", () => new THREE.CylinderGeometry(0.14, 0.16, 0.06, 7)), mat(C.iceDeep, { roughness: 0.35, metalness: 0.15 })), 0, 0.03, 0);
  add(g, mesh(geo("ibgMid", () => new THREE.ConeGeometry(0.12, 0.18, 6)), mat(C.ice, { roughness: 0.3, metalness: 0.12 })), 0, 0.14, 0);
  add(g, mesh(geo("ibgTip", () => new THREE.ConeGeometry(0.06, 0.12, 5)), mat(C.foam, { roughness: 0.4 })), 0.02, 0.26, 0.01);
  add(g, mesh(geo("ibgSnow", () => new THREE.SphereGeometry(0.05, 7, 5)), mat(C.snow, { roughness: 0.9 })), -0.04, 0.1, 0.06, 1.2, 0.4, 1);

  const tree = mesh(geo("ibgTree", () => new THREE.ConeGeometry(0.04, 0.1, 6)), mat(C.pine));
  add(g, tree, 0.06, 0.2, -0.04);
  const star = mesh(geo("ibgStar", () => new THREE.OctahedronGeometry(0.025, 0)), mat(C.gold, { metalness: 0.7, emissive: C.gold, emissiveIntensity: 0.35 }));
  add(g, star, 0.06, 0.27, -0.04);

  return g;
}

/** 糖果浮标 — 红白条纹浮球 + 金环 */
export function makeCandyBuoy() {
  const g = new THREE.Group();
  g.name = "candyBuoy";

  add(g, mesh(geo("buoyBall", () => new THREE.SphereGeometry(0.1, 10, 9)), mat(C.cranberry)), 0, 0.12, 0);
  add(g, mesh(geo("buoyStripe", () => new THREE.TorusGeometry(0.1, 0.022, 6, 14)), mat(C.snow, { roughness: 0.85 })), 0, 0.12, 0).rotation.x = Math.PI / 2;
  add(g, mesh(geo("buoyStripe", () => new THREE.TorusGeometry(0.1, 0.022, 6, 14)), mat(C.snow, { roughness: 0.85 })), 0, 0.12, 0).rotation.z = Math.PI / 2;
  add(g, mesh(geo("buoyCap", () => new THREE.CylinderGeometry(0.03, 0.04, 0.06, 6)), mat(C.gold, { metalness: 0.65, emissive: C.gold, emissiveIntensity: 0.15 })), 0, 0.22, 0);
  add(g, mesh(geo("buoyBell", () => new THREE.SphereGeometry(0.03, 7, 6)), mat(C.goldLite, { metalness: 0.7, emissive: C.goldLite, emissiveIntensity: 0.25 })), 0, 0.27, 0);
  // underwater weight hint
  add(g, mesh(geo("buoyChain", () => new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5)), mat(C.charcoal)), 0, 0.02, 0);

  return g;
}

/** 礼物木筏 — 木板 + 礼物 + 小旗 */
export function makeGiftRaft() {
  const g = new THREE.Group();
  g.name = "giftRaft";

  [-0.06, 0, 0.06].forEach((x, i) => {
    add(g, mesh(geo("raftPlank", () => new THREE.BoxGeometry(0.05, 0.03, 0.2)), mat(i === 1 ? C.cocoaLite : C.cocoa)), x, 0.03, 0);
  });
  add(g, mesh(geo("raftGift", () => new THREE.BoxGeometry(0.1, 0.08, 0.1)), mat(C.cranberry)), 0, 0.09, 0);
  add(g, mesh(geo("raftRib", () => new THREE.BoxGeometry(0.02, 0.085, 0.105)), mat(C.gold, { metalness: 0.5 })), 0, 0.09, 0);
  add(g, mesh(geo("raftBow", () => new THREE.SphereGeometry(0.03, 7, 6)), mat(C.gold, { metalness: 0.55, emissive: C.gold, emissiveIntensity: 0.2 })), 0, 0.15, 0, 1.2, 0.55, 0.7);
  const pole = mesh(geo("raftPole", () => new THREE.CylinderGeometry(0.01, 0.012, 0.14, 5)), mat(C.cocoa));
  add(g, pole, 0.07, 0.12, -0.05);
  const flag = mesh(geo("raftFlag", () => new THREE.BoxGeometry(0.07, 0.045, 0.01)), mat(C.pineLite));
  add(g, flag, 0.11, 0.16, -0.05);

  return g;
}

/** 节日水母 — 伞盖 + 飘带触手 + 暖光 */
export function makeHollyJelly() {
  const g = new THREE.Group();
  g.name = "hollyJelly";

  const cap = mesh(geo("jellyCap", () => new THREE.SphereGeometry(0.1, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2)), mat(C.aqua, { roughness: 0.35, metalness: 0.1, emissive: C.aqua, emissiveIntensity: 0.2 }));
  cap.position.y = 0.16;
  g.add(cap);
  add(g, mesh(geo("jellyDome", () => new THREE.SphereGeometry(0.06, 8, 6)), mat(C.pearl, { roughness: 0.4, emissive: C.pearl, emissiveIntensity: 0.12 })), 0, 0.14, 0);
  // holly berry on top
  add(g, mesh(geo("jellyBerry", () => new THREE.SphereGeometry(0.022, 6, 5)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.35 })), 0, 0.22, 0);
  add(g, mesh(geo("jellyLeaf", () => new THREE.SphereGeometry(0.03, 5, 4)), mat(C.pine)), -0.04, 0.2, 0, 1.2, 0.35, 0.6);

  const cols = [C.cranberry, C.gold, C.goldLite, C.cream, C.ice];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const t = mesh(geo("jellyTent", () => new THREE.CylinderGeometry(0.01, 0.006, 0.14, 4)), mat(cols[i % cols.length], { emissive: cols[i % cols.length], emissiveIntensity: 0.12 }));
    t.position.set(Math.cos(a) * 0.05, 0.06, Math.sin(a) * 0.05);
    t.rotation.z = Math.cos(a) * 0.25;
    t.rotation.x = Math.sin(a) * 0.25;
    g.add(t);
  }

  return g;
}

/** 拐杖糖鲸鱼 — 圆润蓝鲸 + 红白鳍 + 金喷水 */
export function makeCandyWhale() {
  const g = new THREE.Group();
  g.name = "candyWhale";

  add(g, mesh(geo("whaleBody", () => new THREE.SphereGeometry(0.12, 10, 8)), mat(C.deepSea)), 0, 0.1, 0, 1.5, 0.85, 1);
  add(g, mesh(geo("whaleBelly", () => new THREE.SphereGeometry(0.08, 8, 7)), mat(C.foam)), 0, 0.07, 0.04, 1.3, 0.7, 0.55);
  add(g, mesh(geo("whaleHead", () => new THREE.SphereGeometry(0.07, 8, 7)), mat(C.sea)), 0.12, 0.11, 0.02);
  // eye
  add(g, mesh(geo("whaleEye", () => new THREE.SphereGeometry(0.02, 6, 5)), mat(C.snow)), 0.14, 0.14, 0.06);
  add(g, mesh(geo("whalePup", () => new THREE.SphereGeometry(0.01, 5, 4)), mat(C.charcoal)), 0.15, 0.14, 0.075);
  // candy fin
  const fin = mesh(geo("whaleFin", () => new THREE.SphereGeometry(0.05, 6, 5)), mat(C.cranberry));
  fin.scale.set(0.35, 1.1, 0.7);
  fin.position.set(-0.02, 0.14, -0.1);
  fin.rotation.x = 0.5;
  g.add(fin);
  add(g, mesh(geo("whaleStripe", () => new THREE.SphereGeometry(0.03, 5, 4)), mat(C.snow, { roughness: 0.85 })), -0.02, 0.16, -0.1, 0.4, 0.9, 0.5);
  // spout / star spray
  add(g, mesh(geo("whaleSpout", () => new THREE.CylinderGeometry(0.015, 0.01, 0.1, 5)), mat(C.ice, { emissive: C.ice, emissiveIntensity: 0.2 })), 0.1, 0.2, 0);
  add(g, mesh(geo("whaleStar", () => new THREE.OctahedronGeometry(0.03, 0)), mat(C.gold, { metalness: 0.7, emissive: C.gold, emissiveIntensity: 0.4 })), 0.1, 0.27, 0);
  // scarf bow on tail side
  add(g, mesh(geo("whaleBow", () => new THREE.SphereGeometry(0.03, 6, 5)), mat(C.cranberry)), -0.14, 0.1, 0, 1.3, 0.55, 0.6);

  return g;
}

/** 珍珠贝壳 — 打开的贝 + 发光珍珠 + 冬青 */
export function makePearlShell() {
  const g = new THREE.Group();
  g.name = "pearlShell";

  const lower = mesh(geo("shellHalf", () => new THREE.SphereGeometry(0.11, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2)), mat(C.cream, { roughness: 0.45 }));
  lower.rotation.x = Math.PI;
  lower.position.y = 0.06;
  g.add(lower);
  const upper = mesh(geo("shellHalf", () => new THREE.SphereGeometry(0.11, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2)), mat(C.pearl, { roughness: 0.4 }));
  upper.position.y = 0.08;
  upper.rotation.x = -0.55;
  upper.position.z = -0.04;
  g.add(upper);

  add(g, mesh(geo("pearl", () => new THREE.SphereGeometry(0.04, 9, 8)), mat(C.pearl, { roughness: 0.25, metalness: 0.35, emissive: C.goldLite, emissiveIntensity: 0.35 })), 0, 0.1, 0.02);
  add(g, mesh(geo("shellHolly", () => new THREE.SphereGeometry(0.025, 5, 4)), mat(C.pineLite)), 0.06, 0.12, 0.04, 1.1, 0.4, 0.7);
  add(g, mesh(geo("shellBerry", () => new THREE.SphereGeometry(0.016, 5, 4)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.3 })), 0.07, 0.13, 0.05);

  return g;
}

/** 海岛礼物 — 沙滩小礼物盒 + 蝴蝶结 */
export function makeIslandGift() {
  const g = new THREE.Group();
  g.name = "islandGift";

  const box = mesh(geo("giftBox", () => new THREE.BoxGeometry(0.16, 0.12, 0.16)), mat(C.cranberry));
  add(g, box, 0, 0.08, 0);

  const lid = mesh(geo("giftLid", () => new THREE.BoxGeometry(0.18, 0.03, 0.18)), mat(C.berry));
  add(g, lid, 0, 0.145, 0);

  const ribbonV = mesh(geo("ribV", () => new THREE.BoxGeometry(0.03, 0.125, 0.165)), mat(C.gold, { metalness: 0.45 }));
  add(g, ribbonV, 0, 0.08, 0);
  const ribbonH = mesh(geo("ribH", () => new THREE.BoxGeometry(0.165, 0.125, 0.03)), mat(C.gold, { metalness: 0.45 }));
  add(g, ribbonH, 0, 0.08, 0);

  [-1, 1].forEach((s) => {
    const loop = mesh(geo("giftLoop", () => new THREE.SphereGeometry(0.035, 8, 8)), mat(C.gold, { metalness: 0.5 }));
    loop.scale.set(1.1, 0.65, 0.45);
    loop.position.set(s * 0.04, 0.19, 0);
    g.add(loop);
  });
  const knot = mesh(geo("giftKnot", () => new THREE.SphereGeometry(0.022, 8, 8)), mat(C.cream));
  add(g, knot, 0, 0.19, 0);

  return g;
}

/** 姜饼花环 — 圆环饼干 + 糖霜 + 软糖 */
export function makeGingerWreath() {
  const g = new THREE.Group();
  g.name = "gingerWreath";

  const ring = mesh(
    geo("wreath", () => new THREE.TorusGeometry(0.12, 0.045, 10, 20)),
    mat(C.ginger)
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  g.add(ring);

  const icing = mesh(
    geo("icing", () => new THREE.TorusGeometry(0.12, 0.018, 8, 20)),
    mat(C.icing, { roughness: 0.7 })
  );
  icing.rotation.x = Math.PI / 2;
  icing.position.y = 0.145;
  g.add(icing);

  const gums = [C.cranberry, C.pineLite, C.gold, C.berry, C.cream, C.carrot];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const gum = mesh(geo("gum", () => new THREE.SphereGeometry(0.022, 8, 8)), mat(gums[i % gums.length], { roughness: 0.4 }));
    gum.position.set(Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12);
    g.add(gum);
  }

  const bow = new THREE.Group();
  [-1, 1].forEach((s) => {
    const loop = mesh(geo("bowLoop", () => new THREE.SphereGeometry(0.035, 8, 8)), mat(C.cranberry));
    loop.scale.set(1.2, 0.7, 0.5);
    loop.position.set(s * 0.04, 0, 0);
    bow.add(loop);
  });
  const center = mesh(geo("bowCenter", () => new THREE.SphereGeometry(0.02, 8, 8)), mat(C.gold, { metalness: 0.5 }));
  bow.add(center);
  bow.position.set(0, 0.24, 0);
  g.add(bow);

  return g;
}

/** 灯柱 — 暖光节日街灯 */
export function makeLanternPost() {
  const g = new THREE.Group();
  g.name = "lanternPost";
  add(g, mesh(geo("lpPole", () => new THREE.CylinderGeometry(0.012, 0.016, 0.32, 6)), mat(C.cocoa)), 0, 0.16, 0);
  add(g, mesh(geo("lpArm", () => new THREE.BoxGeometry(0.1, 0.016, 0.016)), mat(C.cocoaLite)), 0.04, 0.3, 0);
  const lamp = mesh(
    geo("lpLamp", () => new THREE.SphereGeometry(0.035, 8, 8)),
    mat(C.goldLite, { metalness: 0.35, roughness: 0.3, emissive: C.goldLite, emissiveIntensity: 0.45 })
  );
  lamp.userData.nightLight = true;
  lamp.userData.nightMax = 0.85;
  add(g, lamp, 0.08, 0.27, 0);
  add(g, mesh(geo("lpBow", () => new THREE.SphereGeometry(0.02, 6, 6)), mat(C.cranberry)), 0, 0.22, 0.02);
  return g;
}

/** 拐杖糖 — 独立竖立的红白糖果杖 */
export function makeCandyCane() {
  const g = new THREE.Group();
  g.name = "candyCane";
  for (let i = 0; i < 8; i++) {
    add(
      g,
      mesh(geo("ccSeg", () => new THREE.SphereGeometry(0.028, 7, 7)), mat(i % 2 ? C.cranberry : C.snow)),
      0,
      0.04 + i * 0.045,
      0
    );
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const a = t * Math.PI * 0.85;
    add(
      g,
      mesh(geo("ccHook", () => new THREE.SphereGeometry(0.026, 7, 7)), mat(i % 2 ? C.snow : C.cranberry)),
      Math.sin(a) * 0.08,
      0.4 + Math.cos(a) * 0.05,
      0
    );
  }
  return g;
}

/** 礼物堆 — 两三只礼盒叠放 */
export function makeGiftStack() {
  const g = new THREE.Group();
  g.name = "giftStack";
  add(g, mesh(geo("gsA", () => new THREE.BoxGeometry(0.16, 0.1, 0.14)), mat(C.cranberry)), 0, 0.05, 0);
  add(g, mesh(geo("gsRib", () => new THREE.BoxGeometry(0.04, 0.11, 0.15)), mat(C.gold, { metalness: 0.4 })), 0, 0.05, 0);
  add(g, mesh(geo("gsB", () => new THREE.BoxGeometry(0.12, 0.09, 0.12)), mat(C.pineLite)), 0.02, 0.14, 0.01);
  add(g, mesh(geo("gsRib2", () => new THREE.BoxGeometry(0.13, 0.03, 0.03)), mat(C.goldLite, { metalness: 0.45 })), 0.02, 0.14, 0.01);
  const bow = mesh(geo("gsBow", () => new THREE.SphereGeometry(0.03, 7, 7)), mat(C.gold, { metalness: 0.5, emissive: C.gold, emissiveIntensity: 0.2 }));
  bow.userData.nightLight = true;
  bow.userData.nightMax = 0.45;
  add(g, bow, 0.02, 0.2, 0.01);
  return g;
}

/** 星标 — 金星立柱 */
export function makeStarSpire() {
  const g = new THREE.Group();
  g.name = "starSpire";
  add(g, mesh(geo("ssPole", () => new THREE.CylinderGeometry(0.01, 0.014, 0.26, 6)), mat(C.cocoaLite)), 0, 0.13, 0);
  const star = mesh(
    geo("ssStar", () => new THREE.OctahedronGeometry(0.06, 0)),
    mat(C.goldLite, { metalness: 0.7, roughness: 0.25, emissive: C.goldLite, emissiveIntensity: 0.4 })
  );
  star.userData.nightLight = true;
  star.userData.nightMax = 0.8;
  add(g, star, 0, 0.3, 0);
  star.scale.set(1, 1.35, 0.55);
  return g;
}

/** 北极熊 — 胖胖积木熊 + 红围巾 */
export function makePolarBear() {
  const g = new THREE.Group();
  g.name = "polarBear";
  add(g, mesh(geo("pbBody", () => new THREE.SphereGeometry(0.1, 8, 8)), mat(C.snow)), 0, 0.12, 0, 1.15, 1, 0.95);
  add(g, mesh(geo("pbHead", () => new THREE.SphereGeometry(0.07, 8, 8)), mat(C.cream)), 0, 0.24, 0.04);
  add(g, mesh(geo("pbSnout", () => new THREE.SphereGeometry(0.035, 6, 6)), mat(C.icing)), 0, 0.22, 0.1);
  add(g, mesh(geo("pbNose", () => new THREE.SphereGeometry(0.015, 5, 5)), mat(C.charcoal)), 0, 0.23, 0.13);
  [-1, 1].forEach((s) => {
    add(g, mesh(geo("pbEar", () => new THREE.SphereGeometry(0.025, 6, 6)), mat(C.snow)), s * 0.05, 0.29, 0.02);
  });
  add(g, mesh(geo("pbScarf", () => new THREE.TorusGeometry(0.06, 0.018, 6, 12)), mat(C.cranberry)), 0, 0.18, 0.02).rotation.x = Math.PI / 2.2;
  return g;
}

/* ── 感情吵架后的道歉 / 和好元素 ───────────────────────────── */

/** 道歉信 — 拆开的信封 + 心形火漆 */
export function makeSorryLetter() {
  const g = new THREE.Group();
  g.name = "sorryLetter";
  add(g, mesh(geo("slEnv", () => new THREE.BoxGeometry(0.16, 0.02, 0.12)), mat(C.cream)), 0, 0.02, 0);
  add(g, mesh(geo("slFlap", () => new THREE.BoxGeometry(0.14, 0.01, 0.08)), mat(C.icing)), 0, 0.035, -0.01).rotation.x = -0.55;
  add(g, mesh(geo("slPaper", () => new THREE.BoxGeometry(0.11, 0.008, 0.14)), mat(0xfff8f2)), 0, 0.05, 0.02).rotation.x = 0.2;
  const seal = mesh(
    geo("slSeal", () => new THREE.SphereGeometry(0.025, 8, 8)),
    mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.25 })
  );
  seal.scale.set(1, 0.45, 1);
  seal.userData.nightLight = true;
  seal.userData.nightMax = 0.55;
  add(g, seal, 0, 0.045, 0.01);
  // tiny "sorry" heart mark
  add(g, mesh(geo("slHeart", () => new THREE.SphereGeometry(0.018, 7, 7)), mat(C.cranberry)), -0.012, 0.07, 0.04, 0.9, 0.7, 0.9);
  add(g, mesh(geo("slHeart2", () => new THREE.SphereGeometry(0.018, 7, 7)), mat(C.cranberry)), 0.012, 0.07, 0.04, 0.9, 0.7, 0.9);
  return g;
}

/** 道歉花束 — 玫瑰 + 包装纸 */
export function makeApologyBouquet() {
  const g = new THREE.Group();
  g.name = "apologyBouquet";
  add(g, mesh(geo("abWrap", () => new THREE.ConeGeometry(0.08, 0.16, 7)), mat(C.cream)), 0, 0.1, 0);
  add(g, mesh(geo("abBand", () => new THREE.TorusGeometry(0.05, 0.01, 5, 12)), mat(C.gold, { metalness: 0.45 })), 0, 0.12, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const rose = mesh(geo("abRose", () => new THREE.SphereGeometry(0.028, 7, 7)), mat(i % 2 ? C.berry : C.cranberry));
    rose.position.set(Math.cos(a) * 0.035, 0.2, Math.sin(a) * 0.035);
    g.add(rose);
  }
  add(g, mesh(geo("abLeaf", () => new THREE.SphereGeometry(0.03, 6, 6)), mat(C.pineLite)), 0.05, 0.16, 0.02, 0.7, 0.35, 1);
  return g;
}

/** 缝补的心 — 吵架裂痕用金线修好（和好） */
export function makeMendedHeart() {
  const g = new THREE.Group();
  g.name = "mendedHeart";
  const L = mesh(geo("mhL", () => new THREE.SphereGeometry(0.07, 8, 8)), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.2 }));
  const R = mesh(geo("mhR", () => new THREE.SphereGeometry(0.07, 8, 8)), mat(C.cranberry, { emissive: C.cranberry, emissiveIntensity: 0.18 }));
  L.position.set(-0.035, 0.14, 0);
  R.position.set(0.035, 0.14, 0);
  L.userData.nightLight = true;
  L.userData.nightMax = 0.55;
  R.userData.nightLight = true;
  R.userData.nightMax = 0.5;
  g.add(L, R);
  add(g, mesh(geo("mhTip", () => new THREE.ConeGeometry(0.09, 0.12, 7)), mat(C.berry)), 0, 0.06, 0);
  // gold kintsugi seam
  add(g, mesh(geo("mhSeam", () => new THREE.BoxGeometry(0.012, 0.16, 0.04)), mat(C.goldLite, { metalness: 0.7, emissive: C.goldLite, emissiveIntensity: 0.35 })), 0, 0.12, 0.02);
  add(g, mesh(geo("mhBase", () => new THREE.CylinderGeometry(0.04, 0.05, 0.03, 8)), mat(C.cocoaLite)), 0, 0.015, 0);
  return g;
}

/** 和好二人 — 槲寄生下重新牵手的一对小人 */
export function makeMakeupCouple() {
  const g = new THREE.Group();
  g.name = "makeupCouple";

  function person(x, bodyColor, scarfColor, lean) {
    const p = new THREE.Group();
    add(p, mesh(geo("mcBody", () => new THREE.SphereGeometry(0.055, 8, 8)), mat(bodyColor)), 0, 0.1, 0, 0.95, 1.15, 0.85);
    add(p, mesh(geo("mcHead", () => new THREE.SphereGeometry(0.04, 8, 8)), mat(C.cream)), 0, 0.2, 0.01);
    add(p, mesh(geo("mcScarf", () => new THREE.TorusGeometry(0.035, 0.01, 5, 10)), mat(scarfColor)), 0, 0.16, 0.01).rotation.x = Math.PI / 2.3;
    p.position.x = x;
    p.rotation.z = lean;
    g.add(p);
    return p;
  }

  person(-0.07, C.pine, C.cranberry, 0.18);
  person(0.07, C.berry, C.gold, -0.18);
  // joined hands
  add(g, mesh(geo("mcHands", () => new THREE.SphereGeometry(0.02, 6, 6)), mat(C.cream)), 0, 0.1, 0.04, 1.4, 0.6, 0.7);
  // mistletoe above
  add(g, mesh(geo("mcMist", () => new THREE.SphereGeometry(0.035, 7, 7)), mat(C.pineLite)), 0, 0.3, 0, 1.2, 0.55, 1.2);
  add(g, mesh(geo("mcBerry", () => new THREE.SphereGeometry(0.012, 5, 5)), mat(C.snow)), 0.015, 0.28, 0.02);
  add(g, mesh(geo("mcBerry2", () => new THREE.SphereGeometry(0.012, 5, 5)), mat(C.snow)), -0.012, 0.275, 0.015);
  return g;
}

/** 道歉巧克力 — 心形礼盒 */
export function makeChocolateApology() {
  const g = new THREE.Group();
  g.name = "chocolateApology";
  add(g, mesh(geo("chBox", () => new THREE.BoxGeometry(0.14, 0.05, 0.12)), mat(C.cocoa)), 0, 0.04, 0);
  add(g, mesh(geo("chLid", () => new THREE.BoxGeometry(0.145, 0.02, 0.125)), mat(C.cranberry)), 0, 0.075, 0);
  add(g, mesh(geo("chRib", () => new THREE.BoxGeometry(0.03, 0.08, 0.13)), mat(C.gold, { metalness: 0.5 })), 0, 0.05, 0);
  const heart = mesh(
    geo("chHeart", () => new THREE.SphereGeometry(0.03, 7, 7)),
    mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.3 })
  );
  heart.scale.set(1.2, 0.85, 0.9);
  heart.userData.nightLight = true;
  heart.userData.nightMax = 0.6;
  add(g, heart, 0, 0.11, 0);
  return g;
}

/** 停战白旗 — 小旗上的心，吵架后先喊停 */
export function makeTruceFlag() {
  const g = new THREE.Group();
  g.name = "truceFlag";
  add(g, mesh(geo("tfPole", () => new THREE.CylinderGeometry(0.008, 0.01, 0.28, 5)), mat(C.cocoaLite)), 0, 0.14, 0);
  add(g, mesh(geo("tfCloth", () => new THREE.BoxGeometry(0.12, 0.08, 0.01)), mat(C.snow)), 0.07, 0.24, 0);
  add(g, mesh(geo("tfHeart", () => new THREE.SphereGeometry(0.022, 7, 7)), mat(C.berry)), 0.07, 0.24, 0.01, 1.1, 0.8, 0.7);
  return g;
}

export const PROP_CATALOG = [
  { id: "scarfPenguin", label: "围巾企鹅", kind: "animal", biome: "arctic", build: makeScarfPenguin },
  { id: "berryFox", label: "浆果狐狸", kind: "animal", biome: "boreal", build: makeBerryFox },
  { id: "hollyOwl", label: "冬青猫头鹰", kind: "animal", biome: "tundra", build: makeHollyOwl },
  { id: "candySeal", label: "拐杖糖海豹", kind: "animal", biome: "arctic", build: makeCandySeal },
  { id: "redNoseDeer", label: "红鼻子驯鹿", kind: "animal", biome: "boreal", build: makeRedNoseDeer },
  { id: "earmuffBunny", label: "耳罩兔子", kind: "animal", biome: "temperate", build: makeEarmuffBunny },
  { id: "polarBear", label: "围巾北极熊", kind: "animal", biome: "arctic", build: makePolarBear },
  { id: "baubleFir", label: "挂球冷杉", kind: "plant", biome: "boreal", build: makeBaubleFir },
  { id: "poinsettiaPot", label: "一品红", kind: "plant", biome: "tropical", build: makePoinsettiaPot },
  { id: "hollyTuft", label: "冬青丛", kind: "plant", biome: "tundra", build: makeHollyTuft },
  { id: "mistletoeDrop", label: "槲寄生", kind: "plant", biome: "temperate", build: makeMistletoeDrop },
  { id: "snowyMushroom", label: "雪顶蘑菇", kind: "plant", biome: "arctic", build: makeSnowyMushroom },
  { id: "gingerWreath", label: "姜饼花环", kind: "plant", biome: "temperate", build: makeGingerWreath },
  { id: "festivePalm", label: "节日棕榈", kind: "plant", biome: "tropical", build: makeFestivePalm },
  { id: "islandGift", label: "海岛礼物", kind: "plant", biome: "beach", build: makeIslandGift },
  { id: "lanternPost", label: "节日灯柱", kind: "prop", biome: "temperate", build: makeLanternPost },
  { id: "candyCane", label: "拐杖糖", kind: "prop", biome: "tundra", build: makeCandyCane },
  { id: "giftStack", label: "礼物堆", kind: "prop", biome: "boreal", build: makeGiftStack },
  { id: "starSpire", label: "金星立柱", kind: "prop", biome: "temperate", build: makeStarSpire },
  // apology / makeup after a fight
  { id: "sorryLetter", label: "道歉信", kind: "apology", biome: "temperate", build: makeSorryLetter },
  { id: "apologyBouquet", label: "道歉花束", kind: "apology", biome: "temperate", build: makeApologyBouquet },
  { id: "mendedHeart", label: "缝补的心", kind: "apology", biome: "boreal", build: makeMendedHeart },
  { id: "makeupCouple", label: "和好二人", kind: "apology", biome: "temperate", build: makeMakeupCouple },
  { id: "chocolateApology", label: "道歉巧克力", kind: "apology", biome: "tundra", build: makeChocolateApology },
  { id: "truceFlag", label: "停战小旗", kind: "apology", biome: "arctic", build: makeTruceFlag },
  // ocean-only
  { id: "festiveIceberg", label: "圣诞冰山", kind: "ocean", biome: "ocean", build: makeFestiveIceberg },
  { id: "candyBuoy", label: "糖果浮标", kind: "ocean", biome: "ocean", build: makeCandyBuoy },
  { id: "giftRaft", label: "礼物木筏", kind: "ocean", biome: "ocean", build: makeGiftRaft },
  { id: "hollyJelly", label: "冬青水母", kind: "ocean", biome: "ocean", build: makeHollyJelly },
  { id: "candyWhale", label: "拐杖糖鲸鱼", kind: "ocean", biome: "ocean", build: makeCandyWhale },
  { id: "pearlShell", label: "珍珠贝壳", kind: "ocean", biome: "ocean", build: makePearlShell },
];

const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

function orientOutward(obj, normal) {
  _y.copy(normal).normalize();
  _x.set(1, 0, 0);
  if (Math.abs(_y.dot(_x)) > 0.9) _x.set(0, 0, 1);
  _z.crossVectors(_x, _y).normalize();
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  _q.setFromRotationMatrix(_m);
  obj.quaternion.copy(_q);
}

const catalogById = Object.fromEntries(PROP_CATALOG.map((p) => [p.id, p]));

/** Compact 2–4 mesh tokens for dense packing at high frequency. */
function buildCompactTemplates() {
  const sphere = geo("cSph", () => new THREE.SphereGeometry(0.1, 8, 8));
  const cone = geo("cCone", () => new THREE.ConeGeometry(0.1, 0.18, 7));
  const box = geo("cBox", () => new THREE.BoxGeometry(0.12, 0.1, 0.12));
  const cap = geo("cCap", () => new THREE.SphereGeometry(0.09, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2));

  function token(parts) {
    const g = new THREE.Group();
    // parts: [geom, color, x, y, z, sx, sy, sz, metal?, glow?]
    parts.forEach(([geom, color, x, y, z, sx, sy, sz, metal = 0.1, glow = 0]) => {
      const m = mesh(
        geom,
        mat(color, {
          roughness: 0.5,
          metalness: metal,
          emissive: glow > 0 ? color : 0x000000,
          emissiveIntensity: glow,
        })
      );
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      if (glow > 0) {
        m.userData.nightLight = true;
        m.userData.nightMax = glow;
      }
      g.add(m);
    });
    return g;
  }

  return {
    scarfPenguin: token([
      [sphere, C.charcoal, 0, 0.12, 0, 1, 1.2, 0.9],
      [sphere, C.cream, 0, 0.12, 0.06, 0.7, 0.9, 0.45],
      [cone, C.cranberry, 0.02, 0.28, 0, 0.55, 0.55, 0.55],
    ]),
    berryFox: token([
      [sphere, C.carrot, 0, 0.12, 0, 1.05, 0.95, 0.9],
      [cone, C.carrot, -0.06, 0.24, 0, 0.35, 0.4, 0.35],
      [cone, C.carrot, 0.06, 0.24, 0, 0.35, 0.4, 0.35],
      [sphere, C.berry, 0.05, 0.26, 0.04, 0.25, 0.25, 0.25],
    ]),
    hollyOwl: token([
      [sphere, C.cocoaLite, 0, 0.13, 0, 1, 1.15, 0.85],
      [sphere, C.cream, -0.04, 0.2, 0.07, 0.35, 0.35, 0.2],
      [sphere, C.cream, 0.04, 0.2, 0.07, 0.35, 0.35, 0.2],
      [sphere, C.berry, 0, 0.28, 0, 0.22, 0.22, 0.22, 0.1, 0.35],
    ]),
    candySeal: token([
      [sphere, C.cream, 0, 0.1, 0, 1.3, 0.8, 0.95],
      [sphere, C.cranberry, 0.08, 0.16, 0.06, 0.22, 0.22, 0.22, 0.15, 0.25],
      [sphere, C.snow, 0.1, 0.2, 0.06, 0.18, 0.18, 0.18],
    ]),
    redNoseDeer: token([
      [sphere, C.cocoaLite, 0, 0.12, 0, 1.05, 0.9, 0.85],
      [sphere, C.berry, 0, 0.16, 0.1, 0.28, 0.28, 0.28, 0.2, 0.7],
      [cone, C.cocoa, -0.05, 0.26, 0, 0.2, 0.55, 0.2],
      [cone, C.cocoa, 0.05, 0.26, 0, 0.2, 0.55, 0.2],
    ]),
    earmuffBunny: token([
      [sphere, C.snow, 0, 0.12, 0, 1, 1.05, 0.9],
      [sphere, C.cranberry, -0.1, 0.2, 0, 0.35, 0.35, 0.35, 0.1, 0.2],
      [sphere, C.cranberry, 0.1, 0.2, 0, 0.35, 0.35, 0.35, 0.1, 0.2],
      [cone, C.carrot, 0.08, 0.08, 0.08, 0.25, 0.45, 0.25],
    ]),
    baubleFir: token([
      [cone, C.pine, 0, 0.12, 0, 1, 0.9, 1],
      [cone, C.pineLite, 0, 0.22, 0, 0.7, 0.7, 0.7],
      [sphere, C.gold, 0, 0.32, 0, 0.28, 0.28, 0.28, 0.5, 0.55],
      [sphere, C.cranberry, 0.06, 0.14, 0.04, 0.2, 0.2, 0.2, 0.3, 0.4],
    ]),
    poinsettiaPot: token([
      [box, C.cream, 0, 0.05, 0, 1, 0.7, 1],
      [cone, C.cranberry, 0, 0.16, 0, 0.9, 0.55, 0.9],
      [sphere, C.gold, 0, 0.2, 0, 0.25, 0.25, 0.25, 0.45, 0.45],
    ]),
    hollyTuft: token([
      [sphere, C.pine, 0, 0.08, 0, 1.2, 0.55, 1.2],
      [sphere, C.berry, -0.04, 0.12, 0.03, 0.25, 0.25, 0.25, 0.1, 0.35],
      [sphere, C.berry, 0.04, 0.13, 0.02, 0.22, 0.22, 0.22, 0.1, 0.35],
      [sphere, C.gold, 0, 0.14, 0.05, 0.18, 0.18, 0.18, 0.4, 0.4],
    ]),
    mistletoeDrop: token([
      [sphere, C.pineLite, 0, 0.12, 0, 1.1, 0.7, 1.1],
      [sphere, C.snow, -0.04, 0.1, 0.04, 0.22, 0.22, 0.22],
      [sphere, C.snow, 0.04, 0.12, 0.03, 0.2, 0.2, 0.2],
      [sphere, C.cranberry, 0, 0.2, 0, 0.2, 0.2, 0.2, 0.1, 0.3],
    ]),
    snowyMushroom: token([
      [sphere, C.cream, 0, 0.08, 0, 0.55, 0.8, 0.55],
      [cap, C.cranberry, 0, 0.12, 0, 1.2, 0.8, 1.2],
      [sphere, C.snow, 0, 0.18, 0, 0.55, 0.35, 0.55],
      [sphere, C.snow, 0.05, 0.14, 0.04, 0.18, 0.18, 0.18],
    ]),
    gingerWreath: token([
      [sphere, C.ginger, 0, 0.1, 0, 1.15, 0.35, 1.15],
      [sphere, C.icing, 0, 0.12, 0, 0.85, 0.25, 0.85],
      [sphere, C.cranberry, 0.07, 0.12, 0, 0.22, 0.22, 0.22, 0.1, 0.3],
      [sphere, C.gold, 0, 0.18, 0, 0.22, 0.22, 0.22, 0.4, 0.45],
    ]),
    festivePalm: token([
      [sphere, C.cocoaLite, 0, 0.1, 0, 0.35, 1.2, 0.35],
      [cone, C.pineLite, 0, 0.24, 0, 1, 0.45, 1],
      [sphere, C.gold, 0, 0.3, 0, 0.22, 0.22, 0.22, 0.45, 0.55],
      [sphere, C.cranberry, 0.07, 0.22, 0, 0.18, 0.18, 0.18, 0.2, 0.45],
    ]),
    islandGift: token([
      [box, C.cranberry, 0, 0.08, 0, 1, 0.85, 1],
      [box, C.gold, 0, 0.08, 0, 0.25, 0.9, 1.05, 0.4, 0.25],
      [sphere, C.gold, 0, 0.16, 0, 0.28, 0.2, 0.28, 0.45, 0.5],
    ]),
    festiveIceberg: token([
      [cone, 0xb8dce8, 0, 0.14, 0, 1.1, 1.1, 1.1],
      [cone, 0xd8f0f5, 0, 0.24, 0, 0.55, 0.7, 0.55],
      [sphere, C.gold, 0.04, 0.28, -0.02, 0.22, 0.22, 0.22, 0.5, 0.4],
      [cone, C.pine, 0.05, 0.2, -0.03, 0.4, 0.55, 0.4],
    ]),
    candyBuoy: token([
      [sphere, C.cranberry, 0, 0.12, 0, 1.1, 1.1, 1.1],
      [sphere, C.snow, 0, 0.12, 0, 1.15, 0.35, 1.15],
      [sphere, C.gold, 0, 0.24, 0, 0.35, 0.35, 0.35, 0.55, 0.35],
    ]),
    giftRaft: token([
      [box, C.cocoa, 0, 0.04, 0, 1.3, 0.35, 1.1],
      [box, C.cranberry, 0, 0.1, 0, 0.7, 0.55, 0.7],
      [sphere, C.gold, 0, 0.16, 0, 0.28, 0.18, 0.28, 0.45, 0.4],
    ]),
    hollyJelly: token([
      [cap, C.aqua, 0, 0.14, 0, 1.15, 0.9, 1.15, 0.15, 0.35],
      [sphere, C.pearl, 0, 0.12, 0, 0.55, 0.45, 0.55, 0.2, 0.25],
      [sphere, C.berry, 0, 0.2, 0, 0.25, 0.25, 0.25, 0.1, 0.4],
      [sphere, C.cranberry, 0.05, 0.04, 0, 0.12, 0.55, 0.12, 0.1, 0.2],
    ]),
    candyWhale: token([
      [sphere, C.deepSea, 0, 0.1, 0, 1.4, 0.85, 1],
      [sphere, C.foam, 0, 0.07, 0.04, 1.1, 0.55, 0.5],
      [sphere, C.cranberry, -0.02, 0.14, -0.08, 0.35, 0.9, 0.55],
      [sphere, C.gold, 0.08, 0.22, 0, 0.25, 0.25, 0.25, 0.5, 0.45],
    ]),
    pearlShell: token([
      [cap, C.cream, 0, 0.08, 0, 1.2, 0.7, 1.2],
      [sphere, C.goldLite, 0, 0.1, 0.02, 0.4, 0.4, 0.4, 0.4, 0.45],
      [sphere, C.berry, 0.05, 0.12, 0.03, 0.2, 0.2, 0.2, 0.1, 0.35],
      [sphere, C.pineLite, 0.04, 0.12, 0.02, 0.35, 0.2, 0.25],
    ]),
    polarBear: token([
      [sphere, C.snow, 0, 0.12, 0, 1.15, 1, 0.95],
      [sphere, C.cream, 0, 0.22, 0.05, 0.7, 0.7, 0.65],
      [sphere, C.cranberry, 0, 0.16, 0.08, 0.85, 0.25, 0.55, 0.1, 0.15],
      [sphere, C.charcoal, 0, 0.21, 0.12, 0.18, 0.18, 0.18],
    ]),
    lanternPost: token([
      [sphere, C.cocoa, 0, 0.14, 0, 0.25, 1.4, 0.25],
      [sphere, C.goldLite, 0.05, 0.28, 0, 0.4, 0.4, 0.4, 0.35, 0.55],
      [sphere, C.cranberry, 0, 0.2, 0.03, 0.22, 0.22, 0.22, 0.1, 0.25],
    ]),
    candyCane: token([
      [sphere, C.cranberry, 0, 0.08, 0, 0.35, 0.35, 0.35],
      [sphere, C.snow, 0, 0.16, 0, 0.32, 0.32, 0.32],
      [sphere, C.cranberry, 0, 0.24, 0, 0.3, 0.3, 0.3],
      [sphere, C.snow, 0.05, 0.3, 0, 0.28, 0.28, 0.28],
    ]),
    giftStack: token([
      [box, C.cranberry, 0, 0.08, 0, 1.1, 0.7, 1],
      [box, C.pineLite, 0.02, 0.16, 0, 0.85, 0.55, 0.85],
      [sphere, C.gold, 0.02, 0.22, 0, 0.3, 0.22, 0.3, 0.45, 0.4],
    ]),
    starSpire: token([
      [sphere, C.cocoaLite, 0, 0.12, 0, 0.2, 1.2, 0.2],
      [sphere, C.goldLite, 0, 0.28, 0, 0.45, 0.55, 0.25, 0.55, 0.55],
    ]),
    sorryLetter: token([
      [box, C.cream, 0, 0.06, 0, 1.2, 0.25, 0.9],
      [box, C.icing, 0, 0.1, 0, 0.9, 0.12, 1.1],
      [sphere, C.berry, 0, 0.12, 0.02, 0.35, 0.22, 0.35, 0.1, 0.4],
    ]),
    apologyBouquet: token([
      [cone, C.cream, 0, 0.1, 0, 0.7, 1.1, 0.7],
      [sphere, C.berry, 0, 0.2, 0, 0.45, 0.45, 0.45, 0.1, 0.2],
      [sphere, C.cranberry, 0.05, 0.18, 0, 0.35, 0.35, 0.35],
      [sphere, C.pineLite, -0.05, 0.16, 0.02, 0.4, 0.25, 0.35],
    ]),
    mendedHeart: token([
      [sphere, C.berry, -0.04, 0.14, 0, 0.7, 0.7, 0.65, 0.1, 0.35],
      [sphere, C.cranberry, 0.04, 0.14, 0, 0.7, 0.7, 0.65, 0.1, 0.3],
      [cone, C.berry, 0, 0.06, 0, 0.85, 0.7, 0.7],
      [sphere, C.goldLite, 0, 0.12, 0.04, 0.18, 0.85, 0.2, 0.55, 0.5],
    ]),
    makeupCouple: token([
      [sphere, C.pine, -0.06, 0.12, 0, 0.7, 1, 0.6],
      [sphere, C.berry, 0.06, 0.12, 0, 0.7, 1, 0.6],
      [sphere, C.cream, -0.06, 0.2, 0.02, 0.4, 0.4, 0.4],
      [sphere, C.cream, 0.06, 0.2, 0.02, 0.4, 0.4, 0.4],
      [sphere, C.pineLite, 0, 0.28, 0, 0.55, 0.3, 0.55],
    ]),
    chocolateApology: token([
      [box, C.cocoa, 0, 0.06, 0, 1.1, 0.45, 0.95],
      [box, C.cranberry, 0, 0.1, 0, 1.15, 0.2, 1],
      [sphere, C.berry, 0, 0.14, 0, 0.4, 0.3, 0.35, 0.1, 0.4],
    ]),
    truceFlag: token([
      [sphere, C.cocoaLite, 0, 0.14, 0, 0.15, 1.3, 0.15],
      [box, C.snow, 0.07, 0.24, 0, 0.85, 0.55, 0.12],
      [sphere, C.berry, 0.07, 0.24, 0.02, 0.28, 0.22, 0.2, 0.1, 0.25],
    ]),
  };
}

function shareClone(template) {
  const prop = template.clone(true);
  const srcMeshes = [];
  template.traverse((c) => {
    if (c.isMesh) srcMeshes.push(c);
  });
  let mi = 0;
  prop.traverse((c) => {
    if (c.isMesh) {
      c.material = srcMeshes[mi].material;
      c.geometry = srcMeshes[mi].geometry;
      mi++;
    }
  });
  return prop;
}

function findNearestSlot(faceSlots, dir, preferLand = true) {
  let best = null;
  let bestDot = -2;
  for (const slot of faceSlots) {
    if (preferLand && slot.biome === "ocean") continue;
    const d = slot.normal.dot(dir);
    if (d > bestDot) {
      bestDot = d;
      best = slot;
    }
  }
  return best || faceSlots[0];
}

/**
 * Clustered placement + multi-cell landmarks at settlement cores.
 */
export function decorateFaces(
  faceSlots,
  { seed = 7, scale = 1, frequency = 10, keepOutZones = [], density = 1 } = {}
) {
  const root = new THREE.Group();
  root.name = "christmasDecor";

  const useCompact = frequency >= 12;
  const templates = useCompact
    ? buildCompactTemplates()
    : Object.fromEntries(PROP_CATALOG.map((p) => [p.id, p.build()]));
  const landmarkTemplates = Object.fromEntries(
    LANDMARK_CATALOG.map((l) => [l.id, l.build()])
  );
  // Fresh builds per placement (night-light mats must be unique)
  const settlementBuilders = Object.fromEntries(
    SETTLEMENT_CATALOG.map((l) => [l.id, l.build])
  );

  const fallbackIds = Object.keys(templates);
  const avgFaceR =
    faceSlots.reduce((s, f) => s + f.radius, 0) / Math.max(1, faceSlots.length);

  // Settlement seeds; cities/villages + landmarks sit on them
  const centerCount = Math.round((26 + frequency * 1.15) * density);
  const centers = makeClusterCenters(centerCount, seed * 0.37 + 2.2);

  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const inKeepOut = (normal) =>
    keepOutZones.some((z) => normal.dot(z.normal) > (z.cosKeepOut ?? 0.9));

  const landmarkFootprints = []; // { normal, cosKeepOut }
  const settlements = [];
  const nightActors = []; // settlements + landmarks + props with designed lights

  // --- Cities / towns / villages first ---
  const settlementCount = Math.max(12, Math.round(centerCount * 0.62));
  for (let i = 0; i < settlementCount && i < centers.length; i++) {
    const centerDir = centers[i];
    const slot = findNearestSlot(faceSlots, centerDir, true);
    if (!slot || slot.biome === "ocean" || slot.land === false) continue;
    if (inKeepOut(slot.normal)) continue;

    const tooClose = landmarkFootprints.some((fp) => slot.normal.dot(fp.normal) > 0.9);
    if (tooClose) continue;

    const candidates = SETTLEMENT_CATALOG.filter((l) =>
      l.biomes.includes(slot.biome)
    );
    const pool = candidates.length ? candidates : SETTLEMENT_CATALOG;
    const villages = pool.filter((p) => p.kind === "village");
    const towns = pool.filter((p) => p.kind === "town");
    // Villages more often, towns less — no cities
    const roll = rnd();
    let spec;
    if (roll < 0.62 && villages.length) spec = villages[0];
    else if (towns.length) spec = towns[0];
    else spec = pool[Math.floor(rnd() * pool.length)];

    const build = settlementBuilders[spec.id];
    if (!build) continue;

    const cells = spec.cells;
    const footprint = avgFaceR * 2 * cells * 0.55;
    const settlementScale = (footprint / 0.85) * scale * (0.85 + rnd() * 0.2);

    const cell = new THREE.Group();
    const prop = build(); // unique instance + unique night mats
    const nightLights = bindNightLights(prop);
    prop.scale.setScalar(settlementScale);
    prop.rotation.y = rnd() * Math.PI * 2;
    prop.position.y = avgFaceR * cells * 0.05;
    cell.add(prop);

    const pointLights = attachAreaGlow(cell, spec.kind, settlementScale);

    orientOutward(cell, slot.normal);
    cell.position.copy(slot.center).addScaledVector(slot.normal, 0.012);
    cell.userData.propId = spec.id;
    cell.userData.settlement = true;
    cell.userData.landmark = true;
    cell.userData.cells = cells;
    cell.userData.biome = slot.biome;
    root.add(cell);

    const actor = {
      cell,
      normal: slot.normal.clone(),
      nightLights,
      pointLights,
      kind: spec.kind,
    };
    settlements.push(actor);
    nightActors.push(actor);

    const keepAngle = Math.min(0.97, 0.8 + cells * 0.02);
    landmarkFootprints.push({ normal: slot.normal.clone(), cosKeepOut: keepAngle });
  }

  // --- Festive landmarks on remaining cores ---
  const landmarkCount = Math.max(8, Math.round(centerCount * 0.42));

  for (let i = 0; i < landmarkCount && i < centers.length; i++) {
    // Use later / interleaved centers to avoid overlapping settlements
    const centerDir = centers[(i * 3 + settlementCount) % centers.length];
    const slot = findNearestSlot(faceSlots, centerDir, true);
    if (!slot || slot.biome === "ocean") continue;
    if (inKeepOut(slot.normal)) continue;

    const candidates = LANDMARK_CATALOG.filter((l) =>
      l.biomes.includes(slot.biome)
    );
    const pool = candidates.length ? candidates : LANDMARK_CATALOG;
    const spec = pool[Math.floor(rnd() * pool.length)];
    const template = landmarkTemplates[spec.id];
    if (!template) continue;

    const tooClose = landmarkFootprints.some((fp) => slot.normal.dot(fp.normal) > 0.9);
    if (tooClose) continue;

    const cells = spec.cells;
    const footprint = avgFaceR * 2 * cells * 0.55;
    const landmarkScale = (footprint / 0.85) * scale * (0.9 + rnd() * 0.15);

    const cell = new THREE.Group();
    const prop = shareClone(template);
    const nightLights = bindNightLights(prop);
    prop.scale.setScalar(landmarkScale);
    prop.rotation.y = rnd() * Math.PI * 2;
    prop.position.y = avgFaceR * cells * 0.08;
    cell.add(prop);

    orientOutward(cell, slot.normal);
    cell.position.copy(slot.center).addScaledVector(slot.normal, 0.01);
    cell.userData.propId = spec.id;
    cell.userData.landmark = true;
    cell.userData.cells = cells;
    cell.userData.biome = slot.biome;
    root.add(cell);

    if (nightLights.length) {
      nightActors.push({
        cell,
        normal: slot.normal.clone(),
        nightLights,
        pointLights: [],
        kind: "landmark",
      });
    }

    const keepAngle = Math.min(0.97, 0.78 + cells * 0.02);
    landmarkFootprints.push({ normal: slot.normal.clone(), cosKeepOut: keepAngle });
  }

  // --- Small clustered props (land + ocean-only) ---
  faceSlots.forEach((slot, i) => {
    const biome = slot.biome || "temperate";
    const isOcean = biome === "ocean";
    if (!isOcean && slot.land === false) return;

    const eco = BIOME_ECOLOGY[biome];
    if (!eco?.props?.length) return;

    // Clear space under landmarks + mega tree (land only)
    if (inKeepOut(slot.normal)) return;
    if (
      !isOcean &&
      landmarkFootprints.some((fp) => slot.normal.dot(fp.normal) > fp.cosKeepOut)
    ) {
      return;
    }

    const chance = Math.min(1.25, clusterSpawnChance(slot.normal, biome, centers, seed + 1.7) * density);
    if (rnd() > chance) return;

    const pool = eco.props.filter((id) => templates[id]);
    if (!pool.length) return;
    // Keep apology props sparse for now — refine later with references
    const propId = pool[Math.floor(rnd() * pool.length)];
    const template = templates[propId];
    if (!template) return;

    const cell = new THREE.Group();
    const prop = shareClone(template);
    const nightLights = bindNightLights(prop);

    const unitWidth = useCompact ? 0.2 : 0.36;
    const cover = isOcean ? 0.42 + chance * 0.25 : 0.55 + chance * 0.28;
    const faceScale =
      ((slot.radius * 2 * cover) / unitWidth) * scale * (0.85 + rnd() * 0.3);
    prop.scale.setScalar(faceScale);
    prop.rotation.y = rnd() * Math.PI * 2;
    prop.position.y =
      slot.radius * (isOcean ? (useCompact ? 0.12 : 0.22) : useCompact ? 0.18 : 0.3);
    if (isOcean) {
      prop.rotation.z = (rnd() - 0.5) * 0.25;
      prop.rotation.x = (rnd() - 0.5) * 0.15;
    }
    cell.add(prop);

    orientOutward(cell, slot.normal);
    cell.position.copy(slot.center).addScaledVector(slot.normal, isOcean ? 0.012 : 0.004);
    cell.userData.propId = propId;
    cell.userData.biome = biome;
    cell.userData.faceIndex = i;
    cell.userData.ocean = isOcean;
    root.add(cell);

    if (nightLights.length) {
      nightActors.push({
        cell,
        normal: slot.normal.clone(),
        nightLights,
        pointLights: [],
        kind: "prop",
      });
    }
  });

  root.userData.landmarkCount = landmarkFootprints.length;
  root.userData.settlements = settlements;
  root.userData.nightActors = nightActors;
  return root;
}
