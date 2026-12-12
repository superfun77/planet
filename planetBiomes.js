import * as THREE from "three";

/** Christmas-planet climate + continent mask (latitude + spherical noise). */

const AXIS = new THREE.Vector3(0.08, 0.98, 0.12).normalize(); // slight tilt

function fract(n) {
  return n - Math.floor(n);
}

function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return fract(n);
}

function valueNoise(p, scale) {
  const x = p.x * scale;
  const y = p.y * scale;
  const z = p.z * scale;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(x0, y0, z0);
  const n100 = hash3(x0 + 1, y0, z0);
  const n010 = hash3(x0, y0 + 1, z0);
  const n110 = hash3(x0 + 1, y0 + 1, z0);
  const n001 = hash3(x0, y0, z0 + 1);
  const n101 = hash3(x0 + 1, y0, z0 + 1);
  const n011 = hash3(x0, y0 + 1, z0 + 1);
  const n111 = hash3(x0 + 1, y0 + 1, z0 + 1);

  const nx00 = n000 * (1 - ux) + n100 * ux;
  const nx10 = n010 * (1 - ux) + n110 * ux;
  const nx01 = n001 * (1 - ux) + n101 * ux;
  const nx11 = n011 * (1 - ux) + n111 * ux;
  const nxy0 = nx00 * (1 - uy) + nx10 * uy;
  const nxy1 = nx01 * (1 - uy) + nx11 * uy;
  return nxy0 * (1 - uz) + nxy1 * uz;
}

function fbm(p, seedOffset = 0) {
  const q = p.clone().addScalar(seedOffset);
  let amp = 0.55;
  let freq = 1.6;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < 5; i++) {
    sum += amp * valueNoise(q, freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
    q.addScalar(11.3 + i * 3.1);
  }
  return sum / norm;
}

export const BIOME = {
  OCEAN: "ocean",
  ARCTIC: "arctic",
  TUNDRA: "tundra",
  BOREAL: "boreal",
  TEMPERATE: "temperate",
  TROPICAL: "tropical",
  BEACH: "beach",
};

const BIOME_COLORS = {
  [BIOME.OCEAN]: ["#0f3a58", "#14506f", "#0c2f4a", "#1a5a7a"],
  [BIOME.ARCTIC]: ["#eef6ff", "#dceaf8", "#f7fbff", "#c9ddf0"],
  [BIOME.TUNDRA]: ["#d9e2ea", "#c5d3df", "#e4ebf1", "#b7c8d4"],
  [BIOME.BOREAL]: ["#2f5c48", "#3a6e56", "#254a3a", "#4a7d62"],
  [BIOME.TEMPERATE]: ["#6f9b62", "#87b075", "#5d8552", "#a3c48c"],
  [BIOME.TROPICAL]: ["#2f8f5b", "#3aa86c", "#247a4c", "#56b87d"],
  [BIOME.BEACH]: ["#e2c994", "#d4b878", "#ebd7a8", "#c9a86a"],
};

/** Dream-candy Christmas palette — soft pastels, jewel sugar, no earth realism. */
const CHRISTMAS_BIOME_COLORS = {
  [BIOME.OCEAN]: ["#5b6fd6", "#7a8ef0", "#4a5cc4", "#9aa8ff"],
  [BIOME.ARCTIC]: ["#fff0f8", "#ffe4f2", "#f5e9ff", "#e8f4ff"],
  [BIOME.TUNDRA]: ["#f0d8ef", "#e4daf8", "#f8e6f4", "#d8c8ee"],
  [BIOME.BOREAL]: ["#6ec9a8", "#86dbc0", "#5bb896", "#a8edd4"],
  [BIOME.TEMPERATE]: ["#9ed99a", "#b6e8b0", "#86c984", "#c8f0c0"],
  [BIOME.TROPICAL]: ["#5fd4b0", "#78e2c2", "#48c4a0", "#98eed4"],
  [BIOME.BEACH]: ["#ffd0c0", "#ffc0d8", "#ffe0b8", "#ffb8c8"],
};

const BIOME_LABELS = {
  [BIOME.OCEAN]: "海洋",
  [BIOME.ARCTIC]: "极地冰原",
  [BIOME.TUNDRA]: "苔原",
  [BIOME.BOREAL]: "寒带针叶",
  [BIOME.TEMPERATE]: "温带林地",
  [BIOME.TROPICAL]: "热带",
  [BIOME.BEACH]: "海岸",
};

export function biomeLabel(id) {
  return BIOME_LABELS[id] || id;
}

export function pickBiomeColor(biome, faceIndex, theme = "default") {
  const table = theme === "christmas" ? CHRISTMAS_BIOME_COLORS : BIOME_COLORS;
  const palette = table[biome] || table[BIOME.TEMPERATE] || BIOME_COLORS[BIOME.TEMPERATE];
  return palette[faceIndex % palette.length];
}

