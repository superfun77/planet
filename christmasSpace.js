import * as THREE from "three";

/**
 * Dream deep-space backdrop: starfields, pastel nebulae,
 * glitter dust, distant galaxies, soft shooting stars.
 */

function makeRng(seed) {
  let s = (seed * 10000) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shellPoints({
  count,
  rMin,
  rMax,
  palette,
  size,
  opacity,
  rnd,
  additive = true,
}) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rnd();
    const v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = rMin + rnd() * (rMax - rMin);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    tmp.set(palette[i % palette.length]);
    const dim = 0.45 + rnd() * 0.55;
    colors[i * 3] = tmp.r * dim;
    colors[i * 3 + 1] = tmp.g * dim;
    colors[i * 3 + 2] = tmp.b * dim;
    phases[i] = rnd() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
  );
  pts.frustumCulled = false;
  pts.userData.phases = phases;
  return pts;
}

function makeNebulaBlob(color, radius, opacity) {
  return new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, 2),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
}

function makeGalaxyCluster(rnd, center, count, span, palette) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tmp = new THREE.Color();
  const axis = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
  const u = new THREE.Vector3();
  if (Math.abs(axis.y) < 0.9) u.set(0, 1, 0).cross(axis).normalize();
  else u.set(1, 0, 0).cross(axis).normalize();
  const v = axis.clone().cross(u).normalize();

  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.pow(rnd(), 0.55) * span;
    const thick = (rnd() - 0.5) * span * 0.12;
    const p = center
      .clone()
      .addScaledVector(u, Math.cos(a) * rr)
      .addScaledVector(v, Math.sin(a) * rr)
      .addScaledVector(axis, thick);
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    tmp.set(palette[i % palette.length]);
    const dim = 0.5 + rnd() * 0.5;
    colors[i * 3] = tmp.r * dim;
    colors[i * 3 + 1] = tmp.g * dim;
    colors[i * 3 + 2] = tmp.b * dim;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.55,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
    })
  );
}

