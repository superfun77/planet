import * as THREE from "three";
import { createBuilding, makeBeltJunction } from "./craftProps.js";

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _localPoint = new THREE.Vector3();
const _localNormal = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _n = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _mid = new THREE.Vector3();

/** Align building +Y to face normal, +X to cell corner (角点对齐). */
function orientToCell(obj, normal, cornerDir) {
  _y.copy(normal).normalize();
  if (cornerDir && cornerDir.lengthSq() > 1e-10) {
    _x.copy(cornerDir).normalize();
    _x.addScaledVector(_y, -_x.dot(_y));
    if (_x.lengthSq() < 1e-10) {
      _x.set(1, 0, 0);
      if (Math.abs(_y.dot(_x)) > 0.9) _x.set(0, 0, 1);
    } else {
      _x.normalize();
    }
  } else {
    _x.set(1, 0, 0);
    if (Math.abs(_y.dot(_x)) > 0.9) _x.set(0, 0, 1);
  }
  _z.crossVectors(_x, _y).normalize();
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  _q.setFromRotationMatrix(_m);
  obj.quaternion.copy(_q);
}

/** Belt: +Y = surface normal, +Z = along edge. */
function orientAlongEdge(obj, normal, edgeDir) {
  _y.copy(normal).normalize();
  _z.copy(edgeDir).normalize();
  _z.addScaledVector(_y, -_z.dot(_y));
  if (_z.lengthSq() < 1e-10) {
    _z.set(0, 0, 1);
    _z.addScaledVector(_y, -_z.dot(_y)).normalize();
  } else {
    _z.normalize();
  }
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y).normalize();
  _m.makeBasis(_x, _y, _z);
  _q.setFromRotationMatrix(_m);
  obj.quaternion.copy(_q);
}

function nearestSlot(slots, localPoint, landOnly) {
  if (!slots?.length) return null;
  const hasLandFlags = slots.some((s) => s.land === true || s.land === false);
  let best = null;
  let bestDist = Infinity;
  for (const slot of slots) {
    if (landOnly && hasLandFlags && !slot.land) continue;
    const d = slot.center.distanceToSquared(localPoint);
    if (d < bestDist) {
      bestDist = d;
      best = slot;
    }
  }
  return best;
}

