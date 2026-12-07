import * as THREE from "three";

/**
 * Super Christmas Tree — organic, irregular, dense low-poly detail.
 * Height ≈ 0.75 × planet diameter.
 * Philosophy: many cheap sprays / needles / ornaments > few smooth cones.
 */

const C = {
  pineDeep: 0x0c2e22,
  pine: 0x164a36,
  pineMid: 0x1f6b4d,
  pineLite: 0x2a8a62,
  pineTip: 0x3aa87a,
  pineYellow: 0x4a7a45,
  snow: 0xfffdf8,
  cream: 0xf7f1e6,
  cranberry: 0x8e1f32,
  berry: 0xd62839,
  gold: 0xc9a227,
  goldLite: 0xf2d56b,
  goldDeep: 0xa67c1a,
  cocoa: 0x3d2a20,
  cocoaLite: 0x6e4f3a,
  ice: 0xb9e8f5,
  mint: 0x8fd6b5,
  violet: 0xa78bdb,
  rose: 0xf0a6b8,
  copper: 0xc47b5a,
};

// Shared low-poly geometries (cloned via mesh, shared buffers)
const GEO = {
  cone3: new THREE.ConeGeometry(1, 1, 3),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  cone5: new THREE.ConeGeometry(1, 1, 5),
  sph6: new THREE.SphereGeometry(1, 6, 5),
  sph5: new THREE.SphereGeometry(1, 5, 4),
  box: new THREE.BoxGeometry(1, 1, 1),
  ico: new THREE.IcosahedronGeometry(1, 0),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
};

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

function mesh(geometry, material) {
  return new THREE.Mesh(geometry, material);
}

/** Tiny seeded RNG */
function makeRng(seed) {
  let s = (seed * 10000) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function jitter(rng, amount) {
  return (rng() - 0.5) * 2 * amount;
}

/**
 * One foliage spray: blunt low-poly leaflets (short + fat, not needle tips).
 */
function makeSpray(pineMats, scale, rng) {
  const g = new THREE.Group();
  const leaflets = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < leaflets; i++) {
    const kind = rng();
    const pine = pineMats[Math.floor(rng() * pineMats.length)];
    let n;
    if (kind > 0.55) {
      // Soft blob leaf
      n = mesh(GEO.sph5, pine);
      const w = scale * (0.28 + rng() * 0.22);
      const h = scale * (0.22 + rng() * 0.18);
      n.scale.set(w, h, w * (0.75 + rng() * 0.3));
      n.position.y = h * 0.35;
    } else if (kind > 0.25) {
      // Truncated stubby cone (wide base, short height)
      n = mesh(rng() > 0.5 ? GEO.cone4 : GEO.cone5, pine);
      const len = scale * (0.28 + rng() * 0.32);
      const fat = scale * (0.22 + rng() * 0.2);
      n.scale.set(fat, len, fat);
      n.position.y = len * 0.25;
    } else {
      // Flat paddle / pad
      n = mesh(GEO.box, pine);
      n.scale.set(
        scale * (0.22 + rng() * 0.2),
        scale * (0.1 + rng() * 0.08),
        scale * (0.28 + rng() * 0.22)
      );
      n.position.y = scale * 0.12;
    }
    n.rotation.z = jitter(rng, 0.45);
    n.rotation.x = jitter(rng, 0.4);
    n.rotation.y = rng() * Math.PI * 2;
    g.add(n);
  }
  if (rng() > 0.55) {
    const snow = mesh(GEO.sph5, mat(C.snow, { roughness: 0.9, flatShading: true }));
    snow.scale.setScalar(scale * (0.1 + rng() * 0.12));
    snow.position.set(jitter(rng, scale * 0.15), scale * 0.28, jitter(rng, scale * 0.15));
    g.add(snow);
  }
  return g;
}

function makeStar(size, goldMat, glowMat, rng) {
  const g = new THREE.Group();
  const core = mesh(GEO.ico, glowMat);
  core.scale.setScalar(size * 0.35);
  g.add(core);

  const spikes = 7 + Math.floor(rng() * 3);
  for (let i = 0; i < spikes; i++) {
    const spike = mesh(GEO.cone4, i % 2 ? glowMat : goldMat);
    const len = size * (0.55 + rng() * 0.7);
    spike.scale.set(size * 0.08, len, size * 0.08);
    const a = (i / spikes) * Math.PI * 2 + jitter(rng, 0.2);
    const elev = jitter(rng, 0.45);
    const dir = new THREE.Vector3(
      Math.cos(a) * Math.cos(elev),
      Math.sin(elev) * 0.8 + 0.25,
      Math.sin(a) * Math.cos(elev)
    ).normalize();
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    spike.position.copy(dir.multiplyScalar(size * (0.15 + rng() * 0.12)));
    g.add(spike);
  }
  return g;
}

