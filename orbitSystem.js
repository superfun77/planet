import * as THREE from "three";

/**
 * Earth-like heliocentric motion (sped up for viewing):
 * - Sun at origin
 * - Planet: elliptical orbit in the ecliptic (XZ), e≈0.0167, prograde
 * - Axial tilt ≈ 23.44°, spin about tilted axis (prograde)
 * - Moon: nearly circular orbit, i≈5.14° to ecliptic, ~13.4 orbits / year
 *
 * Time scale: 1 year = YEAR_SEC real seconds; 365.25 days / year.
 */

export const AXIAL_TILT = (23.44 * Math.PI) / 180;
export const MOON_INCLINATION = (5.14 * Math.PI) / 180;
export const EARTH_ECCENTRICITY = 0.0167;
/** Seconds per full revolution (year). Not realistic — kept very slow to read. */
export const YEAR_SEC = 4800;
/**
 * Seconds per full spin (day). Not realistic — kept very slow so surface is readable.
 */
export const DAY_SEC = 1200;
/** Sidereal months per year (~27.3 day period) — for moon motion */
export const MOON_ORBITS_PER_YEAR = 365.25 / 27.322;

const CX = {
  gold: 0xc9a227,
  goldLite: 0xf2d56b,
  cream: 0xf7f1e6,
  snow: 0xfffdf8,
  cranberry: 0x9b2335,
  berry: 0xd62839,
  pine: 0x1f4d3a,
  pineLite: 0x2d6a4f,
  cocoa: 0x5c4033,
  ice: 0xb8dce8,
  charcoal: 0x2a2430,
};

function matBasic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true,
    blending: opts.blending ?? THREE.NormalBlending,
    side: opts.side ?? THREE.FrontSide,
  });
}

function matStd(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.ei ?? 0,
    flatShading: true,
  });
}

function glowShell(radius, color, opacity) {
  return new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, 0),
    matBasic(color, {
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    })
  );
}

function addMesh(parent, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

/** Christmas sun — golden bauble + star spikes + holly + ribbon */
function makeSunVisual() {
  const g = new THREE.Group();
  g.name = "sun";

  // Core bauble
  addMesh(g, new THREE.IcosahedronGeometry(1.7, 0), matBasic(0xfff0b0));
  addMesh(
    g,
    new THREE.IcosahedronGeometry(1.55, 0),
    matBasic(CX.goldLite, { transparent: true, opacity: 0.65, depthWrite: false })
  );

  // Cap + hanging ring (ornament top)
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.55, 0.35, 6), matBasic(CX.gold), 0, 1.85, 0);
  addMesh(g, new THREE.TorusGeometry(0.35, 0.08, 5, 10), matBasic(CX.goldLite), 0, 2.2, 0).rotation.x =
    Math.PI / 2;

  // Candy-cane / gold star spikes around
  const spikeColors = [CX.gold, CX.goldLite, CX.cranberry, 0xffe29a];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const elev = (i % 2 === 0 ? 0.15 : -0.12) + (i % 3) * 0.04;
    const dir = new THREE.Vector3(
      Math.cos(a) * Math.cos(elev),
      Math.sin(elev),
      Math.sin(a) * Math.cos(elev)
    ).normalize();
    const spike = addMesh(
      g,
      new THREE.ConeGeometry(0.22, 1.6, 4),
      matBasic(spikeColors[i % spikeColors.length], {
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      0,
      0,
      0,
      1,
      1,
      1
    );
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    spike.position.copy(dir.clone().multiplyScalar(1.85));
  }

  // Holly on the cheek of the sun
  addMesh(g, new THREE.BoxGeometry(0.55, 0.18, 0.3), matBasic(CX.pine), 1.2, 0.4, 0.9);
  addMesh(g, new THREE.BoxGeometry(0.45, 0.16, 0.28), matBasic(CX.pineLite), 1.0, 0.55, 1.05);
  addMesh(g, new THREE.IcosahedronGeometry(0.2, 0), matBasic(CX.berry), 1.35, 0.5, 1.0);
  addMesh(g, new THREE.IcosahedronGeometry(0.16, 0), matBasic(CX.berry), 1.15, 0.35, 1.15);

  // Ribbon bow
  addMesh(g, new THREE.SphereGeometry(0.35, 6, 5), matBasic(CX.cranberry), -1.3, 0.9, 0.6, 1.4, 0.55, 0.5);
  addMesh(g, new THREE.SphereGeometry(0.35, 6, 5), matBasic(CX.cranberry), -1.0, 0.9, 0.75, 1.4, 0.55, 0.5);
  addMesh(g, new THREE.IcosahedronGeometry(0.22, 0), matBasic(CX.gold), -1.15, 0.9, 0.7);

  // Tiny gift charm dangling
  addMesh(g, new THREE.BoxGeometry(0.4, 0.35, 0.4), matBasic(CX.cranberry), 0.3, -2.0, 0);
  addMesh(g, new THREE.BoxGeometry(0.12, 0.4, 0.42), matBasic(CX.gold), 0.3, -2.0, 0);
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.04, 0.35, 4), matBasic(CX.gold), 0.3, -1.7, 0);

  g.add(glowShell(3.2, 0xffe29a, 0.2));
  g.add(glowShell(5.5, 0xffb45a, 0.07));
  return g;
}

