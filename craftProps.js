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
/**
 * Design: 4 machines × 1 claw × 1.5/s = 6/s → exactly one full belt.
 * Cruise slightly above 6 so bends still let those 4 keep the line packed.
 */
const BELT_TARGET_RATE = 6;
/** Claws (machines) needed to keep one belt full. */
const CLAWS_TO_FILL_BELT = 4;
/** One claw per machine — four machines saturate a belt. */
const CLAWS_PER_MACHINE = 1;
/** Claw period = 1/1.5 s. */
const IO_CYCLE = CLAWS_TO_FILL_BELT / BELT_TARGET_RATE;
/** Cruise / target — keeps packed flow near 6 after corner handoffs. */
const BELT_SPEED_GAIN = 1.2;
/** Corner matches boosted cruise tangential speed. */
const CORNER_SPEED_GAIN = 1;
const IO_DROP_DUR = 0.38; // unused (instant drop); kept for reference
const IO_HELD_SCALE = 0.032 * 1.75 * 2;

function beltCruiseRate() {
  return BELT_TARGET_RATE * BELT_SPEED_GAIN;
}

/** Local-Z units/sec for this belt so full-pitch flow ≈ cruise rate. */
function beltSpeedZ(rec) {
  return beltCruiseRate() * pitchInZ(rec);
}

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

function ensureLoaderCars(building) {
  // Migrate / drop legacy hubs & single auto-loader
  const legacy = building.userData.loaderRig;
  if (legacy?.rig) legacy.rig.parent?.remove(legacy.rig);
  building.userData.loaderRig = null;
  const hub = building.userData.loaderHub;
  if (hub?.rig) hub.rig.parent?.remove(hub.rig);
  building.userData.loaderHub = null;

  if (!building.userData.loaderCars) building.userData.loaderCars = [];
  return building.userData.loaderCars;
}