function makeTinyOrnament(spec, size, goldMat, rng) {
  const g = new THREE.Group();
  const bodyGeo = rng() > 0.6 ? GEO.ico : rng() > 0.4 ? GEO.sph5 : GEO.sph6;
  const body = mesh(bodyGeo, spec.mat);
  if (rng() > 0.7) body.scale.set(1, 1.35 + rng() * 0.3, 1);
  body.scale.multiplyScalar(size);
  g.add(body);

  if (rng() > 0.35) {
    const cap = mesh(GEO.cyl6, goldMat);
    cap.scale.set(size * 0.35, size * 0.25, size * 0.35);
    cap.position.y = size * 0.85;
    g.add(cap);
  }
  return g;
}

function makeGift(w, h, d, bodyMat, ribbonMat, rng) {
  const g = new THREE.Group();
  const box = mesh(GEO.box, bodyMat);
  box.scale.set(w, h, d);
  box.position.y = h * 0.5;
  g.add(box);
  const rib = mesh(GEO.box, ribbonMat);
  rib.scale.set(w * 0.14, h * 1.02, d * 1.01);
  rib.position.y = h * 0.5;
  g.add(rib);
  if (rng() > 0.3) {
    const bow = mesh(GEO.sph5, ribbonMat);
    bow.scale.set(w * 0.25, w * 0.12, w * 0.18);
    bow.position.y = h * 1.05;
    g.add(bow);
  }
  return g;
}