/** Christmas moon — snowball + santa hat + gifts + tiny tree + fairy lights */
function makeMoonVisual(radius = 0.32) {
  const g = new THREE.Group();
  g.name = "moon";
  const R = radius;

  const body = addMesh(
    g,
    new THREE.IcosahedronGeometry(R, 0),
    matStd(0xf2f0ff, { roughness: 0.85, emissive: 0x4a3a60, ei: 0.1 })
  );
  g.add(glowShell(R * 1.4, 0xffc8e8, 0.1));

  // Cookie / candy craters
  const bits = [
    [0.55, 0.7, 0.35, CX.cream, 0.32],
    [-0.65, 0.35, 0.6, CX.gold, 0.26],
    [0.25, -0.55, 0.7, CX.cranberry, 0.22],
    [-0.4, -0.25, -0.8, CX.pineLite, 0.28],
    [0.7, 0.15, -0.4, CX.ice, 0.2],
    [-0.15, 0.8, -0.55, 0xff9ec8, 0.18],
  ];
  bits.forEach(([x, y, z, col, s]) => {
    const dir = new THREE.Vector3(x, y, z).normalize();
    const crater = addMesh(
      g,
      new THREE.CylinderGeometry(R * s, R * s * 0.9, R * 0.12, 5),
      matStd(col, { roughness: 0.7, metalness: col === CX.gold ? 0.5 : 0.05 }),
      0,
      0,
      0
    );
    crater.position.copy(dir.multiplyScalar(R * 0.92));
    crater.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  });

  // Face
  addMesh(g, new THREE.SphereGeometry(R * 0.12, 5, 4), matStd(CX.charcoal), -R * 0.28, R * 0.2, R * 0.82);
  addMesh(g, new THREE.SphereGeometry(R * 0.12, 5, 4), matStd(CX.charcoal), R * 0.28, R * 0.2, R * 0.82);
  addMesh(g, new THREE.SphereGeometry(R * 0.08, 5, 4), matStd(0xf0a6b8), -R * 0.45, R * 0.02, R * 0.78);
  addMesh(g, new THREE.SphereGeometry(R * 0.08, 5, 4), matStd(0xf0a6b8), R * 0.45, R * 0.02, R * 0.78);
  const smile = addMesh(
    g,
    new THREE.BoxGeometry(R * 0.35, R * 0.06, R * 0.08),
    matStd(CX.cranberry),
    0,
    -R * 0.2,
    R * 0.88
  );
  smile.rotation.z = 0.1;

  // Santa hat
  addMesh(g, new THREE.SphereGeometry(R * 0.45, 6, 4), matStd(CX.snow, { roughness: 0.9 }), 0, R * 0.85, 0, 1.1, 0.35, 1.1);
  const hat = addMesh(g, new THREE.ConeGeometry(R * 0.42, R * 0.7, 5), matStd(CX.cranberry), R * 0.08, R * 1.15, 0);
  hat.rotation.z = 0.4;
  addMesh(g, new THREE.SphereGeometry(R * 0.18, 5, 4), matStd(CX.snow, { roughness: 0.9 }), R * 0.45, R * 1.4, 0);

  // Scarf
  addMesh(g, new THREE.TorusGeometry(R * 0.75, R * 0.1, 5, 10), matStd(CX.cranberry), 0, -R * 0.15, 0).rotation.x =
    Math.PI / 2.4;
  addMesh(g, new THREE.BoxGeometry(R * 0.2, R * 0.55, R * 0.12), matStd(CX.pineLite), R * 0.35, -R * 0.55, R * 0.45);
  addMesh(g, new THREE.BoxGeometry(R * 0.2, R * 0.45, R * 0.12), matStd(CX.cranberry), R * 0.55, -R * 0.5, R * 0.35);
  addMesh(
    g,
    new THREE.OctahedronGeometry(R * 0.12, 0),
    matStd(CX.gold, { metalness: 0.65, emissive: CX.gold, ei: 0.25 }),
    R * 0.35,
    -R * 0.85,
    R * 0.45
  );

  // Holly
  addMesh(g, new THREE.BoxGeometry(R * 0.35, R * 0.1, R * 0.2), matStd(CX.pine), -R * 0.5, R * 0.7, R * 0.4);
  addMesh(
    g,
    new THREE.IcosahedronGeometry(R * 0.1, 0),
    matStd(CX.berry, { emissive: CX.berry, ei: 0.35 }),
    -R * 0.45,
    R * 0.78,
    R * 0.5
  );

  // Tiny Christmas tree on the moon
  addMesh(g, new THREE.CylinderGeometry(R * 0.05, R * 0.06, R * 0.18, 5), matStd(CX.cocoa), -R * 0.55, R * 0.35, R * 0.55);
  addMesh(g, new THREE.ConeGeometry(R * 0.22, R * 0.35, 5), matStd(CX.pine), -R * 0.55, R * 0.55, R * 0.55);
  addMesh(g, new THREE.ConeGeometry(R * 0.16, R * 0.28, 5), matStd(CX.pineLite), -R * 0.55, R * 0.75, R * 0.55);
  addMesh(
    g,
    new THREE.OctahedronGeometry(R * 0.08, 0),
    matStd(CX.gold, { metalness: 0.7, emissive: CX.gold, ei: 0.45 }),
    -R * 0.55,
    R * 0.95,
    R * 0.55
  );

  // Gift pile
  addMesh(g, new THREE.BoxGeometry(R * 0.28, R * 0.22, R * 0.28), matStd(CX.berry), R * 0.55, -R * 0.35, R * 0.55);
  addMesh(g, new THREE.BoxGeometry(R * 0.08, R * 0.24, R * 0.3), matStd(CX.gold), R * 0.55, -R * 0.35, R * 0.55);
  addMesh(g, new THREE.BoxGeometry(R * 0.22, R * 0.18, R * 0.22), matStd(CX.pineLite), R * 0.75, -R * 0.2, R * 0.4);
  addMesh(g, new THREE.BoxGeometry(R * 0.24, R * 0.05, R * 0.08), matStd(CX.gold), R * 0.75, -R * 0.1, R * 0.4);

  // Fairy lights around equator
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const col = [CX.gold, CX.berry, 0x7cf0ff, 0xff9ec8][i % 4];
    addMesh(
      g,
      new THREE.SphereGeometry(R * 0.06, 4, 4),
      matStd(col, { emissive: col, ei: 0.7 }),
      Math.cos(a) * R * 1.02,
      Math.sin(a * 2) * R * 0.08,
      Math.sin(a) * R * 1.02
    );
  }

  g.userData.body = body;
  return g;
}

