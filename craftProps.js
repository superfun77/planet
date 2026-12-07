import * as THREE from "three";

/**
 * Hex-footprint industrial buildings — snap flush to Goldberg cells.
 * Local +Y up, hex vertex along +X (matches slot.tangent to a cell corner).
 */

const C = {
  iron: 0x6e7884,
  ironDark: 0x3a414a,
  ironLite: 0x9aa3ad,
  copper: 0xb87333,
  copperLite: 0xd4a06a,
  plate: 0x5a6570,
  slag: 0x2c2420,
  glow: 0xff6a2a,
  glowHot: 0xffc46b,
  cyan: 0x4ec8e0,
  cyanDeep: 0x1f6f82,
  panel: 0x2a3340,
  accent: 0xe8b84a,
  glass: 0x8ec8d8,
  belt: 0x3d4652,
  // Furnace reds
  redDeep: 0x4a1210,
  redBody: 0x8b2a22,
  redMid: 0xb83a2e,
  redLite: 0xd45a48,
  redRim: 0xe87860,
  ember: 0xff5520,
  lava: 0xffb040,
  // Assembler blues
  blueDeep: 0x0c1e32,
  blueBody: 0x1a3f5c,
  blueMid: 0x2a5f82,
  blueLite: 0x4a90b8,
  blueIce: 0x7ec8e8,
  blueGlow: 0x3ec8ff,
  bluePanel: 0x132838,
};

const matCache = new Map();
const geoCache = new Map();

function mat(
  color,
  { roughness = 0.55, metalness = 0.35, emissive = 0x000000, emissiveIntensity = 0 } = {}
) {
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

/** Per-instance emissive mat so day/night can dim without affecting other buildings. */
function matGlow(color, { roughness = 0.35, metalness = 0.08, emissive = color, nightMax = 0.35 } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity: 0, // lit only on night side
  });
  m.userData.nightMax = nightMax;
  return m;
}

function collectNightGlow(g, glowMats, lights) {
  const mats = [];
  const seen = new Set();
  for (const m of glowMats) {
    if (!m || seen.has(m)) continue;
    seen.add(m);
    mats.push({ mat: m, nightMax: m.userData.nightMax ?? 0.35 });
  }
  g.userData.nightGlow = {
    mats,
    lights: (lights || []).map((light) => ({
      light,
      maxIntensity: light.intensity,
    })),
  };
  // Start dark until first night update
  for (const { light } of g.userData.nightGlow.lights) {
    light.intensity = 0;
    light.visible = false;
  }
}

const _glowN = new THREE.Vector3();

function nightFactor(dayDot) {
  if (dayDot >= 0.18) return 0;
  let night = Math.min(1, (0.18 - dayDot) / 0.32);
  return night * night * (3 - 2 * night);
}

/** Dim building emissives / point lights on the sunlit hemisphere. */
export function updateBuildingNightGlow(placedRoot, sunWorldDir, planetQuat) {
  if (!placedRoot || !sunWorldDir) return;
  const kids = placedRoot.children;
  if (!kids?.length) return;
  const frame = (placedRoot.userData._glowFrame = (placedRoot.userData._glowFrame || 0) + 1);
  if (frame % 2 !== 0) return;

  for (let i = 0; i < kids.length; i++) {
    const b = kids[i];
    const glow = b.userData?.nightGlow;
    if (!glow) continue;
    _glowN.copy(b.position);
    if (_glowN.lengthSq() < 1e-10) continue;
    _glowN.normalize().applyQuaternion(planetQuat);
    const night = nightFactor(_glowN.dot(sunWorldDir));
    const lit = night > 0.02;
    if (glow.mats) {
      for (const { mat: m, nightMax } of glow.mats) {
        m.emissiveIntensity = night * nightMax;
      }
    }
    if (glow.lights) {
      for (const { light, maxIntensity } of glow.lights) {
        if (!lit) {
          light.intensity = 0;
          light.visible = false;
        } else {
          light.visible = true;
          light.intensity = night * maxIntensity;
        }
      }
    }
  }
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

/** Unit hex prism: radius 0.5 (vertex), height 1, Y-up. Vertex on +X. */
function hexPrism() {
  return geo("hexPrism", () => new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, false));
}

function hexRing() {
  return geo("hexRing", () => new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true));
}

const box = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
const cyl = (seg = 8) =>
  geo(`cyl-${seg}`, () => new THREE.CylinderGeometry(0.5, 0.5, 1, seg));
const cone = (seg = 6) =>
  geo(`cone-${seg}`, () => new THREE.ConeGeometry(0.5, 1, seg));
const sph = (w = 8, h = 6) =>
  geo(`sph-${w}-${h}`, () => new THREE.SphereGeometry(0.5, w, h));