/**
 * Continent mask: large landmasses + polar ice caps often land/ice.
 * Returns true for land (including ice).
 */
export function isLand(normal, seed = 2.7) {
  const n = normal.clone().normalize();
  const lat = n.dot(AXIS);

  // Polar ice caps stay solid
  if (Math.abs(lat) > 0.88) return true;

  const continent = fbm(n, seed);
  const ridge = fbm(n, seed + 17.0);
  // ~35–45% land with chunky continents
  const score = continent * 0.8 + ridge * 0.2 - 0.02 + Math.abs(lat) * 0.04;
  return score > 0.52;
}

export function landScore(normal, seed = 2.7) {
  const n = normal.clone().normalize();
  const lat = n.dot(AXIS);
  if (Math.abs(lat) > 0.88) return 1;
  const continent = fbm(n, seed);
  const ridge = fbm(n, seed + 17.0);
  return continent * 0.8 + ridge * 0.2 - 0.02 + Math.abs(lat) * 0.04;
}

export function classifyBiome(normal, land, nearCoast = false) {
  const n = normal.clone().normalize();
  const lat = n.dot(AXIS);
  const absLat = Math.abs(lat);

  if (!land) return BIOME.OCEAN;
  if (nearCoast && absLat < 0.72) return BIOME.BEACH;

  if (absLat > 0.78) return BIOME.ARCTIC;
  if (absLat > 0.62) return BIOME.TUNDRA;
  if (absLat > 0.38) return BIOME.BOREAL;
  if (absLat > 0.18) return BIOME.TEMPERATE;
  return BIOME.TROPICAL;
}

/**
 * Radial elevation as a fraction of planet radius.
 * Ocean = gentle swell; land = hills / ridges; not a smooth ball.
 */
export function terrainElevation(normal, biome, seed = 4.2) {
  const n = normal.clone().normalize();
  const base = fbm(n, seed);
  const ridge = fbm(n, seed + 33.1);
  const detail = fbm(n, seed + 71.4);
  const warp = valueNoise(n, 6.2);

  if (biome === BIOME.OCEAN) {
    // Soft waves only
    return (base - 0.5) * 0.014 + (detail - 0.5) * 0.006;
  }

  if (biome === BIOME.BEACH) {
    return (base - 0.48) * 0.028 + (warp - 0.5) * 0.012;
  }

  // Continents: stronger relief, peaked ridges
  let e =
    (base - 0.42) * 0.07 +
    (ridge - 0.5) * 0.045 +
    (detail - 0.5) * 0.02 +
    (warp - 0.5) * 0.015;

  if (biome === BIOME.ARCTIC) e = e * 0.75 + 0.008;
  if (biome === BIOME.TUNDRA) e *= 0.85;
  if (biome === BIOME.BOREAL) e = Math.max(-0.01, e) * 1.15;
  if (biome === BIOME.TEMPERATE) e = Math.max(-0.008, e) * 1.05;
  if (biome === BIOME.TROPICAL) e = e * 0.9 + Math.max(0, ridge - 0.55) * 0.04;

  // Occasional sharper hills
  if (ridge > 0.72 && biome !== BIOME.ARCTIC) e += (ridge - 0.72) * 0.12;

  return e;
}

/** Micro-variation so a single face isn't a perfect flat plate. */
export function terrainMicro(normal, seed = 4.2) {
  const n = normal.clone().normalize();
  return (valueNoise(n, 14.0) - 0.5) * 0.018 + (fbm(n, seed + 120) - 0.5) * 0.01;
}

/** Enrich face slots with land/biome/elevation and produce color list. */
export function assignPlanetBiomes(faceSlots, { seed = 2.7, theme = "default" } = {}) {
  const scores = faceSlots.map((s) => landScore(s.normal, seed));
  // Christmas planet: a bit more land/snow so ornaments read denser
  const landCut = theme === "christmas" ? 0.5 : 0.52;
  const landFlags = scores.map((sc, i) => {
    const lat = Math.abs(faceSlots[i].normal.clone().normalize().dot(AXIS));
    if (lat > 0.86) return true;
    return sc > landCut;
  });

  faceSlots.forEach((slot, i) => {
    const n = slot.normal.clone().normalize();
    const nearCoast = landFlags[i] && scores[i] > landCut && scores[i] < landCut + 0.06;
    const biome = classifyBiome(slot.normal, landFlags[i], nearCoast);
    const elev = terrainElevation(n, biome, seed + 1.5);

    slot.land = landFlags[i];
    slot.biome = biome;
    slot.latitude = n.dot(AXIS);
    slot.elevation = elev;
    slot.color = pickBiomeColor(biome, i, theme);
  });

  return faceSlots.map((s) => s.color);
}