/** Festive companion mini-planets orbiting the Christmas world */
function makeMiniPlanet(kind, radius) {
  const g = new THREE.Group();
  g.name = `miniPlanet_${kind}`;
  const R = radius;

  if (kind === "peppermint") {
    addMesh(g, new THREE.IcosahedronGeometry(R, 0), matStd(CX.snow, { roughness: 0.55, emissive: 0xffe8f0, ei: 0.08 }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const stripe = addMesh(
        g,
        new THREE.TorusGeometry(R * 0.92, R * 0.12, 4, 12),
        matStd(i % 2 ? CX.cranberry : CX.berry, { roughness: 0.45, emissive: CX.berry, ei: 0.15 }),
        0,
        0,
        0
      );
      stripe.rotation.x = Math.PI / 2;
      stripe.rotation.z = a * 0.15;
      stripe.position.y = (i - 2.5) * R * 0.22;
      stripe.scale.set(1 - Math.abs(i - 2.5) * 0.08, 1, 1);
    }
    // Candy cane mast
    for (let i = 0; i < 5; i++) {
      addMesh(
        g,
        new THREE.CylinderGeometry(R * 0.08, R * 0.08, R * 0.22, 5),
        matStd(i % 2 ? CX.snow : CX.cranberry),
        0,
        R * 0.7 + i * R * 0.18,
        0
      );
    }
    const hook = addMesh(
      g,
      new THREE.TorusGeometry(R * 0.28, R * 0.08, 4, 10, Math.PI),
      matStd(CX.cranberry),
      0,
      R * 1.7,
      0
    );
    hook.rotation.z = Math.PI / 2;
    g.add(glowShell(R * 1.35, 0xffb0c8, 0.1));
  } else if (kind === "gingerbread") {
    addMesh(g, new THREE.IcosahedronGeometry(R, 0), matStd(0xc48a4a, { roughness: 0.85, emissive: 0x5a3018, ei: 0.06 }));
    // Icing belts
    addMesh(g, new THREE.TorusGeometry(R * 0.85, R * 0.08, 4, 12), matStd(CX.cream), 0, R * 0.15, 0).rotation.x =
      Math.PI / 2;
    addMesh(g, new THREE.TorusGeometry(R * 0.7, R * 0.07, 4, 12), matStd(CX.cream), 0, -R * 0.25, 0).rotation.x =
      Math.PI / 2.2;
    // Gumdrops
    const gums = [CX.berry, CX.gold, CX.pineLite, 0xff9ec8, 0x7cf0ff];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const elev = (i % 2 === 0 ? 0.35 : -0.2) * R;
      addMesh(
        g,
        new THREE.SphereGeometry(R * 0.16, 5, 4),
        matStd(gums[i % gums.length], { emissive: gums[i % gums.length], ei: 0.25 }),
        Math.cos(a) * R * 0.85,
        elev,
        Math.sin(a) * R * 0.85
      );
    }
    // Mini tree
    addMesh(g, new THREE.ConeGeometry(R * 0.28, R * 0.5, 5), matStd(CX.pine), 0, R * 0.85, 0);
    addMesh(
      g,
      new THREE.OctahedronGeometry(R * 0.1, 0),
      matStd(CX.gold, { metalness: 0.7, emissive: CX.gold, ei: 0.5 }),
      0,
      R * 1.15,
      0
    );
    g.add(glowShell(R * 1.3, 0xffd0a0, 0.08));
  } else if (kind === "gift") {
    // Soft wrapped sphere with ribbon
    addMesh(
      g,
      new THREE.IcosahedronGeometry(R, 0),
      matStd(0x6ec9a8, { roughness: 0.55, emissive: 0x1a5c40, ei: 0.08 })
    );
    addMesh(g, new THREE.BoxGeometry(R * 0.22, R * 2.05, R * 2.05), matStd(CX.gold, { metalness: 0.55, emissive: CX.gold, ei: 0.2 }));
    addMesh(g, new THREE.BoxGeometry(R * 2.05, R * 0.22, R * 2.05), matStd(CX.gold, { metalness: 0.55, emissive: CX.gold, ei: 0.2 }));
    // Bow
    addMesh(g, new THREE.SphereGeometry(R * 0.35, 6, 5), matStd(CX.cranberry), -R * 0.35, R * 0.95, 0, 1.3, 0.55, 0.6);
    addMesh(g, new THREE.SphereGeometry(R * 0.35, 6, 5), matStd(CX.cranberry), R * 0.35, R * 0.95, 0, 1.3, 0.55, 0.6);
    addMesh(
      g,
      new THREE.IcosahedronGeometry(R * 0.22, 0),
      matStd(CX.gold, { metalness: 0.7, emissive: CX.gold, ei: 0.4 }),
      0,
      R * 1.05,
      0
    );
    // Tag
    addMesh(g, new THREE.BoxGeometry(R * 0.35, R * 0.25, R * 0.04), matStd(CX.cream), R * 0.7, R * 0.2, R * 0.85);
    g.add(glowShell(R * 1.35, 0xa8ffe0, 0.09));
  } else {
    // Bauble world
    addMesh(
      g,
      new THREE.IcosahedronGeometry(R, 0),
      matStd(0xff6aa8, { roughness: 0.25, metalness: 0.55, emissive: 0xff6aa8, ei: 0.25 })
    );
    addMesh(g, new THREE.CylinderGeometry(R * 0.22, R * 0.28, R * 0.2, 6), matStd(CX.gold, { metalness: 0.7 }), 0, R * 0.95, 0);
    addMesh(g, new THREE.TorusGeometry(R * 0.2, R * 0.05, 4, 8), matStd(CX.goldLite, { metalness: 0.7 }), 0, R * 1.15, 0).rotation.x =
      Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addMesh(
        g,
        new THREE.OctahedronGeometry(R * 0.12, 0),
        matStd(CX.goldLite, { metalness: 0.65, emissive: CX.gold, ei: 0.35 }),
        Math.cos(a) * R * 0.95,
        Math.sin(a * 1.5) * R * 0.25,
        Math.sin(a) * R * 0.95
      );
    }
    g.add(glowShell(R * 1.4, 0xff9ec8, 0.12));
  }

  return g;
}

