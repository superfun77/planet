import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createSoccerBall, goldbergFaceCount } from "./pentagonSphere.js?v=20261212u";
import { biomeLabel } from "./planetBiomes.js?v=20261212u";
import {
  createOrbitSystem,
  updateOrbitSystem,
  getPlanetWorldPosition,
  getSunDirectionTowardPlanet,
} from "./orbitSystem.js?v=20261212u";
import { decorateFaces, PROP_CATALOG } from "./christmasProps.js?v=20261212u";
import {
  createMegaChristmasTree,
  updateMegaTree,
} from "./megaChristmasTree.js?v=20261212u";
import { updateNightLights } from "./settlements.js?v=20261212u";
import {
  createNoelAtmosphere,
  updateNoelAtmosphere,
} from "./christmasAtmosphere.js?v=20261212u";
import {
  createDreamSpace,
  updateDreamSpace,
} from "./christmasSpace.js?v=20261212u";

const canvas = document.getElementById("c");
const loadingEl = document.getElementById("loading");
const faceCountEl = document.getElementById("face-count");
const biomeStatsEl = document.getElementById("biome-stats");
const statLandEl = document.getElementById("stat-land");
const statOceanEl = document.getElementById("stat-ocean");
const statDecorEl = document.getElementById("stat-decor");
const freqRow = document.getElementById("freq-row");
const btnSpin = document.getElementById("btn-spin");
const btnWire = document.getElementById("btn-wire");

const PLANET_RADIUS = 1.15;
const TREE_AXIS = new THREE.Vector3(0.08, 0.98, 0.12).normalize();

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
// Transparent clear so the HTML pastel nebula backdrop shows through
scene.background = null;
scene.fog = new THREE.FogExp2(0x160e28, 0.0028);
renderer.setClearColor(0x000000, 0);

// Soft dream fill — pastel, low contrast
const noelFill = new THREE.AmbientLight(0x6a4578, 0.38);
scene.add(noelFill);
const noelRim = new THREE.DirectionalLight(0xffd0e8, 0.28);
noelRim.position.set(-7, 5, 5);
scene.add(noelRim);
const noelCool = new THREE.DirectionalLight(0xb8c8ff, 0.22);
noelCool.position.set(6, 2, -4);
scene.add(noelCool);
const noelParty = new THREE.PointLight(0xff88bb, 0.4, 40, 2);
noelParty.position.set(14, 3, 4);
scene.add(noelParty);

const camera = new THREE.PerspectiveCamera(
  40,
  window.innerWidth / window.innerHeight,
  0.1,
  280
);
camera.position.set(12, 0, 0);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2.6;
controls.maxDistance = 55;
controls.target.set(18, 0, 0);
controls.rotateSpeed = 0.45;
controls.panSpeed = 0.55;

const orbit = createOrbitSystem({
  semiMajorAxis: 18,
  planetRadius: PLANET_RADIUS,
  mood: "dream",
});
scene.add(orbit);

const dreamSpace = createDreamSpace({ seed: 41 });
scene.add(dreamSpace);

let planet = null;
let christmasDecor = null;
let megaTree = null;
let noelAtmosphere = null;
let wireframe = false;
let autoOrbit = true;
let frequency = 20;

const _planetPos = new THREE.Vector3();
const _prevPlanetPos = new THREE.Vector3();
const _planetDelta = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _planetQuat = new THREE.Quaternion();
const _invPlanetQuat = new THREE.Quaternion();
const _camLocalOffset = new THREE.Vector3(10, 4.5, 12);
let userDragging = false;
let cameraLocalReady = false;
let havePrevPlanetPos = false;

function syncCameraLocalOffset() {
  if (!orbit?.userData?.planetMount) return;
  getPlanetWorldPosition(orbit, _planetPos);
  orbit.userData.planetMount.getWorldQuaternion(_planetQuat);
  _invPlanetQuat.copy(_planetQuat).invert();
  _camLocalOffset.copy(camera.position).sub(_planetPos).applyQuaternion(_invPlanetQuat);
}

