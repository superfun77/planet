import * as THREE from "three";
import { assignPlanetBiomes, terrainMicro } from "./planetBiomes.js";

const PHI = (1 + Math.sqrt(5)) / 2;

function icosahedronVertices() {
  const verts = [];
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      verts.push(new THREE.Vector3(0, a, b * PHI));
      verts.push(new THREE.Vector3(a, b * PHI, 0));
      verts.push(new THREE.Vector3(a * PHI, 0, b));
    }
  }
  return verts;
}

function dodecahedronVertices() {
  const verts = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) verts.push(new THREE.Vector3(x, y, z));
    }
  }
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      verts.push(new THREE.Vector3(0, a / PHI, b * PHI));
      verts.push(new THREE.Vector3(a / PHI, b * PHI, 0));
      verts.push(new THREE.Vector3(a * PHI, 0, b / PHI));
    }
  }
  return verts;
}

function minEdgeLength(vertices) {
  let minDist = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const d = vertices[i].distanceTo(vertices[j]);
      if (d > 1e-6 && d < minDist) minDist = d;
    }
  }
  return minDist;
}

function buildAdjacency(vertices, tol = 0.05) {
  const minDist = minEdgeLength(vertices);
  const adj = Array.from({ length: vertices.length }, () => []);
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (Math.abs(vertices[i].distanceTo(vertices[j]) - minDist) < tol) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }
  for (let i = 0; i < vertices.length; i++) {
    const n = vertices[i].clone().normalize();
    const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(n, ref).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    adj[i].sort((a, b) => {
      const da = vertices[a].clone().sub(vertices[i]);
      const db = vertices[b].clone().sub(vertices[i]);
      return Math.atan2(da.dot(v), da.dot(u)) - Math.atan2(db.dot(v), db.dot(u));
    });
  }
  return adj;
}

function faceCenter(vertices, face) {
  const c = new THREE.Vector3();
  for (const i of face) c.add(vertices[i]);
  return c.multiplyScalar(1 / face.length);
}

function ensureOutward(vertices, face) {
  const c = faceCenter(vertices, face);
  const a = vertices[face[0]];
  const b = vertices[face[1]];
  const d = vertices[face[2]];
  const n = new THREE.Vector3()
    .subVectors(b, a)
    .cross(new THREE.Vector3().subVectors(d, a));
  if (n.dot(c) < 0) face.reverse();
}

function radialPoint(dir, radius, elevFrac, bump = 0) {
  const d = dir.clone().normalize();
  return d.multiplyScalar(radius * (1 + elevFrac + bump));
}