function makeShootingStar(rnd) {
  const len = 3 + rnd() * 5;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([0, 0, 0, len, 0, 0]), 3)
  );
  const line = new THREE.Line(
    geo,
    new THREE.LineBasicMaterial({
      color: 0xffe8c8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  line.frustumCulled = false;
  line.userData = {
    active: false,
    t: 0,
    dur: 1.2,
    vel: new THREE.Vector3(),
    nextAt: 2 + rnd() * 6,
  };
  return line;
}

export function createDreamSpace({ seed = 41 } = {}) {
  const root = new THREE.Group();
  root.name = "dreamSpace";
  const rnd = makeRng(seed);

  const starPalette = [0xfff2e0, 0xffd6ea, 0xc8dcff, 0xffe29a, 0xb8fff0, 0xe0c8ff];

  // Keep a clear core (~30u) so the camera never sits inside additive fog
  const farStars = shellPoints({
    count: 1400,
    rMin: 36,
    rMax: 95,
    palette: starPalette,
    size: 1.6,
    opacity: 0.98,
    rnd,
    additive: false,
  });
  farStars.name = "dreamFarStars";
  root.add(farStars);

  const midStars = shellPoints({
    count: 320,
    rMin: 34,
    rMax: 58,
    palette: [0xffe8f4, 0xffd27a, 0xa8e0ff, 0xff9ec8],
    size: 2.2,
    opacity: 0.8,
    rnd,
    additive: true,
  });
  midStars.name = "dreamMidStars";
  root.add(midStars);

  const dust = shellPoints({
    count: 200,
    rMin: 40,
    rMax: 75,
    palette: [0xff88bb, 0x88a0ff, 0xffd0a0, 0xa0ffe0],
    size: 4.5,
    opacity: 0.11,
    rnd,
    additive: true,
  });
  dust.name = "dreamDust";
  root.add(dust);

  const nebulae = new THREE.Group();
  nebulae.name = "dreamNebulae";
  const blobs = [
    { color: 0xff6aa8, pos: [42, 18, -28], r: 16, o: 0.14 },
    { color: 0x6a7dff, pos: [-40, -16, 34], r: 18, o: 0.15 },
    { color: 0x6ae0c8, pos: [24, -32, 36], r: 15, o: 0.12 },
    { color: 0xffc878, pos: [-32, 30, -22], r: 14, o: 0.12 },
    { color: 0xc28cff, pos: [10, 38, 26], r: 17, o: 0.13 },
    { color: 0xff8ec8, pos: [-14, -12, -44], r: 19, o: 0.11 },
    { color: 0x8ad4ff, pos: [48, -8, 14], r: 14, o: 0.12 },
  ];
  for (const b of blobs) {
    const mesh = makeNebulaBlob(b.color, b.r, b.o);
    mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
    mesh.scale.set(1 + rnd() * 0.35, 0.65 + rnd() * 0.45, 1 + rnd() * 0.3);
    mesh.userData.phase = rnd() * Math.PI * 2;
    mesh.userData.baseOpacity = b.o;
    nebulae.add(mesh);
  }
  root.add(nebulae);

  const galaxies = new THREE.Group();
  galaxies.name = "dreamGalaxies";
  const gPalette = [0xffe6f2, 0xd0c8ff, 0xffd6a0, 0xb8fff0, 0xff9ec8];
  const gCenters = [
    new THREE.Vector3(52, 22, -40),
    new THREE.Vector3(-48, -18, 36),
    new THREE.Vector3(34, -36, 44),
    new THREE.Vector3(-40, 32, -32),
  ];
  for (const c of gCenters) {
    galaxies.add(makeGalaxyCluster(rnd, c, 160, 5 + rnd() * 3.5, gPalette));
  }
  root.add(galaxies);

  const gems = shellPoints({
    count: 40,
    rMin: 38,
    rMax: 62,
    palette: [0xffffff, 0xffe29a, 0xffb0d8],
    size: 1.6,
    opacity: 0.9,
    rnd,
    additive: true,
  });
  gems.name = "dreamGems";
  root.add(gems);

  const shooting = new THREE.Group();
  shooting.name = "dreamShooting";
  for (let i = 0; i < 3; i++) shooting.add(makeShootingStar(rnd));
  root.add(shooting);

  root.userData = {
    farStars,
    midStars,
    dust,
    nebulae,
    galaxies,
    gems,
    shooting,
    rnd,
  };
  return root;
}

function respawnShootingStar(line, rnd) {
  const r = 40 + rnd() * 30;
  const u = rnd();
  const v = rnd();
  const theta = 2 * Math.PI * u;
  const phi = Math.acos(2 * v - 1);
  line.position.set(
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta)
  );
  const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
  line.userData.vel.copy(dir).multiplyScalar(14 + rnd() * 18);
  line.lookAt(line.position.clone().add(dir));
  line.userData.t = 0;
  line.userData.dur = 0.7 + rnd() * 0.9;
  line.userData.active = true;
  line.material.opacity = 0;
}

export function updateDreamSpace(root, t, dt = 0.016, followPos = null) {
  if (!root?.userData) return;
  const { farStars, midStars, dust, nebulae, gems, shooting, rnd } = root.userData;

  if (followPos) root.position.copy(followPos);

  root.rotation.y += dt * 0.01;
  root.rotation.x = Math.sin(t * 0.05) * 0.035;

  if (farStars?.material) {
    farStars.material.opacity = 0.88 + Math.sin(t * 0.35) * 0.08;
  }
  if (midStars?.material) {
    midStars.material.size = 0.8 + Math.sin(t * 1.1) * 0.15;
    midStars.rotation.y -= dt * 0.018;
  }
  if (dust) {
    dust.rotation.y += dt * 0.025;
    dust.rotation.z -= dt * 0.008;
    if (dust.material) dust.material.opacity = 0.1 + Math.sin(t * 0.55) * 0.04;
  }
  if (gems?.material) {
    gems.material.size = 1.2 + Math.sin(t * 2.2) * 0.35;
    gems.material.opacity = 0.7 + Math.sin(t * 2.8) * 0.25;
  }
  if (nebulae) {
    nebulae.children.forEach((mesh, i) => {
      const phase = mesh.userData.phase || 0;
      const base = mesh.userData.baseOpacity || 0.08;
      mesh.material.opacity = base + Math.sin(t * 0.32 + phase) * base * 0.4;
      mesh.rotation.y += dt * (0.015 + (i % 3) * 0.008);
      mesh.rotation.z += dt * 0.006;
    });
  }

  if (shooting) {
    shooting.children.forEach((line) => {
      const ud = line.userData;
      if (!ud.active) {
        ud.nextAt -= dt;
        if (ud.nextAt <= 0) {
          respawnShootingStar(line, rnd);
          ud.nextAt = 5 + rnd() * 10;
        }
        return;
      }
      ud.t += dt;
      line.position.addScaledVector(ud.vel, dt);
      const life = ud.t / ud.dur;
      if (life >= 1) {
        ud.active = false;
        line.material.opacity = 0;
      } else {
        line.material.opacity =
          life < 0.2 ? life / 0.2 : Math.max(0, 1 - (life - 0.2) / 0.8);
      }
    });
  }
}