/** 电弧熔炉 — 红调六角炉体，一眼能认 */
export function makeFurnace() {
  const g = new THREE.Group();
  g.name = "furnace";
  g.userData.buildingId = "furnace";
  g.userData.label = "电弧熔炉";

  const redPlate = mat(C.redBody, { metalness: 0.45, roughness: 0.42 });
  const redDark = mat(C.redDeep, { metalness: 0.55, roughness: 0.4 });
  const redLite = mat(C.redLite, { metalness: 0.5, roughness: 0.38 });
  const redRim = mat(C.redRim, { metalness: 0.55, roughness: 0.35 });
  const emberMat = matGlow(C.ember, { emissive: C.ember, nightMax: 0.28, roughness: 0.35 });
  const lavaMat = matGlow(C.lava, { emissive: C.lava, nightMax: 0.36, roughness: 0.3 });

  // Base pad + heat-stained skirt
  add(g, mesh(hexPrism(), redDark), 0, 0.03, 0, 1, 0.06, 1);
  add(g, mesh(hexPrism(), redPlate), 0, 0.08, 0, 0.96, 0.04, 0.96);

  // Layered main shell
  add(g, mesh(hexPrism(), redPlate), 0, 0.28, 0, 0.9, 0.36, 0.9);
  add(g, mesh(hexPrism(), mat(C.redMid, { metalness: 0.48, roughness: 0.4 })), 0, 0.48, 0, 0.86, 0.12, 0.86);
  add(g, mesh(hexPrism(), redRim), 0, 0.56, 0, 0.94, 0.06, 0.94);

  // Bolted vertical ribs on flats
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const x = Math.cos(a) * 0.4;
    const z = Math.sin(a) * 0.4;
    add(g, mesh(box(), redDark), x, 0.3, z, 0.06, 0.32, 0.04);
    add(g, mesh(sph(5, 4), redLite), x * 1.02, 0.2, z * 1.02, 0.04, 0.04, 0.04);
    add(g, mesh(sph(5, 4), redLite), x * 1.02, 0.4, z * 1.02, 0.04, 0.04, 0.04);
  }

  // Crucible well + lava (animated)
  add(g, mesh(hexPrism(), mat(C.slag, { metalness: 0.2, roughness: 0.85 })), 0, 0.58, 0, 0.58, 0.1, 0.58);
  const emberPool = add(g, mesh(hexPrism(), emberMat), 0, 0.54, 0, 0.52, 0.06, 0.52);
  const lavaPool = add(g, mesh(hexPrism(), lavaMat), 0, 0.58, 0, 0.4, 0.06, 0.4);
  const lavaBlob = add(g, mesh(sph(6, 5), lavaMat), 0, 0.68, 0, 0.28, 0.2, 0.28);

  // Dual chimneys
  add(g, mesh(hexPrism(), redDark), 0.2, 0.78, -0.08, 0.22, 0.28, 0.22);
  add(g, mesh(hexPrism(), redPlate), 0.2, 0.96, -0.08, 0.26, 0.06, 0.26);
  add(g, mesh(hexPrism(), redDark), -0.18, 0.72, -0.16, 0.16, 0.2, 0.16);
  add(g, mesh(hexPrism(), redLite), -0.18, 0.86, -0.16, 0.2, 0.05, 0.2);
  // Smoke caps
  add(g, mesh(cone(6), redRim), 0.2, 1.04, -0.08, 0.2, 0.1, 0.2);
  add(g, mesh(cone(6), redRim), -0.18, 0.94, -0.16, 0.14, 0.08, 0.14);

  // Rising smoke puffs (work anim) — unique mats so opacity can fade per puff
  const smokes = [];
  for (let i = 0; i < 4; i++) {
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0x6a3a30,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const s = add(g, mesh(sph(5, 4), smokeMat), 0.2, 1.1, -0.08, 0.14, 0.14, 0.14);
    s.userData.phase = i * 0.7;
    s.userData.baseX = i < 2 ? 0.2 : -0.18;
    s.userData.baseZ = i < 2 ? -0.08 : -0.16;
    smokes.push(s);
  }

  // Arc electrodes + tips
  const rodMat = mat(C.copperLite, { metalness: 0.9, roughness: 0.25 });
  const tips = [];
  for (const sx of [-1, 1]) {
    add(g, mesh(cyl(6), rodMat), sx * 0.14, 0.78, 0.26, 0.07, 0.3, 0.07);
    add(g, mesh(cyl(6), redDark), sx * 0.14, 0.64, 0.26, 0.1, 0.07, 0.1);
    tips.push(add(g, mesh(sph(6, 5), lavaMat), sx * 0.14, 0.96, 0.26, 0.16, 0.16, 0.16));
  }
  // Arc bridge glow between tips
  const arcBridge = add(g, mesh(box(), emberMat), 0, 0.96, 0.26, 0.32, 0.06, 0.06);

  // Furnace mouth (front)
  add(g, mesh(box(), redDark), 0, 0.28, 0.4, 0.4, 0.3, 0.06);
  const mouthGlow = add(g, mesh(box(), emberMat), 0, 0.28, 0.44, 0.32, 0.22, 0.05);
  const mouthCore = add(g, mesh(box(), lavaMat), 0, 0.28, 0.47, 0.2, 0.12, 0.04);
  // Hatch hinges
  add(g, mesh(cyl(6), redLite), -0.14, 0.4, 0.4, 0.04, 0.05, 0.04);
  add(g, mesh(cyl(6), redLite), 0.14, 0.4, 0.4, 0.04, 0.05, 0.04);

  // Side slag spout
  add(g, mesh(box(), redDark), 0.38, 0.22, 0.12, 0.12, 0.1, 0.1);
  add(g, mesh(cone(5), emberMat), 0.48, 0.2, 0.12, 0.08, 0.1, 0.08).rotation.z = -Math.PI / 2;

  // Heat pipes wrapping body
  for (let i = 0; i < 3; i++) {
    const y = 0.22 + i * 0.1;
    add(g, mesh(hexRing(), mat(C.redMid, { metalness: 0.6, roughness: 0.35 })), 0, y, 0, 0.92, 0.03, 0.92);
  }

  // Vertex heat rivets
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * 0.44;
    const z = Math.sin(a) * 0.44;
    add(g, mesh(sph(5, 4), redRim), x, 0.1, z, 0.055, 0.055, 0.055);
    add(g, mesh(sph(5, 4), emberMat), x, 0.52, z, 0.035, 0.035, 0.035);
  }

  // Gauge block
  add(g, mesh(box(), redDark), -0.28, 0.42, 0.32, 0.12, 0.14, 0.06);
  add(g, mesh(cyl(8), lavaMat), -0.28, 0.44, 0.36, 0.08, 0.02, 0.08);

  const glowCore = new THREE.PointLight(0xff6a28, 0.08, 0.85, 2.4);
  glowCore.position.set(0, 0.52, 0.12);
  glowCore.name = "furnaceGlowCore";
  g.add(glowCore);
  const glowSoft = new THREE.PointLight(0xff4020, 0.03, 1.5, 2.2);
  glowSoft.position.set(0, 0.55, 0);
  glowSoft.name = "furnaceGlowSoft";
  g.add(glowSoft);

  g.userData.localLights = [glowCore, glowSoft];
  collectNightGlow(g, [emberMat, lavaMat], [glowCore, glowSoft]);
  g.userData.workAnim = {
    kind: "furnace",
    lavaBlob,
    lavaPool,
    emberPool,
    arcBridge,
    tips,
    smokes,
    mouthGlow,
    mouthCore,
    phase: Math.random() * 10,
  };
  g.userData.footprint = 1;
  g.userData.hexAlign = true;
  return g;
}

/** 制造台 — 蓝调六角组装台，细节更密 */
export function makeCraftingTable() {
  const g = new THREE.Group();
  g.name = "craftingTable";
  g.userData.buildingId = "craftingTable";
  g.userData.label = "制造台";

  const blueDark = mat(C.blueDeep, { metalness: 0.5, roughness: 0.4 });
  const blueBody = mat(C.blueBody, { metalness: 0.42, roughness: 0.42 });
  const blueMid = mat(C.blueMid, { metalness: 0.45, roughness: 0.38 });
  const blueLite = mat(C.blueLite, { metalness: 0.5, roughness: 0.35 });
  const iceMat = matGlow(C.blueIce, { emissive: C.blueGlow, nightMax: 0.08, metalness: 0.2, roughness: 0.25 });
  const glowMat = matGlow(C.blueGlow, { emissive: C.blueGlow, nightMax: 0.28, metalness: 0.1, roughness: 0.3 });
  const panelMat = mat(C.bluePanel, { metalness: 0.35, roughness: 0.45 });

  // Base + skirt
  add(g, mesh(hexPrism(), blueDark), 0, 0.035, 0, 1, 0.07, 1);
  add(g, mesh(hexPrism(), blueMid), 0, 0.08, 0, 0.95, 0.03, 0.95);

  // Hex stilts
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const x = Math.cos(a) * 0.38;
    const z = Math.sin(a) * 0.38;
    add(g, mesh(hexPrism(), blueDark), x, 0.16, z, 0.11, 0.18, 0.11);
    add(g, mesh(hexPrism(), blueLite), x, 0.26, z, 0.13, 0.03, 0.13);
  }

  // Main deck layers
  add(g, mesh(hexPrism(), blueBody), 0, 0.3, 0, 0.92, 0.08, 0.92);
  add(g, mesh(hexPrism(), blueMid), 0, 0.36, 0, 0.88, 0.04, 0.88);
  // Holo work surface
  const holoDeck = add(g, mesh(hexPrism(), glowMat), 0, 0.39, 0, 0.58, 0.025, 0.58);
  const holoCore = add(g, mesh(hexPrism(), iceMat), 0, 0.41, 0, 0.38, 0.02, 0.38);
  // Grid lines on deck
  for (let i = -2; i <= 2; i++) {
    add(g, mesh(box(), blueLite), i * 0.1, 0.405, 0, 0.012, 0.008, 0.5);
    add(g, mesh(box(), blueLite), 0, 0.405, i * 0.1, 0.5, 0.008, 0.012);
  }

  // Upper ring frame (spins while working)
  add(g, mesh(hexRing(), blueLite), 0, 0.5, 0, 0.9, 0.08, 0.9);
  const holoRing = add(g, mesh(hexRing(), glowMat), 0, 0.54, 0, 0.82, 0.02, 0.82);

  // Pillars at 3 vertices
  const pillarCaps = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const x = Math.cos(a) * 0.36;
    const z = Math.sin(a) * 0.36;
    add(g, mesh(cyl(6), blueDark), x, 0.55, z, 0.07, 0.28, 0.07);
    add(g, mesh(cyl(6), blueLite), x, 0.7, z, 0.09, 0.04, 0.09);
    pillarCaps.push(add(g, mesh(sph(6, 5), glowMat), x, 0.74, z, 0.07, 0.07, 0.07));
  }

  // Movable print carriage (gantry + head)
  const carriage = new THREE.Group();
  carriage.name = "printCarriage";
  carriage.position.set(0, 0, 0);
  g.add(carriage);
  add(carriage, mesh(box(), blueMid), 0, 0.72, 0, 0.72, 0.05, 0.08);
  add(carriage, mesh(box(), blueLite), 0, 0.72, 0, 0.08, 0.05, 0.55);
  const head = new THREE.Group();
  head.name = "printHead";
  head.position.set(0.08, 0, 0);
  carriage.add(head);
  add(head, mesh(box(), blueDark), 0, 0.62, 0, 0.14, 0.12, 0.14);
  const arm = add(head, mesh(cyl(6), blueLite), 0, 0.52, 0.08, 0.05, 0.16, 0.05);
  arm.rotation.z = Math.PI / 2;
  const nozzle = add(head, mesh(cone(5), glowMat), 0, 0.46, 0.14, 0.08, 0.1, 0.08);
  const bit = add(head, mesh(sph(6, 5), iceMat), 0, 0.42, 0.14, 0.06, 0.06, 0.06);

  // Front holo console
  add(g, mesh(box(), panelMat), -0.22, 0.52, 0.34, 0.22, 0.18, 0.05);
  add(g, mesh(box(), glowMat), -0.22, 0.53, 0.37, 0.16, 0.1, 0.02);
  add(g, mesh(box(), iceMat), -0.22, 0.6, 0.37, 0.1, 0.03, 0.015);
  // LED row (chase anim)
  const leds = [];
  for (let i = 0; i < 4; i++) {
    leds.push(add(g, mesh(box(), glowMat), -0.3 + i * 0.05, 0.46, 0.37, 0.03, 0.02, 0.015));
  }

  // Rear server brick
  add(g, mesh(box(), panelMat), 0, 0.52, -0.36, 0.55, 0.26, 0.1);
  const serverBars = [];
  for (let i = 0; i < 5; i++) {
    serverBars.push(
      add(g, mesh(box(), i % 2 ? glowMat : iceMat), -0.18 + i * 0.09, 0.56, -0.42, 0.06, 0.12, 0.02)
    );
  }
  const fan = add(g, mesh(cyl(8), blueLite), 0.22, 0.62, -0.36, 0.05, 0.08, 0.05);

  // Side I/O ports
  for (const sx of [-1, 1]) {
    add(g, mesh(box(), blueDark), sx * 0.44, 0.34, 0, 0.08, 0.1, 0.16);
    add(g, mesh(cyl(6), iceMat), sx * 0.49, 0.34, 0, 0.07, 0.07, 0.07);
    add(g, mesh(box(), glowMat), sx * 0.5, 0.34, 0, 0.02, 0.04, 0.04);
  }

  // Cable trays
  add(g, mesh(box(), blueMid), 0.3, 0.44, -0.2, 0.04, 0.04, 0.28);
  add(g, mesh(box(), blueMid), -0.3, 0.44, -0.15, 0.04, 0.04, 0.22);

  // Vertex markers
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * 0.45;
    const z = Math.sin(a) * 0.45;
    add(g, mesh(sph(5, 4), blueLite), x, 0.34, z, 0.045, 0.045, 0.045);
    add(g, mesh(sph(5, 4), glowMat), x, 0.5, z, 0.03, 0.03, 0.03);
  }

  const soft = new THREE.PointLight(0x3ec8ff, 0.04, 1.2, 2.2);
  soft.position.set(0, 0.55, 0.1);
  soft.name = "tableGlowSoft";
  g.add(soft);
  g.userData.localLights = [soft];
  collectNightGlow(g, [iceMat, glowMat], [soft]);
  g.userData.workAnim = {
    kind: "table",
    carriage,
    head,
    nozzle,
    bit,
    holoRing,
    holoDeck,
    holoCore,
    pillarCaps,
    leds,
    serverBars,
    fan,
    phase: Math.random() * 10,
  };

  g.userData.footprint = 1;
  g.userData.hexAlign = true;
  return g;
}