/** Tiny sequins that continuously spray outward from the canopy. */
function makeGlitterSpray(treeHeight, foliageStart, foliageEnd, rng) {
  const count = 120;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const ages = new Float32Array(count);
  const lifetimes = new Float32Array(count);

  const palette = [
    new THREE.Color(0xfff3a0),
    new THREE.Color(0xff8dc6),
    new THREE.Color(0x7ec8ff),
    new THREE.Color(0xff6b7a),
    new THREE.Color(0xb8f5e0),
    new THREE.Color(0xe6c35c),
    new THREE.Color(0xffffff),
    new THREE.Color(0xa78bdb),
  ];

  function respawn(i) {
    const t = 0.12 + rng() * 0.75;
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius = canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.55 + rng() * 0.35);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * radius;

    const outward = new THREE.Vector3(
      Math.cos(angle),
      0.15 + rng() * 0.55,
      Math.sin(angle)
    ).normalize();
    const speed = treeHeight * (0.18 + rng() * 0.35);
    velocities[i * 3] = outward.x * speed;
    velocities[i * 3 + 1] = outward.y * speed * (0.7 + rng() * 0.6);
    velocities[i * 3 + 2] = outward.z * speed;

    ages[i] = 0;
    lifetimes[i] = 0.9 + rng() * 1.6;

    const c = palette[Math.floor(rng() * palette.length)];
    const bright = 0.75 + rng() * 0.25;
    colors[i * 3] = c.r * bright;
    colors[i * 3 + 1] = c.g * bright;
    colors[i * 3 + 2] = c.b * bright;
  }

  for (let i = 0; i < count; i++) {
    respawn(i);
    ages[i] = rng() * lifetimes[i]; // stagger
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const matPts = new THREE.PointsMaterial({
    size: treeHeight * 0.018,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, matPts);
  points.name = "treeGlitter";
  points.frustumCulled = false;

  return {
    points,
    positions,
    velocities,
    ages,
    lifetimes,
    respawn,
    count,
    treeHeight,
  };
}

/**
 * Irregular canopy shell point — radius wobbles with height and angle.
 */
function canopyRadius(treeHeight, t, angle, rngNoise) {
  const skirt = Math.pow(1 - t, 1.05);
  let r = treeHeight * (0.02 + 0.29 * skirt);
  // Lobes / flat sides
  r *= 1 + Math.sin(angle * 3.0 + t * 4.0) * 0.08;
  r *= 1 + Math.cos(angle * 5.0 - t * 2.5) * 0.05;
  r *= 1 + rngNoise * 0.18;
  return Math.max(treeHeight * 0.02, r);
}

export function createMegaChristmasTree({
  planetRadius = 1.15,
  heightRatio = 0.75,
  axis = new THREE.Vector3(0.08, 0.98, 0.12),
  seed = 42,
} = {}) {
  const rng = makeRng(seed);
  const ax = axis.clone().normalize();
  const treeHeight = planetRadius * 2 * heightRatio;
  const root = new THREE.Group();
  root.name = "megaChristmasTree";
  const tree = new THREE.Group();
  const lights = [];
  const twinkleMats = [];

  const pineMats = [
    mat(C.pineDeep),
    mat(C.pine),
    mat(C.pineMid),
    mat(C.pineLite),
    mat(C.pineTip),
    mat(C.pineYellow, { roughness: 0.65 }),
  ];
  const snowMat = mat(C.snow, { roughness: 0.92 });
  const trunkMat = mat(C.cocoa, { roughness: 0.85 });
  const goldMat = mat(C.gold, {
    metalness: 0.75,
    roughness: 0.28,
    emissive: C.gold,
    emissiveIntensity: 0.16,
    flatShading: false,
  });
  const goldLiteMat = mat(C.goldLite, {
    metalness: 0.7,
    roughness: 0.25,
    emissive: C.goldLite,
    emissiveIntensity: 0.25,
    flatShading: false,
  });

  // ——— Base (keep simple but slightly irregular) ———
  const pot = mesh(GEO.cyl6, mat(C.cranberry, { roughness: 0.45, metalness: 0.1, flatShading: false }));
  pot.scale.set(treeHeight * 0.11, treeHeight * 0.08, treeHeight * 0.105);
  pot.position.y = treeHeight * 0.05;
  pot.rotation.y = rng() * 0.5;
  tree.add(pot);

  const potRim = mesh(GEO.cyl6, goldMat);
  potRim.scale.set(treeHeight * 0.118, treeHeight * 0.012, treeHeight * 0.112);
  potRim.position.y = treeHeight * 0.095;
  tree.add(potRim);

  // Crooked trunk segments
  let trunkY = treeHeight * 0.08;
  let leanX = 0;
  let leanZ = 0;
  for (let i = 0; i < 5; i++) {
    const segH = treeHeight * (0.035 + rng() * 0.02);
    const r0 = treeHeight * (0.032 - i * 0.003);
    const seg = mesh(GEO.cyl6, i % 2 ? trunkMat : mat(C.cocoaLite, { roughness: 0.88 }));
    leanX += jitter(rng, 0.012);
    leanZ += jitter(rng, 0.012);
    seg.scale.set(r0, segH, r0 * (0.9 + rng() * 0.2));
    seg.position.set(leanX * treeHeight, trunkY + segH * 0.5, leanZ * treeHeight);
    seg.rotation.z = leanX * 1.2;
    seg.rotation.x = -leanZ * 1.2;
    tree.add(seg);
    trunkY += segH * 0.92;
  }

  // ——— Main canopy: many irregular sprays instead of smooth cones ———
  const foliageStart = treeHeight * 0.16;
  const foliageEnd = treeHeight * 0.9;

  // Sparse structural volumes — rounded / squat, not sharp cones
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const y = foliageStart + (foliageEnd - foliageStart) * t + jitter(rng, treeHeight * 0.015);
    const angleBias = rng() * Math.PI * 2;
    const noise = jitter(rng, 1);
    const radius = canopyRadius(treeHeight, t, angleBias, noise);
    const h = treeHeight * (0.055 + (1 - t) * 0.03 + rng() * 0.015);
    const body =
      rng() > 0.4
        ? mesh(GEO.sph6, pineMats[Math.floor(rng() * pineMats.length)])
        : mesh(GEO.cone5, pineMats[Math.floor(rng() * pineMats.length)]);
    // Squash so silhouette is blunt
    body.scale.set(radius * 1.05, h, radius * (0.9 + rng() * 0.2));
    body.position.set(
      jitter(rng, treeHeight * 0.025),
      y,
      jitter(rng, treeHeight * 0.025)
    );
    body.rotation.y = rng() * Math.PI * 2;
    body.rotation.z = jitter(rng, 0.1);
    body.rotation.x = jitter(rng, 0.08);
    tree.add(body);
  }

  // Dense branch sprays — the leaf detail
  const sprayCount = 280;
  for (let i = 0; i < sprayCount; i++) {
    const t = Math.pow(rng(), 0.85); // denser near bottom
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const noise = jitter(rng, 1);
    let radius = canopyRadius(treeHeight, t, angle, noise);
    // Pull some sprays inward / push outward for ragged edge
    radius *= 0.55 + rng() * 0.55;

    const sprayScale = treeHeight * (0.035 + (1 - t) * 0.045 + rng() * 0.025);
    const spray = makeSpray(pineMats, sprayScale, rng);

    // Orient spray roughly outward + droop
    const outward = new THREE.Vector3(Math.cos(angle), -0.15 - rng() * 0.35, Math.sin(angle)).normalize();
    spray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), outward);
    spray.rotateY(rng() * Math.PI * 2);
    spray.position.set(
      Math.cos(angle) * radius + jitter(rng, treeHeight * 0.01),
      y + jitter(rng, treeHeight * 0.01),
      Math.sin(angle) * radius + jitter(rng, treeHeight * 0.01)
    );
    tree.add(spray);
  }

  // Extra tip needles near crown (messy tuft)
  for (let i = 0; i < 50; i++) {
    const spray = makeSpray(pineMats, treeHeight * (0.03 + rng() * 0.04), rng);
    const a = rng() * Math.PI * 2;
    const r = rng() * treeHeight * 0.06;
    spray.position.set(Math.cos(a) * r, treeHeight * (0.86 + rng() * 0.08), Math.sin(a) * r);
    spray.rotation.set(jitter(rng, 0.8), rng() * Math.PI * 2, jitter(rng, 0.8));
    tree.add(spray);
  }

  // Snow clumps — scattered, irregular
  for (let i = 0; i < 90; i++) {
    const t = rng();
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius = canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.4 + rng() * 0.5);
    const flake = mesh(GEO.sph5, snowMat);
    const s = treeHeight * (0.012 + rng() * 0.025);
    flake.scale.set(s * (1.2 + rng()), s * (0.3 + rng() * 0.3), s * (1 + rng()));
    flake.position.set(Math.cos(angle) * radius, y + jitter(rng, 0.02), Math.sin(angle) * radius);
    flake.rotation.set(rng(), rng(), rng());
    tree.add(flake);
  }

  // ——— Ornaments: many small low-poly ———
  const ornamentColors = [
    { c: C.cranberry, e: 0.14, m: 0.45 },
    { c: C.gold, e: 0.2, m: 0.75 },
    { c: C.cream, e: 0.04, m: 0.2 },
    { c: C.berry, e: 0.16, m: 0.4 },
    { c: C.ice, e: 0.25, m: 0.35 },
    { c: C.mint, e: 0.1, m: 0.3 },
    { c: C.violet, e: 0.12, m: 0.35 },
    { c: C.goldLite, e: 0.22, m: 0.7 },
    { c: C.rose, e: 0.1, m: 0.25 },
    { c: C.copper, e: 0.12, m: 0.6 },
  ];

  for (let i = 0; i < 160; i++) {
    const t = 0.05 + rng() * 0.88;
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius =
      canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.5 + rng() * 0.45);
    const spec = ornamentColors[Math.floor(rng() * ornamentColors.length)];
    const oMat = mat(spec.c, {
      metalness: spec.m,
      roughness: 0.3,
      emissive: spec.c,
      emissiveIntensity: spec.e,
      flatShading: true,
    });
    twinkleMats.push(oMat);
    const size = treeHeight * (0.008 + rng() * 0.014);
    const orn = makeTinyOrnament({ mat: oMat }, size, goldMat, rng);
    orn.position.set(
      Math.cos(angle) * radius,
      y + jitter(rng, treeHeight * 0.008),
      Math.sin(angle) * radius
    );
    orn.rotation.set(jitter(rng, 0.5), rng() * Math.PI * 2, jitter(rng, 0.4));
    tree.add(orn);
  }

  // Tiny blunt protrusions / pine cones (no sharp sticks)
  for (let i = 0; i < 70; i++) {
    const t = rng();
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius = canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.7 + rng() * 0.35);
    const dir = new THREE.Vector3(Math.cos(angle), -0.15 - rng() * 0.3, Math.sin(angle)).normalize();
    const nub = mesh(
      rng() > 0.5 ? GEO.sph5 : GEO.cone4,
      pineMats[Math.floor(rng() * 3)]
    );
    const len = treeHeight * (0.018 + rng() * 0.028);
    const fat = treeHeight * (0.01 + rng() * 0.012);
    nub.scale.set(fat, len * 0.7, fat);
    nub.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    nub.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    tree.add(nub);

    if (rng() > 0.55) {
      const cone = mesh(GEO.sph5, mat(C.cocoaLite, { roughness: 0.8 }));
      cone.scale.set(len * 0.35, len * 0.45, len * 0.35);
      cone.position.copy(nub.position).addScaledVector(dir, len * 0.45);
      tree.add(cone);
    }
  }

  // ——— Fairy lights: denser colorful strands + scattered bulbs ———
  const bulbColors = [
    0xff6b7a, 0xffd56a, 0x7ec8ff, 0xff9f6b, 0xb8f5e0, 0xff8dc6, 0xe6c35c,
    0xa78bdb, 0x5ce1e6, 0xff4d6d, 0xfff3a0, 0x7bf1a8,
  ];
  for (let strand = 0; strand < 7; strand++) {
    let angle = rng() * Math.PI * 2;
    for (let i = 0; i < 70; i++) {
      const t = i / 70 + jitter(rng, 0.01);
      const y = foliageStart + (foliageEnd - foliageStart) * Math.min(0.98, Math.max(0, t));
      angle += 0.28 + rng() * 0.5;
      const radius =
        canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.72 + rng() * 0.35);
      const col = bulbColors[Math.floor(rng() * bulbColors.length)];
      const bMat = mat(col, {
        emissive: col,
        emissiveIntensity: 0.95,
        roughness: 0.3,
        metalness: 0.12,
        flatShading: true,
      });
      twinkleMats.push(bMat);
      const bulb = mesh(GEO.sph5, bMat);
      bulb.scale.setScalar(treeHeight * (0.005 + rng() * 0.004));
      bulb.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      tree.add(bulb);
    }
  }

  // Extra loose bulbs nestled in foliage
  for (let i = 0; i < 90; i++) {
    const t = 0.05 + rng() * 0.9;
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius =
      canopyRadius(treeHeight, t, angle, jitter(rng, 1)) * (0.45 + rng() * 0.5);
    const col = bulbColors[Math.floor(rng() * bulbColors.length)];
    const bMat = mat(col, {
      emissive: col,
      emissiveIntensity: 1.05,
      roughness: 0.28,
      metalness: 0.15,
      flatShading: true,
    });
    twinkleMats.push(bMat);
    const bulb = mesh(rng() > 0.5 ? GEO.ico : GEO.sph5, bMat);
    bulb.scale.setScalar(treeHeight * (0.006 + rng() * 0.005));
    bulb.position.set(
      Math.cos(angle) * radius,
      y + jitter(rng, treeHeight * 0.01),
      Math.sin(angle) * radius
    );
    tree.add(bulb);
  }

  // Few real lights only — emissive bulbs carry the look
  for (let i = 0; i < 3; i++) {
    const t = 0.2 + i * 0.25;
    const y = foliageStart + (foliageEnd - foliageStart) * t;
    const angle = rng() * Math.PI * 2;
    const radius = canopyRadius(treeHeight, t, angle, 0) * 0.35;
    const col = bulbColors[i % bulbColors.length];
    const pl = new THREE.PointLight(col, 0.4, treeHeight * 0.9, 2);
    pl.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    tree.add(pl);
    lights.push(pl);
  }

  // ——— Confetti / sequin spray (outward glitter) ———
  const glitter = makeGlitterSpray(treeHeight, foliageStart, foliageEnd, rng);
  tree.add(glitter.points);
  root.userData.glitter = glitter;

  // ——— Star ———
  const starGlow = mat(C.goldLite, {
    metalness: 0.8,
    roughness: 0.2,
    emissive: C.goldLite,
    emissiveIntensity: 0.7,
    flatShading: false,
  });
  twinkleMats.push(starGlow);
  const star = makeStar(treeHeight * 0.065, goldMat, starGlow, rng);
  star.position.set(
    jitter(rng, treeHeight * 0.01),
    treeHeight * (0.93 + rng() * 0.02),
    jitter(rng, treeHeight * 0.01)
  );
  star.rotation.z = jitter(rng, 0.15);
  tree.add(star);

  const starLight = new THREE.PointLight(0xffe6a0, 1.5, treeHeight * 1.7, 2);
  starLight.position.y = treeHeight * 0.95;
  tree.add(starLight);
  lights.push(starLight);

  // ——— Base skirt cover: gifts / candy / bows hide the bottom foliage “cap” ———
  const giftMats = [
    mat(C.cranberry),
    mat(C.cream),
    mat(C.berry),
    mat(C.pineMid),
    mat(C.violet),
    mat(C.rose),
    mat(C.ice),
    mat(C.mint),
    mat(C.goldDeep, { metalness: 0.4, roughness: 0.4 }),
  ];
  const ribbonMats = [goldMat, mat(C.cranberry), mat(C.berry), snowMat, mat(C.rose)];

  // Dense gift ring under the lowest canopy
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + jitter(rng, 0.2);
    const r = treeHeight * (0.14 + rng() * 0.12 + (i % 3) * 0.02);
    const w = treeHeight * (0.045 + rng() * 0.06);
    const h = w * (0.55 + rng() * 0.7);
    const gift = makeGift(
      w,
      h,
      w * (0.75 + rng() * 0.4),
      giftMats[i % giftMats.length],
      ribbonMats[i % ribbonMats.length],
      rng
    );
    // Stack some higher to climb into the foliage skirt
    const lift = treeHeight * (0.02 + (i % 4 === 0 ? 0.04 : 0) + rng() * 0.03);
    gift.position.set(Math.cos(a) * r, lift, Math.sin(a) * r);
    gift.rotation.y = rng() * Math.PI * 2;
    gift.rotation.z = jitter(rng, 0.18);
    gift.rotation.x = jitter(rng, 0.1);
    tree.add(gift);
  }

  // Inner cluster right against the trunk / pot
  for (let i = 0; i < 10; i++) {
    const a = rng() * Math.PI * 2;
    const r = treeHeight * (0.05 + rng() * 0.08);
    const w = treeHeight * (0.035 + rng() * 0.045);
    const gift = makeGift(
      w,
      w * (0.7 + rng() * 0.5),
      w * (0.8 + rng() * 0.35),
      giftMats[(i + 3) % giftMats.length],
      ribbonMats[(i + 1) % ribbonMats.length],
      rng
    );
    gift.position.set(Math.cos(a) * r, treeHeight * (0.03 + rng() * 0.05), Math.sin(a) * r);
    gift.rotation.y = rng() * Math.PI * 2;
    gift.rotation.z = jitter(rng, 0.2);
    tree.add(gift);
  }

  // Candy canes around the skirt
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + jitter(rng, 0.35);
    const cane = new THREE.Group();
    const segs = 8 + Math.floor(rng() * 4);
    for (let k = 0; k < segs; k++) {
      const bead = mesh(GEO.sph5, k % 2 ? mat(C.cranberry) : snowMat);
      const bend = k > segs * 0.65 ? ((k / segs - 0.65) / 0.35) * 1.1 : 0;
      bead.scale.setScalar(treeHeight * (0.009 + rng() * 0.004));
      bead.position.set(
        Math.sin(bend) * treeHeight * 0.03,
        k * treeHeight * 0.014,
        0
      );
      cane.add(bead);
    }
    cane.position.set(
      Math.cos(a) * treeHeight * (0.16 + rng() * 0.08),
      treeHeight * (0.02 + rng() * 0.03),
      Math.sin(a) * treeHeight * (0.16 + rng() * 0.08)
    );
    cane.rotation.y = -a + jitter(rng, 0.5);
    cane.rotation.z = jitter(rng, 0.25);
    cane.rotation.x = jitter(rng, 0.15);
    tree.add(cane);
  }

  // Ornament / bow blobs stuffed into the bottom foliage gap
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const r = treeHeight * (0.12 + rng() * 0.16);
    const y = treeHeight * (0.08 + rng() * 0.12); // climbs into skirt
    const spec = ornamentColors[Math.floor(rng() * ornamentColors.length)];
    const oMat = mat(spec.c, {
      metalness: spec.m,
      roughness: 0.35,
      emissive: spec.c,
      emissiveIntensity: spec.e * 0.8,
      flatShading: true,
    });
    twinkleMats.push(oMat);
    const size = treeHeight * (0.012 + rng() * 0.02);
    const orn = makeTinyOrnament({ mat: oMat }, size, goldMat, rng);
    orn.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    orn.rotation.set(jitter(rng, 0.6), rng() * Math.PI * 2, jitter(rng, 0.5));
    tree.add(orn);
  }

  // Soft snow mounds around base (break the hard foliage rim)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + jitter(rng, 0.25);
    const mound = mesh(GEO.sph6, snowMat);
    const s = treeHeight * (0.04 + rng() * 0.05);
    mound.scale.set(s * (1.4 + rng()), s * (0.35 + rng() * 0.25), s * (1.2 + rng()));
    mound.position.set(
      Math.cos(a) * treeHeight * (0.13 + rng() * 0.1),
      treeHeight * (0.015 + rng() * 0.02),
      Math.sin(a) * treeHeight * (0.13 + rng() * 0.1)
    );
    tree.add(mound);
  }

  // Low ribbon / garland loops hugging the bottom canopy edge
  for (let loop = 0; loop < 2; loop++) {
    const y0 = treeHeight * (0.14 + loop * 0.05);
    const r0 = canopyRadius(treeHeight, 0.02 + loop * 0.04, 0, 0) * (0.85 + loop * 0.05);
    const bits = 28;
    for (let i = 0; i < bits; i++) {
      const a = (i / bits) * Math.PI * 2 + loop * 0.2;
      const bead = mesh(GEO.sph5, i % 3 === 0 ? goldLiteMat : mat(C.cranberry));
      bead.scale.setScalar(treeHeight * (0.006 + rng() * 0.005));
      bead.position.set(
        Math.cos(a) * r0 * (0.95 + rng() * 0.1),
        y0 + Math.sin(i * 0.9) * treeHeight * 0.01,
        Math.sin(a) * r0 * (0.95 + rng() * 0.1)
      );
      tree.add(bead);
    }
  }

  // Place on planet
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
  root.quaternion.copy(q);
  root.position.copy(ax).multiplyScalar(planetRadius * 0.98);
  root.add(tree);

  root.userData.lights = lights;
  root.userData.twinkleMats = twinkleMats;
  root.userData.treeHeight = treeHeight;
  root.userData.axis = ax;
  root.userData.star = star;
  // glitter already attached earlier if present

  return root;
}

