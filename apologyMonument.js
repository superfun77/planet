import * as THREE from "three";

/**
 * Hero-scale apology landmark — readable from orbit.
 * Giant mended heart + “对不起” banner + orbiting hearts.
 */

const C = {
  berry: 0xd62839,
  cranberry: 0x9b2335,
  gold: 0xe2b45a,
  goldLite: 0xffe08a,
  cream: 0xfff4ec,
  cocoa: 0x5c4033,
  pine: 0x2d6a4f,
  snow: 0xfffaf3,
};

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.42,
    metalness: opts.metalness ?? 0.12,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    flatShading: true,
  });
}

function add(parent, mesh, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

/** Canvas ribbon: 对不起 — big enough to read from far. */
function makeSorryBannerTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 1024, 256);

  // soft plate
  const grd = ctx.createLinearGradient(0, 0, 1024, 0);
  grd.addColorStop(0, "rgba(155, 35, 53, 0.15)");
  grd.addColorStop(0.5, "rgba(214, 40, 57, 0.92)");
  grd.addColorStop(1, "rgba(155, 35, 53, 0.15)");
  ctx.fillStyle = grd;
  const rr = (x, y, w, h, r) => {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  };
  rr(40, 36, 944, 184, 40);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 224, 138, 0.85)";
  ctx.lineWidth = 6;
  rr(56, 52, 912, 152, 32);
  ctx.stroke();

  ctx.fillStyle = "#fff6f0";
  ctx.font = "700 118px 'Fraunces', 'Songti SC', 'SimSun', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(60, 10, 20, 0.45)";
  ctx.shadowBlur = 12;
  ctx.fillText("对不起", 512, 118);

  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255, 224, 138, 0.95)";
  ctx.font = "600 36px Manrope, 'PingFang SC', sans-serif";
  ctx.fillText("I was wrong · please forgive me", 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeHeartLob(scale, color, glow = 0.35) {
  const g = new THREE.Group();
  const m = mat(color, { emissive: color, emissiveIntensity: glow, metalness: 0.2, roughness: 0.35 });
  const L = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m);
  const R = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), m);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.36, 10), m);
  L.position.set(-0.12, 0.12, 0);
  R.position.set(0.12, 0.12, 0);
  tip.position.set(0, -0.12, 0);
  g.add(L, R, tip);
  g.scale.setScalar(scale);
  return g;
}

/**
 * @param {{ planetRadius?: number, axis?: THREE.Vector3 }} opts
 */
export function createApologyMonument({
  planetRadius = 1.15,
  axis = new THREE.Vector3(0.92, 0.12, 0.35),
} = {}) {
  const ax = axis.clone().normalize();
  const root = new THREE.Group();
  root.name = "apologyMonument";

  const monument = new THREE.Group();
  monument.name = "apologyCore";

  // stone pedestal
  add(
    monument,
    new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 10), mat(C.cocoa, { roughness: 0.7 })),
    0,
    0.06,
    0
  );
  add(
    monument,
    new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 10), mat(0x3a2a24, { roughness: 0.65 })),
    0,
    0.14,
    0
  );

  // GIANT mended heart
  const heart = makeHeartLob(1.15, C.berry, 0.55);
  heart.position.y = 0.62;
  monument.add(heart);

  // gold kintsugi seam — thick enough to read from afar
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.85, 0.14),
    mat(C.goldLite, { metalness: 0.75, roughness: 0.28, emissive: C.goldLite, emissiveIntensity: 0.65 })
  );
  seam.position.set(0, 0.58, 0.12);
  monument.add(seam);

  // glow halo behind heart
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xff6a7a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  halo.position.set(0, 0.6, -0.05);
  monument.add(halo);

  // “对不起” — Sprite always faces the camera (3D content, not HUD)
  const bannerTex = makeSorryBannerTexture();
  const banner = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: bannerTex,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  banner.scale.set(2.6, 0.68, 1);
  banner.position.set(0, 1.5, 0);
  monument.add(banner);

  // apology props at the base — oversized
  const bouquet = new THREE.Group();
  add(bouquet, new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 7), mat(C.cream)), 0, 0.12, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(
      bouquet,
      new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), mat(i % 2 ? C.berry : C.cranberry, { emissive: C.berry, emissiveIntensity: 0.2 })),
      Math.cos(a) * 0.05,
      0.24,
      Math.sin(a) * 0.05
    );
  }
  bouquet.position.set(-0.32, 0.16, 0.18);
  monument.add(bouquet);

  const letter = new THREE.Group();
  add(letter, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.14), mat(C.cream)), 0, 0.03, 0);
  add(letter, new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), mat(C.berry, { emissive: C.berry, emissiveIntensity: 0.35 })), 0, 0.06, 0.02);
  letter.position.set(0.3, 0.16, 0.2);
  monument.add(letter);

  // orbiting mini-hearts around the monument (readable motion)
  const orbitHearts = new THREE.Group();
  orbitHearts.name = "apologyOrbitHearts";
  for (let i = 0; i < 8; i++) {
    const h = makeHeartLob(0.22, i % 2 ? C.goldLite : C.cranberry, 0.4);
    const a = (i / 8) * Math.PI * 2;
    h.position.set(Math.cos(a) * 0.75, 0.55 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.75);
    h.userData.angle = a;
    orbitHearts.add(h);
  }
  monument.add(orbitHearts);

  // point light so it pops on the night side too
  const lamp = new THREE.PointLight(0xff6a7a, 1.6, planetRadius * 2.2, 2);
  lamp.position.set(0, 0.7, 0.4);
  monument.add(lamp);

  // scale whole monument relative to planet — impossible to miss
  const worldScale = planetRadius * 0.92;
  monument.scale.setScalar(worldScale);

  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
  root.quaternion.copy(q);
  root.position.copy(ax).multiplyScalar(planetRadius * 1.02);
  root.add(monument);

  root.userData = {
    axis: ax,
    heart,
    halo,
    banner,
    seam,
    orbitHearts,
    lamp,
    pulseMats: [heart.children[0]?.material, seam.material].filter(Boolean),
  };
  return root;
}

export function updateApologyMonument(root, t, dt = 0.016) {
  if (!root?.userData) return;
  const { halo, orbitHearts, lamp, seam } = root.userData;

  if (halo?.material) {
    halo.material.opacity = 0.16 + Math.sin(t * 2.2) * 0.1;
    const s = 1 + Math.sin(t * 1.8) * 0.06;
    halo.scale.setScalar(s);
  }
  if (seam?.material) {
    seam.material.emissiveIntensity = 0.45 + Math.sin(t * 2.6) * 0.25;
  }
  if (lamp) {
    lamp.intensity = 1.2 + Math.sin(t * 2.4) * 0.55;
  }
  if (orbitHearts) {
    orbitHearts.rotation.y += dt * 0.55;
    orbitHearts.children.forEach((h, i) => {
      h.position.y = 0.55 + Math.sin(t * 2 + i) * 0.1;
      h.rotation.y += dt * 1.2;
    });
  }
}