function buildFaceMesh(vertices, faces, {
  radius = 1,
  faceColors,
  wireframe = false,
  inset = 0.04,
  extrude = 0.012,
  elevations = null, // per-face elevation as fraction of radius
  elevationSeed = 4.2,
  look = "default",
} = {}) {
  const group = new THREE.Group();
  const unit = vertices.map((v) => v.clone().normalize());
  const faceSlots = [];
  const dreamy = look === "dream";
  // flatShading MUST stay false: it ignores vertex normals and relights
  // wall/plate geometry from screen derivatives, making night-side seams glow.
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: dreamy ? 0.55 : 0.85,
    metalness: dreamy ? 0.12 : 0.0,
    emissive: dreamy ? new THREE.Color(0xffb6d9) : new THREE.Color(0x000000),
    emissiveIntensity: dreamy ? 0.16 : 0,
    wireframe,
    side: THREE.FrontSide,
    flatShading: false,
  });

  const allPositions = [];
  const allColors = [];
  const allNormals = [];
  const allIndices = [];
  let vertexOffset = 0;

  faces.forEach((face, fi) => {
    const f = [...face];
    // ensure outward on unit sphere
    const centerUnit = new THREE.Vector3();
    for (const i of f) centerUnit.add(unit[i]);
    centerUnit.normalize();
    if (f.length >= 3) {
      const a = unit[f[0]];
      const b = unit[f[1]];
      const c = unit[f[2]];
      const nTest = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (nTest.dot(centerUnit) < 0) f.reverse();
    }

    const faceElev = elevations ? elevations[fi] ?? 0 : 0;
    const normal = centerUnit.clone();
    // Radial shading only — day/night follows the sun, no lit cliff walls
    const shadeN = normal.clone();

    // Corner directions with inset toward center
    const ringDirs = f.map((idx) =>
      unit[idx].clone().lerp(centerUnit, inset).normalize()
    );

    // Top plate only (no extruded walls — walls were the glowing night seams)
    const topPts = ringDirs.map((d) => {
      const bump = elevations ? terrainMicro(d, elevationSeed + fi * 0.01) * 0.35 : 0;
      return radialPoint(d, radius, faceElev, bump + extrude / radius);
    });
    const midBump = elevations ? terrainMicro(normal, elevationSeed + fi * 0.02) * 0.2 : 0;
    const mid = radialPoint(normal, radius, faceElev, midBump + (extrude * 1.05) / radius);

    let faceRadius = 0;
    for (const v of topPts) faceRadius += mid.distanceTo(v);
    faceRadius /= Math.max(1, topPts.length);
    // Tangent toward first corner — hex building +X aligns to this for flush placement
    const faceNormal = mid.clone().normalize();
    const tangent = new THREE.Vector3();
    if (topPts.length) {
      tangent.copy(topPts[0]).sub(mid);
      tangent.addScaledVector(faceNormal, -tangent.dot(faceNormal));
      if (tangent.lengthSq() < 1e-10 && topPts.length > 1) {
        tangent.copy(topPts[1]).sub(mid);
        tangent.addScaledVector(faceNormal, -tangent.dot(faceNormal));
      }
      if (tangent.lengthSq() > 1e-10) tangent.normalize();
      else tangent.set(1, 0, 0);
    } else {
      tangent.set(1, 0, 0);
    }
    faceSlots.push({
      center: mid.clone(),
      normal: faceNormal,
      tangent,
      corners: topPts.map((p) => p.clone()),
      radius: faceRadius,
      sides: f.length,
      index: fi,
      elevation: faceElev,
    });

    const baseColor = new THREE.Color(faceColors[fi % faceColors.length]);
    if (elevations) {
      const shade = 1 + Math.max(-0.1, Math.min(0.1, faceElev * 1.6));
      baseColor.multiplyScalar(shade);
    }

    const pushV = (v, col) => {
      allPositions.push(v.x, v.y, v.z);
      allColors.push(col.r, col.g, col.b);
      allNormals.push(shadeN.x, shadeN.y, shadeN.z);
    };

    const start = vertexOffset;
    pushV(mid, baseColor);
    topPts.forEach((v) => pushV(v, baseColor));
    for (let i = 0; i < topPts.length; i++) {
      allIndices.push(start, start + 1 + i, start + 1 + ((i + 1) % topPts.length));
    }
    vertexOffset = allPositions.length / 3;
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(allPositions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(allColors, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(allNormals, 3));
  geo.setIndex(allIndices);
  group.add(new THREE.Mesh(geo, sharedMat));

  // Opaque crust seals remaining plate seams (must not pick up flat-shaded rim light)
  if (!wireframe) {
    const crustMat = new THREE.MeshStandardMaterial({
      color: dreamy ? 0x2a1840 : 0x030508,
      roughness: dreamy ? 0.7 : 1,
      metalness: dreamy ? 0.08 : 0,
      emissive: dreamy ? new THREE.Color(0x3a2060) : new THREE.Color(0x000000),
      emissiveIntensity: dreamy ? 0.22 : 0,
      flatShading: false,
    });
    const crust = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.997, 4), crustMat);
    crust.name = "planetCrust";
    crust.userData.skipPick = true;
    // Radial normals so crust also respects night side
    const pos = crust.geometry.attributes.position;
    const nrm = crust.geometry.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      nrm.setXYZ(i, x / len, y / len, z / len);
    }
    nrm.needsUpdate = true;
    group.add(crust);
  }

  group.userData.faceSlots = faceSlots;
  group.userData.sharedMat = sharedMat;
  return group;
}

/**
 * Goldberg polyhedron (dual of frequency-f geodesic icosahedron):
 * 12 pentagons + 10*(f²-1) hexagons. Total faces = 10*f² + 2.
 * f=1 → 12, f=2 → 42, f=3 → 92, f=4 → 162, f=5 → 252, f=6 → 372
 */
export function createSoccerBall({
  radius = 1,
  wireframe = false,
  frequency = 5,
  theme = "default",
} = {}) {
  return createGoldbergSphere({ radius, wireframe, frequency, theme });
}