function makeFestiveCompanions(planetRadius) {
  const root = new THREE.Group();
  root.name = "festiveCompanions";

  const specs = [
    { kind: "peppermint", dist: planetRadius * 4.4, size: planetRadius * 0.24, incl: 0.35, speed: 1.35, phase: 0.4 },
    { kind: "gingerbread", dist: planetRadius * 5.4, size: planetRadius * 0.26, incl: -0.55, speed: 0.85, phase: 2.1 },
    { kind: "gift", dist: planetRadius * 3.7, size: planetRadius * 0.22, incl: 0.85, speed: 1.7, phase: 4.0 },
    { kind: "bauble", dist: planetRadius * 4.9, size: planetRadius * 0.2, incl: -0.25, speed: 1.15, phase: 5.2 },
  ];

  const arms = [];
  for (const s of specs) {
    const orbit = new THREE.Group();
    orbit.rotation.x = s.incl;
    orbit.rotation.z = s.incl * 0.4;
    const arm = new THREE.Group();
    arm.rotation.y = s.phase;
    const world = makeMiniPlanet(s.kind, s.size);
    world.position.set(s.dist, 0, 0);
    arm.add(world);
    orbit.add(arm);
    // Soft candy orbit ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(s.dist, planetRadius * 0.012, 4, 48),
      matBasic(0xffe0f0, { transparent: true, opacity: 0.22, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2;
    orbit.add(ring);
    root.add(orbit);
    arms.push({ arm, world, speed: s.speed, spin: 0.6 + s.speed * 0.3 });
  }

  root.userData.arms = arms;
  return root;
}

function ellipsePoints(a, e, segments = 96) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const nu = (i / segments) * Math.PI * 2;
    const r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
    pts.push(new THREE.Vector3(r * Math.cos(nu), 0, r * Math.sin(nu)));
  }
  return pts;
}