export function updateMegaTree(tree, elapsed, dt = 1 / 60) {
  if (!tree?.userData) return;
  const { lights, twinkleMats, star, glitter } = tree.userData;

  if (lights) {
    lights.forEach((pl, i) => {
      const isStar = i === lights.length - 1;
      const pulse = 0.7 + Math.sin(elapsed * 2.1 + i * 0.85) * 0.3;
      pl.intensity = (isStar ? 1.4 : 0.28) * pulse;
    });
  }

  if (star) {
    star.rotation.y = elapsed * 0.2;
  }

  if (twinkleMats) {
    const n = twinkleMats.length;
    const start = Math.floor(elapsed * 28) % Math.max(1, n);
    for (let k = 0; k < 28; k++) {
      const m = twinkleMats[(start + k * 5) % n];
      if (!m) continue;
      const base =
        m.userData.baseEmissive ??
        (m.userData.baseEmissive = m.emissiveIntensity || 0.2);
      m.emissiveIntensity = base * (0.55 + Math.sin(elapsed * 2.8 + k * 0.7) * 0.45);
    }
  }

  if (glitter) {
    const { positions, velocities, ages, lifetimes, respawn, count, points } = glitter;
    const step = Math.min(0.05, Math.max(0.008, dt));
    for (let i = 0; i < count; i++) {
      ages[i] += step;
      if (ages[i] >= lifetimes[i]) {
        respawn(i);
        continue;
      }
      positions[i * 3] += velocities[i * 3] * step;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * step;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * step;
      // slight gravity / settle
      velocities[i * 3 + 1] -= glitter.treeHeight * 0.12 * step;
    }
    points.geometry.attributes.position.needsUpdate = true;
    if (points.material) {
      points.material.opacity = 0.75 + Math.sin(elapsed * 3.2) * 0.15;
    }
  }
}