function previewFaceSlots(vertices, faces, radius, inset, extrude) {
  const scaled = vertices.map((v) => v.clone().normalize().multiplyScalar(radius));
  return faces.map((face, fi) => {
    const f = [...face];
    ensureOutward(scaled, f);
    const center = faceCenter(scaled, f);
    const normal = center.clone().normalize();
    const mid = center.clone().addScaledVector(normal, extrude * 1.15);
    const ring = f.map((idx) => scaled[idx].clone().lerp(center, inset));
    const top = ring.map((v) => v.clone().addScaledVector(normal, extrude));
    let faceRadius = 0;
    for (const v of top) faceRadius += mid.distanceTo(v);
    faceRadius /= Math.max(1, top.length);
    return {
      center: mid.clone(),
      normal: normal.clone(),
      radius: faceRadius,
      sides: f.length,
      index: fi,
    };
  });
}

export function createGoldbergSphere({
  radius = 1,
  wireframe = false,
  frequency = 5,
  theme = "default",
  biomeSeed = 2.7,
} = {}) {
  const f = Math.max(1, Math.min(50, Math.round(frequency)));
  const { faces: dualFaces, verts: dualVerts, pentCount, hexCount } = buildGoldberg(f);

  // Tiny seams only — large inset lets atmosphere leak through on the night side
  const inset = Math.max(0.0012, 0.035 / f);
  const extrude = Math.max(0.001, 0.018 / f);
  const elevAmp = Math.min(1, 16 / f);

  let faceColors;
  let previewSlots = null;
  let elevations = null;

  if (theme === "christmas" || theme === "planet") {
    previewSlots = previewFaceSlots(dualVerts, dualFaces, radius, inset, extrude);
    faceColors = assignPlanetBiomes(previewSlots, {
      seed: biomeSeed,
      theme: theme === "christmas" ? "christmas" : "default",
    });
    // Forge planet stays flat — no radial hills/valleys (keeps belts flush)
    if (theme === "planet") {
      elevations = null;
      previewSlots.forEach((s) => {
        s.elevation = 0;
      });
    } else if (theme === "christmas") {
      // Candy-land: soft hills, not rugged Earth terrain
      elevations = previewSlots.map((s) => (s.elevation ?? 0) * elevAmp * 0.28);
    } else {
      elevations = previewSlots.map((s) => (s.elevation ?? 0) * elevAmp);
    }
  } else {
    const pentColors = Array.from({ length: pentCount }, (_, i) => {
      const hues = ["#f0a35e", "#e8944a", "#f2b574", "#d9893f", "#f5c48a", "#e09a55"];
      return hues[i % hues.length];
    });
    const hexColors = Array.from({ length: hexCount }, (_, i) =>
      i % 2 === 0 ? "#e8eef8" : "#d5e0f0"
    );
    faceColors = [...pentColors, ...hexColors];
  }

  const group = buildFaceMesh(dualVerts, dualFaces, {
    radius,
    faceColors,
    wireframe,
    inset,
    extrude,
    elevations,
    elevationSeed: biomeSeed + 4.2,
    look: theme === "christmas" ? "dream" : "default",
  });

  // Keep biome fields; centers already include terrain height from buildFaceMesh
  if (previewSlots) {
    group.userData.faceSlots.forEach((slot, i) => {
      slot.land = previewSlots[i].land;
      slot.biome = previewSlots[i].biome;
      slot.latitude = previewSlots[i].latitude;
      slot.color = previewSlots[i].color;
      slot.elevation = previewSlots[i].elevation;
    });
  }

  group.userData = {
    ...group.userData,
    frequency: f,
    pentCount,
    hexCount,
    faceCount: pentCount + hexCount,
    theme,
    biomeSeed,
  };
  return group;
}

export function goldbergFaceCount(frequency) {
  const f = Math.max(1, Math.round(frequency));
  const hex = 10 * (f * f - 1);
  return { pentagons: 12, hexagons: hex, total: 12 + hex };
}