/** Exaggerated “running” motion for furnaces & crafting tables. */
export function updateBuildingWorkAnim(placedRoot, t) {
  if (!placedRoot) return;
  for (const b of placedRoot.children) {
    const a = b.userData?.workAnim;
    if (!a) continue;
    const p = t + (a.phase || 0);

    if (a.kind === "furnace") {
      const boil = 0.5 + Math.sin(p * 5.5) * 0.5;
      const flicker = 0.25 + Math.abs(Math.sin(p * 16)) * 0.75;
      if (a.lavaBlob) {
        const s = 0.9 + boil * 0.9;
        a.lavaBlob.scale.set(s * 0.28, s * 0.22 + Math.sin(p * 8) * 0.1, s * 0.28);
        a.lavaBlob.position.y = 0.68 + Math.sin(p * 6) * 0.1;
        a.lavaBlob.position.x = Math.sin(p * 3.5) * 0.05;
      }
      if (a.lavaPool) {
        const s = 0.85 + Math.sin(p * 4.5) * 0.4;
        a.lavaPool.scale.set(0.4 * s, 0.06 + boil * 0.04, 0.4 * s);
      }
      if (a.emberPool) {
        const s = 0.85 + Math.sin(p * 3.8) * 0.3;
        a.emberPool.scale.set(0.52 * s, 0.06, 0.52 * s);
      }
      if (a.arcBridge) {
        a.arcBridge.scale.set(0.2 + flicker * 0.35, 0.04 + flicker * 0.08, 0.04 + flicker * 0.06);
        a.arcBridge.position.y = 0.96 + Math.sin(p * 20) * 0.04;
        a.arcBridge.visible = flicker > 0.28;
      }
      if (a.tips) {
        for (let i = 0; i < a.tips.length; i++) {
          const tip = a.tips[i];
          const pulse = 0.85 + Math.sin(p * 12 + i * 2) * 0.65;
          tip.scale.setScalar(0.16 * pulse);
          tip.position.y = 0.96 + Math.sin(p * 10 + i) * 0.03;
        }
      }
      if (a.mouthGlow) {
        const s = 0.75 + boil * 0.7;
        a.mouthGlow.scale.set(0.32 * s, 0.22 * s, 0.05);
      }
      if (a.mouthCore) {
        a.mouthCore.scale.set(0.14 + flicker * 0.16, 0.08 + flicker * 0.1, 0.04);
      }
      if (a.smokes) {
        for (const s of a.smokes) {
          const u = ((p * 0.5 + s.userData.phase) % 2.2) / 2.2;
          s.position.set(
            s.userData.baseX + Math.sin(p * 2.2 + s.userData.phase) * 0.08,
            1.08 + u * 0.85,
            s.userData.baseZ
          );
          const sc = 0.12 + u * 0.28;
          s.scale.setScalar(sc);
          if (s.material) s.material.opacity = 0.5 * (1 - u);
          s.visible = u < 0.95;
        }
      }
      // Extra punch on night emissives while “working”
      const glow = b.userData.nightGlow;
      if (glow?.mats) {
        const punch = 0.75 + boil * 0.55;
        for (const { mat: m, nightMax } of glow.mats) {
          if (m.emissiveIntensity > 0.01) m.emissiveIntensity = Math.min(nightMax * 1.35, m.emissiveIntensity * punch);
        }
      }
      continue;
    }

    if (a.kind === "table") {
      // Carriage sweeps back and forth; head slides on gantry
      const sweep = Math.sin(p * 2.2);
      const slide = Math.sin(p * 3.4);
      if (a.carriage) a.carriage.position.z = sweep * 0.16;
      if (a.head) {
        a.head.position.x = 0.08 + slide * 0.22;
        a.head.position.y = Math.sin(p * 8) * 0.02;
      }
      if (a.nozzle) a.nozzle.rotation.y = p * 9;
      if (a.bit) {
        const s = 0.85 + Math.abs(Math.sin(p * 10)) * 0.45;
        a.bit.scale.setScalar(0.06 * s);
      }
      if (a.holoRing) a.holoRing.rotation.y = p * 1.8;
      if (a.holoDeck) {
        const s = 0.95 + Math.sin(p * 5) * 0.12;
        a.holoDeck.scale.set(0.58 * s, 0.025, 0.58 * s);
      }
      if (a.holoCore) {
        const s = 0.9 + Math.sin(p * 6.5) * 0.2;
        a.holoCore.scale.set(0.38 * s, 0.02, 0.38 * s);
        a.holoCore.rotation.y = -p * 2.5;
      }
      if (a.pillarCaps) {
        for (let i = 0; i < a.pillarCaps.length; i++) {
          const c = a.pillarCaps[i];
          const s = 0.85 + Math.abs(Math.sin(p * 4 + i * 2.1)) * 0.5;
          c.scale.setScalar(0.07 * s);
        }
      }
      if (a.leds) {
        const active = Math.floor(p * 6) % a.leds.length;
        for (let i = 0; i < a.leds.length; i++) {
          a.leds[i].scale.set(0.03, i === active ? 0.045 : 0.02, 0.015);
        }
      }
      if (a.serverBars) {
        for (let i = 0; i < a.serverBars.length; i++) {
          const h = 0.08 + Math.abs(Math.sin(p * 5 + i)) * 0.1;
          a.serverBars[i].scale.y = h;
          a.serverBars[i].position.y = 0.5 + h * 0.5;
        }
      }
      if (a.fan) a.fan.rotation.z = p * 14;
      const glow = b.userData.nightGlow;
      if (glow?.mats) {
        const punch = 0.8 + Math.abs(Math.sin(p * 4)) * 0.45;
        for (const { mat: m, nightMax } of glow.mats) {
          if (m.emissiveIntensity > 0.01) m.emissiveIntensity = Math.min(nightMax * 1.3, m.emissiveIntensity * punch);
        }
      }
    }
  }
}