/** Cheap line orbit + low-poly peri/aph markers (no TubeGeometry) */
function makeOrbitPath(a, e) {
  const g = new THREE.Group();
  const pts = ellipsePoints(a, e, 96);
  g.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: 0xe8d5a3,
        transparent: true,
        opacity: 0.5,
      })
    )
  );
  const peri = (a * (1 - e * e)) / (1 + e);
  const aph = (a * (1 - e * e)) / (1 - e);
  const m0 = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color: 0xe6b84f, transparent: true, opacity: 0.7 })
  );
  m0.position.set(peri, 0, 0);
  g.add(m0);
  const m1 = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.12, 0),
    new THREE.MeshBasicMaterial({ color: 0x8ec4de, transparent: true, opacity: 0.55 })
  );
  m1.position.set(-aph, 0, 0);
  g.add(m1);
  return g;
}

function makeMoonPath(radius, segments = 48) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({
      color: 0xa8b8c8,
      transparent: true,
      opacity: 0.28,
    })
  );
}

function makeFarStars(count = 160) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cWarm = new THREE.Color(0xffe6c0);
  const cCool = new THREE.Color(0xc8d8ff);
  const cGold = new THREE.Color(0xffd27a);
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = 65 + Math.random() * 55;
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    tmp.copy(Math.random() > 0.7 ? cGold : Math.random() > 0.45 ? cWarm : cCool);
    const dim = 0.35 + Math.random() * 0.55;
    colors[i * 3] = tmp.r * dim;
    colors[i * 3 + 1] = tmp.g * dim;
    colors[i * 3 + 2] = tmp.b * dim;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  pts.frustumCulled = false;
  return pts;
}

