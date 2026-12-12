import * as THREE from "three";

/**
 * Flashy Noël shell: bright haze, vivid aurora, dual ornament belts,
 * fairy-light ring, snow + gold sparkles.
 */

const _tmp = new THREE.Vector3();

function makeRng(seed) {
  let s = (seed * 10000) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function addOrnamentBelt(parent, planetRadius, rnd, {
  count,
  radiusMul,
  elevSpread,
  tiltX,
  tiltZ,
  spinKey,
}) {
  const group = new THREE.Group();
  group.name = spinKey;
  const ornamentGeo = new THREE.IcosahedronGeometry(1, 0);
  const candyGeo = new THREE.CapsuleGeometry(0.35, 1.2, 3, 6);
  const starGeo = new THREE.OctahedronGeometry(1, 0);
  const palette = [0xff4d6d, 0xffd166, 0x7cf0ff, 0xfff1e0, 0xb8f2a0, 0xff8fab];

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.08;
    const elev = (rnd() - 0.5) * elevSpread;
    const r = planetRadius * (radiusMul + rnd() * 0.08);
    const roll = rnd();
    const isCandy = roll < 0.18;
    const isStar = !isCandy && roll < 0.32;
    const col = palette[i % palette.length];
    const mesh = new THREE.Mesh(
      isCandy ? candyGeo : isStar ? starGeo : ornamentGeo,
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: isCandy ? 0.32 : 0.18,
        metalness: isCandy ? 0.2 : 0.62,
        emissive: col,
        emissiveIntensity: 0.75,
      })
    );
    const size = isCandy
      ? planetRadius * 0.03
      : isStar
        ? planetRadius * (0.02 + rnd() * 0.016)
        : planetRadius * (0.018 + rnd() * 0.02);
    mesh.scale.setScalar(size);
    if (isCandy) mesh.rotation.z = Math.PI * 0.28;
    if (isStar) mesh.scale.y *= 1.35;
    mesh.position.set(
      Math.cos(a) * r * Math.cos(elev),
      Math.sin(elev) * r * 1.15,
      Math.sin(a) * r * Math.cos(elev)
    );
    mesh.userData.base = mesh.position.clone();
    mesh.userData.phase = rnd() * Math.PI * 2;
    group.add(mesh);
  }
  group.rotation.x = tiltX;
  group.rotation.z = tiltZ;
  parent.add(group);
  return group;
}