/* ── Building ↔ belt cable-car loader + cargo along conveyors ───────────── */

const _ioA = new THREE.Vector3();
const _ioB = new THREE.Vector3();
const _ioC = new THREE.Vector3();
const _ioE = new THREE.Vector3();
const _ioInvQ = new THREE.Quaternion();
const _ioM = new THREE.Matrix4();
const _ioQ = new THREE.Quaternion();
const IO_VERT_EPS = 0.012;
const IO_CYCLE = 3.6;
const IO_DROP_DUR = 0.38; // seconds to lower cube onto the belt
const IO_HELD_SCALE = 0.032 * 1.75 * 2;

function ioSameVert(a, b, eps = IO_VERT_EPS) {
  return a.distanceToSquared(b) <= eps * eps;
}

function makeCargoMesh(hot) {
  const col = hot ? C.lava : C.blueIce;
  const glow = hot ? C.ember : C.blueGlow;
  // Own material (not cached) so each cube stays lit on the belt
  const body = mesh(
    box(),
    new THREE.MeshStandardMaterial({
      color: col,
      emissive: glow,
      emissiveIntensity: 0.55,
      metalness: 0.3,
      roughness: 0.4,
    })
  );
  body.name = "beltCargo";
  return body;
}

/** Cable line + hanging basket between building and adjacent belt. */
function ensureLoaderRig(building) {
  const prev = building.userData.loaderRig;
  if (prev?.version === 4) return prev;
  if (prev?.rig) prev.rig.parent?.remove(prev.rig);

  const hot = building.userData.buildingId === "furnace";
  const frame = mat(hot ? C.redRim : C.blueLite, { metalness: 0.55, roughness: 0.4 });
  const boxMat = mat(hot ? C.redBody : C.blueBody, { metalness: 0.4, roughness: 0.45 });
  const wire = mat(C.ironLite, { metalness: 0.75, roughness: 0.35 });

  const rig = new THREE.Group();
  rig.name = "loaderRig";
  building.add(rig);

  // Tiny end posts (building side + belt side)
  const postNear = add(rig, mesh(cyl(5), frame), 0, 0.55, 0.32, 0.014, 0.2, 0.014);
  const postFar = add(rig, mesh(cyl(5), frame), 0, 0.22, 0.9, 0.014, 0.18, 0.014);

  // Fixed cable span (reposed each link); unit cyl along +Y
  const cable = mesh(cyl(4), wire);
  cable.name = "loaderCable";
  cable.scale.set(0.01, 0.5, 0.01);
  rig.add(cable);

  // Claw gondola hanging under the cable
  const car = new THREE.Group();
  car.name = "loaderClaw";
  rig.add(car);
  // trolley on the cable
  add(car, mesh(box(), frame), 0, 0.055, 0, 0.05, 0.018, 0.04);
  add(car, mesh(cyl(5), wire), 0, 0.02, 0, 0.01, 0.05, 0.01);
  // claw body
  add(car, mesh(box(), boxMat), 0, -0.02, 0, 0.045, 0.03, 0.045);
  const clawL = add(car, mesh(box(), frame), -0.028, -0.055, 0, 0.012, 0.05, 0.035);
  const clawR = add(car, mesh(box(), frame), 0.028, -0.055, 0, 0.012, 0.05, 0.035);
  const held = makeCargoMesh(hot);
  held.scale.setScalar(IO_HELD_SCALE);
  held.position.set(0, -0.065, 0);
  held.visible = false;
  car.add(held);

  const state = {
    version: 5,
    rig,
    postNear,
    postFar,
    car,
    clawL,
    clawR,
    held,
    cable,
    hot,
    phase: Math.random() * IO_CYCLE,
    linked: null, // { belt, rec, homeZ, dropZ, homeY, dropY }
    busyDrop: false,
    waitingDrop: false,
    dropT: null, // 0..1 while lowering onto belt
  };
  building.userData.loaderRig = state;
  return state;
}

function clearLoaderLink(building) {
  const s = building.userData.loaderRig;
  if (!s) return;
  s.linked = null;
  s.waitingDrop = false;
  s.busyDrop = false;
  s.dropT = null;
  if (s.held) {
    s.held.visible = false;
    s.held.position.set(0, -0.065, 0);
    s.held.scale.setScalar(IO_HELD_SCALE);
  }
  s.rig.visible = false;
}

/** Move the claw's held cube onto a free belt slot (same mesh). */
function handoffHeldToBelt(s, building, placedRoot, belt, rec, preferZ, size) {
  const held = s.held;
  if (!held) return false;

  if (!placedRoot.userData.beltCargo) placedRoot.userData.beltCargo = [];
  const list = placedRoot.userData.beltCargo;
  let slot = findFreeDropSlot(placedRoot, rec, preferZ);
  if (slot < 0) return false;
  const z = slotToZ(rec, slot);

  held.updateWorldMatrix(true, false);
  held.parent?.remove(held);
  held.scale.setScalar(size);
  held.visible = true;
  placedRoot.add(held);
  placeCargoOnBelt(held, belt, rec, z, size, true);

  list.push({
    mesh: held,
    belt,
    rec,
    slot,
    z,
    targetSlot: slot,
    moving: false,
    forward: true,
    hot: s.hot,
    size,
  });

  const next = makeCargoMesh(s.hot);
  next.scale.setScalar(IO_HELD_SCALE);
  next.position.set(0, -0.065, 0);
  next.visible = false;
  s.car.add(next);
  s.held = next;
  return true;
}

/** Pose a Y-aligned cylinder so it spans from a→b in parent local space. */
function poseCableSegment(cable, ax, ay, az, bx, by, bz, thickness = 0.004) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 0.01;
  cable.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
  cable.scale.set(thickness, len, thickness);
  // Default cyl is +Y; aim +Y toward (dx,dy,dz)
  _ioE.set(dx, dy, dz).normalize();
  cable.quaternion.setFromUnitVectors(_ioC.set(0, 1, 0), _ioE);
}

function findAdjacentBelt(building, belts) {
  if (!belts.length) return null;
  const corners = building.userData.slotCorners || [];
  const R = building.userData.slotRadius || 0.06;
  const minD = R * 0.4;
  const maxD = R * 1.35;
  const minD2 = minD * minD;
  const maxD2 = maxD * maxD;

  let best = null;
  let bestD = Infinity;
  for (const belt of belts) {
    const rec = belt.userData?.beltRecord;
    if (!rec) continue;

    let hit = false;
    for (let i = 0; i < corners.length; i++) {
      const ca = corners[i];
      const cb = corners[(i + 1) % corners.length];
      if (
        (ioSameVert(rec.a, ca) && ioSameVert(rec.b, cb)) ||
        (ioSameVert(rec.a, cb) && ioSameVert(rec.b, ca))
      ) {
        hit = true;
        break;
      }
    }

    _ioA.copy(rec.a).add(rec.b).multiplyScalar(0.5);
    const d = building.position.distanceToSquared(_ioA);
    // Fallback: belt midpoint sits on this cell's perimeter
    if (!hit && d >= minD2 && d <= maxD2) hit = true;
    if (!hit) continue;

    if (d < bestD) {
      bestD = d;
      best = { belt, rec };
    }
  }
  return best;
}