/** Cheap atmosphere — one low-poly shell, not smooth spheres */
export function createPlanetAtmosphere(radius) {
  // Soft limb haze only — keep opacity low so cracks never read as lit grid lines
  return new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius * 1.03, 1),
    new THREE.MeshBasicMaterial({
      color: 0x6aa3bc,
      transparent: true,
      opacity: 0.028,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      depthTest: true,
    })
  );
}

/**
 * Approximate true anomaly from mean anomaly (series, good for small e).
 */
function trueAnomaly(meanAnomaly, e) {
  const M = meanAnomaly;
  // ν ≈ M + 2e sin M + 5/4 e² sin 2M
  return (
    M +
    2 * e * Math.sin(M) +
    1.25 * e * e * Math.sin(2 * M)
  );
}

/**
 * @param {object} opts
 * @param {number} [opts.semiMajorAxis] orbit size in scene units
 * @param {number} [opts.planetRadius]
 */
export function createOrbitSystem({
  semiMajorAxis = 18,
  planetRadius = 1.15,
  eccentricity = EARTH_ECCENTRICITY,
  mood = "default",
} = {}) {
  const dreamy = mood === "dream" || mood === "christmas";
  const root = new THREE.Group();
  root.name = "orbitSystem";

  const stars = makeFarStars();
  root.add(stars);

  // Sun at elliptical focus (origin)
  const sun = makeSunVisual();
  sun.position.set(0, 0, 0);
  root.add(sun);

  const orbitPath = makeOrbitPath(semiMajorAxis, eccentricity);
  root.add(orbitPath);

  // ——— Earth system: position on ellipse, then tilt, then spin ———
  const earthSystem = new THREE.Group();
  earthSystem.name = "earthSystem";
  root.add(earthSystem);

  // Obliquity: spin axis tilted from ecliptic normal
  const tiltGroup = new THREE.Group();
  tiltGroup.name = "axialTilt";
  tiltGroup.rotation.z = AXIAL_TILT; // tilt toward +X at ν reference
  earthSystem.add(tiltGroup);

  const planetMount = new THREE.Group();
  planetMount.name = "planetMount";
  tiltGroup.add(planetMount);

  // ——— Moon: inclined orbit around Earth ———
  const moonOrbit = new THREE.Group();
  moonOrbit.name = "moonOrbit";
  moonOrbit.rotation.x = MOON_INCLINATION;
  earthSystem.add(moonOrbit);

  const moonDist = Math.max(3.2, planetRadius * 2.8);
  const moonPath = makeMoonPath(moonDist);
  moonOrbit.add(moonPath);

  const moonArm = new THREE.Group();
  moonArm.name = "moonArm";
  moonOrbit.add(moonArm);

  const moon = makeMoonVisual(planetRadius * 0.34);
  moon.position.set(moonDist, 0, 0);
  moonArm.add(moon);

  // Extra Christmas mini-planets around the main world
  const companions = dreamy ? makeFestiveCompanions(planetRadius) : null;
  if (companions) earthSystem.add(companions);

  // ——— Lighting ———
  const sunLight = new THREE.DirectionalLight(
    dreamy ? 0xffd6ec : 0xffe6c4,
    dreamy ? 1.45 : 2.55
  );
  sunLight.name = "sunLight";
  root.add(sunLight);
  root.add(sunLight.target);

  // Night still dim, but biomes remain readable
  // Dream mood: lavender fill so the dark side stays candy, not Earth-shadow
  const spaceFill = new THREE.AmbientLight(
    dreamy ? 0x6e4a78 : 0x2a384c,
    dreamy ? 0.62 : 0.3
  );
  root.add(spaceFill);
  const hemi = new THREE.HemisphereLight(
    dreamy ? 0xffc8e8 : 0x94adbf,
    dreamy ? 0x2a1848 : 0x1e2634,
    dreamy ? 0.58 : 0.36
  );
  root.add(hemi);

  const moonBounce = new THREE.DirectionalLight(
    dreamy ? 0xd0b8ff : 0xb8cce0,
    dreamy ? 0.34 : 0.16
  );
  root.add(moonBounce);
  root.add(moonBounce.target);

  const state = {
    meanAnomaly: 0, // Earth orbit
    spinAngle: 0,
    moonAngle: 0,
    a: semiMajorAxis,
    e: eccentricity,
    moonDist,
    yearSec: YEAR_SEC,
    enabledRevolution: true,
    enabledRotation: true,
  };

  root.userData = {
    sun,
    moon,
    companions,
    earthSystem,
    tiltGroup,
    planetMount,
    moonArm,
    moonOrbit,
    sunLight,
    moonBounce,
    orbitPath,
    state,
    mood: dreamy ? "dream" : "default",
    getSunDirectionTowardPlanet, // filled below via closure helpers on update
  };

  return root;
}

