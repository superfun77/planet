import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  createSoccerBall,
  createDodecahedron,
  goldbergFaceCount,
} from "./pentagonSphere.js";
import { biomeLabel } from "./planetBiomes.js";
import {
  createOrbitSystem,
  updateOrbitSystem,
  getPlanetWorldPosition,
  getSunDirectionTowardPlanet,
} from "./orbitSystem.js";
import {
  BUILDING_CATALOG,
  updateBeltFlow,
  updateBuildingBeltIO,
  updateBuildingNightGlow,
  updateBuildingWorkAnim,
  stressFillBelts,
  getCableCarMax,
} from "./craftProps.js?v=20260330d";
import { createSurfacePlacement } from "./surfacePlacement.js";
import { DEFAULT_LAYOUT } from "./defaultLayout.js";

const LAYOUT_LS_KEY = "forge.layout.default";

function loadSavedLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.layout?.version === 1) return parsed;
    }
  } catch {
    /* ignore */
  }
  if (DEFAULT_LAYOUT?.version === 1 && (DEFAULT_LAYOUT.buildings?.length || DEFAULT_LAYOUT.belts?.length)) {
    return { frequency: DEFAULT_LAYOUT.frequency ?? 50, layout: DEFAULT_LAYOUT };
  }
  return null;
}

function saveLayoutAsDefault() {
  const layout = placement.serializeLayout();
  const payload = { frequency, layout, savedAt: Date.now() };
  localStorage.setItem(LAYOUT_LS_KEY, JSON.stringify(payload));
  window.__FORGE_LAST_LAYOUT__ = payload;
  console.info(
    `[forge] 已保存默认布局：建筑 ${layout.buildings.length} · 传送带 ${layout.belts.length}`
  );
  return payload;
}

function applyDefaultLayout() {
  const saved = loadSavedLayout();
  if (!saved?.layout) return false;
  if (saved.frequency != null && saved.frequency !== frequency) {
    console.warn(`[forge] 默认布局频率 f=${saved.frequency}，当前 f=${frequency}，仍尝试恢复`);
  }
  const ok = placement.restoreLayout(saved.layout);
  if (ok) updateBiomeStats(planet?.userData.faceSlots, placedRoot);
  return ok;
}

const canvas = document.getElementById("c");
const legend = document.getElementById("legend");
const faceCountEl = document.getElementById("face-count");
const legPent = document.getElementById("leg-pent");
const legHex = document.getElementById("leg-hex");
const freqRow = document.getElementById("freq-row");
const catalogEl = document.getElementById("prop-catalog");
const biomeStatsEl = document.getElementById("biome-stats");
const placeHintEl = document.getElementById("place-hint");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080a10);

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
controls.minDistance = 2.4;
controls.maxDistance = 55;
controls.target.set(18, 0, 0);
controls.rotateSpeed = 0.45;
controls.panSpeed = 0.55;
// Left click reserved for placing buildings; orbit only with middle mouse (滚轮按下)
controls.mouseButtons.LEFT = null;
controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE;
controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
controls.touches.ONE = null;
controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;

/** Slow orbit when zoomed in so surface dragging stays controllable. */
function updateOrbitDragSpeed() {
  const dist = camera.position.distanceTo(controls.target);
  const minD = controls.minDistance;
  const maxD = controls.maxDistance;
  const t = Math.max(0, Math.min(1, (dist - minD) / Math.max(1e-4, maxD - minD)));
  // near surface ≈ 0.12, far overview ≈ 0.55
  controls.rotateSpeed = 0.12 + t * 0.43;
  controls.panSpeed = 0.2 + t * 0.45;
}

/** Closest zoom ≈ cellsAcross faces filling the screen width (lower = zoom in more). */
function updateZoomLimits(freq = frequency, radius = PLANET_RADIUS, cellsAcross = 2.2) {
  const f = Math.max(1, freq);
  const facePitch = (2.15 * radius) / f; // approx center-to-center of neighboring cells
  const fov = (camera.fov * Math.PI) / 180;
  const halfW = Math.tan(fov * 0.5);
  const surfaceDist = (cellsAcross * facePitch) / (2 * halfW);
  controls.minDistance = radius + surfaceDist;
  controls.maxDistance = Math.max(55, radius * 48);
}