function buildLoaderLink(building, hit) {
  const { belt, rec } = hit;
  const s = ensureLoaderRig(building);
  s.rig.visible = true;

  // Belt mid (+ deck) → building-local
  _ioA.copy(rec.a).add(rec.b).multiplyScalar(0.5);
  _ioA.addScaledVector(rec.normal, (rec.lift || 0) + (rec.widthScale || 0.02) * 0.08);
  _ioInvQ.copy(building.quaternion).invert();
  _ioB.copy(_ioA).sub(building.position).applyQuaternion(_ioInvQ);
  const sc = building.scale.x || 1;
  _ioB.multiplyScalar(1 / sc);

  _ioC.set(_ioB.x, 0, _ioB.z);
  if (_ioC.lengthSq() < 1e-8) _ioC.set(0, 0, 1);
  else _ioC.normalize();

  const yaw = Math.atan2(_ioC.x, _ioC.z);
  s.rig.rotation.y = yaw;

  // Rig +Z points at belt; cable endpoints in rig-local
  const dropZ = Math.max(0.55, Math.hypot(_ioB.x, _ioB.z));
  const dropY = Math.max(0.2, _ioB.y + 0.1);
  const homeZ = 0.34;
  const homeY = 0.62;

  if (s.postNear) s.postNear.position.set(0, homeY - 0.08, homeZ);
  if (s.postFar) s.postFar.position.set(0, dropY - 0.06, dropZ);

  // Fixed cable between posts
  poseCableSegment(s.cable, 0, homeY, homeZ, 0, dropY, dropZ, 0.01);

  s.linked = {
    belt,
    rec,
    homeZ,
    dropZ,
    homeY,
    dropY,
    dropLocalZ: preferDropZFor(building, rec),
  };
  s.busyDrop = false;
  s.waitingDrop = false;
  s.dropT = null;
  return s;
}

/** Cargo size relative to belt width (tracks prior 1.75× then +2× vs belt +1.5×). */
function cargoSizeForBelt(rec) {
  const beltW = (rec.widthScale || 0.02) * 0.22;
  return beltW * ((0.4 * 1.75) / 1.5) * (2 / 1.5);
}

/** +Y = surface normal, +Z = travel direction along the belt. */
function orientCargo(meshObj, normal, travelDir) {
  _ioB.copy(normal).normalize();
  _ioE.copy(travelDir);
  _ioE.addScaledVector(_ioB, -_ioE.dot(_ioB));
  if (_ioE.lengthSq() < 1e-10) {
    meshObj.quaternion.setFromUnitVectors(_ioC.set(0, 1, 0), _ioB);
    return;
  }
  _ioE.normalize();
  _ioA.crossVectors(_ioB, _ioE).normalize();
  _ioE.crossVectors(_ioA, _ioB).normalize();
  _ioM.makeBasis(_ioA, _ioB, _ioE);
  meshObj.quaternion.setFromRotationMatrix(_ioM);
}

function sameBeltRec(a, b) {
  return a === b || (a && b && ioSameVert(a.a, b.a) && ioSameVert(a.b, b.b));
}

function cargoFullLen(rec) {
  return Math.max(1e-6, rec.fullLength || rec.a.distanceTo(rec.b));
}

/** Fixed pitch between cube centers — keeps a neat grid on every belt. */
function beltPitch(rec) {
  return cargoSizeForBelt(rec) * 1.45;
}

function beltSlotCount(rec) {
  return Math.max(1, Math.floor(cargoFullLen(rec) / beltPitch(rec)));
}

/** Map slot index → local Z along a→b (slot 0 near a, last near b). */
function slotToZ(rec, slot) {
  const n = beltSlotCount(rec);
  const u = (slot + 0.5) / n;
  return -0.42 + 0.84 * u;
}

function zToSlot(rec, z) {
  const n = beltSlotCount(rec);
  const u = THREE.MathUtils.clamp((z + 0.42) / 0.84, 0, 0.999);
  return Math.min(n - 1, Math.max(0, Math.floor(u * n)));
}

function isSlotFree(list, rec, slot, ignore = null) {
  if (slot < 0 || slot >= beltSlotCount(rec)) return false;
  for (const o of list) {
    if (o === ignore || !o.mesh?.parent) continue;
    if (o.mode === "corner") {
      if (o.corner?.next && sameBeltRec(o.corner.next.rec, rec) && o.corner.enterSlot === slot) {
        return false;
      }
      continue;
    }
    if (!sameBeltRec(o.rec, rec)) continue;
    if (o.slot === slot) return false;
    if (o.moving && o.targetSlot === slot) return false;
  }
  return true;
}

/** Preferred drop slot near the building, or -1 if the belt is full. */
function findFreeDropSlot(placedRoot, rec, preferZ) {
  const list = placedRoot.userData.beltCargo || [];
  const n = beltSlotCount(rec);
  const prefer = zToSlot(rec, preferZ);
  for (let d = 0; d < n; d++) {
    for (const s of d === 0 ? [prefer] : [prefer + d, prefer - d]) {
      if (s < 0 || s >= n) continue;
      if (isSlotFree(list, rec, s)) return s;
    }
  }
  return -1;
}

function preferDropZFor(building, rec) {
  _ioB.copy(rec.b).sub(rec.a);
  const lenSq = Math.max(1e-8, _ioB.lengthSq());
  const tProj = THREE.MathUtils.clamp(
    _ioA.copy(building.position).sub(rec.a).dot(_ioB) / lenSq,
    0.12,
    0.38
  );
  return tProj - 0.5;
}

/** Claw / handoff: true if any slot near the drop is free. */
function isBeltSlotFree(placedRoot, rec, localZ, size, ignore = null) {
  const list = placedRoot.userData.beltCargo || [];
  const slot = zToSlot(rec, localZ);
  return isSlotFree(list, rec, slot, ignore);
}

function spawnBeltCargo(placedRoot, belt, rec, fromLocalZ, hot, size) {
  if (!placedRoot.userData.beltCargo) placedRoot.userData.beltCargo = [];
  const list = placedRoot.userData.beltCargo;
  const sz = size ?? cargoSizeForBelt(rec);
  let slot = zToSlot(rec, fromLocalZ);
  if (!isSlotFree(list, rec, slot)) {
    slot = findFreeDropSlot(placedRoot, rec, fromLocalZ);
    if (slot < 0) return null;
  }
  const z = slotToZ(rec, slot);
  const meshObj = makeCargoMesh(hot);
  meshObj.scale.setScalar(sz);
  placedRoot.add(meshObj);
  placeCargoOnBelt(meshObj, belt, rec, z, sz, true);
  list.push({
    mesh: meshObj,
    belt,
    rec,
    slot,
    z,
    targetSlot: slot,
    moving: false,
    forward: true,
    hot,
    size: sz,
  });
  return list[list.length - 1];
}

function placeCargoOnBelt(meshObj, belt, rec, localZ, size, forward = true) {
  const t = THREE.MathUtils.clamp(localZ + 0.5, 0, 1);
  _ioC.copy(rec.a).lerp(rec.b, t);
  _ioC.addScaledVector(rec.normal, (rec.lift || 0) + (rec.widthScale || 0.02) * 0.08 + size * 0.52);
  meshObj.position.copy(_ioC);
  if (forward) _ioE.copy(rec.dir);
  else _ioE.copy(rec.dir).negate();
  orientCargo(meshObj, rec.normal, _ioE);
}

function findNextBelt(belts, fromRec, forward) {
  const end = forward ? fromRec.b : fromRec.a;
  for (const belt of belts) {
    const rec = belt.userData?.beltRecord;
    if (!rec || rec === fromRec) continue;
    if (ioSameVert(rec.a, end)) return { belt, rec, forward: true, enterSlot: 0 };
    if (ioSameVert(rec.b, end)) {
      return { belt, rec, forward: false, enterSlot: beltSlotCount(rec) - 1 };
    }
  }
  return null;
}

/** Build a fillet arc matching makeBeltJunction (leg angle α → sweep π−α). */
function beginCargoCorner(c, next) {
  const forward = c.forward !== false;
  const vertex = forward ? c.rec.b : c.rec.a;
  const n = _ioB.copy(c.rec.normal).normalize();
  const lift = c.rec.lift || 0;

  const legIn = forward ? c.rec.dir.clone().negate() : c.rec.dir.clone();
  const legOut = next.forward ? next.rec.dir.clone() : next.rec.dir.clone().negate();
  legIn.addScaledVector(n, -legIn.dot(n));
  legOut.addScaledVector(n, -legOut.dot(n));
  if (legIn.lengthSq() < 1e-10 || legOut.lengthSq() < 1e-10) return false;
  legIn.normalize();
  legOut.normalize();

  let α = Math.acos(THREE.MathUtils.clamp(legIn.dot(legOut), -1, 1));
  if (!(α > 0.3) || !(α < Math.PI - 0.12)) return false;

  α = Math.min(Math.PI - 0.2, Math.max(0.35, α));
  const φ = Math.PI - α;
  const W = (c.rec.widthScale || 0.02) * 0.22;
  const R = Math.max(W * 2.4, W * 1.2);
  const inset = R / Math.tan(α * 0.5);

  const Z = legIn.clone();
  const X = new THREE.Vector3().crossVectors(n, Z).normalize();
  if (new THREE.Vector3().crossVectors(legIn, legOut).dot(n) < 0) X.negate();

  const center = vertex
    .clone()
    .addScaledVector(n, lift)
    .addScaledVector(X, R)
    .addScaledVector(Z, inset);

  const enterSlot = next.enterSlot ?? (next.forward ? 0 : beltSlotCount(next.rec) - 1);
  c.mode = "corner";
  c.moving = false;
  c.corner = {
    n: n.clone(),
    X,
    Z,
    R,
    φ,
    t: 0,
    center,
    next,
    enterSlot,
  };
  return true;
}