const _planetWorld = new THREE.Vector3();
const _sunWorld = new THREE.Vector3();
const _moonWorld = new THREE.Vector3();
const _sunDir = new THREE.Vector3();

function getSunDirectionTowardPlanet(orbitRoot, out = _sunDir) {
  const { sun, planetMount } = orbitRoot.userData;
  sun.getWorldPosition(_sunWorld);
  // planetMount world ≈ earth center (planet child may offset slightly)
  planetMount.getWorldPosition(_planetWorld);
  return out.copy(_sunWorld).sub(_planetWorld).normalize();
}

/**
 * Advance Keplerian Earth orbit + spin + Moon.
 * @param {THREE.Group} root
 * @param {number} dt
 * @param {number} elapsed
 * @param {{ revolution?: boolean, rotation?: boolean }} flags
 */
export function updateOrbitSystem(root, dt, elapsed, flags = {}) {
  if (!root?.userData?.state) return;
  const {
    sun,
    moon,
    companions,
    earthSystem,
    planetMount,
    moonArm,
    sunLight,
    moonBounce,
    state,
  } = root.userData;

  const rev = flags.revolution ?? state.enabledRevolution;
  const rot = flags.rotation ?? state.enabledRotation;

  const n = (Math.PI * 2) / state.yearSec; // mean motion rad/s

  if (rev) {
    state.meanAnomaly += n * dt;
  }
  if (rot) {
    state.spinAngle += ((Math.PI * 2) / DAY_SEC) * dt;
  }
  // Moon period tied to orbital year (sped-up real ratio)
  if (rev) {
    state.moonAngle += n * MOON_ORBITS_PER_YEAR * dt;
  }

  const nu = trueAnomaly(state.meanAnomaly, state.e);
  const r =
    (state.a * (1 - state.e * state.e)) / (1 + state.e * Math.cos(nu));

  // Ecliptic plane = XZ; perihelion on +X
  earthSystem.position.set(r * Math.cos(nu), 0, r * Math.sin(nu));

  // Spin about tilted axis (local Y of planetMount / tilt group)
  planetMount.rotation.y = state.spinAngle;

  // Moon prograde in its inclined plane
  moonArm.rotation.y = state.moonAngle;
  // Tidally lock-ish: same face ~ toward earth
  if (moon) moon.rotation.y = -state.moonAngle + Math.PI;

  // Festive companion mini-planets
  if (companions?.userData?.arms) {
    for (const c of companions.userData.arms) {
      if (rev) c.arm.rotation.y += n * c.speed * dt * MOON_ORBITS_PER_YEAR;
      if (c.world) c.world.rotation.y += dt * c.spin;
    }
  }

  if (sun) {
    sun.scale.setScalar(0.985 + Math.sin(elapsed * 0.4) * 0.015);
  }

  // Lights: from sun → planet
  sun.getWorldPosition(_sunWorld);
  earthSystem.getWorldPosition(_planetWorld);
  if (sunLight) {
    sunLight.position.copy(_sunWorld);
    sunLight.target.position.copy(_planetWorld);
    sunLight.target.updateMatrixWorld();
    const dreamy = root.userData.mood === "dream";
    sunLight.intensity = dreamy
      ? 1.4 + Math.sin(elapsed * 0.25) * 0.08
      : 2.5 + Math.sin(elapsed * 0.25) * 0.1;
  }

  if (moonBounce && moon) {
    moon.getWorldPosition(_moonWorld);
    moonBounce.position.copy(_moonWorld);
    moonBounce.target.position.copy(_planetWorld);
    moonBounce.target.updateMatrixWorld();
  }
}

export function getPlanetWorldPosition(root, out = new THREE.Vector3()) {
  root?.userData?.earthSystem?.getWorldPosition(out);
  return out;
}

export { getSunDirectionTowardPlanet };