export function createNoelAtmosphere(planetRadius = 1.15, { seed = 19 } = {}) {
  const root = new THREE.Group();
  root.name = "noelAtmosphere";
  const rnd = makeRng(seed);

  // Warm festive bloom
  const haze = new THREE.Mesh(
    new THREE.IcosahedronGeometry(planetRadius * 1.05, 2),
    new THREE.MeshBasicMaterial({
      color: 0xffc0e0,
      transparent: true,
      opacity: 0.2,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  haze.name = "noelHaze";
  root.add(haze);

  // Magenta party rim
  const rim = new THREE.Mesh(
    new THREE.IcosahedronGeometry(planetRadius * 1.12, 2),
    new THREE.MeshBasicMaterial({
      color: 0xff7aa2,
      transparent: true,
      opacity: 0.16,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  rim.name = "noelRim";
  root.add(rim);

  // Cool outer halo
  const halo = new THREE.Mesh(
    new THREE.IcosahedronGeometry(planetRadius * 1.18, 2),
    new THREE.MeshBasicMaterial({
      color: 0x8ad7ff,
      transparent: true,
      opacity: 0.11,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  root.add(halo);

  // Gold spark shell
  const sparkShell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(planetRadius * 1.24, 2),
    new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.08,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  root.add(sparkShell);

  // Vivid multi-band aurora
  const aurora = new THREE.Group();
  aurora.name = "noelAurora";
  const auroraColors = [0x5fe0b0, 0x7ec8ff, 0xff8fab, 0xffd166, 0xc9b6ff, 0xff6ad5];
  for (let i = 0; i < 6; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(planetRadius * (1.24 + i * 0.04), 0.022 + i * 0.004, 10, 110),
      new THREE.MeshBasicMaterial({
        color: auroraColors[i % auroraColors.length],
        transparent: true,
        opacity: 0.4 - i * 0.035,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    band.rotation.x = Math.PI * (0.3 + i * 0.045);
    band.rotation.z = i * 0.35;
    aurora.add(band);
  }
  root.add(aurora);

  const ornamentsA = addOrnamentBelt(root, planetRadius, rnd, {
    count: 52,
    radiusMul: 1.18,
    elevSpread: 0.42,
    tiltX: 0.2,
    tiltZ: 0.32,
    spinKey: "noelOrnamentsA",
  });
  const ornamentsB = addOrnamentBelt(root, planetRadius, rnd, {
    count: 40,
    radiusMul: 1.36,
    elevSpread: 0.58,
    tiltX: -0.45,
    tiltZ: -0.2,
    spinKey: "noelOrnamentsB",
  });
  const ornamentsC = addOrnamentBelt(root, planetRadius, rnd, {
    count: 28,
    radiusMul: 1.5,
    elevSpread: 0.7,
    tiltX: 0.7,
    tiltZ: 0.15,
    spinKey: "noelOrnamentsC",
  });

  // Fairy-light ring — dense additive sparkles on a tilted torus path
  const fairyCount = 160;
  const fairyPos = new Float32Array(fairyCount * 3);
  const fairyPhases = new Float32Array(fairyCount);
  for (let i = 0; i < fairyCount; i++) {
    const a = (i / fairyCount) * Math.PI * 2;
    const wobble = Math.sin(a * 3) * 0.08;
    const r = planetRadius * (1.3 + wobble);
    const elev = Math.sin(a * 2) * 0.22;
    fairyPos[i * 3] = Math.cos(a) * r * Math.cos(elev);
    fairyPos[i * 3 + 1] = Math.sin(elev) * r;
    fairyPos[i * 3 + 2] = Math.sin(a) * r * Math.cos(elev);
    fairyPhases[i] = rnd() * Math.PI * 2;
  }
  const fairyGeo = new THREE.BufferGeometry();
  fairyGeo.setAttribute("position", new THREE.BufferAttribute(fairyPos, 3));
  const fairy = new THREE.Points(
    fairyGeo,
    new THREE.PointsMaterial({
      color: 0xffe29a,
      size: 0.045,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  fairy.name = "noelFairy";
  fairy.rotation.x = 0.55;
  fairy.rotation.z = 0.25;
  fairy.userData.phases = fairyPhases;
  root.add(fairy);

  // Near-surface snow
  const snowCount = 780;
  const positions = new Float32Array(snowCount * 3);
  const phases = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    const u = rnd();
    const v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const rr = planetRadius * (1.02 + rnd() * 0.28);
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * rr;
    positions[i * 3 + 1] = Math.cos(phi) * rr;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rr;
    phases[i] = rnd() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const snow = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      color: 0xfff8f0,
      size: 0.032,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  snow.name = "noelSnow";
  snow.userData.phases = phases;
  snow.userData.radius = planetRadius;
  root.add(snow);

  // Gold glitter burst cloud
  const glitterCount = 280;
  const gPos = new Float32Array(glitterCount * 3);
  const gPhases = new Float32Array(glitterCount);
  for (let i = 0; i < glitterCount; i++) {
    const u = rnd();
    const v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const rr = planetRadius * (1.08 + rnd() * 0.35);
    gPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rr;
    gPos[i * 3 + 1] = Math.cos(phi) * rr;
    gPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rr;
    gPhases[i] = rnd() * Math.PI * 2;
  }
  const glitterGeo = new THREE.BufferGeometry();
  glitterGeo.setAttribute("position", new THREE.BufferAttribute(gPos, 3));
  const glitter = new THREE.Points(
    glitterGeo,
    new THREE.PointsMaterial({
      color: 0xffd56a,
      size: 0.038,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glitter.name = "noelGlitter";
  glitter.userData.phases = gPhases;
  glitter.userData.radius = planetRadius;
  root.add(glitter);

  // Rose sparkle cloud (second glitter layer)
  const roseCount = 140;
  const rPos = new Float32Array(roseCount * 3);
  const rPhases = new Float32Array(roseCount);
  for (let i = 0; i < roseCount; i++) {
    const u = rnd();
    const v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const rr = planetRadius * (1.12 + rnd() * 0.4);
    rPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rr;
    rPos[i * 3 + 1] = Math.cos(phi) * rr;
    rPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rr;
    rPhases[i] = rnd() * Math.PI * 2;
  }
  const roseGeo = new THREE.BufferGeometry();
  roseGeo.setAttribute("position", new THREE.BufferAttribute(rPos, 3));
  const roseGlitter = new THREE.Points(
    roseGeo,
    new THREE.PointsMaterial({
      color: 0xff7ab8,
      size: 0.034,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  roseGlitter.name = "noelRoseGlitter";
  roseGlitter.userData.phases = rPhases;
  roseGlitter.userData.radius = planetRadius;
  root.add(roseGlitter);

  root.userData = {
    aurora,
    ornaments: ornamentsA,
    ornamentsB,
    ornamentsC,
    fairy,
    snow,
    glitter,
    roseGlitter,
    haze,
    rim,
    halo,
    sparkShell,
    planetRadius,
  };
  return root;
}

function driftPoints(points, t, dt, planetRadius, fallRate = 0.015, swirl = 0.004) {
  if (!points) return;
  const pos = points.geometry.attributes.position;
  const phases = points.userData.phases;
  const R = points.userData.radius || planetRadius;
  for (let i = 0; i < pos.count; i++) {
    _tmp.fromBufferAttribute(pos, i);
    const n = _tmp.clone().normalize();
    _tmp.addScaledVector(n, -fallRate * dt * R);
    _tmp.x += Math.sin(t * 0.9 + phases[i]) * swirl * R;
    _tmp.z += Math.cos(t * 0.75 + phases[i] * 1.3) * swirl * R;
    if (_tmp.length() < R * 1.01) {
      _tmp.copy(n).multiplyScalar(R * (1.16 + (phases[i] % 1) * 0.12));
    }
    pos.setXYZ(i, _tmp.x, _tmp.y, _tmp.z);
  }
  pos.needsUpdate = true;
}

export function updateNoelAtmosphere(root, t, dt = 0.016) {
  if (!root?.userData) return;
  const {
    aurora,
    ornaments,
    ornamentsB,
    ornamentsC,
    fairy,
    snow,
    glitter,
    roseGlitter,
    haze,
    rim,
    halo,
    sparkShell,
    planetRadius,
  } = root.userData;

  if (aurora) {
    aurora.rotation.y += dt * 0.18;
    aurora.children.forEach((band, i) => {
      band.material.opacity = 0.28 + Math.sin(t * 1.3 + i * 0.9) * 0.16;
    });
  }

  const spinBelts = [
    [ornaments, 0.22, 1.8],
    [ornamentsB, -0.15, 2.1],
    [ornamentsC, 0.1, 2.4],
  ];
  for (const [belt, spin, bob] of spinBelts) {
    if (!belt) continue;
    belt.rotation.y += dt * spin;
    belt.children.forEach((m, i) => {
      const phase = m.userData.phase || 0;
      m.position.y = m.userData.base.y + Math.sin(t * bob + phase) * planetRadius * 0.02;
      m.rotation.y += dt * (1.0 + (i % 3) * 0.3);
      if (m.material?.emissiveIntensity != null) {
        m.material.emissiveIntensity = 0.45 + Math.sin(t * 3.4 + phase) * 0.35;
      }
    });
  }

  if (fairy) {
    fairy.rotation.y += dt * 0.32;
    fairy.material.opacity = 0.8 + Math.sin(t * 4.6) * 0.18;
    fairy.material.size = 0.042 + Math.sin(t * 5.8) * 0.012;
  }

  if (haze?.material) {
    haze.material.opacity = 0.18 + Math.sin(t * 0.7) * 0.06;
  }
  if (rim?.material) {
    rim.material.opacity = 0.12 + Math.sin(t * 0.95 + 1.1) * 0.05;
  }
  if (halo?.material) {
    halo.material.opacity = 0.08 + Math.sin(t * 0.55 + 0.4) * 0.04;
  }
  if (sparkShell?.material) {
    sparkShell.material.opacity = 0.06 + Math.sin(t * 1.1 + 0.7) * 0.035;
  }

  driftPoints(snow, t, dt, planetRadius, 0.02, 0.006);
  driftPoints(glitter, t * 1.25, dt, planetRadius, 0.012, 0.008);
  driftPoints(roseGlitter, t * 0.9, dt, planetRadius, 0.009, 0.009);
  if (glitter?.material) {
    glitter.material.opacity = 0.6 + Math.sin(t * 3.5) * 0.32;
  }
  if (roseGlitter?.material) {
    roseGlitter.material.opacity = 0.5 + Math.sin(t * 2.8 + 1.2) * 0.28;
  }
}