function placeCargoOnCorner(meshObj, corner, size) {
  const { n, X, Z, R, t, center } = corner;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  _ioC.copy(center).addScaledVector(X, -R * cos).addScaledVector(Z, -R * sin);
  _ioC.addScaledVector(n, size * 0.52);
  meshObj.position.copy(_ioC);
  _ioE.copy(X).multiplyScalar(sin).addScaledVector(Z, -cos);
  orientCargo(meshObj, n, _ioE);
}

function pitchInZ(rec) {
  return beltPitch(rec) / cargoFullLen(rec);
}

function isEntryClear(list, rec, enterZ, ignore = null) {
  const need = pitchInZ(rec) * 0.92;
  for (const o of list) {
    if (o === ignore || !o.mesh?.parent || o.mode === "corner") continue;
    if (!sameBeltRec(o.rec, rec)) continue;
    if (Math.abs(o.z - enterZ) < need) return false;
  }
  return true;
}

function canStartCorner(c, next, list) {
  const enterZ = slotToZ(next.rec, next.enterSlot ?? 0);
  if (!isEntryClear(list, next.rec, enterZ, c)) return false;
  for (const o of list) {
    if (o === c || o.mode !== "corner" || !o.corner) continue;
    if (o.corner.next?.belt === next.belt || sameBeltRec(o.corner.next?.rec, next.rec)) return false;
  }
  return true;
}

function nearestAhead(c, list) {
  const forward = c.forward !== false;
  let best = null;
  let bestDz = Infinity;
  for (const o of list) {
    if (o === c || !o.mesh?.parent || o.mode === "corner") continue;
    if (!sameBeltRec(o.rec, c.rec)) continue;
    if ((o.forward !== false) !== forward) continue;
    const dz = forward ? o.z - c.z : c.z - o.z;
    if (dz > 1e-6 && dz < bestDz) {
      bestDz = dz;
      best = o;
    }
  }
  return best ? { cargo: best, dz: bestDz } : null;
}

/** Fillet entry Z on current belt (where the arc begins — never past the tip). */
function filletEntryZ(rec, next, forward) {
  const nrm = _ioB.copy(rec.normal).normalize();
  const legIn = forward ? rec.dir.clone().negate() : rec.dir.clone();
  const legOut = next.forward ? next.rec.dir.clone() : next.rec.dir.clone().negate();
  legIn.addScaledVector(nrm, -legIn.dot(nrm)).normalize();
  legOut.addScaledVector(nrm, -legOut.dot(nrm)).normalize();
  let α = Math.acos(THREE.MathUtils.clamp(legIn.dot(legOut), -1, 1));
  if (!(α > 0.3) || !(α < Math.PI - 0.12)) return null;
  α = Math.min(Math.PI - 0.2, Math.max(0.35, α));
  const W = (rec.widthScale || 0.02) * 0.22;
  const R = Math.max(W * 2.4, W * 1.2);
  const inset = R / Math.tan(α * 0.5);
  const fullLen = cargoFullLen(rec);
  const raw = forward ? 0.5 - inset / fullLen : -0.5 + inset / fullLen;
  return THREE.MathUtils.clamp(raw, -0.42, 0.42);
}

/**
 * Continuous belt flow: constant speed, only slow for the cube ahead.
 * Enter corners at the fillet — never run to the tip then jump back.
 */
function updateBeltCargo(placedRoot, belts, dt) {
  const list = placedRoot.userData.beltCargo;
  if (!list?.length) return;

  const beltSpeed = 0.52; // local-Z units / sec
  const tipZ = 0.42;

  const order = list
    .map((c, idx) => ({ c, idx }))
    .filter((x) => x.c.mesh?.parent)
    .sort((A, B) => {
      const a = A.c;
      const b = B.c;
      if (a.mode === "corner" && b.mode !== "corner") return -1;
      if (b.mode === "corner" && a.mode !== "corner") return 1;
      if (a.mode === "corner" && b.mode === "corner") return (b.corner?.t || 0) - (a.corner?.t || 0);
      if (sameBeltRec(a.rec, b.rec)) {
        const fwd = a.forward !== false;
        return fwd ? b.z - a.z : a.z - b.z;
      }
      return A.idx - B.idx;
    });

  for (const { c } of order) {
    if (!c.mesh?.parent) continue;
    c.moving = false;

    if (c.mode === "corner" && c.corner) {
      const next = c.corner.next;
      const enterSlot = c.corner.enterSlot ?? 0;
      const enterZ = slotToZ(next.rec, enterSlot);
      if (c.corner.t >= c.corner.φ - 1e-4) {
        if (!isEntryClear(list, next.rec, enterZ, c)) {
          c.corner.t = c.corner.φ;
          placeCargoOnCorner(c.mesh, c.corner, c.size);
          continue;
        }
        c.mode = "straight";
        c.belt = next.belt;
        c.rec = next.rec;
        c.forward = next.forward;
        c.slot = enterSlot;
        c.z = enterZ;
        c.corner = null;
        placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, c.forward !== false);
        continue;
      }
      const worldSpeed = beltSpeed * cargoFullLen(c.rec);
      c.corner.t = Math.min(c.corner.φ, c.corner.t + (worldSpeed / Math.max(1e-6, c.corner.R)) * dt);
      placeCargoOnCorner(c.mesh, c.corner, c.size);
      continue;
    }

    const forward = c.forward !== false;
    const pz = pitchInZ(c.rec);
    const zBefore = c.z;

    // Peek next belt early so we can enter the fillet without overshooting
    const next = findNextBelt(belts, c.rec, forward);
    let cornerZ = null;
    if (next) cornerZ = filletEntryZ(c.rec, next, forward);

    let step = beltSpeed * dt;
    const ahead = nearestAhead(c, list);
    if (ahead) {
      const room = ahead.dz - pz;
      if (room <= 0) step = 0;
      else step = Math.min(step, room);
    }

    // Don't cruise past the fillet entry (or tip if no corner)
    const limit = cornerZ != null ? cornerZ : tipZ;
    if (forward) c.z = Math.min(limit, c.z + step);
    else c.z = Math.max(limit, c.z - step);

    // Never allow backward motion on a straight belt
    if (forward && c.z < zBefore) c.z = zBefore;
    if (!forward && c.z > zBefore) c.z = zBefore;

    c.slot = zToSlot(c.rec, c.z);

    const atCorner = cornerZ != null && (forward ? c.z >= cornerZ - 1e-4 : c.z <= cornerZ + 1e-4);
    const atTip = forward ? c.z >= tipZ - 1e-4 : c.z <= -tipZ + 1e-4;

    if (atCorner && next) {
      if (canStartCorner(c, next, list) && beginCargoCorner(c, next)) {
        placeCargoOnCorner(c.mesh, c.corner, c.size);
        continue;
      }
      // Hold at fillet until the corner / next entry is free — don't push past it
      c.z = cornerZ;
      placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, forward);
      continue;
    }

    if (atTip) {
      if (!next) {
        c.mesh.parent.remove(c.mesh);
        const idx = list.indexOf(c);
        if (idx >= 0) list.splice(idx, 1);
        continue;
      }
      // Straight join (shallow angle)
      const enterZ = slotToZ(next.rec, next.enterSlot);
      if (isEntryClear(list, next.rec, enterZ, c)) {
        c.belt = next.belt;
        c.rec = next.rec;
        c.forward = next.forward;
        c.slot = next.enterSlot;
        c.z = enterZ;
        placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, c.forward !== false);
        continue;
      }
      c.z = tipZ * (forward ? 1 : -1);
    }

    placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, forward);
  }
}