/** Coarse key — face-inset corners near one mesh vertex often differ past 1e-4. */
function vertKey(v) {
  return `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
}

function edgeKey(a, b) {
  const sa = vertKey(a);
  const sb = vertKey(b);
  return sa < sb ? `${sa}|${sb}` : `${sb}|${sa}`;
}

/** Merge radius for endpoints that belong to the same logical mesh vertex.
 * Must stay well below typical edge length (f=50 ≈ 0.05) or a/b collapse and belts vanish. */
const VERT_MERGE_EPS = 0.012;

/** Nearest corner among nearby face slots. */
function nearestCorner(slots, localPoint, landOnly, maxDistSq = Infinity) {
  if (!slots?.length) return null;
  const hasLandFlags = slots.some((s) => s.land === true || s.land === false);
  let best = null;
  let bestDist = maxDistSq;
  for (const slot of slots) {
    if (landOnly && hasLandFlags && !slot.land) continue;
    const corners = slot.corners;
    if (!corners?.length) continue;
    for (let i = 0; i < corners.length; i++) {
      const d = corners[i].distanceToSquared(localPoint);
      if (d < bestDist) {
        bestDist = d;
        best = { corner: corners[i], slot, index: i, distSq: d };
      }
    }
  }
  return best;
}

/** True if two points are the same logical vertex. */
function sameVert(a, b, eps = VERT_MERGE_EPS) {
  return a.distanceToSquared(b) <= eps * eps;
}

/**
 * Build undirected corner graph from face edges (land faces only when landOnly).
 * Nearby inset corners collapse via quantized keys (O(1), safe at f=50).
 */
function buildCornerGraph(slots, landOnly) {
  const hasLandFlags = slots.some((s) => s.land === true || s.land === false);
  /** @type {{ pos: THREE.Vector3 }[]} */
  const nodes = [];
  /** @type {Map<string, number>} */
  const keyToIdx = new Map();
  /** @type {Map<number, { to: number, length: number, a: THREE.Vector3, b: THREE.Vector3, mid: THREE.Vector3, normal: THREE.Vector3, radius: number, key: string }[]>} */
  const adj = new Map();
  /** @type {Set<string>} */
  const linked = new Set();

  function nodeIndex(p) {
    const k = vertKey(p);
    let idx = keyToIdx.get(k);
    if (idx != null) return idx;
    idx = nodes.length;
    nodes.push({ pos: p.clone() });
    keyToIdx.set(k, idx);
    adj.set(idx, []);
    return idx;
  }

  function link(i, j, payload) {
    if (i === j) return;
    const undirected = i < j ? `${i}|${j}` : `${j}|${i}`;
    if (linked.has(undirected)) return;
    linked.add(undirected);
    adj.get(i).push({ to: j, ...payload });
    adj.get(j).push({
      to: i,
      length: payload.length,
      a: payload.b,
      b: payload.a,
      mid: payload.mid,
      normal: payload.normal,
      radius: payload.radius,
      key: payload.key,
    });
  }

  for (const slot of slots) {
    if (landOnly && hasLandFlags && !slot.land) continue;
    const corners = slot.corners;
    if (!corners?.length) continue;
    const radius = slot.radius || 0.06;
    const normal = slot.normal;
    for (let i = 0; i < corners.length; i++) {
      const ca = corners[i];
      const cb = corners[(i + 1) % corners.length];
      const len = ca.distanceTo(cb);
      if (len < 1e-8) continue;
      const ia = nodeIndex(ca);
      const ib = nodeIndex(cb);
      const pa = nodes[ia].pos;
      const pb = nodes[ib].pos;
      const mid = pa.clone().add(pb).multiplyScalar(0.5);
      link(ia, ib, {
        length: len,
        a: pa.clone(),
        b: pb.clone(),
        mid,
        normal: normal.clone(),
        radius,
        key: edgeKey(pa, pb),
      });
    }
  }

  return { nodes, adj, slotCount: slots.length };
}

function nearestGraphNode(graph, point) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < graph.nodes.length; i++) {
    const d = graph.nodes[i].pos.distanceToSquared(point);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Shortest path (fewest hops) along hex corners. Returns directed edge list start→end.
 */
function findVertexPath(graph, startPos, endPos) {
  if (!graph?.nodes?.length) return null;
  const s = nearestGraphNode(graph, startPos);
  const t = nearestGraphNode(graph, endPos);
  if (s < 0 || t < 0) return null;
  if (s === t) return [];

  const prev = new Int32Array(graph.nodes.length).fill(-1);
  const prevEdge = new Array(graph.nodes.length).fill(null);
  const seen = new Uint8Array(graph.nodes.length);
  const queue = [s];
  seen[s] = 1;
  let qi = 0;
  while (qi < queue.length) {
    const cur = queue[qi++];
    if (cur === t) break;
    const list = graph.adj.get(cur) || [];
    for (const e of list) {
      if (seen[e.to]) continue;
      seen[e.to] = 1;
      prev[e.to] = cur;
      prevEdge[e.to] = e;
      queue.push(e.to);
    }
  }

  if (!seen[t]) return null;
  const edges = [];
  for (let v = t; v !== s; v = prev[v]) {
    const e = prevEdge[v];
    if (!e) return null;
    edges.push({
      a: e.a.clone(),
      b: e.b.clone(),
      mid: e.mid.clone(),
      dir: e.b.clone().sub(e.a).normalize(),
      length: e.length,
      normal: e.normal.clone(),
      radius: e.radius,
      key: e.key,
    });
  }
  edges.reverse();
  return edges;
}

/**
 * Mouse place / preview for industrial buildings on the planet surface.
 */
export function createSurfacePlacement({
  camera,
  canvas,
  controls,
  getPlanet,
  getPlacedRoot,
  onPlace,
  landOnly = true,
  /** Fraction of face diameter — inset one ring, corners still match cell corners. */
  cellCover = 0.82,
  /** Belt width as fraction of face radius. */
  beltWidthCover = 0.088 * 1.5 * 1.5,
  onStateChange = null,
}) {
  let toolId = null;
  let ghost = null;
  let canPlace = false;
  let pointerDown = null;
  let occupied = new Set();
  /** @type {Map<string, { building: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3, normal: THREE.Vector3, widthScale: number }>} */
  const beltRecords = new Map();
  /** @type {Map<string, THREE.Object3D>} */
  const junctions = new Map();
  /** Canonical shared vertices so adjacent-face corners still join. */
  /** @type {THREE.Vector3[]} */
  const canonVerts = [];
  /** Two-click belt: first chosen hex corner (start / tail). */
  /** @type {null | { pos: THREE.Vector3, marker: THREE.Object3D }} */
  let beltAnchor = null;
  let anchorMarker = null;
  /** @type {ReturnType<typeof buildCornerGraph> | null} */
  let beltGraph = null;
  let pathGhost = null;

  const _p1 = new THREE.Vector3();
  const _p2 = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const _bis = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _ref = new THREE.Vector3();

  function snapVert(p) {
    let best = null;
    let bestD = VERT_MERGE_EPS * VERT_MERGE_EPS;
    for (const c of canonVerts) {
      const d = c.distanceToSquared(p);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best) return best.clone();
    const created = p.clone();
    canonVerts.push(created);
    return created.clone();
  }

  function clearJunction(vKey) {
    const j = junctions.get(vKey);
    if (!j) return;
    j.parent?.remove(j);
    junctions.delete(vKey);
  }

  function endsNearPoint(point, eps = VERT_MERGE_EPS) {
    const out = [];
    const eps2 = eps * eps;
    for (const rec of beltRecords.values()) {
      if (rec.a.distanceToSquared(point) <= eps2) {
        out.push({
          dir: rec.dir.clone(),
          normal: rec.normal,
          widthScale: rec.widthScale,
          which: "a",
          rec,
        });
      } else if (rec.b.distanceToSquared(point) <= eps2) {
        out.push({
          dir: rec.dir.clone().negate(),
          normal: rec.normal,
          widthScale: rec.widthScale,
          which: "b",
          rec,
        });
      }
    }
    return out;
  }

  function dirsAtVertex(vKey) {
    // Prefer exact key match; also accept any belt end near a sample point with that key
    const out = [];
    let sample = null;
    for (const rec of beltRecords.values()) {
      if (vertKey(rec.a) === vKey) {
        sample = rec.a;
        break;
      }
      if (vertKey(rec.b) === vKey) {
        sample = rec.b;
        break;
      }
    }
    if (!sample) return out;
    return endsNearPoint(sample).map(({ dir, normal, widthScale }) => ({
      dir,
      normal,
      widthScale,
    }));
  }

  /** @type {Map<string, number>} inset along each belt end key `${edgeKey}@a|b` */
  const endInsets = new Map();

  function beltEndKey(edgeK, which) {
    return `${edgeK}@${which}`;
  }

  function findEdgeKeyForDirs(point, dir) {
    for (const hit of endsNearPoint(point)) {
      if (hit.dir.dot(dir) > 0.85) return { key: edgeKey(hit.rec.a, hit.rec.b), which: hit.which, rec: hit.rec };
    }
    return null;
  }

  /**
   * Place one corner unit for a ordered wedge d1→d2 around the surface normal.
   * `wedge` must be the CCW angle from d1 to d2 (not acos — that always ≤π and
   * caused two mirrored corners for a single 2-belt join).
   */
  function addSmoothBend(parent, vertex, normal, d1, d2, wedge, worldWidth, lift) {
    // Skip near-colinear; allow up to ~170° so most hex turns still get a bend
    if (!(wedge > 0.3) || !(wedge < Math.PI - 0.12)) return 0;

    _u.copy(d1).addScaledVector(normal, -d1.dot(normal));
    _v.copy(d2).addScaledVector(normal, -d2.dot(normal));
    if (_u.lengthSq() < 1e-10 || _v.lengthSq() < 1e-10) return 0;
    _u.normalize();
    _v.normalize();

    const R = worldWidth * 2.4;
    const corner = makeBeltJunction(wedge, R, worldWidth);
    const reach = corner.userData.legReach || corner.userData.inset || R;

    // +Y = normal, +Z = d1, +X = CCW side (normal × d1) so leg B is at +wedge
    _y.copy(normal);
    _z.copy(_u);
    _x.crossVectors(_y, _z).normalize();
    _z.crossVectors(_x, _y).normalize();
    _m.makeBasis(_x, _y, _z);
    _q.setFromRotationMatrix(_m);

    corner.position.copy(vertex).addScaledVector(normal, lift);
    corner.quaternion.copy(_q);
    parent.add(corner);
    return reach;
  }

  function relayoutBelt(rec) {
    if (!rec?.building) return;
    const fullLen = rec.fullLength || rec.a.distanceTo(rec.b);
    const edgeK = edgeKey(rec.a, rec.b);
    let insetA = endInsets.get(beltEndKey(edgeK, "a")) || 0;
    let insetB = endInsets.get(beltEndKey(edgeK, "b")) || 0;
    const maxTotal = fullLen * 0.72;
    if (insetA + insetB > maxTotal) {
      const s = maxTotal / (insetA + insetB);
      insetA *= s;
      insetB *= s;
    }
    const usable = Math.max(fullLen * 0.12, fullLen - insetA - insetB);
    const sx = rec.widthScale;
    const lift = rec.lift ?? sx * 0.2 * 0.22 + 0.0015;
    // Midpoint of remaining straight run (from a along dir)
    _mid.copy(rec.a).addScaledVector(rec.dir, insetA + usable * 0.5);
    rec.building.scale.set(sx, sx, usable);
    rec.building.position.copy(_mid).addScaledVector(rec.normal, lift);
    orientAlongEdge(rec.building, rec.normal, rec.dir);
  }

  function relayoutAllBelts() {
    for (const rec of beltRecords.values()) relayoutBelt(rec);
  }

  function refreshJunction(vKey, root) {
    clearJunction(vKey);
    if (!root) return;
    const ends = dirsAtVertex(vKey);
    if (ends.length < 2) {
      // Clear insets at this vertex for involved belts, then relayout
      for (const rec of beltRecords.values()) {
        const edgeK = edgeKey(rec.a, rec.b);
        if (vertKey(rec.a) === vKey) endInsets.delete(beltEndKey(edgeK, "a"));
        if (vertKey(rec.b) === vKey) endInsets.delete(beltEndKey(edgeK, "b"));
      }
      relayoutAllBelts();
      return;
    }

    let vertex = null;
    for (const rec of beltRecords.values()) {
      if (vertKey(rec.a) === vKey) {
        vertex = rec.a.clone();
        break;
      }
      if (vertKey(rec.b) === vKey) {
        vertex = rec.b.clone();
        break;
      }
    }
    if (!vertex) return;

    const sx = ends[0].widthScale;
    const worldWidth = sx * 0.22; // matches makeConveyorBelt W after scale
    const normal = ends[0].normal.clone().normalize();
    let lift = worldWidth * 0.2 + 0.0015;
    for (const rec of beltRecords.values()) {
      if (vertKey(rec.a) === vKey || vertKey(rec.b) === vKey) {
        if (rec.lift != null) lift = rec.lift;
        break;
      }
    }

    _ref.set(1, 0, 0);
    if (Math.abs(normal.dot(_ref)) > 0.85) _ref.set(0, 0, 1);
    _x.crossVectors(normal, _ref).normalize();
    _y.crossVectors(normal, _x).normalize();

    const sorted = ends.map((e) => {
      const d = e.dir.clone().addScaledVector(normal, -e.dir.dot(normal)).normalize();
      return { dir: d, ang: Math.atan2(d.dot(_y), d.dot(_x)), widthScale: e.widthScale };
    });
    sorted.sort((a, b) => a.ang - b.ang);

    // Reset insets for belts touching this vertex
    for (const rec of beltRecords.values()) {
      const edgeK = edgeKey(rec.a, rec.b);
      if (vertKey(rec.a) === vKey) endInsets.delete(beltEndKey(edgeK, "a"));
      if (vertKey(rec.b) === vKey) endInsets.delete(beltEndKey(edgeK, "b"));
    }

    const group = new THREE.Group();
    group.name = "beltJunctionGroup";
    group.userData.junctionKey = vKey;

    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const b = sorted[(i + 1) % sorted.length];
      // CCW wedge around the normal — reflex side is skipped (only one bend for 2 belts)
      let wedge = b.ang - a.ang;
      if (wedge < 0) wedge += Math.PI * 2;
      const reach = addSmoothBend(group, vertex, normal, a.dir, b.dir, wedge, worldWidth, lift);
      if (!(reach > 0)) continue;
      const hitA = findEdgeKeyForDirs(vertex, a.dir);
      const hitB = findEdgeKeyForDirs(vertex, b.dir);
      if (hitA) {
        const k = beltEndKey(edgeKey(hitA.rec.a, hitA.rec.b), hitA.which);
        endInsets.set(k, Math.max(endInsets.get(k) || 0, reach));
      }
      if (hitB) {
        const k = beltEndKey(edgeKey(hitB.rec.a, hitB.rec.b), hitB.which);
        endInsets.set(k, Math.max(endInsets.get(k) || 0, reach));
      }
    }

    if (group.children.length) {
      root.add(group);
      junctions.set(vKey, group);
    }
    relayoutAllBelts();
  }

  function cellScale(building, slot) {
    const footprint = building?.userData?.footprint || 0.8;
    const faceW = (slot?.radius || 0.06) * 2;
    return (faceW * cellCover) / footprint;
  }

  function notifyState() {
    onStateChange?.();
  }

  function clearPathGhost() {
    if (!pathGhost) return;
    pathGhost.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose?.());
      }
    });
    pathGhost.parent?.remove(pathGhost);
    pathGhost = null;
  }

  function clearBeltAnchor() {
    if (anchorMarker) {
      anchorMarker.parent?.remove(anchorMarker);
      anchorMarker = null;
    }
    beltAnchor = null;
    clearPathGhost();
    notifyState();
  }

  function getGraph(slots) {
    if (!beltGraph || beltGraph.slotCount !== slots.length) {
      beltGraph = buildCornerGraph(slots, landOnly);
    }
    return beltGraph;
  }

  function showPathGhost(root, edges, ok) {
    clearPathGhost();
    if (!edges?.length) return;
    pathGhost = new THREE.Group();
    pathGhost.name = "beltPathGhost";
    pathGhost.userData.skipPick = true;
    pathGhost.userData.isGhost = true;
    const mat = new THREE.MeshBasicMaterial({
      color: ok ? 0xf0c060 : 0xff7a5a,
      transparent: true,
      opacity: ok ? 0.68 : 0.38,
      depthWrite: false,
    });
    for (const e of edges) {
      const w = (e.radius || 0.06) * beltWidthCover;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      m.scale.set(w, Math.max(w * 0.45, 0.0015), e.length * 0.98);
      m.position.copy(e.mid).addScaledVector(e.normal, w * 0.2 + 0.0015);
      orientAlongEdge(m, e.normal, e.dir);
      m.userData.skipPick = true;
      pathGhost.add(m);
    }
    root.add(pathGhost);
  }

  function ensureAnchorMarker(root, pos, normal, radius) {
    if (!anchorMarker) {
      const g = new THREE.Group();
      g.name = "beltAnchor";
      g.userData.skipPick = true;
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0xe0a84a,
          transparent: true,
          opacity: 0.9,
          depthTest: true,
        })
      );
      g.add(ball);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 1.05, 16),
        new THREE.MeshBasicMaterial({
          color: 0xffe2a0,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);
      anchorMarker = g;
    }
    if (!anchorMarker.parent) root.add(anchorMarker);
    const s = Math.max(0.0035, (radius || 0.06) * 0.1);
    anchorMarker.scale.setScalar(s);
    anchorMarker.position.copy(pos).addScaledVector(normal, s * 0.9);
    _y.copy(normal);
    _x.set(1, 0, 0);
    if (Math.abs(_y.dot(_x)) > 0.9) _x.set(0, 0, 1);
    _z.crossVectors(_x, _y).normalize();
    _x.crossVectors(_y, _z).normalize();
    _m.makeBasis(_x, _y, _z);
    anchorMarker.quaternion.setFromRotationMatrix(_m);
    anchorMarker.visible = true;
  }

  function clearGhost() {
    if (!ghost) return;
    ghost.parent?.remove(ghost);
    ghost = null;
  }

  function getBeltPhase() {
    if (toolId !== "conveyor") return null;
    return beltAnchor ? "end" : "start";
  }

  function styleAsGhost(root, opacity = 0.38) {
    root.traverse((obj) => {
      if (obj.isLight) {
        obj.visible = false;
        obj.intensity = 0;
      }
      if (!obj.isMesh) return;
      const src = Array.isArray(obj.material) ? obj.material : [obj.material];
      obj.material = src.map((m) => {
        const g = m.clone();
        g.transparent = true;
        g.opacity = opacity;
        g.depthWrite = false;
        g.metalness = Math.min(g.metalness ?? 0, 0.15);
        g.roughness = Math.max(g.roughness ?? 0.6, 0.75);
        if ("emissiveIntensity" in g) {
          g.emissiveIntensity = Math.min(g.emissiveIntensity || 0, 0.12);
        }
        // Soft phantom tint so preview reads as 半虚影 on both day/night
        if (g.color) g.color.lerp(new THREE.Color(0xb8c4d4), 0.35);
        return g;
      });
      if (obj.material.length === 1) obj.material = obj.material[0];
      obj.renderOrder = 10;
    });
  }

  function ensureGhost() {
    if (!toolId) {
      clearGhost();
      return;
    }
    if (ghost?.userData.buildingId === toolId) return;
    clearGhost();
    ghost = createBuilding(toolId);
    if (!ghost) return;
    styleAsGhost(ghost, 0.38);
    ghost.userData.isGhost = true;
    ghost.visible = false;
  }

  function setTool(id) {
    toolId = id || null;
    clearBeltAnchor();
    if (toolId) ensureGhost();
    else clearGhost();
    canvas.style.cursor = toolId ? "crosshair" : "";
    notifyState();
    return toolId;
  }

  function getTool() {
    return toolId;
  }

  function updatePointer(event) {
    const rect = canvas.getBoundingClientRect();
    _pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickSurface(event) {
    const planet = getPlanet?.();
    if (!planet) return null;
    updatePointer(event);
    _raycaster.setFromCamera(_pointer, camera);
    const hits = _raycaster.intersectObject(planet, true);
    for (const hit of hits) {
      if (hit.object?.userData?.isGhost || hit.object?.userData?.skipPick) continue;
      let root = hit.object;
      while (root.parent && root.parent !== planet) root = root.parent;
      if (root.userData?.placedBuilding || root.userData?.isGhost) continue;
      if (root.userData?.skipPick) continue;

      _hitPoint.copy(hit.point);
      if (hit.face) {
        _hitNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      } else {
        _hitNormal.copy(_hitPoint).sub(planet.getWorldPosition(_n)).normalize();
      }
      return { point: _hitPoint, normal: _hitNormal, hit };
    }
    return null;
  }

  function toPlanetLocal(point, normal, planet) {
    planet.updateWorldMatrix(true, false);
    planet.getWorldQuaternion(_worldQuat);
    _invQuat.copy(_worldQuat).invert();
    _localPoint.copy(point).sub(planet.getWorldPosition(_n));
    _localPoint.applyQuaternion(_invQuat);
    _localNormal.copy(normal).applyQuaternion(_invQuat).normalize();
    return { localPoint: _localPoint.clone(), localNormal: _localNormal.clone() };
  }

  function applyGhostOpacity(ok) {
    ghost.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        m.transparent = true;
        m.depthWrite = false;
        m.opacity = ok ? 0.4 : 0.18;
      });
    });
  }

  function previewCell(slot, localNormal, root) {
    const placePos = slot.center.clone();
    const placeNormal = slot.normal.clone();
    const key = `s${slot.index}`;

    if (!ghost.parent) root.add(ghost);
    const s = cellScale(ghost, slot);
    ghost.scale.set(s, s, s);
    const lift = (slot.radius || 0.08) * 0.08 + s * 0.02;
    ghost.position.copy(placePos).addScaledVector(placeNormal, lift);
    orientToCell(ghost, placeNormal, slot.tangent);
    ghost.rotateY(Math.PI / 6);
    ghost.visible = true;
    canPlace = !occupied.has(key);
    ghost.userData.placeKey = key;
    ghost.userData.placeScale = s;
    ghost.userData.placeMode = "cell";
    ghost.userData.slotIndex = slot.index;
    ghost.userData.slotRadius = slot.radius || 0.06;
    ghost.userData.slotCenter = slot.center.clone();
    ghost.userData.slotNormal = slot.normal.clone();
    ghost.userData.slotCorners = (slot.corners || []).map((c) => c.clone());
    applyGhostOpacity(canPlace);
  }

  /** Conveyor: pick any two corners; auto path along hex edges start→end. */
  function previewBelt(slots, localPoint, root) {
    const cornerHit = nearestCorner(slots, localPoint, landOnly);
    if (!cornerHit) {
      ghost.visible = false;
      canPlace = false;
      clearPathGhost();
      return;
    }
    const maxCornerDist = (cornerHit.slot.radius || 0.06) * 1.35;
    if (cornerHit.distSq > maxCornerDist * maxCornerDist) {
      ghost.visible = false;
      canPlace = false;
      if (!beltAnchor) clearPathGhost();
      return;
    }

    const hover = cornerHit.corner;
    const hoverN = cornerHit.slot.normal;

    if (!beltAnchor) {
      ghost.visible = false;
      clearPathGhost();
      canPlace = true;
      ghost.userData.placeMode = "edge";
      ghost.userData.beltPickCorner = hover.clone();
      ghost.userData.beltPickNormal = hoverN.clone();
      ghost.userData.beltPickRadius = cornerHit.slot.radius || 0.06;
      ghost.userData.beltPath = null;
      ensureAnchorMarker(root, hover, hoverN, ghost.userData.beltPickRadius);
      applyGhostOpacity(false);
      return;
    }

    ensureAnchorMarker(root, beltAnchor.pos, beltAnchor.normal, beltAnchor.radius);
    if (sameVert(hover, beltAnchor.pos)) {
      ghost.visible = false;
      canPlace = false;
      clearPathGhost();
      ghost.userData.beltPath = null;
      return;
    }

    const graph = getGraph(slots);
    const path = findVertexPath(graph, beltAnchor.pos, hover);
    ghost.visible = false;
    if (!path || !path.length) {
      canPlace = false;
      clearPathGhost();
      ghost.userData.beltPath = null;
      return;
    }

    const blocked = path.some((e) => occupied.has(`e:${e.key}`));
    canPlace = !blocked;
    ghost.userData.placeMode = "edge";
    ghost.userData.beltPath = path;
    showPathGhost(root, path, canPlace);
  }

  function preview(event) {
    if (!toolId) return;
    ensureGhost();
    if (!ghost) return;
    const planet = getPlanet?.();
    const root = getPlacedRoot?.();
    if (!planet || !root) {
      ghost.visible = false;
      canPlace = false;
      return;
    }

    const pick = pickSurface(event);
    if (!pick) {
      ghost.visible = false;
      canPlace = false;
      return;
    }

    const { localPoint, localNormal } = toPlanetLocal(pick.point, pick.normal, planet);
    const slots = planet.userData.faceSlots;

    if (toolId === "conveyor" || ghost.userData.placeMode === "edge") {
      previewBelt(slots, localPoint, root);
      return;
    }

    const slot = nearestSlot(slots, localPoint, landOnly);
    if (!slot) {
      ghost.visible = false;
      canPlace = false;
      return;
    }
    previewCell(slot, localNormal, root);
  }

  function placeOneBeltEdge(edge, root) {
    const key = `e:${edge.key}`;
    if (occupied.has(key)) return null;
    const building = createBuilding("conveyor");
    if (!building) return null;

    const width = (edge.radius || 0.06) * beltWidthCover;
    const beltW = building.userData.beltWidth || 0.22;
    const sx = width / beltW;
    const rawLen = edge.length;
    let a = snapVert(edge.a);
    let b = snapVert(edge.b);
    if (a.distanceToSquared(b) < (rawLen * 0.5) ** 2) {
      a = edge.a.clone();
      b = edge.b.clone();
    }
    const dir = edge.dir.clone().normalize();
    const fullLength = Math.max(a.distanceTo(b), rawLen * 0.5);
    const lift = width * 0.2 + 0.0015;

    building.scale.set(sx, sx, fullLength);
    building.position.copy(edge.mid).addScaledVector(edge.normal, lift);
    orientAlongEdge(building, edge.normal, dir);
    building.userData.placedBuilding = true;
    building.userData.placeKey = key;
    building.userData.placeMode = "edge";
    building.userData.buildingId = "conveyor";

    const rec = {
      building,
      a,
      b,
      dir,
      normal: edge.normal.clone(),
      widthScale: sx,
      fullLength,
      lift,
    };
    building.userData.beltRecord = rec;
    root.add(building);
    occupied.add(key);
    beltRecords.set(key, rec);
    refreshJunction(vertKey(rec.a), root);
    refreshJunction(vertKey(rec.b), root);
    return building;
  }

  function placeBeltPath(path) {
    const root = getPlacedRoot?.();
    if (!root || !path?.length) return null;
    let last = null;
    for (const edge of path) {
      const b = placeOneBeltEdge(edge, root);
      if (b) last = b;
    }
    if (last) onPlace?.(last);
    return last;
  }

  function placeBuilding() {
    if (!toolId || !canPlace || !ghost?.visible) return null;
    if (toolId === "conveyor") return null;
    const root = getPlacedRoot?.();
    if (!root) return null;

    const building = createBuilding(toolId);
    if (!building) return null;

    const placeScale = ghost.userData.placeScale || 1;
    building.scale.setScalar(placeScale);
    building.position.copy(ghost.position);
    building.quaternion.copy(ghost.quaternion);
    building.userData.placedBuilding = true;
    building.userData.placeKey = ghost.userData.placeKey;
    building.userData.placeMode = ghost.userData.placeMode;
    building.userData.slotIndex = ghost.userData.slotIndex;
    building.userData.slotRadius = ghost.userData.slotRadius;
    building.userData.slotCenter = ghost.userData.slotCenter?.clone?.() || ghost.userData.slotCenter;
    building.userData.slotNormal = ghost.userData.slotNormal?.clone?.() || ghost.userData.slotNormal;
    building.userData.slotCorners = (ghost.userData.slotCorners || []).map((c) => c.clone());

    const lights = building.userData.localLights || (building.userData.localLight ? [building.userData.localLight] : []);
    if (lights.length) {
      const [core, soft] = lights;
      if (core) {
        core.distance = Math.max(0.06, placeScale * 1.15);
        core.intensity = 0.12;
        core.decay = 2.5;
        core.visible = true;
      }
      if (soft) {
        soft.distance = Math.max(0.1, placeScale * 2.1);
        soft.intensity = 0.045;
        soft.decay = 2.2;
        soft.visible = true;
      }
    }
    root.add(building);
    occupied.add(ghost.userData.placeKey);
    onPlace?.(building);
    return building;
  }

  function commitClick(event) {
    preview(event);
    if (toolId === "conveyor") {
      if (!beltAnchor) {
        const c = ghost?.userData?.beltPickCorner;
        if (!c || !canPlace) return;
        beltAnchor = {
          pos: c.clone(),
          normal: (ghost.userData.beltPickNormal || new THREE.Vector3(0, 1, 0)).clone(),
          radius: ghost.userData.beltPickRadius || 0.06,
        };
        const root = getPlacedRoot?.();
        if (root) ensureAnchorMarker(root, beltAnchor.pos, beltAnchor.normal, beltAnchor.radius);
        notifyState();
        return;
      }
      const path = ghost?.userData?.beltPath;
      if (!canPlace || !path?.length) return;
      placeBeltPath(path);
      clearBeltAnchor();
      preview(event);
      return;
    }
    placeBuilding();
  }

  function onPointerMove(event) {
    if (!toolId) return;
    preview(event);
  }

  function onPointerDown(event) {
    if (!toolId || event.button !== 0) return;
    pointerDown = { x: event.clientX, y: event.clientY, t: performance.now() };
  }

  function onPointerUp(event) {
    if (!toolId || event.button !== 0 || !pointerDown) {
      pointerDown = null;
      return;
    }
    const dx = event.clientX - pointerDown.x;
    const dy = event.clientY - pointerDown.y;
    const moved = Math.hypot(dx, dy);
    pointerDown = null;
    if (moved > 6) return;
    commitClick(event);
  }

  function onKeyDown(event) {
    if (event.key !== "Escape") return;
    if (beltAnchor) {
      clearBeltAnchor();
      return;
    }
    setTool(null);
  }

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  window.addEventListener("keydown", onKeyDown);

  function dispose() {
    clearGhost();
    clearBeltAnchor();
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("keydown", onKeyDown);
    canvas.style.cursor = "";
  }

  function clearOccupied() {
    occupied.clear();
    beltRecords.clear();
    endInsets.clear();
    canonVerts.length = 0;
    beltGraph = null;
    clearBeltAnchor();
    for (const j of junctions.values()) j.parent?.remove(j);
    junctions.clear();
  }

  function clearPlacedMeshes() {
    const root = getPlacedRoot?.();
    if (root) {
      while (root.children.length) {
        const c = root.children[0];
        root.remove(c);
      }
      root.userData.beltCargo = [];
    }
    clearOccupied();
  }

  /** Snapshot furnaces / tables / belts for save & default restore. */
  function serializeLayout() {
    const root = getPlacedRoot?.();
    if (!root) return { version: 1, buildings: [], belts: [] };
    const buildings = [];
    const belts = [];
    for (const c of root.children) {
      if (!c.userData?.placedBuilding) continue;
      const id = c.userData.buildingId;
      if (id === "conveyor" && c.userData.beltRecord) {
        const rec = c.userData.beltRecord;
        belts.push({
          placeKey: c.userData.placeKey,
          a: rec.a.toArray(),
          b: rec.b.toArray(),
          dir: rec.dir.toArray(),
          normal: rec.normal.toArray(),
          widthScale: rec.widthScale,
          fullLength: rec.fullLength,
          lift: rec.lift,
        });
      } else if (id === "furnace" || id === "craftingTable") {
        buildings.push({
          id,
          placeKey: c.userData.placeKey,
          slotIndex: c.userData.slotIndex,
          slotRadius: c.userData.slotRadius,
          position: c.position.toArray(),
          quaternion: c.quaternion.toArray(),
          scale: c.scale.x,
          slotCenter: c.userData.slotCenter?.toArray?.() || null,
          slotNormal: c.userData.slotNormal?.toArray?.() || null,
          slotCorners: (c.userData.slotCorners || []).map((p) => p.toArray()),
        });
      }
    }
    return { version: 1, buildings, belts };
  }

  function restoreBuilding(data, root) {
    if (!data?.id || occupied.has(data.placeKey)) return null;
    const building = createBuilding(data.id);
    if (!building) return null;
    const placeScale = data.scale || 1;
    building.scale.setScalar(placeScale);
    building.position.fromArray(data.position);
    building.quaternion.fromArray(data.quaternion);
    building.userData.placedBuilding = true;
    building.userData.placeKey = data.placeKey;
    building.userData.placeMode = "cell";
    building.userData.slotIndex = data.slotIndex;
    building.userData.slotRadius = data.slotRadius;
    if (data.slotCenter) building.userData.slotCenter = new THREE.Vector3().fromArray(data.slotCenter);
    if (data.slotNormal) building.userData.slotNormal = new THREE.Vector3().fromArray(data.slotNormal);
    building.userData.slotCorners = (data.slotCorners || []).map((p) => new THREE.Vector3().fromArray(p));

    const lights = building.userData.localLights || [];
    if (lights.length) {
      const [core, soft] = lights;
      if (core) {
        core.distance = Math.max(0.06, placeScale * 1.15);
        core.intensity = 0.12;
        core.decay = 2.5;
        core.visible = true;
      }
      if (soft) {
        soft.distance = Math.max(0.1, placeScale * 2.1);
        soft.intensity = 0.045;
        soft.decay = 2.2;
        soft.visible = true;
      }
    }
    root.add(building);
    occupied.add(data.placeKey);
    return building;
  }

  function restoreBelt(data, root) {
    if (!data || occupied.has(data.placeKey)) return null;
    const building = createBuilding("conveyor");
    if (!building) return null;
    const a = snapVert(new THREE.Vector3().fromArray(data.a));
    const b = snapVert(new THREE.Vector3().fromArray(data.b));
    const dir = new THREE.Vector3().fromArray(data.dir).normalize();
    const normal = new THREE.Vector3().fromArray(data.normal).normalize();
    const sx = data.widthScale;
    const fullLength = data.fullLength;
    const lift = data.lift;

    building.scale.set(sx, sx, fullLength);
    _mid.copy(a).add(b).multiplyScalar(0.5).addScaledVector(normal, lift);
    building.position.copy(_mid);
    orientAlongEdge(building, normal, dir);
    building.userData.placedBuilding = true;
    building.userData.placeKey = data.placeKey;
    building.userData.placeMode = "edge";
    building.userData.buildingId = "conveyor";

    const rec = {
      building,
      a,
      b,
      dir,
      normal,
      widthScale: sx,
      fullLength,
      lift,
    };
    building.userData.beltRecord = rec;
    root.add(building);
    occupied.add(data.placeKey);
    beltRecords.set(data.placeKey, rec);
    return building;
  }

  function restoreLayout(layout) {
    const root = getPlacedRoot?.();
    if (!root || !layout) return false;
    clearPlacedMeshes();

    for (const b of layout.buildings || []) restoreBuilding(b, root);
    for (const e of layout.belts || []) restoreBelt(e, root);

    // Rebuild junctions after all belts exist
    const seen = new Set();
    for (const rec of beltRecords.values()) {
      const ka = vertKey(rec.a);
      const kb = vertKey(rec.b);
      if (!seen.has(ka)) {
        seen.add(ka);
        refreshJunction(ka, root);
      }
      if (!seen.has(kb)) {
        seen.add(kb);
        refreshJunction(kb, root);
      }
    }
    onPlace?.(root);
    notifyState();
    return true;
  }

  return {
    setTool,
    getTool,
    getBeltPhase,
    dispose,
    clearOccupied,
    clearGhost,
    clearPlacedMeshes,
    serializeLayout,
    restoreLayout,
  };
}