function buildGoldberg(frequency) {
  const ico = icosahedronVertices().map((v) => v.clone().normalize());
  const icoAdj = buildAdjacency(ico, 0.08);
  const icoTris = walkFaces(ico, icoAdj, 3);
  if (icoTris.length !== 20) {
    // Fallback: rebuild triangles from adjacency fans
    icoTris.length = 0;
    const used = new Set();
    for (let i = 0; i < ico.length; i++) {
      for (let a = 0; a < icoAdj[i].length; a++) {
        const j = icoAdj[i][a];
        const k = icoAdj[i][(a + 1) % icoAdj[i].length];
        if (!icoAdj[j].includes(k)) continue;
        const key = [i, j, k].sort((x, y) => x - y).join("-");
        if (used.has(key)) continue;
        used.add(key);
        icoTris.push([i, j, k]);
      }
    }
  }

  const f = frequency;
  const vertMap = new Map();
  const geoVerts = [];
  const edgeMap = new Map();

  function getEdgeVert(u, v, t) {
    // t steps from u toward v, 0..f
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const s = u < v ? t : f - t;
    const key = `e:${a}-${b}:${s}`;
    if (edgeMap.has(key)) return edgeMap.get(key);
    const p = ico[u]
      .clone()
      .multiplyScalar((f - t) / f)
      .add(ico[v].clone().multiplyScalar(t / f))
      .normalize();
    const idx = geoVerts.length;
    geoVerts.push(p);
    edgeMap.set(key, idx);
    if (t === 0) edgeMap.set(`v:${u}`, idx);
    if (t === f) edgeMap.set(`v:${v}`, idx);
    return idx;
  }

  function getCorner(u) {
    const key = `v:${u}`;
    if (edgeMap.has(key)) return edgeMap.get(key);
    const idx = geoVerts.length;
    geoVerts.push(ico[u].clone().normalize());
    edgeMap.set(key, idx);
    return idx;
  }

  // Build subdivided points per triangle using edge-shared keys
  function pointOnTri(i, j, k, a, b, c) {
    // a on i, b on j, c on k; a+b+c=f
    if (b === 0 && c === 0) return getCorner(i);
    if (a === 0 && c === 0) return getCorner(j);
    if (a === 0 && b === 0) return getCorner(k);
    if (c === 0) return getEdgeVert(i, j, b); // a+b=f, from i to j
    if (b === 0) return getEdgeVert(i, k, c);
    if (a === 0) return getEdgeVert(j, k, c);
    // interior — unique to this triangle orientation
    const key = `i:${[i, j, k].sort((x, y) => x - y).join("-")}:${a},${b},${c}`;
    // Wait: a,b,c tied to i,j,k order. Canonicalize:
    const parts = [
      [i, a],
      [j, b],
      [k, c],
    ].sort((p, q) => p[0] - q[0]);
    const ckey = `i:${parts[0][0]}-${parts[1][0]}-${parts[2][0]}:${parts[0][1]},${parts[1][1]},${parts[2][1]}`;
    if (vertMap.has(ckey)) return vertMap.get(ckey);
    const p = ico[i]
      .clone()
      .multiplyScalar(a / f)
      .add(ico[j].clone().multiplyScalar(b / f))
      .add(ico[k].clone().multiplyScalar(c / f))
      .normalize();
    const idx = geoVerts.length;
    geoVerts.push(p);
    vertMap.set(ckey, idx);
    return idx;
  }

  const geoTris = [];
  const incident = []; // filled after we know vertex count

  for (const tri of icoTris) {
    const [i, j, k] = tri;
    // grid of points (a,b) with a+b<=f, c=f-a-b where a weight on i, b on j
    const grid = Array.from({ length: f + 1 }, () => Array(f + 1).fill(-1));
    for (let a = 0; a <= f; a++) {
      for (let b = 0; b <= f - a; b++) {
        const c = f - a - b;
        grid[a][b] = pointOnTri(i, j, k, a, b, c);
      }
    }
    for (let a = 0; a < f; a++) {
      for (let b = 0; b < f - a; b++) {
        const p00 = grid[a][b];
        const p10 = grid[a + 1][b];
        const p01 = grid[a][b + 1];
        geoTris.push([p00, p10, p01]);
        if (a + b + 1 < f) {
          const p11 = grid[a + 1][b + 1];
          geoTris.push([p10, p11, p01]);
        }
      }
    }
  }

  // Incident triangles per geodesic vertex
  for (let i = 0; i < geoVerts.length; i++) incident.push([]);
  geoTris.forEach((t, ti) => {
    for (const v of t) incident[v].push(ti);
  });

  // Dual vertices = triangle centroids on sphere
  const dualVerts = geoTris.map(([a, b, c]) =>
    geoVerts[a]
      .clone()
      .add(geoVerts[b])
      .add(geoVerts[c])
      .normalize()
  );

  // Dual faces: one per geodesic vertex, walked by triangle adjacency (stable at high f)
  const pentagons = [];
  const hexagons = [];

  function otherTwo(triIdx, v) {
    const t = geoTris[triIdx];
    const out = [];
    for (let i = 0; i < 3; i++) if (t[i] !== v) out.push(t[i]);
    return out;
  }

  function orderAroundVertex(v, tris) {
    if (tris.length < 5) return null;

    // spoke u -> triangles that contain edge v–u
    const edgeTris = new Map();
    for (const ti of tris) {
      const [a, b] = otherTwo(ti, v);
      for (const u of [a, b]) {
        let arr = edgeTris.get(u);
        if (!arr) {
          arr = [];
          edgeTris.set(u, arr);
        }
        arr.push(ti);
      }
    }

    function nextTri(ti, prev) {
      const [a, b] = otherTwo(ti, v);
      for (const u of [a, b]) {
        const arr = edgeTris.get(u);
        if (!arr) continue;
        for (const tj of arr) {
          if (tj !== ti && tj !== prev) return tj;
        }
      }
      return -1;
    }

    const ordered = [];
    const visited = new Set();
    let prev = -1;
    let curr = tris[0];
    for (let step = 0; step < tris.length; step++) {
      ordered.push(curr);
      visited.add(curr);
      const nxt = nextTri(curr, prev);
      if (nxt < 0 || visited.has(nxt)) break;
      prev = curr;
      curr = nxt;
    }

    if (ordered.length === tris.length && (ordered.length === 5 || ordered.length === 6)) {
      return ordered;
    }

    // Fallback: angular sort if topology walk failed
    const n = geoVerts[v].clone().normalize();
    const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(n, ref).normalize();
    const w = new THREE.Vector3().crossVectors(n, u).normalize();
    const sorted = [...tris].sort((ta, tb) => {
      const ca = dualVerts[ta];
      const cb = dualVerts[tb];
      return Math.atan2(ca.dot(w), ca.dot(u)) - Math.atan2(cb.dot(w), cb.dot(u));
    });
    return sorted.length === 5 || sorted.length === 6 ? sorted : null;
  }

  for (let v = 0; v < geoVerts.length; v++) {
    const tris = incident[v];
    // Regular Goldberg: valence 5 at 12 verts, else 6 — skip broken fans
    if (tris.length !== 5 && tris.length !== 6) continue;
    const face = orderAroundVertex(v, tris);
    if (!face) continue;
    if (face.length === 5) pentagons.push(face);
    else if (face.length === 6) hexagons.push(face);
  }

  return {
    verts: dualVerts,
    faces: [...pentagons, ...hexagons],
    pentCount: pentagons.length,
    hexCount: hexagons.length,
  };
}