function parkClawAtDrop(s) {
  const { dropZ, homeY, dropY } = s.linked;
  const dy = dropY ?? 0.2;
  s.car.position.set(0, dy - 0.05, dropZ);
}

function updateOneLoader(building, placedRoot, belts, dt) {
  const hit = findAdjacentBelt(building, belts);
  if (!hit) {
    clearLoaderLink(building);
    return;
  }

  const prev = building.userData.loaderRig?.linked;
  const s =
    prev && prev.belt === hit.belt && building.userData.loaderRig?.version === 5
      ? building.userData.loaderRig
      : buildLoaderLink(building, hit);

  if (s.linked.dropLocalZ == null) {
    s.linked.dropLocalZ = preferDropZFor(building, s.linked.rec);
  }

  const size = cargoSizeForBelt(s.linked.rec);
  const dropZLocal = s.linked.dropLocalZ;
  const bScale = Math.max(1e-6, building.scale.x || 1);
  const beltScaleLocal = size / bScale;
  const { homeZ, dropZ, homeY, dropY } = s.linked;
  const hy = homeY ?? 0.62;
  const dy = dropY ?? 0.2;
  const hasDropSlot = () => findFreeDropSlot(placedRoot, s.linked.rec, dropZLocal) >= 0;

  // —— Lowering onto the belt (continuous handoff) ——
  if (s.dropT != null) {
    s.dropT = Math.min(1, s.dropT + dt / IO_DROP_DUR);
    const k = s.dropT * s.dropT * (3 - 2 * s.dropT);
    parkClawAtDrop(s);
    s.held.visible = true;
    s.held.position.y = THREE.MathUtils.lerp(-0.065, -0.155, k);
    s.held.scale.setScalar(THREE.MathUtils.lerp(IO_HELD_SCALE, beltScaleLocal, k));
    const jaws = THREE.MathUtils.lerp(0.028, 0.01, k);
    if (s.clawL) s.clawL.position.x = -jaws;
    if (s.clawR) s.clawR.position.x = jaws;

    if (s.dropT >= 1) {
      if (!handoffHeldToBelt(s, building, placedRoot, s.linked.belt, s.linked.rec, dropZLocal, size)) {
        // Slot taken during the lower — wait again with cube still in claw
        s.dropT = null;
        s.waitingDrop = true;
        return;
      }
      s.dropT = null;
      s.busyDrop = true;
      s.waitingDrop = false;
      s.phase = 0.58 * IO_CYCLE;
    }
    return;
  }

  // —— Waiting for a free grid slot ——
  if (s.waitingDrop) {
    if (hasDropSlot()) {
      s.waitingDrop = false;
      s.dropT = 0;
      parkClawAtDrop(s);
      s.held.visible = true;
      if (s.clawL) s.clawL.position.x = -0.028;
      if (s.clawR) s.clawR.position.x = 0.028;
      return;
    }
    parkClawAtDrop(s);
    s.held.visible = true;
    s.held.position.y = -0.065;
    s.held.scale.setScalar(IO_HELD_SCALE);
    if (s.clawL) s.clawL.position.x = -0.028;
    if (s.clawR) s.clawR.position.x = 0.028;
    return;
  }

  s.phase = (s.phase + dt) % IO_CYCLE;
  const u = s.phase / IO_CYCLE;

  // Grab → ride → arrive (start drop or wait) → empty return
  let travel = 0;
  let carrying = false;
  let jaws = 0.018;
  let heldY = -0.065;
  let heldScale = IO_HELD_SCALE;

  if (u < 0.1) {
    travel = 0;
    carrying = u > 0.04;
    jaws = carrying ? 0.028 : 0.012;
    // Ease cube into the claw
    if (carrying) {
      const g = (u - 0.04) / 0.06;
      heldY = THREE.MathUtils.lerp(-0.02, -0.065, Math.min(1, g));
    }
    s.busyDrop = false;
  } else if (u < 0.46) {
    const k = (u - 0.1) / 0.36;
    travel = k * k * (3 - 2 * k);
    carrying = true;
    jaws = 0.028;
  } else if (u < 0.58) {
    travel = 1;
    if (!s.busyDrop) {
      if (hasDropSlot()) {
        s.dropT = 0;
        parkClawAtDrop(s);
        s.held.visible = true;
        s.held.position.y = -0.065;
        s.held.scale.setScalar(IO_HELD_SCALE);
        if (s.clawL) s.clawL.position.x = -0.028;
        if (s.clawR) s.clawR.position.x = 0.028;
        return;
      }
      s.waitingDrop = true;
      s.phase = 0.5 * IO_CYCLE;
      parkClawAtDrop(s);
      s.held.visible = true;
      if (s.clawL) s.clawL.position.x = -0.028;
      if (s.clawR) s.clawR.position.x = 0.028;
      return;
    }
    carrying = false;
    jaws = 0.012;
  } else {
    const k = (u - 0.58) / 0.42;
    travel = 1 - k * k * (3 - 2 * k);
    carrying = false;
    jaws = 0.012;
    s.busyDrop = false;
  }

  const z = homeZ + (dropZ - homeZ) * travel;
  const yCable = hy + (dy - hy) * travel;
  s.car.position.set(0, yCable - 0.05, z);
  s.held.visible = carrying;
  if (carrying) {
    s.held.position.y = heldY;
    s.held.scale.setScalar(heldScale);
  } else {
    s.held.position.y = -0.065;
    s.held.scale.setScalar(IO_HELD_SCALE);
  }
  if (s.clawL) s.clawL.position.x = -jaws;
  if (s.clawR) s.clawR.position.x = jaws;
}

/**
 * Sync adjacency, animate cable-cars, and advance cargo on belts.
 * Call once per frame from the main loop.
 */
export function updateBuildingBeltIO(placedRoot, dt) {
  if (!placedRoot) return;
  const kids = placedRoot.children;
  if (!kids?.length) return;

  const belts = [];
  const machines = [];
  for (const c of kids) {
    const id = c.userData?.buildingId;
    if (id === "conveyor" && c.userData.beltRecord) belts.push(c);
    else if (id === "furnace" || id === "craftingTable") machines.push(c);
  }

  // Move cargo first so drop slots can free up before claws decide
  updateBeltCargo(placedRoot, belts, dt);
  for (const m of machines) updateOneLoader(m, placedRoot, belts, dt);
}

const BELT_YELLOW = 0xe0a84a;
const BELT_RUBBER = 0x2a3038;
const BELT_RUBBER_LITE = 0x3d4550;