controls.addEventListener("start", () => {
  userDragging = true;
});
controls.addEventListener("end", () => {
  userDragging = false;
  syncCameraLocalOffset();
});

function updateZoomLimits() {
  const f = Math.max(1, frequency);
  const facePitch = (2.15 * PLANET_RADIUS) / f;
  const fov = (camera.fov * Math.PI) / 180;
  const halfW = Math.tan(fov * 0.5);
  const surfaceDist = (2.4 * facePitch) / (2 * halfW);
  controls.minDistance = PLANET_RADIUS + surfaceDist;
  controls.maxDistance = Math.max(55, PLANET_RADIUS * 48);
}

function updateBiomeStats(slots) {
  if (!slots) return;
  const counts = {};
  slots.forEach((s) => {
    counts[s.biome] = (counts[s.biome] || 0) + 1;
  });
  const land = slots.filter((s) => s.land).length;
  const ocean = slots.length - land;
  const decorN = christmasDecor?.children?.length ?? 0;
  if (statLandEl) statLandEl.textContent = String(land);
  if (statOceanEl) statOceanEl.textContent = String(ocean);
  if (statDecorEl) statDecorEl.textContent = String(decorN);
  if (!biomeStatsEl) return;
  const rows = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<li><span class="kind">${biomeLabel(id)}</span>${n}</li>`)
    .join("");
  biomeStatsEl.innerHTML = `
    <li><span class="kind">图鉴</span>${PROP_CATALOG.length}</li>
    ${rows}
  `;
}

function rebuild() {
  if (loadingEl) {
    loadingEl.style.display = "block";
    loadingEl.textContent = "";
  }

  requestAnimationFrame(() => {
    if (planet) {
      const mount = orbit.userData.planetMount;
      if (mount) mount.remove(planet);
      const disposedMats = new Set();
      planet.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          });
        }
      });
      planet = null;
      christmasDecor = null;
      megaTree = null;
      noelAtmosphere = null;
    }

    planet = createSoccerBall({
      radius: PLANET_RADIUS,
      wireframe,
      frequency,
      theme: "christmas",
    });
    // Soft candy halo hugging the surface
    const candyHalo = new THREE.Mesh(
      new THREE.IcosahedronGeometry(PLANET_RADIUS * 1.02, 3),
      new THREE.MeshBasicMaterial({
        color: 0xffb8de,
        transparent: true,
        opacity: 0.28,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    candyHalo.name = "candyHalo";
    candyHalo.userData.skipPick = true;
    planet.add(candyHalo);
    const mintHalo = new THREE.Mesh(
      new THREE.IcosahedronGeometry(PLANET_RADIUS * 1.045, 2),
      new THREE.MeshBasicMaterial({
        color: 0xa8e8ff,
        transparent: true,
        opacity: 0.1,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    mintHalo.name = "mintHalo";
    mintHalo.userData.skipPick = true;
    planet.add(mintHalo);
    orbit.userData.planetMount.add(planet);

    megaTree = createMegaChristmasTree({
      planetRadius: PLANET_RADIUS,
      axis: TREE_AXIS,
      seed: 42,
    });
    planet.add(megaTree);

    christmasDecor = decorateFaces(planet.userData.faceSlots, {
      seed: 11,
      scale: 1.08,
      frequency,
      density: 1.55,
      keepOutZones: [{ normal: TREE_AXIS.clone(), cosKeepOut: 0.88 }],
    });
    planet.add(christmasDecor);

    noelAtmosphere = createNoelAtmosphere(PLANET_RADIUS, { seed: 27 });
    planet.add(noelAtmosphere);

    const { total } = goldbergFaceCount(frequency);
    if (faceCountEl) faceCountEl.textContent = total.toLocaleString("en-US");
    updateZoomLimits();
    updateBiomeStats(planet.userData.faceSlots);
    frameCameraOnHero();
    cameraLocalReady = true;
    if (loadingEl) loadingEl.style.display = "none";
  });
}

freqRow?.querySelectorAll("button[data-f]").forEach((btn) => {
  btn.addEventListener("click", () => {
    frequency = Number(btn.dataset.f) || 15;
    freqRow.querySelectorAll("button[data-f]").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    rebuild();
  });
});

btnSpin?.addEventListener("click", () => {
  autoOrbit = !autoOrbit;
  btnSpin.classList.toggle("active", autoOrbit);
});

btnWire?.addEventListener("click", () => {
  wireframe = !wireframe;
  btnWire.classList.toggle("active", wireframe);
  rebuild();
});

/** Soft hero framing: tree readable, not top-down. */
function frameCameraOnHero(viewDist = 5.4) {
  getPlanetWorldPosition(orbit, _planetPos);
  if (orbit?.userData?.planetMount) {
    orbit.userData.planetMount.getWorldQuaternion(_planetQuat);
  }
  _camOffset.copy(TREE_AXIS).applyQuaternion(_planetQuat).normalize();
  // Blend with a side vector so the canopy reads in profile
  _sunDir.set(1, 0.15, 0.35).normalize().applyQuaternion(_planetQuat);
  _camOffset.lerp(_sunDir, 0.42).normalize();
  const dist = Math.max(viewDist, controls.minDistance);
  controls.target.copy(_planetPos).addScaledVector(_camOffset, PLANET_RADIUS * 0.15);
  camera.position.copy(_planetPos).addScaledVector(_camOffset, dist);
  controls.update();
  syncCameraLocalOffset();
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  updateOrbitSystem(orbit, dt, t, {
    revolution: autoOrbit,
    rotation: autoOrbit,
  });

  getPlanetWorldPosition(orbit, _planetPos);
  orbit.userData.planetMount.getWorldQuaternion(_planetQuat);

  if (megaTree) updateMegaTree(megaTree, t, dt);
  if (noelAtmosphere) updateNoelAtmosphere(noelAtmosphere, t, dt);
  if (dreamSpace) updateDreamSpace(dreamSpace, t, dt, _planetPos);
  if (noelParty) {
    noelParty.intensity = 0.32 + Math.sin(t * 2.2) * 0.18;
    noelParty.position.x = _planetPos.x + 12 + Math.sin(t * 0.35) * 4;
    noelParty.position.y = _planetPos.y + 3;
    noelParty.position.z = _planetPos.z + 2 + Math.cos(t * 0.4) * 5;
  }
  if (planet?.userData?.sharedMat) {
    planet.userData.sharedMat.emissiveIntensity = 0.14 + Math.sin(t * 0.7) * 0.05;
  }
  const candyHalo = planet?.getObjectByName("candyHalo");
  if (candyHalo?.material) {
    candyHalo.material.opacity = 0.22 + Math.sin(t * 0.55) * 0.08;
  }

  if (christmasDecor) {
    getSunDirectionTowardPlanet(orbit, _sunDir);
    updateNightLights(christmasDecor, _sunDir, _planetQuat);
  }

  if (!cameraLocalReady) {
    frameCameraOnHero();
    cameraLocalReady = true;
  }

  if (userDragging) {
    if (havePrevPlanetPos) {
      _planetDelta.copy(_planetPos).sub(_prevPlanetPos);
      camera.position.add(_planetDelta);
      controls.target.add(_planetDelta);
    }
  } else {
    _camOffset.copy(_camLocalOffset).applyQuaternion(_planetQuat);
    controls.target.copy(_planetPos);
    camera.position.copy(_planetPos).add(_camOffset);
  }

  _prevPlanetPos.copy(_planetPos);
  havePrevPlanetPos = true;

  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

rebuild();
animate();
