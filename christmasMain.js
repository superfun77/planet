import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createSoccerBall, goldbergFaceCount } from "./pentagonSphere.js";
import { biomeLabel } from "./planetBiomes.js";
import {
  createOrbitSystem,
  updateOrbitSystem,
  getPlanetWorldPosition,
  getSunDirectionTowardPlanet,
} from "./orbitSystem.js";
import { decorateFaces, PROP_CATALOG } from "./christmasProps.js";
import {
  createMegaChristmasTree,
  updateMegaTree,
} from "./megaChristmasTree.js";
import { updateNightLights } from "./settlements.js";

const canvas = document.getElementById("c");
const loadingEl = document.getElementById("loading");
const faceCountEl = document.getElementById("face-count");
const biomeStatsEl = document.getElementById("biome-stats");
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
renderer.toneMappingExposure = 0.98;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0610);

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
});
scene.add(orbit);

let planet = null;
let christmasDecor = null;
let megaTree = null;
let wireframe = false;
let autoOrbit = true;
let frequency = 15;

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
  if (!biomeStatsEl || !slots) return;
  const counts = {};
  slots.forEach((s) => {
    counts[s.biome] = (counts[s.biome] || 0) + 1;
  });
  const land = slots.filter((s) => s.land).length;
  const ocean = slots.length - land;
  const decorN = christmasDecor?.children?.length ?? 0;
  const rows = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<li><span class="kind">${biomeLabel(id)}</span>${n}</li>`)
    .join("");
  biomeStatsEl.innerHTML = `
    <li><span class="kind">陆地</span>${land}</li>
    <li><span class="kind">海洋</span>${ocean}</li>
    <li><span class="kind">装饰</span>${decorN}</li>
    <li><span class="kind">图鉴</span>${PROP_CATALOG.length}</li>
    ${rows}
  `;
}

function rebuild() {
  if (loadingEl) {
    loadingEl.style.display = "block";
    loadingEl.textContent = `生成圣诞星（约 ${10 * frequency * frequency + 2} 面）…`;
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
    }

    planet = createSoccerBall({
      radius: PLANET_RADIUS,
      wireframe,
      frequency,
      theme: "christmas",
    });
    orbit.userData.planetMount.add(planet);

    megaTree = createMegaChristmasTree({
      planetRadius: PLANET_RADIUS,
      axis: TREE_AXIS,
      seed: 42,
    });
    planet.add(megaTree);

    christmasDecor = decorateFaces(planet.userData.faceSlots, {
      seed: 11,
      scale: 1,
      frequency,
      keepOutZones: [{ normal: TREE_AXIS.clone(), cosKeepOut: 0.9 }],
    });
    planet.add(christmasDecor);

    const { total } = goldbergFaceCount(frequency);
    if (faceCountEl) faceCountEl.textContent = `共 ${total} 面`;
    updateZoomLimits();
    updateBiomeStats(planet.userData.faceSlots);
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

function frameCameraOnSunPlanetLine(viewDist = 5.5) {
  getPlanetWorldPosition(orbit, _planetPos);
  const sun = orbit.userData.sun;
  if (sun) sun.getWorldPosition(_camOffset);
  else _camOffset.set(0, 0, 0);
  _camOffset.subVectors(_planetPos, _camOffset);
  if (_camOffset.lengthSq() < 1e-8) _camOffset.set(1, 0, 0);
  _camOffset.normalize();
  const dist = Math.max(viewDist, controls.minDistance);
  controls.target.copy(_planetPos);
  camera.position.copy(_planetPos).addScaledVector(_camOffset, -dist);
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

  if (megaTree) updateMegaTree(megaTree, t, dt);

  getPlanetWorldPosition(orbit, _planetPos);
  orbit.userData.planetMount.getWorldQuaternion(_planetQuat);
  if (christmasDecor) {
    getSunDirectionTowardPlanet(orbit, _sunDir);
    updateNightLights(christmasDecor, _sunDir, _planetQuat);
  }

  if (!cameraLocalReady) {
    frameCameraOnSunPlanetLine();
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