/** 传送带直段 — 黄框 + 黑胶履带 + 滚轮，一眼能认 */
export function makeConveyorBelt() {
  const g = new THREE.Group();
  g.name = "conveyor";
  g.userData.buildingId = "conveyor";
  g.userData.label = "传送带";
  g.userData.placeMode = "edge";

  const W = 0.22; // wider so it reads as a belt
  const L = 0.96; // almost full edge — corner is a tiny overlap stub
  const frameH = 0.05;
  const beltY = 0.055;

  // Yellow side frames (classic factory belt look)
  add(g, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), -W * 0.48, frameH * 0.55, 0, 0.028, frameH, L);
  add(g, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), W * 0.48, frameH * 0.55, 0, 0.028, frameH, L);
  // Bottom cross beams
  for (let i = -3; i <= 3; i++) {
    add(g, mesh(box(), mat(C.ironDark, { metalness: 0.5, roughness: 0.5 })), 0, 0.012, i * 0.12, W * 0.9, 0.016, 0.03);
  }

  // Black rubber belt deck
  add(g, mesh(box(), mat(BELT_RUBBER, { metalness: 0.05, roughness: 0.75 })), 0, beltY, 0, W * 0.78, 0.018, L * 0.98);

  // Cross tread (static)
  for (let i = -5; i <= 5; i++) {
    add(
      g,
      mesh(box(), mat(BELT_RUBBER_LITE, { metalness: 0.05, roughness: 0.7 })),
      0,
      beltY + 0.01,
      i * 0.075,
      W * 0.72,
      0.004,
      0.018
    );
  }

  // Flow arrows — kept inset so they don't stick past the belt ends
  const arrowMat = mat(BELT_YELLOW, {
    metalness: 0.25,
    roughness: 0.4,
    emissive: BELT_YELLOW,
    emissiveIntensity: 0.35,
  });
  const flowStep = 0.14;
  const flow = new THREE.Group();
  flow.name = "beltFlow";
  const flowSpan = L * 0.55; // well inside deck (±L/2)
  const nArrows = Math.max(2, Math.floor(flowSpan / flowStep) + 1);
  for (let i = 0; i < nArrows; i++) {
    const z = -flowSpan * 0.5 + i * flowStep;
    const left = mesh(box(), arrowMat);
    left.position.set(-W * 0.14, beltY + 0.016, z);
    left.rotation.y = 0.55;
    left.scale.set(0.022, 0.005, 0.045);
    flow.add(left);
    const right = mesh(box(), arrowMat);
    right.position.set(W * 0.14, beltY + 0.016, z);
    right.rotation.y = -0.55;
    right.scale.set(0.022, 0.005, 0.045);
    flow.add(right);
    const stem = mesh(box(), arrowMat);
    stem.position.set(0, beltY + 0.015, z - 0.008);
    stem.scale.set(0.032, 0.004, 0.022);
    flow.add(stem);
  }
  g.add(flow);

  // Visible rollers under the belt
  for (let i = -4; i <= 4; i++) {
    const roller = add(
      g,
      mesh(cyl(8), mat(C.ironLite, { metalness: 0.65, roughness: 0.35 })),
      0,
      0.028,
      i * 0.095,
      W * 0.72,
      0.032,
      W * 0.72
    );
    roller.rotation.z = Math.PI / 2;
  }

  g.userData.footprint = 1;
  g.userData.beltWidth = W;
  g.userData.beltSpan = L;
  g.userData.connectEnds = true;
  g.userData.beltFlow = flow;
  g.userData.beltFlowStep = flowStep;
  g.userData.beltFlowSpeed = 0.18; // local-Z units / sec toward +Z
  return g;
}

/** Scroll direction marks on placed conveyors. */
export function updateBeltFlow(root, dt) {
  if (!root || !(dt > 0)) return;
  root.traverse((obj) => {
    const flow = obj.userData?.beltFlow;
    const step = obj.userData?.beltFlowStep;
    const speed = obj.userData?.beltFlowSpeed;
    if (!flow || !step || !speed) return;
    flow.position.z += speed * dt;
    if (flow.position.z >= step) flow.position.z -= step;
  });
}

/**
 * Add one short belt deck (same cross-section as straight conveyor).
 * Local +Y up, +Z along travel. Parent already posed.
 */
function addBeltDeck(parent, W, L, yScale = 1) {
  const frameH = 0.05 * yScale;
  const beltY = 0.055 * yScale;
  const railT = 0.028 * yScale;
  const th = 0.018 * yScale;
  add(parent, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), -W * 0.48, frameH * 0.55, 0, railT, frameH, L);
  add(parent, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), W * 0.48, frameH * 0.55, 0, railT, frameH, L);
  add(parent, mesh(box(), mat(BELT_RUBBER, { metalness: 0.05, roughness: 0.75 })), 0, beltY, 0, W * 0.78, th, L * 0.98);
  add(
    parent,
    mesh(box(), mat(BELT_YELLOW, { metalness: 0.3, roughness: 0.4, emissive: BELT_YELLOW, emissiveIntensity: 0.25 })),
    0,
    beltY + 0.01 * yScale,
    0,
    W * 0.3,
    0.005 * yScale,
    L * 0.4
  );
}

/**
 * Complete corner unit: stub A → circular fillet → stub B.
 *
 * Local frame (same as straight belt): +Y up, vertex at origin.
 *   - Leg A along +Z
 *   - Leg B at +interiorAngle around +Y (toward +X)
 * Fillet sweep = π − interiorAngle (the actual turn), NOT the vertex angle.
 *
 * @param {number} interiorAngle angle between the two outward legs at the vertex
 * @param {number} radius fillet radius
 * @param {number} width belt width
 */
export function makeBeltJunction(interiorAngle = (Math.PI * 2) / 3, radius = 0.4, width = 0.22) {
  const g = new THREE.Group();
  g.name = "beltJunction";
  g.userData.buildingId = "beltJunction";
  g.userData.placeMode = "junction";

  const α = Math.min(Math.PI - 0.2, Math.max(0.35, interiorAngle));
  const φ = Math.PI - α; // turn / sweep angle
  const W = width;
  const R = Math.max(radius, W * 1.2);
  const inset = R / Math.tan(α * 0.5);
  const stub = Math.max(W * 1.1, R * 0.35);
  const yScale = W / 0.22;

  // --- Leg A: along +Z, from z=inset outward ---
  const armA = new THREE.Group();
  armA.position.set(0, 0, inset + stub * 0.5);
  addBeltDeck(armA, W, stub, yScale);
  g.add(armA);

  // --- Leg B: rotated by α around +Y ---
  const armB = new THREE.Group();
  armB.rotation.y = α;
  armB.position.set(Math.sin(α) * (inset + stub * 0.5), 0, Math.cos(α) * (inset + stub * 0.5));
  addBeltDeck(armB, W, stub, yScale);
  g.add(armB);

  // Fillet center on bisector: C = (R, 0, inset). Sweep φ=π−α from leg A → leg B.
  // offset(t) = (−R cos t, 0, −R sin t); tangent (−d1 → +d2) = (sin t, 0, −cos t)
  const Cx = R;
  const Cz = inset;
  const segs = Math.max(8, Math.ceil(φ / 0.12));
  const segLen = ((R * φ) / segs) * 1.08;

  for (let i = 0; i < segs; i++) {
    const t = ((i + 0.5) / segs) * φ;
    const px = Cx - R * Math.cos(t);
    const pz = Cz - R * Math.sin(t);
    const tx = Math.sin(t);
    const tz = -Math.cos(t);

    const piece = new THREE.Group();
    piece.position.set(px, 0, pz);
    piece.rotation.y = Math.atan2(tx, tz);
    addBeltDeck(piece, W, segLen, yScale);
    g.add(piece);
  }

  g.userData.beltWidth = W;
  g.userData.majorR = R;
  g.userData.interiorAngle = α;
  g.userData.sweepAngle = φ;
  g.userData.inset = inset;
  g.userData.stubLen = stub;
  // Total reach from vertex along each leg (to far end of stub)
  g.userData.legReach = inset + stub;
  return g;
}

/** 端头滚筒 — 没接上时的收尾 */
export function makeBeltEndCap() {
  const g = new THREE.Group();
  g.name = "beltEndCap";
  g.userData.buildingId = "beltEndCap";
  g.userData.placeMode = "junction";

  const W = 0.22;
  // Yellow U-frame
  add(g, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), -W * 0.48, 0.03, 0, 0.03, 0.055, 0.08);
  add(g, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), W * 0.48, 0.03, 0, 0.03, 0.055, 0.08);
  add(g, mesh(box(), mat(BELT_YELLOW, { metalness: 0.35, roughness: 0.45 })), 0, 0.01, 0, W * 0.95, 0.016, 0.06);

  // Big end drum
  const drum = add(
    g,
    mesh(cyl(10), mat(C.ironDark, { metalness: 0.55, roughness: 0.4 })),
    0,
    0.04,
    0,
    W * 0.78,
    0.07,
    W * 0.78
  );
  drum.rotation.z = Math.PI / 2;

  // Rubber wrap on drum
  const wrap = add(
    g,
    mesh(cyl(10), mat(BELT_RUBBER, { metalness: 0.05, roughness: 0.75 })),
    0,
    0.04,
    0,
    W * 0.82,
    0.045,
    W * 0.82
  );
  wrap.rotation.z = Math.PI / 2;

  g.userData.beltWidth = W;
  return g;
}

export const BUILDING_CATALOG = [
  { id: "furnace", label: "电弧熔炉", kind: "smelter", build: makeFurnace },
  { id: "craftingTable", label: "制造台", kind: "assembler", build: makeCraftingTable },
  { id: "conveyor", label: "传送带", kind: "belt", build: makeConveyorBelt },
];

export function createBuilding(id) {
  const entry = BUILDING_CATALOG.find((b) => b.id === id);
  if (!entry) return null;
  return entry.build();
}