let userDragging = false;
const _planetQuat = new THREE.Quaternion();
const _invPlanetQuat = new THREE.Quaternion();
const _camLocalOffset = new THREE.Vector3(10, 4.5, 12);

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

const orbit = createOrbitSystem({
  semiMajorAxis: 18,
  planetRadius: 1.15,
});
scene.add(orbit);

let planet = null;
let placedRoot = null;
let mode = "soccer";
let wireframe = false;
let autoOrbit = true;
let frequency = 50;

const PLANET_RADIUS = 1.15;
updateZoomLimits();

if (catalogEl) {
  catalogEl.innerHTML = BUILDING_CATALOG.map(
    (b) => `<li><span class="kind">${b.kind}</span>${b.label}</li>`
  ).join("");
}

function updateLegend() {
  if (mode === "soccer") {
    const { pentagons, hexagons, total } = goldbergFaceCount(frequency);
    legend.style.display = "flex";
    freqRow.style.display = "flex";
    legPent.textContent = String(pentagons);
    legHex.textContent = String(hexagons);
    faceCountEl.textContent = `共 ${total} 面`;
  } else {
    legend.style.display = "none";
    freqRow.style.display = "none";
  }
}

function updateBiomeStats(slots, root) {
  if (!biomeStatsEl || !slots) return;
  const counts = {};
  slots.forEach((s) => {
    counts[s.biome] = (counts[s.biome] || 0) + 1;
  });
  const kids = root ? root.children.filter((c) => c.userData?.placedBuilding) : [];
  const furnaceCount = kids.filter((c) => c.userData.buildingId === "furnace").length;
  const tableCount = kids.filter((c) => c.userData.buildingId === "craftingTable").length;
  const meterCount = kids.filter((c) => c.userData.buildingId === "beltMeter").length;
  const beltCount = kids.filter((c) => c.userData.buildingId === "conveyor").length;
  const land = slots.filter((s) => s.land).length;
  const ocean = slots.length - land;
  const rows = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<li><span class="kind">${biomeLabel(id)}</span>${n}</li>`)
    .join("");
  biomeStatsEl.innerHTML = `
    <li><span class="kind">陆地</span>${land}</li>
    <li><span class="kind">海洋</span>${ocean}</li>
    <li><span class="kind">熔炉</span>${furnaceCount}</li>
    <li><span class="kind">制造台</span>${tableCount}</li>
    <li><span class="kind">测速仪</span>${meterCount}</li>
    <li><span class="kind">传送带</span>${beltCount}</li>
    ${rows}
  `;
}

const loadingEl = document.getElementById("loading");

const placement = createSurfacePlacement({
  camera,
  canvas,
  controls,
  getPlanet: () => planet,
  getPlacedRoot: () => placedRoot,
  landOnly: true,
  cellCover: 0.82,
  onPlace: () => {
    updateBiomeStats(planet?.userData.faceSlots, placedRoot);
    // Keep latest placement as the default spawn layout
    saveLayoutAsDefault();
  },
  onStateChange: () => refreshPlaceHint(),
});

function refreshPlaceHint() {
  if (!placeHintEl) return;
  const tool = placement.getTool();
  if (tool === "furnace") {
    placeHintEl.textContent = "放置模式：电弧熔炉 · 左键点陆地格子 · Esc 取消";
  } else if (tool === "craftingTable") {
    placeHintEl.textContent = "放置模式：制造台 · 左键点陆地格子 · Esc 取消";
  } else if (tool === "beltMeter") {
    placeHintEl.textContent = "放置模式：测速仪 · 点传送带旁的陆地格子，显示每秒通过量 · Esc 取消";
  } else if (tool === "cableCar") {
    const max = getCableCarMax?.() ?? 1;
    const phase = placement.getCableCarPhase?.();
    placeHintEl.textContent =
      phase === "belt"
        ? `缆车：已选机器 → 再点旁边一段传送带挂夹爪（每机 ${max} 个；4 机满一条 6/s 带）· Esc 重选机器`
        : `缆车：先点熔炉/制造台，再点传送带；每机 ${max} 爪，4 机刚好铺满一条带 · Esc 取消`;
  } else if (tool === "conveyor") {
    const phase = placement.getBeltPhase?.();
    placeHintEl.textContent =
      phase === "end"
        ? "传送带：再点任意端点，自动沿格子边规划路径（箭头朝终点）· Esc 取消起点"
        : "传送带：先点六边形一个端点作起点 · Esc 取消";
  } else if (tool === "demolish") {
    const hover = placement.getDemolishHoverLabel?.();
    placeHintEl.textContent = hover
      ? `拆除：即将拆除「${hover}」· 左键确认 · Esc 取消`
      : "拆除：对准建筑 / 一条传送带 / 一辆夹爪（红皮为目标）· Esc 取消";
  } else {
    placeHintEl.textContent = "按住滚轮拖拽环视 · 滚轮远近 · 左键放置/缆车/拆除";
  }
}

function rebuild() {
  if (loadingEl) {
    loadingEl.style.display = "block";
    loadingEl.textContent =
      frequency >= 40
        ? `生成中（约 ${10 * frequency * frequency + 2} 面，可能较慢）…`
        : frequency >= 15
          ? `生成中（约 ${10 * frequency * frequency + 2} 面）…`
          : "生成中…";
  }

  requestAnimationFrame(() => {
    placement.clearGhost();
    placement.clearOccupied();

    if (planet) {
      if (placedRoot) {
        planet.remove(placedRoot);
        placedRoot = null;
      }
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
    }

    planet =
      mode === "soccer"
        ? createSoccerBall({
            radius: PLANET_RADIUS,
            wireframe,
            frequency,
            theme: "planet",
          })
        : createDodecahedron({ radius: PLANET_RADIUS, wireframe, theme: "planet" });
    orbit.userData.planetMount.add(planet);
    // Atmosphere disabled: BackSide additive haze leaked through plate seams as lit grid lines

    placedRoot = new THREE.Group();
    placedRoot.name = "placedBuildings";
    planet.add(placedRoot);

    updateZoomLimits(frequency, PLANET_RADIUS);
    // Keep current framing legal after frequency changes
    const dist = camera.position.distanceTo(controls.target);
    if (dist < controls.minDistance) {
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, controls.minDistance);
      syncCameraLocalOffset();
    }

    updateLegend();
    updateBiomeStats(planet.userData.faceSlots, placedRoot);
    // Restore last/default factory layout after the planet mesh exists
    applyDefaultLayout();
    updateBiomeStats(planet.userData.faceSlots, placedRoot);
    if (loadingEl) loadingEl.style.display = "none";
  });
}

rebuild();

// Manual: Ctrl+Shift+S 把当前摆放记为默认开局
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.shiftKey && (e.key === "S" || e.key === "s")) {
    e.preventDefault();
    const payload = saveLayoutAsDefault();
    if (placeHintEl) {
      placeHintEl.textContent = `已设为默认开局（建筑 ${payload.layout.buildings.length} · 传送带 ${payload.layout.belts.length}）`;
    }
  }
});

window.__FORGE_SAVE_DEFAULT__ = saveLayoutAsDefault;
window.__FORGE_LOAD_DEFAULT__ = applyDefaultLayout;
window.__FORGE_DUMP_LAYOUT__ = () => placement.serializeLayout();
/** Pack all belts solid — meter should approach 带上限 (~6/s). */
window.__FORGE_STRESS_BELT__ = () => stressFillBelts(placedRoot);

const btnSoccer = document.getElementById("btn-soccer");
const btnDodeca = document.getElementById("btn-dodeca");
const btnWire = document.getElementById("btn-wire");
const btnSpin = document.getElementById("btn-spin");
const btnFurnace = document.getElementById("btn-furnace");
const btnTable = document.getElementById("btn-table");
const btnMeter = document.getElementById("btn-meter");
const btnCable = document.getElementById("btn-cable");
const btnBelt = document.getElementById("btn-belt");
const btnDemo = document.getElementById("btn-demo");

function syncToolButtons() {
  const tool = placement.getTool();
  btnFurnace?.classList.toggle("active", tool === "furnace");
  btnTable?.classList.toggle("active", tool === "craftingTable");
  btnMeter?.classList.toggle("active", tool === "beltMeter");
  btnCable?.classList.toggle("active", tool === "cableCar");
  btnBelt?.classList.toggle("active", tool === "conveyor");
  btnDemo?.classList.toggle("active", tool === "demolish");
  refreshPlaceHint();
}

btnSoccer.addEventListener("click", () => {
  mode = "soccer";
  btnSoccer.classList.add("active");
  btnDodeca.classList.remove("active");
  rebuild();
});

btnDodeca.addEventListener("click", () => {
  mode = "dodeca";
  btnDodeca.classList.add("active");
  btnSoccer.classList.remove("active");
  rebuild();
});

btnWire.addEventListener("click", () => {
  wireframe = !wireframe;
  btnWire.classList.toggle("active", wireframe);
  rebuild();
});

btnSpin.addEventListener("click", () => {
  autoOrbit = !autoOrbit;
  btnSpin.classList.toggle("active", autoOrbit);
});

btnFurnace?.addEventListener("click", () => {
  const next = placement.getTool() === "furnace" ? null : "furnace";
  placement.setTool(next);
  syncToolButtons();
});

btnTable?.addEventListener("click", () => {
  const next = placement.getTool() === "craftingTable" ? null : "craftingTable";
  placement.setTool(next);
  syncToolButtons();
});

btnMeter?.addEventListener("click", () => {
  const next = placement.getTool() === "beltMeter" ? null : "beltMeter";
  placement.setTool(next);
  syncToolButtons();
});

btnCable?.addEventListener("click", () => {
  const next = placement.getTool() === "cableCar" ? null : "cableCar";
  placement.setTool(next);
  syncToolButtons();
});

btnBelt?.addEventListener("click", () => {
  const next = placement.getTool() === "conveyor" ? null : "conveyor";
  placement.setTool(next);
  syncToolButtons();
});

btnDemo?.addEventListener("click", () => {
  const next = placement.getTool() === "demolish" ? null : "demolish";
  placement.setTool(next);
  syncToolButtons();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") syncToolButtons();
});

freqRow.querySelectorAll("button[data-f]").forEach((btn) => {
  btn.classList.toggle("active", Number(btn.dataset.f) === frequency);
  btn.addEventListener("click", () => {
    frequency = Number(btn.dataset.f);
    freqRow.querySelectorAll("button[data-f]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    updateZoomLimits(frequency, PLANET_RADIUS);
    if (mode === "soccer") rebuild();
  });
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const _planetPos = new THREE.Vector3();
const _prevPlanetPos = new THREE.Vector3();
const _planetDelta = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
let cameraLocalReady = false;
let havePrevPlanetPos = false;

/** Default view: camera on the sun–planet line, looking at the day face. */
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
  // Sit between sun and planet → day side toward camera
  camera.position.copy(_planetPos).addScaledVector(_camOffset, -dist);
  controls.update();
  syncCameraLocalOffset();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  updateOrbitSystem(orbit, dt, t, {
    revolution: autoOrbit,
    rotation: autoOrbit,
  });
  if (placedRoot) {
    updateBeltFlow(placedRoot, dt);
    updateBuildingBeltIO(placedRoot, dt);
  }

  getPlanetWorldPosition(orbit, _planetPos);
  orbit.userData.planetMount.getWorldQuaternion(_planetQuat);
  if (placedRoot) {
    getSunDirectionTowardPlanet(orbit, _sunDir);
    updateBuildingNightGlow(placedRoot, _sunDir, _planetQuat);
    updateBuildingWorkAnim(placedRoot, t);
  }

  if (!cameraLocalReady) {
    frameCameraOnSunPlanetLine();
    cameraLocalReady = true;
  }

  if (userDragging) {
    // Dragging: keep world look-angle, but ride along with 公转
    if (havePrevPlanetPos) {
      _planetDelta.copy(_planetPos).sub(_prevPlanetPos);
      camera.position.add(_planetDelta);
      controls.target.add(_planetDelta);
    }
  } else {
    // Idle: lock viewpoint in planet-local space (follows 自转 + 公转)
    _camOffset.copy(_camLocalOffset).applyQuaternion(_planetQuat);
    controls.target.copy(_planetPos);
    camera.position.copy(_planetPos).add(_camOffset);
  }

  _prevPlanetPos.copy(_planetPos);
  havePrevPlanetPos = true;

  updateOrbitDragSpeed();
  controls.update();
  renderer.render(scene, camera);
}

syncToolButtons();
animate();
