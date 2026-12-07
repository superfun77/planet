import * as THREE from "three";

/**
 * Distant sun + moon with sun-driven lighting.
 * Sun = only real key light; moon is illuminated by the sun (phase);
 * planet night side gets a tiny cool fill (space bounce), not a second key.
 */

function glowShell(radius, color, opacity) {
  const m = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 18), m);
}

function makeSun(distance = 42) {
  const g = new THREE.Group();
  g.name = "distantSun";

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 28, 22),
    new THREE.MeshBasicMaterial({ color: 0xfff2c4 })
  );
  g.add(core);

  const hot = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.15, 1),
    new THREE.MeshBasicMaterial({
      color: 0xffc45a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  g.add(hot);

  g.add(glowShell(3.6, 0xffd27a, 0.22));
  g.add(glowShell(5.8, 0xff9a4a, 0.09));
  g.add(glowShell(9.2, 0xff6b3a, 0.04));

  const rayMat = new THREE.MeshBasicMaterial({
    color: 0xffe29a,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < 10; i++) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.35, 4.2, 4), rayMat);
    const a = (i / 10) * Math.PI * 2;
    const elev = (i % 2 === 0 ? 0.2 : -0.15) + (i % 3) * 0.05;
    const dir = new THREE.Vector3(
      Math.cos(a) * Math.cos(elev),
      Math.sin(elev),
      Math.sin(a) * Math.cos(elev)
    ).normalize();
    ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    ray.position.copy(dir.multiplyScalar(3.4));
    g.add(ray);
  }

  // Far sun → parallel rays via DirectionalLight aimed at planet origin
  g.position.set(distance * 0.72, distance * 0.38, -distance * 0.48);
  g.userData.core = core;
  g.userData.hot = hot;
  return g;
}

function makeMoon(distance = 36) {
  const g = new THREE.Group();
  g.name = "distantMoon";

  // Lit by sunlight only — almost no self-emissive
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.65, 2),
    new THREE.MeshStandardMaterial({
      color: 0xc8d0dc,
      roughness: 0.94,
      metalness: 0.02,
      emissive: 0x10141c,
      emissiveIntensity: 0.04,
      flatShading: true,
    })
  );
  g.add(body);

  // Very soft night-side hint (earthshine), not a glow lamp
  g.add(glowShell(2.05, 0x6a7a98, 0.06));

  const craterMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    roughness: 0.96,
    metalness: 0.02,
    emissive: 0x000000,
    emissiveIntensity: 0,
    flatShading: true,
  });
  const craterDeep = new THREE.MeshStandardMaterial({
    color: 0x7a8494,
    roughness: 0.98,
    metalness: 0,
    emissive: 0x000000,
    emissiveIntensity: 0,
    flatShading: true,
  });

  const craters = [
    [0.55, 0.9, 0.55, 0.42],
    [-0.8, 0.4, 0.9, 0.32],
    [0.2, -0.7, 1.1, 0.28],
    [-0.5, -0.3, -1.2, 0.36],
    [1.1, 0.2, -0.5, 0.24],
    [-1.0, 0.85, -0.3, 0.2],
    [0.7, -1.0, -0.2, 0.22],
  ];
  craters.forEach(([x, y, z, r], i) => {
    const c = new THREE.Mesh(
      new THREE.SphereGeometry(r, 8, 6),
      i % 2 ? craterDeep : craterMat
    );
    const dir = new THREE.Vector3(x, y, z).normalize();
    c.position.copy(dir).multiplyScalar(1.55);
    c.scale.set(1, 0.32, 1);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(c);
  });

  // Roughly opposite the sun so phase reads clearly
  g.position.set(-distance * 0.62, distance * 0.28, distance * 0.58);
  g.userData.body = body;
  return g;
}

function makeFarStars(count = 180) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const cWarm = new THREE.Color(0xffe6c0);
  const cCool = new THREE.Color(0xc8d8ff);
  const cGold = new THREE.Color(0xffd27a);
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r = 55 + Math.random() * 35;
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) * 0.75;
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
  const mat = new THREE.PointsMaterial({
    size: 0.2,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = "farStars";
  pts.frustumCulled = false;
  return pts;
}

/**
 * Build sun/moon visuals + lighting rig driven by the sun.
 * Returns a group; attach to scene. Lights are children / on userData.
 */
export function createCelestials() {
  const root = new THREE.Group();
  root.name = "celestials";

  const sun = makeSun(44);
  const moon = makeMoon(38);
  const stars = makeFarStars(200);

  root.add(sun);
  root.add(moon);
  root.add(stars);

  // ——— Sun light (primary key for planet + moon) ———
  const sunLight = new THREE.DirectionalLight(0xffe2b8, 2.35);
  sunLight.name = "sunLight";
  sunLight.position.copy(sun.position);
  sunLight.target.position.set(0, 0.2, 0);
  root.add(sunLight);
  root.add(sunLight.target);

  // Tiny cool fill: unlit hemisphere / deep space bounce (not a second sun)
  const spaceFill = new THREE.AmbientLight(0x1a2438, 0.12);
  spaceFill.name = "spaceFill";
  root.add(spaceFill);

  // Soft sky/ground tint, very weak — night side still readable
  const hemi = new THREE.HemisphereLight(0x6a849e, 0x0a1018, 0.18);
  hemi.name = "spaceHemi";
  root.add(hemi);

  // Negligible moonlight bounce toward planet (sun → moon → earth)
  const moonBounce = new THREE.DirectionalLight(0x9eb6d4, 0.06);
  moonBounce.name = "moonBounce";
  moonBounce.position.copy(moon.position);
  moonBounce.target.position.set(0, 0.2, 0);
  root.add(moonBounce);
  root.add(moonBounce.target);

  root.userData.sun = sun;
  root.userData.moon = moon;
  root.userData.stars = stars;
  root.userData.sunLight = sunLight;
  root.userData.moonBounce = moonBounce;
  root.userData.spaceFill = spaceFill;
  root.userData.hemi = hemi;
  return root;
}

const _moonWorld = new THREE.Vector3();

export function updateCelestials(root, elapsed) {
  if (!root?.userData) return;
  const { sun, moon, sunLight, moonBounce } = root.userData;

  if (sun) {
    // Keep visual stable — light comes from sun, not a pulsing lamp
    const pulse = 0.98 + Math.sin(elapsed * 0.35) * 0.02;
    sun.scale.setScalar(pulse);
    if (sun.userData.hot) {
      sun.userData.hot.rotation.y = elapsed * 0.05;
    }
    if (sunLight) {
      sunLight.position.copy(sun.position);
      sunLight.intensity = 2.3 + Math.sin(elapsed * 0.25) * 0.08;
    }
  }

  if (moon) {
    // Slow spin for crater interest; lighting/phase still from sun
    moon.rotation.y = elapsed * 0.03;
    if (moonBounce) {
      moon.getWorldPosition(_moonWorld);
      moonBounce.position.copy(_moonWorld);
    }
  }
}