/** Regular dodecahedron — 12 pentagon faces. */
export function createDodecahedron({ radius = 1, wireframe = false } = {}) {
  const verts = dodecahedronVertices();
  const adj = buildAdjacency(verts, 0.12);
  const faces = walkFaces(verts, adj, 5);

  const palette = [
    "#3dd6c6", "#f0a35e", "#7aa2ff", "#ff7b9c",
    "#c3f584", "#b388ff", "#64d2ff", "#ffd166",
    "#ef476f", "#06d6a0", "#118ab2", "#f4a261",
  ];

  return buildFaceMesh(verts, faces, {
    radius,
    faceColors: palette,
    wireframe,
    inset: 0.05,
    extrude: 0.02,
  });
}

function walkFaces(vertices, adj, sides) {
  const used = new Set();
  const faces = [];
  const faceKeys = new Set();

  const edgeKey = (a, b) => `${a},${b}`;
  const canon = (arr) => {
    const fwd = [...arr];
    const rev = [...arr].reverse();
    const norm = (a) => {
      const m = Math.min(...a);
      const i = a.indexOf(m);
      return [...a.slice(i), ...a.slice(0, i)].join("-");
    };
    const A = norm(fwd);
    const B = norm(rev);
    return A < B ? A : B;
  };

  for (let start = 0; start < vertices.length; start++) {
    for (const next of adj[start]) {
      if (used.has(edgeKey(start, next))) continue;

      const face = [start];
      let prev = start;
      let curr = next;
      let ok = true;

      for (let step = 0; step < sides; step++) {
        used.add(edgeKey(prev, curr));
        face.push(curr);
        const neighbors = adj[curr];
        const idx = neighbors.indexOf(prev);
        if (idx < 0) {
          ok = false;
          break;
        }
        const nxt = neighbors[(idx - 1 + neighbors.length) % neighbors.length];
        prev = curr;
        curr = nxt;
      }

      if (!ok) continue;
      if (face[face.length - 1] !== start) continue;
      face.pop();
      if (face.length !== sides) continue;

      const key = canon(face);
      if (faceKeys.has(key)) continue;
      faceKeys.add(key);
      faces.push(face);
    }
  }

  return faces;
}