/** Which props belong where + spawn density. */
export const BIOME_ECOLOGY = {
  [BIOME.OCEAN]: {
    clusterPeak: 0.95,
    props: [
      "festiveIceberg",
      "candyBuoy",
      "giftRaft",
      "hollyJelly",
      "candyWhale",
      "pearlShell",
      "candyBuoy",
      "giftRaft",
    ],
  },
  [BIOME.ARCTIC]: {
    clusterPeak: 1.2,
    props: [
      "scarfPenguin",
      "candySeal",
      "snowyMushroom",
      "hollyTuft",
      "polarBear",
      "candyCane",
      "giftStack",
      "starSpire",
      "lanternPost",
      "candyCane",
      "giftStack",
    ],
  },
  [BIOME.TUNDRA]: {
    clusterPeak: 1.15,
    props: [
      "earmuffBunny",
      "hollyOwl",
      "hollyTuft",
      "snowyMushroom",
      "mistletoeDrop",
      "lanternPost",
      "starSpire",
      "candyCane",
      "giftStack",
      "lanternPost",
      "gingerWreath",
    ],
  },
  [BIOME.BOREAL]: {
    clusterPeak: 1.25,
    props: [
      "baubleFir",
      "redNoseDeer",
      "berryFox",
      "hollyOwl",
      "gingerWreath",
      "mistletoeDrop",
      "giftStack",
      "lanternPost",
      "candyCane",
      "starSpire",
      "baubleFir",
      "giftStack",
      "lanternPost",
    ],
  },
  [BIOME.TEMPERATE]: {
    clusterPeak: 1.22,
    props: [
      "berryFox",
      "earmuffBunny",
      "baubleFir",
      "gingerWreath",
      "hollyTuft",
      "hollyOwl",
      "lanternPost",
      "starSpire",
      "giftStack",
      "candyCane",
      "lanternPost",
      "giftStack",
      "starSpire",
    ],
  },
  [BIOME.TROPICAL]: {
    clusterPeak: 1.18,
    props: [
      "poinsettiaPot",
      "festivePalm",
      "islandGift",
      "mistletoeDrop",
      "starSpire",
      "giftStack",
      "lanternPost",
      "festivePalm",
      "islandGift",
    ],
  },
  [BIOME.BEACH]: {
    clusterPeak: 1.1,
    props: [
      "islandGift",
      "festivePalm",
      "candySeal",
      "poinsettiaPot",
      "candyCane",
      "giftStack",
      "starSpire",
      "islandGift",
      "candyCane",
    ],
  },
};

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Build a few hard cluster centers on the sphere (settlement seeds). */
export function makeClusterCenters(count, seed = 3.1) {
  const centers = [];
  let s = Math.floor(seed * 10000) % 2147483647;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    // Uniform-ish on sphere
    const u = rnd();
    const v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    centers.push(
      new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      ).normalize()
    );
  }
  return centers;
}

/**
 * Cluster field in [0,1]: high in compact clumps, near 0 in empty stretches.
 * Combines large noise blobs + proximity to discrete settlement seeds.
 */
export function clusterField(normal, centers, seed = 9.1) {
  const n = normal.clone().normalize();

  // Broad clumps
  const blob = fbm(n, seed);
  const blob2 = fbm(n, seed + 53.7);
  // Peak-sharpen so sparse zones stay empty
  const soft = blob * 0.55 + blob2 * 0.45;
  const peaked = Math.pow(smoothstep(0.48, 0.78, soft), 1.85);

  // Settlement cores: only a tight neighborhood around seeds
  let core = 0;
  for (let i = 0; i < centers.length; i++) {
    const d = n.dot(centers[i]); // 1 = same point
    const local = Math.pow(smoothstep(0.82, 0.97, d), 2.2);
    if (local > core) core = local;
  }

  // Mid-scale patchiness inside clumps
  const speck = Math.pow(smoothstep(0.4, 0.7, fbm(n, seed + 101)), 1.2);

  return Math.min(1, peaked * 0.55 + core * 0.7 + peaked * speck * 0.35);
}

/**
 * Spawn chance for a face: clustered, not uniform sprinkle.
 * Outside clumps → almost never; inside cores → often.
 */
export function clusterSpawnChance(normal, biome, centers, seed = 9.1) {
  const eco = BIOME_ECOLOGY[biome];
  if (!eco || !eco.props?.length) return 0;
  const field = clusterField(
    normal,
    centers,
    seed + (biome === "ocean" ? 211 : 0)
  );
  const peak = eco.clusterPeak ?? 0.85;

  if (biome === "ocean") {
    // Sparse floating clusters — empty stretches stay open
    if (field < 0.28) return 0.004;
    if (field < 0.5) return field * 0.12;
    return Math.min(0.55, field * peak * 0.55);
  }

  // Slightly denser land coverage while keeping empty stretches
  if (field < 0.1) return 0.02;
  if (field < 0.32) return field * 0.28;
  return Math.min(0.99, field * peak * 1.12);
}