/** One claw = own posts + cable + gondola, aimed at a chosen belt. */
function createClawLoader(building, index) {
  const hot = building.userData.buildingId === "furnace";
  const frame = mat(hot ? C.redRim : C.blueLite, { metalness: 0.55, roughness: 0.4 });
  const boxMat = mat(hot ? C.redBody : C.blueBody, { metalness: 0.4, roughness: 0.45 });
  const wire = mat(C.ironLite, { metalness: 0.75, roughness: 0.35 });

  const rig = new THREE.Group();
  rig.name = "loaderClawRig";
  building.add(rig);

  const postNear = add(rig, mesh(cyl(5), frame), 0, 0.55, 0.32, 0.014, 0.2, 0.014);
  const postFar = add(rig, mesh(cyl(5), frame), 0, 0.22, 0.9, 0.014, 0.18, 0.014);
  const cable = mesh(cyl(4), wire);
  cable.name = "loaderCable";
  cable.scale.set(0.01, 0.5, 0.01);
  rig.add(cable);

  const car = new THREE.Group();
  car.name = "loaderClaw";
  rig.add(car);
  add(car, mesh(box(), frame), 0, 0.055, 0, 0.05, 0.018, 0.04);
  add(car, mesh(cyl(5), wire), 0, 0.02, 0, 0.01, 0.05, 0.01);
  add(car, mesh(box(), boxMat), 0, -0.02, 0, 0.045, 0.03, 0.045);
  const clawL = add(car, mesh(box(), frame), -0.028, -0.055, 0, 0.012, 0.05, 0.035);
  const clawR = add(car, mesh(box(), frame), 0.028, -0.055, 0, 0.012, 0.05, 0.035);
  const held = makeCargoMesh(hot);
  held.scale.setScalar(IO_HELD_SCALE);
  held.position.set(0, -0.065, 0);
  held.visible = false;
  car.add(held);

  // Fat invisible pick volume along the cable run (claws are tiny otherwise)
  const hitProxy = mesh(
    box(),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  hitProxy.name = "clawHitProxy";
  hitProxy.userData.clawHitProxy = true;
  hitProxy.position.set(0, 0.38, 0.52);
  hitProxy.scale.set(0.28, 0.42, 0.95);
  rig.add(hitProxy);

  rig.userData.isCableClaw = true;
  // Single claw per machine sits on center lane
  const lane = 0;

  return {
    version: 7,
    rig,
    postNear,
    postFar,
    cable,
    car,
    clawL,
    clawR,
    held,
    hitProxy,
    hot,
    lane,
    // Stagger so four machines on one belt don't drop in lockstep
    phase: (index * 0.37 + Math.random() * 0.2) * IO_CYCLE,
    busyDrop: false,
    waitingDrop: false,
    dropT: null,
    linked: null, // { belt, rec, beltKey, homeZ, dropZ, homeY, dropY, dropLocalZ }
  };
}

/** Remove one claw rig from its machine. */
export function removeCableCar(building, clawRig) {
  const cars = building?.userData?.loaderCars;
  if (!cars?.length || !clawRig) return false;
  const i = cars.findIndex((s) => s.rig === clawRig);
  if (i < 0) return false;
  const s = cars[i];
  s.rig?.parent?.remove(s.rig);
  cars.splice(i, 1);
  building.userData.cableCarCount = cars.length;
  if (!cars.length && building.userData.loaderHub) {
    /* legacy */
  }
  return true;
}

export function getCableCarCount(building) {
  return building?.userData?.loaderCars?.length || 0;
}

export function getCableCarMax() {
  return CLAWS_PER_MACHINE;
}

/** How many single-claw machines fill one belt. */
export function getMachinesToFillBelt() {
  return CLAWS_TO_FILL_BELT;
}

/** Serialize links: [{ beltKey }] */
export function listCableCarLinks(building) {
  const cars = building?.userData?.loaderCars || [];
  return cars
    .map((s) => s.linked?.beltKey || s.linked?.belt?.userData?.placeKey || null)
    .filter(Boolean)
    .map((beltKey) => ({ beltKey }));
}

/** True if this belt edge sits on / around the machine cell. */
export function isBeltNearMachine(building, belt) {
  const rec = belt?.userData?.beltRecord;
  if (!building || !rec) return false;
  const corners = building.userData.slotCorners || [];
  const R = building.userData.slotRadius || 0.06;
  const minD2 = (R * 0.4) * (R * 0.4);
  const maxD2 = (R * 1.35) * (R * 1.35);

  for (let i = 0; i < corners.length; i++) {
    const ca = corners[i];
    const cb = corners[(i + 1) % corners.length];
    if (
      (ioSameVert(rec.a, ca) && ioSameVert(rec.b, cb)) ||
      (ioSameVert(rec.a, cb) && ioSameVert(rec.b, ca))
    ) {
      return true;
    }
  }
  _ioA.copy(rec.a).add(rec.b).multiplyScalar(0.5);
  const d = building.position.distanceToSquared(_ioA);
  return d >= minD2 && d <= maxD2;
}

export function canLinkCableCar(building, belt) {
  const id = building?.userData?.buildingId;
  if (id !== "furnace" && id !== "craftingTable") return false;
  if (getCableCarCount(building) >= CLAWS_PER_MACHINE) return false;
  if (!belt?.userData?.beltRecord) return false;
  return isBeltNearMachine(building, belt);
}

/**
 * Machine + belt → spawn one claw. One claw per machine; four machines fill a belt.
 */
export function addCableCar(building, belt) {
  if (!canLinkCableCar(building, belt)) {
    return {
      ok: false,
      reason: getCableCarCount(building) >= CLAWS_PER_MACHINE ? "max" : "bad-link",
      count: getCableCarCount(building),
    };
  }
  const cars = ensureLoaderCars(building);
  const s = createClawLoader(building, cars.length);
  cars.push(s);
  linkClawToBelt(building, s, belt);
  building.userData.cableCarCount = cars.length;
  return { ok: true, count: cars.length };
}

/** Restore saved claw→belt links after layout load. */
export function restoreCableCars(building, beltKeys, beltByKey) {
  ensureLoaderCars(building);
  const cars = building.userData.loaderCars;
  while (cars.length) {
    const s = cars.pop();
    s?.rig?.parent?.remove(s.rig);
  }
  const keys = (beltKeys || []).slice(0, CLAWS_PER_MACHINE);
  for (const entry of keys) {
    const k = typeof entry === "string" ? entry : entry?.beltKey;
    const beltObj = beltByKey?.get?.(k);
    if (beltObj?.userData?.beltRecord) addCableCar(building, beltObj);
  }
  building.userData.cableCarCount = cars.length;
  return cars.length;
}

function clearClawLink(s) {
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
  if (s.rig) s.rig.visible = false;
}

/** DSP: one cargo occupies one pitch — true if that cell is empty. */
function isPitchClearAt(list, rec, z, ignore = null, needFrac = 0.88) {
  // Under 1.0 so handoff/inject can take the slot as soon as the previous
  // cube has cleared ~one pitch (tighter = less junction dead time).
  const need = pitchInZ(rec) * needFrac;
  for (const o of list) {
    if (o === ignore || !o.mesh?.parent) continue;
    if (!sameBeltRec(o.rec, rec)) continue;
    // Only straight cargo blocks the drop cell — corner exitZ was causing
    // false "occupied" and doubling inject gaps.
    if (o.mode === "corner") continue;
    if (Math.abs(o.z - z) < need) return false;
  }
  return true;
}

/**
 * Insert/claw: fixed cell must be empty in both discrete claim AND visual pitch.
 * (Belt travel may early-release a source slot while the cube is still overlapping it —
 * that is OK for following traffic, but must NOT allow stuffing a new item in.)
 */
function isInsertSlotClear(list, rec, slot, ignore = null) {
  if (slot < 0 || slot >= beltSlotCount(rec)) return false;
  const z = slotToZ(rec, slot);
  const need = pitchInZ(rec) * 0.95;
  for (const o of list) {
    if (o === ignore || !o.mesh?.parent) continue;
    if (o.mode === "corner") {
      if (
        o.corner?.next &&
        sameBeltRec(o.corner.next.rec, rec) &&
        o.corner.t >= o.corner.φ - 1e-4 &&
        o.corner.enterSlot === slot
      ) {
        return false;
      }
      continue;
    }
    if (!sameBeltRec(o.rec, rec)) continue;
    if (o.slot === slot || o.targetSlot === slot) return false;
    const oz = Number.isFinite(o.z) ? o.z : slotToZ(rec, o.slot);
    if (Math.abs(oz - z) < need) return false;
  }
  return true;
}

/**
 * DSP sorter: only insert at the fixed drop cell when that cell is truly clear.
 * Claw never pushes belt cargo — it waits (lower priority).
 */
function findClawDropZ(placedRoot, rec, preferZ) {
  const list = placedRoot.userData.beltCargo || [];
  const slot = zToSlot(rec, quantizeZ(rec, preferZ));
  if (!isInsertSlotClear(list, rec, slot)) return null;
  return slotToZ(rec, slot);
}

function canClawDrop(placedRoot, rec, preferZ) {
  return findClawDropZ(placedRoot, rec, preferZ) != null;
}

/** Move the claw's held cube onto the belt at the fixed grid cell. */
function handoffHeldToBelt(s, building, placedRoot, belt, rec, preferZ, size) {
  const held = s.held;
  if (!held) return false;
  const z = findClawDropZ(placedRoot, rec, preferZ);
  if (z == null) return false;

  if (!placedRoot.userData.beltCargo) placedRoot.userData.beltCargo = [];
  const list = placedRoot.userData.beltCargo;
  const slot = zToSlot(rec, z);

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
    moving: true,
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

function linkClawToBelt(building, s, belt) {
  const rec = belt.userData?.beltRecord;
  if (!rec || !s) return null;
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

  // Aim toward belt; lane offset fans parallel claws
  s.rig.rotation.y = Math.atan2(_ioC.x, _ioC.z) + (s.lane || 0);

  const dropZ = Math.max(0.55, Math.hypot(_ioB.x, _ioB.z));
  const dropY = Math.max(0.2, _ioB.y + 0.1);
  const homeZ = 0.34;
  const homeY = 0.62;

  if (s.postNear) s.postNear.position.set(0, homeY - 0.08, homeZ);
  if (s.postFar) s.postFar.position.set(0, dropY - 0.06, dropZ);
  poseCableSegment(s.cable, 0, homeY, homeZ, 0, dropY, dropZ, 0.01);

  const same = s.linked && s.linked.belt === belt && s.linked.rec === rec;
  s.linked = {
    belt,
    rec,
    beltKey: belt.userData?.placeKey || null,
    homeZ,
    dropZ,
    homeY,
    dropY,
    dropLocalZ:
      same && s.linked.dropLocalZ != null ? s.linked.dropLocalZ : preferDropZFor(building, rec),
  };
  return s.linked;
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

/** Travel length must match placeCargoOnBelt's lerp(a,b) — not a possibly longer fullLength field. */
function cargoFullLen(rec) {
  if (rec?.a && rec?.b) return Math.max(1e-6, rec.a.distanceTo(rec.b));
  return Math.max(1e-6, rec.fullLength || 1e-6);
}

/** Fixed pitch between cube centers — keeps a neat grid on every belt. */
function beltPitch(rec) {
  return cargoSizeForBelt(rec) * 1.12; // tighter convoy spacing
}

function pitchInZ(rec) {
  return beltPitch(rec) / cargoFullLen(rec);
}

function beltSlotCount(rec) {
  return Math.max(1, Math.floor(0.84 / pitchInZ(rec)));
}

/** Snap local Z onto the belt's fixed pitch lattice. */
function quantizeZ(rec, z) {
  const pz = pitchInZ(rec);
  const origin = -0.42 + pz * 0.5;
  const k = Math.round((z - origin) / pz);
  return THREE.MathUtils.clamp(origin + k * pz, -0.42, 0.42);
}

/** Snap along travel only (never backward) — used on belt handoff. */
function quantizeZAlongTravel(rec, z, forward) {
  const pz = pitchInZ(rec);
  const origin = -0.42 + pz * 0.5;
  const k = (z - origin) / pz;
  const ki = forward ? Math.ceil(k - 1e-9) : Math.floor(k + 1e-9);
  return THREE.MathUtils.clamp(origin + ki * pz, -0.42, 0.42);
}

/** Map slot index → local Z along a→b (slot 0 near a, last near b). */
function slotToZ(rec, slot) {
  const pz = pitchInZ(rec);
  return THREE.MathUtils.clamp(-0.42 + pz * (slot + 0.5), -0.42, 0.42);
}

function zToSlot(rec, z) {
  const pz = pitchInZ(rec);
  const k = Math.round((z - (-0.42 + pz * 0.5)) / pz);
  return Math.min(beltSlotCount(rec) - 1, Math.max(0, k));
}

function isSlotFree(list, rec, slot, ignore = null) {
  if (slot < 0 || slot >= beltSlotCount(rec)) return false;
  const z = slotToZ(rec, slot);
  const need = pitchInZ(rec) * 0.92;
  for (const o of list) {
    if (o === ignore || !o.mesh?.parent) continue;
    if (o.mode === "corner") {
      // Only cargo at the fillet tip reserves the next-belt entry cell.
      if (!o.corner?.next || !sameBeltRec(o.corner.next.rec, rec)) continue;
      if (o.corner.t < o.corner.φ - 1e-4) continue;
      if (o.corner.enterSlot === slot) return false;
      continue;
    }
    if (!sameBeltRec(o.rec, rec)) continue;
    const oz = Number.isFinite(o.z) ? o.z : slotToZ(rec, o.slot);
    if (Math.abs(oz - z) < need) return false;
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
      if (isInsertSlotClear(list, rec, s)) return s;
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

/** Claw / handoff: true if the fixed drop cell is clear to insert into. */
function isBeltSlotFree(placedRoot, rec, localZ, size, ignore = null) {
  const list = placedRoot.userData.beltCargo || [];
  const slot = zToSlot(rec, localZ);
  return isInsertSlotClear(list, rec, slot, ignore);
}

function spawnBeltCargo(placedRoot, belt, rec, fromLocalZ, hot, size) {
  if (!placedRoot.userData.beltCargo) placedRoot.userData.beltCargo = [];
  const list = placedRoot.userData.beltCargo;
  const sz = size ?? cargoSizeForBelt(rec);
  let slot = zToSlot(rec, fromLocalZ);
  if (!isInsertSlotClear(list, rec, slot)) {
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
    slotProg: 0,
    moving: false,
    forward: true,
    hot,
    size: sz,
  });
  return list[list.length - 1];
}

function beltDeckOffset(rec) {
  return (rec.widthScale || 0.02) * 0.08;
}

function placeCargoOnBelt(meshObj, belt, rec, localZ, size, forward = true) {
  const t = THREE.MathUtils.clamp(localZ + 0.5, 0, 1);
  _ioC.copy(rec.a).lerp(rec.b, t);
  _ioC.addScaledVector(rec.normal, (rec.lift || 0) + beltDeckOffset(rec) + size * 0.52);
  meshObj.position.copy(_ioC);
  if (forward) _ioE.copy(rec.dir);
  else _ioE.copy(rec.dir).negate();
  orientCargo(meshObj, rec.normal, _ioE);
}

/** Project a world point onto a belt's local Z (−0.5 at a … +0.5 at b). */
function projectToBeltZ(rec, worldPos) {
  _ioB.copy(rec.b).sub(rec.a);
  const lenSq = Math.max(1e-8, _ioB.lengthSq());
  const u = _ioA.copy(worldPos).sub(rec.a).dot(_ioB) / lenSq;
  return THREE.MathUtils.clamp(u - 0.5, -0.49, 0.49);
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

/** Continuous Z at the start of travel on a belt (geometric fillet — no tip clamp jump). */
function continuousEnterZ(rec, forward, inset = 0) {
  const fullLen = cargoFullLen(rec);
  const raw = forward ? -0.5 + inset / fullLen : 0.5 - inset / fullLen;
  return THREE.MathUtils.clamp(raw, -0.49, 0.49);
}

/** Measure fillet inset for a join, or null if the angle is too shallow for a corner. */
function joinInset(rec, next, forward) {
  const nrm = _ioB.copy(rec.normal).normalize();
  const legIn = forward ? rec.dir.clone().negate() : rec.dir.clone();
  const legOut = next.forward ? next.rec.dir.clone() : next.rec.dir.clone().negate();
  legIn.addScaledVector(nrm, -legIn.dot(nrm));
  legOut.addScaledVector(nrm, -legOut.dot(nrm));
  if (legIn.lengthSq() < 1e-10 || legOut.lengthSq() < 1e-10) return null;
  legIn.normalize();
  legOut.normalize();
  let α = Math.acos(THREE.MathUtils.clamp(legIn.dot(legOut), -1, 1));
  if (!(α > 0.3) || !(α < Math.PI - 0.12)) return null;
  α = Math.min(Math.PI - 0.2, Math.max(0.35, α));
  const W = (rec.widthScale || 0.02) * 0.22;
  const R = Math.max(W * 2.4, W * 1.2);
  return R / Math.tan(α * 0.5);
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

  const preferEnter = continuousEnterZ(next.rec, next.forward, inset);
  const enterSlot = zToSlot(
    next.rec,
    quantizeZAlongTravel(next.rec, preferEnter, next.forward !== false)
  );
  // Sync straight-lane Z to the exact geometric fillet so t=0 matches belt pose
  const fullLen = cargoFullLen(c.rec);
  c.z = forward
    ? THREE.MathUtils.clamp(0.5 - inset / fullLen, -0.49, 0.49)
    : THREE.MathUtils.clamp(-0.5 + inset / fullLen, -0.49, 0.49);
  c.mode = "corner";
  c.moving = true;
  c.exitZ = c.z;
  c.corner = {
    n: n.clone(),
    X,
    Z,
    R,
    φ,
    t: 0,
    inset,
    center,
    next,
    enterSlot,
    deckLift: beltDeckOffset(c.rec),
  };
  return true;
}

function placeCargoOnCorner(meshObj, corner, size) {
  const { n, X, Z, R, t, center, deckLift = 0 } = corner;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  _ioC.copy(center).addScaledVector(X, -R * cos).addScaledVector(Z, -R * sin);
  // Same deck lift as placeCargoOnBelt — avoids a vertical pop at the join
  _ioC.addScaledVector(n, deckLift + size * 0.52);
  meshObj.position.copy(_ioC);
  _ioE.copy(X).multiplyScalar(sin).addScaledVector(Z, -cos);
  orientCargo(meshObj, n, _ioE);
}

/** Fillet entry Z on current belt (geometric — do not clamp to 0.42 or it jumps onto the arc). */
function filletEntryZ(rec, next, forward) {
  const inset = joinInset(rec, next, forward);
  if (inset == null) return null;
  const fullLen = cargoFullLen(rec);
  const raw = forward ? 0.5 - inset / fullLen : -0.5 + inset / fullLen;
  return THREE.MathUtils.clamp(raw, -0.49, 0.49);
}

/** Arc angle equal to one cargo pitch on this corner radius. */
function cornerPitchAngle(rec, R) {
  return beltPitch(rec) / Math.max(1e-6, R);
}

/** Glide steps across fillet ≈ arcLength/pitch. */
function cornerStepCount(φ, packθ) {
  if (!(packθ > 1e-8) || !(φ > 1e-8)) return 1;
  return Math.max(1, Math.round(φ / packθ));
}

/** Fixed cells on arc including entry (0) and exit hold (last). */
function cornerSlotCount(φ, packθ) {
  return cornerStepCount(φ, packθ) + 1;
}

/** Uniform Δθ so last cell lands on φ. */
function cornerStepAngle(φ, packθ) {
  return φ / cornerStepCount(φ, packθ);
}

function cornerIndexOf(corner, packθ) {
  if (corner.k != null) return corner.k;
  const step = cornerStepAngle(corner.φ, packθ);
  return Math.round((corner.t || 0) / Math.max(1e-8, step));
}

function cornerSlotFree(list, c, nextK) {
  const packθ = cornerPitchAngle(c.rec, c.corner.R);
  for (const o of list) {
    if (o === c || o.mode !== "corner" || !o.corner || !o.mesh?.parent) continue;
    if (!sameBeltRec(o.rec, c.rec)) continue;
    if (o.corner.next?.belt !== c.corner.next?.belt) continue;
    const ok = cornerIndexOf(o.corner, packθ);
    if (ok === nextK) return false;
    if (o.moving && o.corner.targetK === nextK) return false;
  }
  return true;
}

/**
 * Blocking Z on the source belt. Mouth occupied until one pitch into the arc.
 */
function cargoBlockZ(o) {
  if (o.mode === "corner" && o.corner) {
    const packθ = cornerPitchAngle(o.rec, o.corner.R);
    if (o.corner.t >= packθ - 1e-6) return null;
    return o.exitZ ?? o.z;
  }
  return o.z;
}

/** Nearest cargo ahead on the same straight belt (DSP gap check). */
function nearestAhead(c, list) {
  const forward = c.forward !== false;
  let best = null;
  let bestDz = Infinity;
  for (const o of list) {
    if (o === c || !o.mesh?.parent) continue;
    if (!sameBeltRec(o.rec, c.rec)) continue;
    if ((o.forward !== false) !== forward) continue;
    const oz = cargoBlockZ(o);
    if (oz == null) continue;
    const dz = forward ? oz - c.z : c.z - oz;
    if (dz > 1e-6 && dz < bestDz) {
      bestDz = dz;
      best = o;
    }
  }
  return best ? { cargo: best, dz: bestDz } : null;
}

/** Nearest cargo ahead on the same corner arc. */
function nearestCornerAhead(c, list) {
  let best = null;
  let bestDθ = Infinity;
  for (const o of list) {
    if (o === c || o.mode !== "corner" || !o.corner || !o.mesh?.parent) continue;
    if (!sameBeltRec(o.rec, c.rec)) continue;
    if (o.corner.next?.belt !== c.corner.next?.belt) continue;
    const dθ = o.corner.t - c.corner.t;
    if (dθ > 1e-6 && dθ < bestDθ) {
      bestDθ = dθ;
      best = o;
    }
  }
  return best ? { cargo: best, dθ: bestDθ } : null;
}

function nextEnterZ(c, next) {
  const inset = c.corner?.inset ?? joinInset(c.rec, next, c.forward !== false) ?? 0;
  const raw = continuousEnterZ(next.rec, next.forward, inset);
  return quantizeZAlongTravel(next.rec, raw, next.forward !== false);
}

/** Next free fixed slot at/after preferred enter Z. */
function resolveEnterSlot(list, next, preferZ, ignore) {
  const fwd = next.forward !== false;
  let slot = zToSlot(next.rec, quantizeZAlongTravel(next.rec, preferZ, fwd));
  const n = beltSlotCount(next.rec);
  for (let i = 0; i < n; i++) {
    const s = fwd ? slot + i : slot - i;
    if (s < 0 || s >= n) break;
    if (isSlotFree(list, next.rec, s, ignore)) return s;
  }
  return slot;
}

/** Next belt entry fixed slot is free — otherwise wait. */
function canExitToNext(c, next, list) {
  const z = nextEnterZ(c, next);
  const slot = zToSlot(next.rec, z);
  return isSlotFree(list, next.rec, slot, c);
}

function pitchPeriodSec() {
  return 1 / Math.max(1e-6, beltCruiseRate());
}

/** Last straight slot before fillet/tip limit. */
function lastSlotBeforeLimit(rec, limitZ, forward) {
  const n = beltSlotCount(rec);
  if (forward) {
    let best = 0;
    for (let s = 0; s < n; s++) {
      if (slotToZ(rec, s) <= limitZ + 1e-5) best = s;
      else break;
    }
    return best;
  }
  let best = n - 1;
  for (let s = n - 1; s >= 0; s--) {
    if (slotToZ(rec, s) >= limitZ - 1e-5) best = s;
    else break;
  }
  return best;
}

/**
 * May start the fillet once the previous cargo has cleared one pitch on the arc.
 */
function canEnterCorner(c, next, list) {
  for (const o of list) {
    if (o === c || o.mode !== "corner" || !o.corner || !o.mesh?.parent) continue;
    if (!sameBeltRec(o.rec, c.rec)) continue;
    if (o.corner.next?.belt !== next.belt && !sameBeltRec(o.corner.next?.rec, next.rec)) continue;
    const packθ = cornerPitchAngle(c.rec, o.corner.R);
    if (o.corner.t < packθ - 1e-6) return false;
  }
  return true;
}

function transferToNext(c, next) {
  if (c.corner) {
    c.corner.t = c.corner.φ;
    placeCargoOnCorner(c.mesh, c.corner, c.size);
  }
  const list = c.mesh?.parent?.userData?.beltCargo || [];
  const inset = c.corner?.inset ?? joinInset(c.rec, next, c.forward !== false) ?? 0;
  const prefer = continuousEnterZ(next.rec, next.forward, inset);
  const slot = resolveEnterSlot(list, next, prefer, c);

  c.mode = "straight";
  c.belt = next.belt;
  c.rec = next.rec;
  c.forward = next.forward;
  c.slot = slot;
  c.z = slotToZ(c.rec, slot);
  c.targetSlot = slot;
  c.exitZ = null;
  c.corner = null;
  c.moving = true;
  placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, c.forward !== false);
}

/**
 * Design rules:
 * - Belt cruise = 6/s (constant tangential speed on straight & corner)
 * - Fixed one-pitch spacing via hitch (convoy never closes tighter)
 * - Items already on the line keep moving with the leader — no per-cell stop-go
 * - Claws only drop when the fixed drop cell is clear (see canClawDrop)
 */
function updateBeltCargo(placedRoot, belts, dt) {
  const list = placedRoot.userData.beltCargo;
  if (!list?.length) return;

  const tipZ = 0.49;
  const period = pitchPeriodSec();
  const alive = list.filter((c) => c.mesh?.parent);

  const byFront = (A, B) => {
    const a = A.c;
    const b = B.c;
    if (sameBeltRec(a.rec, b.rec)) {
      const fwd = a.forward !== false;
      return fwd ? b.z - a.z : a.z - b.z;
    }
    return A.idx - B.idx;
  };

  function poseStraight(c, forward) {
    placeCargoOnBelt(c.mesh, c.belt, c.rec, c.z, c.size, forward);
  }

  function nearestVisualAhead(c) {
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

  function stepStraight(c) {
    if (!Number.isFinite(c.z)) c.z = slotToZ(c.rec, c.slot ?? zToSlot(c.rec, 0));
    const forward = c.forward !== false;
    const pz = pitchInZ(c.rec);
    const speed = beltSpeedZ(c.rec);
    const next = findNextBelt(belts, c.rec, forward);
    const cornerZ = next ? filletEntryZ(c.rec, next, forward) : null;
    const limitZ = cornerZ != null ? cornerZ : tipZ * (forward ? 1 : -1);
    // Geometric mouth / tip — continuous, not snapped to a rest cell
    const endZ = cornerZ != null ? cornerZ : tipZ * (forward ? 1 : -1);

    const atEnd = forward ? c.z >= endZ - 1e-5 : c.z <= endZ + 1e-5;

    if (atEnd && cornerZ != null && next) {
      c.z = endZ;
      if (canEnterCorner(c, next, list) && beginCargoCorner(c, next)) {
        placeCargoOnCorner(c.mesh, c.corner, c.size);
        return;
      }
      // Only stop when the bend mouth is not ready — claw will also wait upstream
      c.moving = false;
      c.slot = zToSlot(c.rec, c.z);
      c.targetSlot = c.slot;
      poseStraight(c, forward);
      return;
    }

    if (atEnd && cornerZ == null) {
      c.z = endZ;
      if (!next) {
        c.mesh.parent.remove(c.mesh);
        const idx = list.indexOf(c);
        if (idx >= 0) list.splice(idx, 1);
        return;
      }
      if (canExitToNext(c, next, list)) {
        transferToNext(c, next);
        return;
      }
      c.moving = false;
      c.slot = zToSlot(c.rec, c.z);
      c.targetSlot = c.slot;
      poseStraight(c, forward);
      return;
    }

    // Hitch convoy: exact one-pitch behind leader (fixed interval).
    // Allow one frame of leader travel so a moving pack stays hitched at cruise.
    const ahead = nearestVisualAhead(c);
    const zBefore = c.z;
    if (ahead) {
      const packZ = forward ? ahead.cargo.z - pz : ahead.cargo.z + pz;
      const gap = ahead.dz;
      if (gap <= pz + speed * dt + 1e-6) {
        c.z = packZ;
        c.moving = ahead.cargo.moving !== false;
      } else {
        // Close excess gap gently so spacing returns without stomping
        const boost = 1 + 0.25 * Math.min(1, (gap - pz) / pz);
        const step = speed * boost * dt;
        if (forward) c.z = Math.min(packZ, Math.min(endZ, c.z + step));
        else c.z = Math.max(packZ, Math.max(endZ, c.z - step));
        c.moving = true;
      }
    } else {
      if (forward) c.z = Math.min(endZ, c.z + speed * dt);
      else c.z = Math.max(endZ, c.z - speed * dt);
      c.moving = Math.abs(c.z - zBefore) > 1e-8;
    }

    if (forward) c.z = Math.min(endZ, c.z);
    else c.z = Math.max(endZ, c.z);

    c.slot = zToSlot(c.rec, c.z);
    c.targetSlot = c.slot;
    poseStraight(c, forward);
  }

  function stepCorner(c) {
    if (c.mode !== "corner" || !c.corner) return;
    const next = c.corner.next;
    const R = Math.max(1e-6, c.corner.R);
    const packθ = cornerPitchAngle(c.rec, R);
    const ω = (packθ / period) * CORNER_SPEED_GAIN;

    if (c.corner.t >= c.corner.φ - 1e-5) {
      c.corner.t = c.corner.φ;
      if (canExitToNext(c, next, list)) {
        transferToNext(c, next);
      } else {
        c.moving = false;
        placeCargoOnCorner(c.mesh, c.corner, c.size);
      }
      return;
    }

    const ahead = nearestCornerAhead(c, list);
    const tBefore = c.corner.t;
    if (ahead) {
      const packT = Math.max(0, ahead.cargo.corner.t - packθ);
      const gap = ahead.dθ;
      if (gap <= packθ + ω * dt + 1e-6) {
        c.corner.t = Math.min(c.corner.φ, packT);
        c.moving = ahead.cargo.moving !== false;
      } else {
        const boost = 1 + 0.25 * Math.min(1, (gap - packθ) / packθ);
        c.corner.t = Math.min(c.corner.φ, Math.min(packT, c.corner.t + ω * boost * dt));
        c.moving = true;
      }
    } else {
      c.corner.t = Math.min(c.corner.φ, c.corner.t + ω * dt);
      c.moving = true;
    }

    if (c.corner.t >= c.corner.φ - 1e-5) {
      c.corner.t = c.corner.φ;
      if (canExitToNext(c, next, list)) {
        transferToNext(c, next);
      } else {
        c.moving = false;
        placeCargoOnCorner(c.mesh, c.corner, c.size);
      }
      return;
    }

    if (c.moving == null) c.moving = Math.abs(c.corner.t - tBefore) > 1e-8;
    placeCargoOnCorner(c.mesh, c.corner, c.size);
  }

  const straights = alive
    .map((c, idx) => ({ c, idx }))
    .filter((x) => x.c.mode !== "corner")
    .sort(byFront);
  for (const { c } of straights) {
    if (!c.mesh?.parent || c.mode === "corner") continue;
    stepStraight(c);
  }

  const corners = list
    .filter((c) => c.mesh?.parent && c.mode === "corner")
    .sort((a, b) => (b.corner?.t || 0) - (a.corner?.t || 0));
  for (const c of corners) stepCorner(c);
}

function parkClawAtDropCar(s, linked) {
  const dy = linked.dropY ?? 0.2;
  s.car.position.set(0, dy - 0.05, linked.dropZ);
}

function poseClawIdleAtDropCar(s, linked) {
  parkClawAtDropCar(s, linked);
  s.held.visible = true;
  s.held.position.y = -0.065;
  s.held.scale.setScalar(IO_HELD_SCALE);
  if (s.clawL) s.clawL.position.x = -0.028;
  if (s.clawR) s.clawR.position.x = 0.028;
}

/**
 * One drop per IO_CYCLE (1.5/s). Four machines × one claw = belt 6/s when drops stay clear.
 */
function updateOneCableCar(s, building, placedRoot, linked, dt) {
  if (!linked) return;

  const size = cargoSizeForBelt(linked.rec);
  const dropZLocal = linked.dropLocalZ;
  const { homeZ, dropZ, homeY, dropY } = linked;
  const hy = homeY ?? 0.62;
  const dy = dropY ?? 0.2;
  const dropReady = () => canClawDrop(placedRoot, linked.rec, dropZLocal);

  const tryInstantDrop = () => {
    parkClawAtDropCar(s, linked);
    if (!handoffHeldToBelt(s, building, placedRoot, linked.belt, linked.rec, dropZLocal, size)) {
      return false;
    }
    s.dropT = null;
    s.busyDrop = true;
    s.waitingDrop = false;
    s.phase = 0.58 * IO_CYCLE;
    if (s.clawL) s.clawL.position.x = 0.012;
    if (s.clawR) s.clawR.position.x = 0.012;
    return true;
  };

  if (s.dropT != null) {
    s.dropT = null;
    s.waitingDrop = true;
  }

  if (s.waitingDrop) {
    poseClawIdleAtDropCar(s, linked);
    if (!(dropReady() && tryInstantDrop())) s.waitingDrop = true;
    return;
  }

  s.phase = (s.phase + dt) % IO_CYCLE;
  const u = s.phase / IO_CYCLE;

  let travel = 0;
  let carrying = false;
  let jaws = 0.018;
  let heldY = -0.065;

  if (u < 0.1) {
    travel = 0;
    carrying = u > 0.04;
    jaws = carrying ? 0.028 : 0.012;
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
      if (dropReady() && tryInstantDrop()) {
        /* return-home phase */
      } else {
        s.waitingDrop = true;
        poseClawIdleAtDropCar(s, linked);
        return;
      }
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
    s.held.scale.setScalar(IO_HELD_SCALE);
  } else {
    s.held.position.y = -0.065;
    s.held.scale.setScalar(IO_HELD_SCALE);
  }
  if (s.clawL) s.clawL.position.x = -jaws;
  if (s.clawR) s.clawR.position.x = jaws;
}

function ensureClawHitProxy(s) {
  if (!s?.rig || s.hitProxy?.parent) return;
  const hitProxy = mesh(
    box(),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  hitProxy.name = "clawHitProxy";
  hitProxy.userData.clawHitProxy = true;
  hitProxy.position.set(0, 0.38, 0.52);
  hitProxy.scale.set(0.28, 0.42, 0.95);
  s.rig.add(hitProxy);
  s.hitProxy = hitProxy;
  s.rig.userData.isCableClaw = true;
}

/** Animate claws on this machine (each bound to its chosen belt). */
function updateOneLoader(building, placedRoot, belts, dt) {
  const cars = building.userData.loaderCars;
  if (!cars?.length) return;

  for (const s of cars) {
    ensureClawHitProxy(s);
    const belt = s.linked?.belt;
    const alive = belt?.parent && belt.userData?.beltRecord;
    if (!alive) {
      // Try rebind by saved placeKey if belt was rebuilt
      const key = s.linked?.beltKey;
      const found = key ? belts.find((b) => b.userData?.placeKey === key) : null;
      if (found && isBeltNearMachine(building, found)) {
        linkClawToBelt(building, s, found);
      } else {
        clearClawLink(s);
        continue;
      }
    } else {
      linkClawToBelt(building, s, belt);
    }
    updateOneCableCar(s, building, placedRoot, s.linked, dt);
  }
}

let _cargoIdSeq = 1;
let _meterClock = 0;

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
  const meters = [];
  for (const c of kids) {
    const id = c.userData?.buildingId;
    if (id === "conveyor" && c.userData.beltRecord) belts.push(c);
    else if (id === "furnace" || id === "craftingTable") machines.push(c);
    else if (id === "beltMeter") meters.push(c);
  }

  // Move cargo first so drop slots can free up before claws decide
  updateBeltCargo(placedRoot, belts, dt);
  for (const m of machines) updateOneLoader(m, placedRoot, belts, dt);

  _meterClock += Math.max(0, dt);
  for (const m of meters) updateOneBeltMeter(m, placedRoot, belts, _meterClock, dt);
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

/** 测速仪 — 贴传送带放置，统计最近 1 秒通过的货物个数 */
export function makeBeltMeter() {
  const g = new THREE.Group();
  g.name = "beltMeter";
  g.userData.buildingId = "beltMeter";
  g.userData.label = "测速仪";

  const body = mat(C.panel, { metalness: 0.4, roughness: 0.45 });
  const frame = mat(C.accent, { metalness: 0.45, roughness: 0.4 });
  const dark = mat(C.ironDark, { metalness: 0.5, roughness: 0.4 });
  const eye = matGlow(C.cyan, { emissive: C.cyan, nightMax: 0.55, roughness: 0.25 });

  // Hex pad
  add(g, mesh(hexPrism(), body), 0, 0.03, 0, 0.72, 0.06, 0.72);
  add(g, mesh(hexRing(), frame), 0, 0.065, 0, 0.74, 0.02, 0.74);

  // Head yaws toward the adjacent belt (+Z = sensor direction)
  const head = new THREE.Group();
  head.name = "meterHead";
  g.add(head);
  add(head, mesh(box(), dark), 0, 0.28, -0.06, 0.1, 0.44, 0.1);
  add(head, mesh(box(), frame), 0, 0.48, 0.12, 0.06, 0.06, 0.36);
  add(head, mesh(cyl(10), eye), 0, 0.48, 0.32, 0.09, 0.08, 0.09).rotation.x = Math.PI / 2;

  // Readout panel (canvas)
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const panelMat = new THREE.MeshBasicMaterial({
    map: tex,
    toneMapped: false,
  });
  const panel = mesh(box(), panelMat);
  panel.position.set(0, 0.34, -0.14);
  panel.scale.set(0.42, 0.22, 0.02);
  panel.rotation.x = -0.35;
  head.add(panel);

  g.userData.footprint = 1;
  g.userData.meter = {
    canvas,
    ctx,
    tex,
    panel,
    head,
    passes: [],
    seen: new Map(),
    rate: 0,
    label: "—",
    gateZ: 0,
    belt: null,
    rec: null,
  };
  paintMeterPanel(g.userData.meter, "—", "个/秒");
  return g;
}

function paintMeterPanel(meter, main, sub) {
  const { ctx, tex, canvas } = meter;
  if (!ctx) return;
  const key = main + "|" + sub;
  if (meter.label === key) return;
  ctx.fillStyle = "#070c12";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#2a6a7a";
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  ctx.fillStyle = "#4ec8e0";
  ctx.font = "bold 56px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(main, canvas.width * 0.5, canvas.height * 0.4);
  ctx.fillStyle = "#9aabba";
  ctx.font = "22px Figtree, system-ui, sans-serif";
  ctx.fillText(sub, canvas.width * 0.5, canvas.height * 0.78);
  tex.needsUpdate = true;
  meter.label = key;
}

function aimMeterAtBelt(building, meter, rec) {
  if (!meter.head) return;
  _ioA.copy(rec.a).add(rec.b).multiplyScalar(0.5);
  _ioInvQ.copy(building.quaternion).invert();
  _ioB.copy(_ioA).sub(building.position).applyQuaternion(_ioInvQ);
  const sc = building.scale.x || 1;
  _ioB.multiplyScalar(1 / sc);
  _ioC.set(_ioB.x, 0, _ioB.z);
  if (_ioC.lengthSq() < 1e-8) return;
  _ioC.normalize();
  meter.head.rotation.y = Math.atan2(_ioC.x, _ioC.z);
}

/**
 * Belt theoretical max (items/sec). Cruise is tuned so saturated flow ≈ BELT_TARGET_RATE
 * on every edge (local Z speed = rate × pitchInZ).
 */
function beltTheoMaxRate(rec) {
  const pz = pitchInZ(rec);
  if (!(pz > 1e-8)) return 0;
  return BELT_TARGET_RATE;
}

/**
 * Instant flux from convoy geometry: (gaps / span) × local speed × moving fraction.
 * Stable on a packed moving belt; null when too few samples.
 */
function estimateDensityRate(list, rec) {
  const zs = [];
  let movingN = 0;
  for (const c of list) {
    if (!c.mesh?.parent || c.mode === "corner") continue;
    if (!sameBeltRec(c.rec, rec)) continue;
    zs.push(c.z);
    if (c.moving !== false) movingN++;
  }
  if (zs.length < 2) return null;
  const pz = pitchInZ(rec);
  zs.sort((a, b) => a - b);
  const span = zs[zs.length - 1] - zs[0];
  if (!(span > pz * 0.45)) return null;
  const dens = (zs.length - 1) / span;
  // Use actual cruise so warmup tracks gate crossings (gain included)
  return dens * beltCruiseRate() * pz * (movingN / zs.length);
}

/**
 * Throughput meter: inter-arrival crossings (accurate) + density assist (stable),
 * slow EMA + display hysteresis so the panel doesn't flicker every frame.
 */
function updateOneBeltMeter(building, placedRoot, belts, now, dt = 1 / 60) {
  const meter = building.userData.meter;
  if (!meter) return;
  if (meter.smoothRate == null) meter.smoothRate = 0;
  if (meter.lastZ == null) meter.lastZ = new Map();
  if (!meter.passes) meter.passes = [];

  const hit = findAdjacentBelt(building, belts);
  if (!hit) {
    meter.belt = null;
    meter.rec = null;
    meter.lastZ.clear();
    meter.passes.length = 0;
    meter.rate = 0;
    meter.smoothRate = 0;
    meter._disp = null;
    paintMeterPanel(meter, "—", "无传送带");
    return;
  }

  const { belt, rec } = hit;
  aimMeterAtBelt(building, meter, rec);
  if (meter.belt !== belt || meter.rec !== rec) {
    meter.belt = belt;
    meter.rec = rec;
    meter.lastZ.clear();
    meter.passes.length = 0;
    meter.smoothRate = 0;
    meter._disp = null;
    meter._uiAt = 0;
  }

  const theo = beltTheoMaxRate(rec);
  const gateZ = 0;
  const list = placedRoot.userData.beltCargo || [];
  const alive = new Set();

  for (const c of list) {
    if (!c.mesh?.parent || c.mode === "corner") continue;
    if (!sameBeltRec(c.rec, rec)) continue;
    if (c._cargoId == null) c._cargoId = _cargoIdSeq++;
    alive.add(c._cargoId);

    const forward = c.forward !== false;
    const prev = meter.lastZ.get(c._cargoId);
    if (prev != null && Number.isFinite(prev)) {
      const crossed = forward ? prev < gateZ && c.z >= gateZ : prev > gateZ && c.z <= gateZ;
      if (crossed) {
        const denom = c.z - prev;
        const frac =
          Math.abs(denom) > 1e-9 ? THREE.MathUtils.clamp((gateZ - prev) / denom, 0, 1) : 1;
        meter.passes.push(now - Math.max(0, dt) * (1 - frac));
      }
    }
    meter.lastZ.set(c._cargoId, c.z);
  }
  for (const id of [...meter.lastZ.keys()]) {
    if (!alive.has(id)) meter.lastZ.delete(id);
  }

  // Keep ~2.5s of crossings; rate = (n−1)/Δt avoids ±1 jumps from a fixed window edge
  const windowSec = 2.5;
  while (meter.passes.length && meter.passes[0] < now - windowSec) meter.passes.shift();

  let gateRate = 0;
  if (meter.passes.length >= 2) {
    const dur = meter.passes[meter.passes.length - 1] - meter.passes[0];
    if (dur > 1e-3) gateRate = (meter.passes.length - 1) / dur;
  }

  // No recent crossing → pull toward 0 (stopped / starved). Threshold > 2× pitch
  // period so a single junction hiccup doesn't crush a healthy ~6/s reading.
  const sinceLast = meter.passes.length ? now - meter.passes[meter.passes.length - 1] : Infinity;
  if (sinceLast > 0.9) {
    const stall = 1 / Math.max(sinceLast, 1e-3);
    gateRate = meter.passes.length ? Math.min(gateRate, stall) : 0;
  }

  // Gate inter-arrival is ground truth; density only warms up before enough passes
  const dens = estimateDensityRate(list, rec);
  let raw = gateRate;
  if (meter.passes.length < 3 && dens != null) {
    raw = meter.passes.length < 2 ? dens : gateRate * 0.6 + dens * 0.4;
  }

  const tau = 0.85;
  const a = 1 - Math.exp(-Math.max(1e-3, dt) / tau);
  meter.smoothRate += (raw - meter.smoothRate) * a;
  meter.rate = meter.smoothRate;

  // Throttle panel + hysteresis so 5.9↔6.0 doesn't flicker
  if (meter._uiAt != null && now - meter._uiAt < 0.12) return;
  meter._uiAt = now;

  let shown = meter.smoothRate;
  if (meter._disp != null && Math.abs(shown - meter._disp) < 0.15) {
    shown = meter._disp;
  } else {
    shown = Math.round(shown * 10) / 10;
    meter._disp = shown;
  }

  const main = shown < 0.05 ? "0.0" : shown < 10 ? shown.toFixed(1) : String(Math.round(shown));
  const sub = `个/秒 · 带上限${theo < 10 ? theo.toFixed(1) : Math.round(theo)}`;
  paintMeterPanel(meter, main, sub);
}

export const BUILDING_CATALOG = [
  { id: "furnace", label: "电弧熔炉", kind: "smelter", build: makeFurnace },
  { id: "craftingTable", label: "制造台", kind: "assembler", build: makeCraftingTable },
  { id: "beltMeter", label: "测速仪", kind: "sensor", build: makeBeltMeter },
  { id: "conveyor", label: "传送带", kind: "belt", build: makeConveyorBelt },
];

export function createBuilding(id) {
  const entry = BUILDING_CATALOG.find((b) => b.id === id);
  if (!entry) return null;
  return entry.build();
}

/** Debug: pack every belt solid at pitch — meter should read ≈ beltTheoMaxRate. */
export function stressFillBelts(placedRoot) {
  if (!placedRoot) return { filled: 0, theo: [] };
  if (!placedRoot.userData.beltCargo) placedRoot.userData.beltCargo = [];
  const list = placedRoot.userData.beltCargo;
  // Clear existing cargo
  for (const c of [...list]) {
    c.mesh?.parent?.remove(c.mesh);
  }
  list.length = 0;

  const report = [];
  let filled = 0;
  for (const child of placedRoot.children) {
    if (child.userData?.buildingId !== "conveyor" || !child.userData.beltRecord) continue;
    const rec = child.userData.beltRecord;
    const pz = pitchInZ(rec);
    const size = cargoSizeForBelt(rec);
    const theo = beltTheoMaxRate(rec);
    for (let z = -0.45; z <= 0.42 + 1e-6; z += pz) {
      const meshObj = makeCargoMesh(false);
      meshObj.scale.setScalar(size);
      placedRoot.add(meshObj);
      placeCargoOnBelt(meshObj, child, rec, z, size, true);
      list.push({
        mesh: meshObj,
        belt: child,
        rec,
        slot: zToSlot(rec, z),
        z,
        targetSlot: zToSlot(rec, z),
        moving: true,
        forward: true,
        hot: false,
        size,
        _cargoId: _cargoIdSeq++,
      });
      filled++;
    }
    report.push({ theo: +theo.toFixed(2), pitchZ: +pz.toFixed(4) });
  }
  return { filled, theo: report };
}

export function getBeltSpeedZ() {
  return BELT_TARGET_RATE;
}
