import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countries50m from 'world-atlas/countries-50m.json';
import {
  COUNTRIES,
  darkenHex,
  getCountryMetadata,
  PROCEDURAL_REALM_NAMES,
} from '../data/countries';
import { ERAS } from '../data/eras';
import type {
  AIPersonality,
  BiomeType,
  GovernmentType,
  LandmarkType,
  MapRegionId,
  MatchConfig,
  Nation,
  ProceduralMapStyle,
  Province,
  WorldMapData,
  WorldSizeId,
} from '../types/game';
import { fbm2D, SeededRNG } from './rng';

interface Bounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

const REGION_BOUNDS: Record<Exclude<MapRegionId, 'procedural'>, Bounds> = {
  world: { minLon: -172, maxLon: 179, minLat: -56, maxLat: 76 },
  asia: { minLon: 24, maxLon: 152, minLat: -11, maxLat: 74 },
  europe: { minLon: -13, maxLon: 52, minLat: 34, maxLat: 72 },
};

const SIZE_SPECS: Record<WorldSizeId, { width: number; height: number; density: number }> = {
  compact: { width: 960, height: 520, density: 0.55 },
  standard: { width: 1200, height: 650, density: 1.0 },
  large: { width: 1480, height: 800, density: 1.65 },
  huge: { width: 1760, height: 950, density: 2.5 },
};

const AI_PERSONALITIES: AIPersonality[] = [
  'expansionist',
  'defensive',
  'diplomatic',
  'economic',
  'militaristic',
  'opportunistic',
  'isolationist',
  'balanced',
];

const GOVERNMENTS: GovernmentType[] = [
  'republic',
  'monarchy',
  'autocracy',
  'federation',
  'technocracy',
];

// Exclude Antarctica from playable world conquest maps
const EXCLUDED_ISOS = new Set(['010', '260']);

interface GeoFeature {
  type: 'Feature';
  id?: string | number;
  properties?: { name?: string };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

function getWorldFeatures(): GeoFeature[] {
  const topo = countries50m as unknown as Topology<{ countries: GeometryCollection }>;
  const collection = feature(topo, topo.objects.countries) as unknown as {
    features: GeoFeature[];
  };
  return collection.features.filter((f) => {
    const iso = String(f.id ?? '').padStart(3, '0');
    return !EXCLUDED_ISOS.has(iso);
  });
}

function projectLonLat(lon: number, lat: number, bounds: Bounds, width: number, height: number): [number, number] {
  const clampedLon = Math.max(bounds.minLon - 20, Math.min(bounds.maxLon + 20, lon));
  const clampedLat = Math.max(bounds.minLat - 12, Math.min(bounds.maxLat + 12, lat));
  const x = ((clampedLon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * width;
  const y = ((bounds.maxLat - clampedLat) / (bounds.maxLat - bounds.minLat)) * height;
  return [x, y];
}

function buildFeatureSvgPath(feat: GeoFeature, bounds: Bounds, width: number, height: number): string {
  const parts: string[] = [];
  const polys =
    feat.geometry.type === 'Polygon'
      ? [feat.geometry.coordinates as number[][][]]
      : (feat.geometry.coordinates as number[][][][]);

  for (const poly of polys) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      // Skip rings wrapping wildly across antimeridian for cleaner borders
      let prevLon = ring[0][0];
      let ringStr = '';
      for (let i = 0; i < ring.length; i++) {
        const lon = ring[i][0];
        const lat = ring[i][1];
        const [x, y] = projectLonLat(lon, lat, bounds, width, height);
        const jump = Math.abs(lon - prevLon) > 180;
        prevLon = lon;
        if (i === 0 || jump) {
          ringStr += `M${x.toFixed(1)},${y.toFixed(1)}`;
        } else {
          ringStr += `L${x.toFixed(1)},${y.toFixed(1)}`;
        }
      }
      ringStr += 'Z';
      parts.push(ringStr);
    }
  }
  return parts.join(' ');
}

function featureIntersectsBounds(feat: GeoFeature, bounds: Bounds): boolean {
  const polys =
    feat.geometry.type === 'Polygon'
      ? [feat.geometry.coordinates as number[][][]]
      : (feat.geometry.coordinates as number[][][][]);
  for (const poly of polys) {
    const outer = poly[0];
    if (!outer) continue;
    for (let i = 0; i < outer.length; i += Math.max(1, Math.floor(outer.length / 24))) {
      const [lon, lat] = outer[i];
      if (lon >= bounds.minLon && lon <= bounds.maxLon && lat >= bounds.minLat && lat <= bounds.maxLat) {
        return true;
      }
    }
  }
  return false;
}

function computeBiomeAndElevation(
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: Bounds | null,
  seed: number
): { biome: BiomeType; elevation: number } {
  const nx = x / width;
  const ny = y / height;
  const elevNoise = fbm2D(nx * 10, ny * 6, seed + 17, 4);
  const moistNoise = fbm2D(nx * 8 + 4.3, ny * 5 + 2.1, seed + 91, 3);

  let lat = 0;
  let lon = 0;
  if (bounds) {
    lon = bounds.minLon + nx * (bounds.maxLon - bounds.minLon);
    lat = bounds.maxLat - ny * (bounds.maxLat - bounds.minLat);
  } else {
    lat = 70 - ny * 130;
    lon = -160 + nx * 320;
  }

  let elevation = Math.min(1, Math.max(0.05, elevNoise * 0.92));

  // Real-world major mountain ranges boost relief authenticity
  if (bounds) {
    // Himalayas / Tibet
    if (lon > 68 && lon < 105 && lat > 26 && lat < 39) elevation = Math.max(elevation, 0.72 + elevNoise * 0.28);
    // Alps
    if (lon > 5 && lon < 16 && lat > 44 && lat < 48) elevation = Math.max(elevation, 0.68 + elevNoise * 0.24);
    // Andes
    if (lon > -78 && lon < -64 && lat > -50 && lat < 10) elevation = Math.max(elevation, 0.65 + elevNoise * 0.3);
    // Rockies
    if (lon > -125 && lon < -102 && lat > 32 && lat < 60) elevation = Math.max(elevation, 0.6 + elevNoise * 0.26);
    // Caucasus / Zagros
    if (lon > 40 && lon < 55 && lat > 30 && lat < 44) elevation = Math.max(elevation, 0.62 + elevNoise * 0.22);
    // Sahara / Arabia / Gobi / Outback deserts
    const inSahara = lon > -17 && lon < 34 && lat > 15 && lat < 32;
    const inArabia = lon > 35 && lon < 60 && lat > 14 && lat < 31;
    const inGobi = lon > 82 && lon < 116 && lat > 38 && lat < 47;
    const inOutback = lon > 118 && lon < 142 && lat > -30 && lat < -18;
    if (inSahara || inArabia || inGobi || inOutback) {
      return { biome: 'desert', elevation };
    }
  }

  const absLat = Math.abs(lat);
  if (absLat > 60) return { biome: 'tundra', elevation };
  if (elevation > 0.72) return { biome: 'mountain', elevation };
  if (absLat > 16 && absLat < 33 && moistNoise < 0.42) return { biome: 'desert', elevation };
  if (moistNoise > 0.6) return { biome: 'forest', elevation };
  if (moistNoise > 0.46 && elevNoise < 0.5 && absLat < 52) return { biome: 'fertile', elevation };
  return { biome: 'plains', elevation };
}

function terrainBaseRgb(biome: BiomeType, elevation: number, era: MatchConfig['startingEra']): [number, number, number] {
  const shade = 0.8 + elevation * 0.38;
  let base: [number, number, number];
  switch (biome) {
    case 'plains':
      base = [148, 162, 118];
      break;
    case 'fertile':
      base = [126, 158, 102];
      break;
    case 'forest':
      base = [84, 122, 84];
      break;
    case 'desert':
      base = [198, 174, 126];
      break;
    case 'mountain':
      base = [138, 134, 130];
      break;
    case 'tundra':
      base = [156, 170, 174];
      break;
    default:
      base = [146, 158, 122];
  }
  if (era === 'ancient') {
    // Warm sunlit parchment cartography
    return [
      Math.min(255, base[0] * shade * 1.06),
      Math.min(255, base[1] * shade * 0.99),
      Math.min(255, base[2] * shade * 0.86),
    ];
  }
  if (era === 'industrial') {
    // Muted engraved atlas sepia-olive
    return [
      Math.min(255, base[0] * shade * 0.98),
      Math.min(255, base[1] * shade * 0.97),
      Math.min(255, base[2] * shade * 0.92),
    ];
  }
  // Modern crisp slate tactical relief
  return [
    Math.min(255, base[0] * shade * 0.88),
    Math.min(255, base[1] * shade * 0.94),
    Math.min(255, base[2] * shade * 0.98),
  ];
}

function buildTerrainBuffer(
  width: number,
  height: number,
  idGrid: Int32Array,
  provinceBiomes: BiomeType[],
  provinceElevs: number[],
  bounds: Bounds | null,
  seed: number,
  era: MatchConfig['startingEra']
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const oceanBase = era === 'ancient' ? [19, 39, 57] : era === 'industrial' ? [15, 34, 49] : [11, 26, 43];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const pid = idGrid[idx];
      const o = idx * 4;
      if (pid < 0) {
        // Check quick coastline proximity for subtle bathymetry shelf glow
        let nearLand = false;
        if (x > 2 && idGrid[idx - 3] >= 0) nearLand = true;
        else if (x < width - 3 && idGrid[idx + 3] >= 0) nearLand = true;
        else if (y > 2 && idGrid[idx - width * 3] >= 0) nearLand = true;
        else if (y < height - 3 && idGrid[idx + width * 3] >= 0) nearLand = true;

        const wave = fbm2D((x / width) * 18, (y / height) * 11, seed + 211, 2);
        const shelfBoost = nearLand ? 18 : 0;
        buf[o] = Math.min(255, oceanBase[0] + shelfBoost + wave * 12);
        buf[o + 1] = Math.min(255, oceanBase[1] + shelfBoost * 1.15 + wave * 16);
        buf[o + 2] = Math.min(255, oceanBase[2] + shelfBoost * 1.2 + wave * 20);
        buf[o + 3] = 255;
      } else {
        const noise = fbm2D((x / width) * 28, (y / height) * 16, seed + 307, 3);
        const elev = Math.min(1, Math.max(0.05, (provinceElevs[pid] ?? 0.35) * 0.65 + noise * 0.45));
        const rgb = terrainBaseRgb(provinceBiomes[pid] ?? 'plains', elev, era);
        // Subtle hillshade NW->SE
        const hill = (fbm2D((x - 1) / 36, (y - 1) / 36, seed + 503, 2) - fbm2D((x + 1) / 36, (y + 1) / 36, seed + 503, 2)) * 45;
        buf[o] = Math.max(0, Math.min(255, rgb[0] + hill));
        buf[o + 1] = Math.max(0, Math.min(255, rgb[1] + hill));
        buf[o + 2] = Math.max(0, Math.min(255, rgb[2] + hill));
        buf[o + 3] = 255;
      }
    }
  }
  void bounds;
  return buf;
}

function buildGraticulePaths(bounds: Bounds | null, width: number, height: number): string[] {
  const paths: string[] = [];
  if (!bounds) {
    for (let i = 1; i < 10; i++) {
      const x = (i / 10) * width;
      paths.push(`M${x.toFixed(0)},0 L${x.toFixed(0)},${height}`);
    }
    for (let j = 1; j < 6; j++) {
      const y = (j / 6) * height;
      paths.push(`M0,${y.toFixed(0)} L${width},${y.toFixed(0)}`);
    }
    return paths;
  }
  const lonStep = bounds.maxLon - bounds.minLon > 140 ? 30 : 10;
  const latStep = bounds.maxLat - bounds.minLat > 80 ? 20 : 10;
  for (let lon = Math.ceil(bounds.minLon / lonStep) * lonStep; lon <= bounds.maxLon; lon += lonStep) {
    const [x] = projectLonLat(lon, bounds.minLat, bounds, width, height);
    paths.push(`M${x.toFixed(1)},0 L${x.toFixed(1)},${height}`);
  }
  for (let lat = Math.ceil(bounds.minLat / latStep) * latStep; lat <= bounds.maxLat; lat += latStep) {
    const [, y] = projectLonLat(bounds.minLon, lat, bounds, width, height);
    paths.push(`M0,${y.toFixed(1)} L${width},${y.toFixed(1)}`);
  }
  return paths;
}

function pickLandmark(
  biome: BiomeType,
  isCapital: boolean,
  isCoastal: boolean,
  lon: number,
  lat: number,
  rng: SeededRNG
): LandmarkType {
  if (isCapital) return 'capital';
  // Real-world strategic canals & chokepoints
  if (lon > 31 && lon < 34 && lat > 29 && lat < 32) return 'canal'; // Suez
  if (lon > -81 && lon < -78 && lat > 7.5 && lat < 10.5) return 'canal'; // Panama
  if (lon > 27 && lon < 30 && lat > 40 && lat < 42) return 'canal'; // Bosphorus
  if (lon > 100 && lon < 105 && lat > 0.5 && lat < 4) return 'canal'; // Malacca
  // Oil-rich regions
  if ((lon > 42 && lon < 60 && lat > 21 && lat < 34) || (lon > 64 && lon < 78 && lat > 58 && lat < 68)) {
    if (rng.next() < 0.35) return 'oil_field';
  }
  const r = rng.next();
  if (biome === 'mountain' && r < 0.25) return 'mountain_pass';
  if (biome === 'mountain' && r < 0.42) return 'gold_deposit';
  if (biome === 'desert' && r < 0.18) return 'oil_field';
  if (isCoastal && r < 0.18) return 'port';
  if (r < 0.06) return 'industrial_hub';
  if (r < 0.09) return 'historic_site';
  return 'none';
}

function createInitialNation(
  id: string,
  name: string,
  shortName: string,
  isoNumeric: string,
  color: string,
  continent: string,
  capitalProvinceId: number,
  isPlayer: boolean,
  era: MatchConfig['startingEra'],
  gdpWeight: number,
  rng: SeededRNG
): Nation {
  const eraCfg = ERAS[era];
  const baseMoney = 260 + Math.round(gdpWeight * 360) + (isPlayer ? 120 : 0);
  const personality = rng.pick(AI_PERSONALITIES);
  const government = rng.pick(GOVERNMENTS);
  return {
    id,
    name,
    shortName,
    isoNumeric,
    color,
    borderColor: darkenHex(color, 0.58),
    continent,
    capitalProvinceId,
    isPlayer,
    alive: true,
    personality,
    government,
    era,
    activeDoctrineId: eraCfg.doctrines[0].id,
    resources: {
      money: baseMoney,
      food: 160 + Math.round(gdpWeight * 120),
      iron: 70 + Math.round(gdpWeight * 80),
      oil: era === 'ancient' ? 0 : 45 + Math.round(gdpWeight * 65),
      research: 12,
    },
    rates: { money: 0, food: 0, iron: 0, oil: 0, research: 0 },
    taxRate: 0.26,
    militaryBudget: 0.3,
    researchBudget: 0.24,
    stability: 82,
    reputation: 78,
    unlockedTechs: [],
    activeTechId: eraCfg.techs[0]?.id ?? null,
    techProgress: 0,
    relations: {},
    provinceCount: 0,
    totalLandPixels: 0,
    totalPopulation: 0,
    totalTroops: 0,
    militaryPower: 0,
    economicScore: 0,
    battlesWon: 0,
    battlesLost: 0,
    provincesCaptured: 0,
    aiCooldown: rng.range(1.2, 4.5),
    aiTargetProvinceId: null,
    adaptiveSkillBoost: 0,
    lastWarTime: -999,
  };
}

function connectSeaLanes(provinces: Province[], width: number, height: number): WorldMapData['seaLanes'] {
  const lanes: WorldMapData['seaLanes'] = [];
  const added = new Set<string>();
  const coastal = provinces.filter((p) => p.isCoastal);
  const maxDist = Math.max(width, height) * 0.14;
  const maxDistSq = maxDist * maxDist;

  // Group coastal provinces by nearest coastal province of a different landmass/country to bridge straits & islands
  for (let i = 0; i < coastal.length; i++) {
    const a = coastal[i];
    let nearestCount = 0;
    const candidates: { p: Province; d2: number }[] = [];
    for (let j = 0; j < coastal.length; j++) {
      if (i === j) continue;
      const b = coastal[j];
      if (a.neighbors.includes(b.id)) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < maxDistSq && d2 > 22) {
        // Favor linking across water rather than same-country adjacent coast
        if (a.originalCountryId === b.originalCountryId && d2 > (maxDist * 0.5) ** 2) continue;
        candidates.push({ p: b, d2 });
      }
    }
    candidates.sort((c1, c2) => c1.d2 - c2.d2);
    for (const c of candidates) {
      if (nearestCount >= 2) break;
      const key = a.id < c.p.id ? `${a.id}_${c.p.id}` : `${c.p.id}_${a.id}`;
      if (added.has(key)) continue;
      // Avoid duplicating if two neighbors already bridge same country pair nearby
      if (!a.seaNeighbors.includes(c.p.id)) {
        a.seaNeighbors.push(c.p.id);
        c.p.seaNeighbors.push(a.id);
        added.add(key);
        lanes.push({ fromId: a.id, toId: c.p.id, x1: a.x, y1: a.y, x2: c.p.x, y2: c.p.y });
        nearestCount++;
      }
    }
  }
  return lanes;
}

export interface GeneratedWorld {
  mapData: WorldMapData;
  provinces: Province[];
  nations: Record<string, Nation>;
  availableCountries: { id: string; name: string; color: string; provinceCount: number; isMajor: boolean }[];
}

export function generateWorld(config: MatchConfig): GeneratedWorld {
  const rng = new SeededRNG(config.seed);
  const spec = SIZE_SPECS[config.worldSize];
  const width = spec.width;
  const height = spec.height;

  if (config.mapRegion === 'procedural') {
    return generateProceduralWorld(config, width, height, spec.density, rng);
  }

  const bounds = REGION_BOUNDS[config.mapRegion];
  const allFeatures = getWorldFeatures().filter((f) => featureIntersectsBounds(f, bounds));

  // Rasterize countries into an integer country-index canvas
  const offCanvas = document.createElement('canvas');
  offCanvas.width = width;
  offCanvas.height = height;
  const ctx = offCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const countryPaths: { iso: string; pathData: string }[] = [];
  const featureMeta: {
    iso: string;
    name: string;
    pixels: number[];
    sumX: number;
    sumY: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }[] = [];

  allFeatures.forEach((feat, idx) => {
    const iso = String(feat.id ?? '').padStart(3, '0');
    const pathData = buildFeatureSvgPath(feat, bounds, width, height);
    if (!pathData) return;
    const p2d = new Path2D(pathData);
    const code = idx + 1;
    const r = (code >> 16) & 255;
    const g = (code >> 8) & 255;
    const b = code & 255;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fill(p2d, 'evenodd');
    countryPaths.push({ iso, pathData });
    featureMeta[idx] = {
      iso,
      name: feat.properties?.name || COUNTRIES[iso]?.name || `Nation ${iso}`,
      pixels: [],
      sumX: 0,
      sumY: 0,
      minX: width,
      minY: height,
      maxX: 0,
      maxY: 0,
    };
  });

  const img = ctx.getImageData(0, 0, width, height).data;
  const countryGrid = new Int32Array(width * height);
  countryGrid.fill(-1);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      if (img[o + 3] < 128) continue;
      const code = (img[o] << 16) | (img[o + 1] << 8) | img[o + 2];
      const fIdx = code - 1;
      if (fIdx >= 0 && fIdx < featureMeta.length && featureMeta[fIdx]) {
        countryGrid[idx] = fIdx;
        const m = featureMeta[fIdx];
        // Sample every 2nd/3rd pixel for fast centroid & seed generation
        if (((x + y) & 1) === 0) {
          m.pixels.push(idx);
        }
        m.sumX += x;
        m.sumY += y;
        if (x < m.minX) m.minX = x;
        if (y < m.minY) m.minY = y;
        if (x > m.maxX) m.maxX = x;
        if (y > m.maxY) m.maxY = y;
      }
    }
  }

  // Decide which countries are visible and how many provinces each receives
  const activeIndices = featureMeta
    .map((m, i) => ({ m, i }))
    .filter((item) => item.m && item.m.pixels.length >= 14);

  const totalActivePx = activeIndices.reduce((acc, item) => acc + item.m.pixels.length, 0);
  const idGrid = new Int32Array(width * height);
  idGrid.fill(-1);

  const provinces: Province[] = [];
  const nations: Record<string, Nation> = {};
  const baseUnitId = ERAS[config.startingEra].units[0].id;
  const pxPerProvinceBase =
    config.mapRegion === 'world'
      ? 1100 / spec.density
      : config.mapRegion === 'asia'
      ? 1050 / spec.density
      : 1000 / spec.density;

  for (const { m, i: fIdx } of activeIndices) {
    const meta = getCountryMetadata(m.iso, m.name);
    const actualPx = m.pixels.length * 2;
    let targetCount = Math.round(actualPx / pxPerProvinceBase);
    // Cap province count per country based on world size while keeping giant countries richly subdivided
    const maxPerCountry =
      config.worldSize === 'huge'
        ? 38
        : config.worldSize === 'large'
        ? 26
        : config.worldSize === 'standard'
        ? 16
        : 9;
    targetCount = Math.max(1, Math.min(maxPerCountry, targetCount));

    // Also avoid splitting very tiny countries unnecessarily
    if (actualPx < 240) targetCount = 1;

    // Pick well-spread seeds strictly inside country pixels (greedy farthest-point sampling)
    const seeds: { x: number; y: number }[] = [];
    const sampleStride = Math.max(1, Math.floor(m.pixels.length / 260));
    const sampled: { x: number; y: number }[] = [];
    for (let s = 0; s < m.pixels.length; s += sampleStride) {
      const pIdx = m.pixels[s];
      sampled.push({ x: pIdx % width, y: Math.floor(pIdx / width) });
    }
    if (sampled.length === 0) continue;

    // First seed near country centroid (capital)
    const cx = m.sumX / Math.max(1, actualPx);
    const cy = m.sumY / Math.max(1, actualPx);
    let firstSeed = sampled[0];
    let bestD = Infinity;
    for (const pt of sampled) {
      const d = (pt.x - cx) ** 2 + (pt.y - cy) ** 2;
      if (d < bestD) {
        bestD = d;
        firstSeed = pt;
      }
    }
    seeds.push(firstSeed);

    while (seeds.length < targetCount) {
      let bestPt = sampled[0];
      let maxMinDist = -1;
      for (let k = 0; k < sampled.length; k++) {
        const pt = sampled[k];
        let minDist = Infinity;
        for (let s = 0; s < seeds.length; s++) {
          const d = (pt.x - seeds[s].x) ** 2 + (pt.y - seeds[s].y) ** 2;
          if (d < minDist) minDist = d;
        }
        if (minDist > maxMinDist) {
          maxMinDist = minDist;
          bestPt = pt;
        }
      }
      if (maxMinDist < 48) break;
      seeds.push(bestPt);
    }

    const basePid = provinces.length;
    const countryProvCount = seeds.length;

    // Assign every pixel of this country to its nearest seed within the country bounding box
    const pSumX = new Float64Array(countryProvCount);
    const pSumY = new Float64Array(countryProvCount);
    const pCount = new Int32Array(countryProvCount);
    const pMinX = new Int32Array(countryProvCount).fill(width);
    const pMinY = new Int32Array(countryProvCount).fill(height);
    const pMaxX = new Int32Array(countryProvCount).fill(0);
    const pMaxY = new Int32Array(countryProvCount).fill(0);

    for (let y = m.minY; y <= m.maxY; y++) {
      const rowOffset = y * width;
      for (let x = m.minX; x <= m.maxX; x++) {
        const idx = rowOffset + x;
        if (countryGrid[idx] !== fIdx) continue;
        let bestS = 0;
        let bestDist = Infinity;
        for (let s = 0; s < countryProvCount; s++) {
          const dx = x - seeds[s].x;
          const dy = y - seeds[s].y;
          const d = dx * dx + dy * dy;
          if (d < bestDist) {
            bestDist = d;
            bestS = s;
          }
        }
        idGrid[idx] = basePid + bestS;
        pSumX[bestS] += x;
        pSumY[bestS] += y;
        pCount[bestS]++;
        if (x < pMinX[bestS]) pMinX[bestS] = x;
        if (y < pMinY[bestS]) pMinY[bestS] = y;
        if (x > pMaxX[bestS]) pMaxX[bestS] = x;
        if (y > pMaxY[bestS]) pMaxY[bestS] = y;
      }
    }

    const capitalPid = basePid;
    const nationId = meta.iso;
    const isPlayer = config.playerCountryId === nationId;
    const nation = createInitialNation(
      nationId,
      meta.name,
      meta.shortName,
      meta.iso,
      meta.color,
      meta.continent,
      capitalPid,
      isPlayer,
      config.startingEra,
      meta.gdpWeight,
      rng
    );
    nations[nationId] = nation;

    const basePopPerProv = (meta.popMillions * 1_000_000) / Math.max(1, countryProvCount);

    for (let s = 0; s < countryProvCount; s++) {
      const cnt = pCount[s];
      const px = cnt > 0 ? pSumX[s] / cnt : seeds[s].x;
      const py = cnt > 0 ? pSumY[s] / cnt : seeds[s].y;
      const lon = bounds.minLon + (px / width) * (bounds.maxLon - bounds.minLon);
      const lat = bounds.maxLat - (py / height) * (bounds.maxLat - bounds.minLat);
      const { biome, elevation } = computeBiomeAndElevation(px, py, width, height, bounds, config.seed);
      const isCap = s === 0;
      const pName = isCap
        ? meta.capital
        : meta.subregions[(s - 1) % meta.subregions.length] +
          (s - 1 >= meta.subregions.length ? ` ${Math.floor((s - 1) / meta.subregions.length) + 2}` : '');

      const startingTroops = Math.round(
        (isCap ? 52 : 24) + meta.gdpWeight * 36 + (isPlayer ? 22 : 0) + rng.range(-6, 12)
      );
      const startUnits: Record<string, number> = {
        [baseUnitId]: Math.max(1, Math.round(startingTroops / (ERAS[config.startingEra].units[0].strengthPerUnit || 30))),
      };

      const prov: Province = {
        id: basePid + s,
        name: pName,
        originalCountryId: nationId,
        ownerId: nationId,
        x: px,
        y: py,
        minX: pMinX[s] <= pMaxX[s] ? pMinX[s] : Math.floor(px),
        minY: pMinY[s] <= pMaxY[s] ? pMinY[s] : Math.floor(py),
        maxX: pMaxX[s] >= pMinX[s] ? pMaxX[s] : Math.floor(px),
        maxY: pMaxY[s] >= pMinY[s] ? pMaxY[s] : Math.floor(py),
        pixelCount: Math.max(1, cnt),
        biome,
        elevation,
        landmark: pickLandmark(biome, isCap, false, lon, lat, rng),
        isCoastal: false,
        neighbors: [],
        seaNeighbors: [],
        population: Math.max(250_000, Math.round(basePopPerProv * rng.range(0.7, 1.3))),
        troops: startingTroops,
        unitComposition: startUnits,
        loyalty: isCap ? 98 : 88,
        occupationTimer: 0,
        fortLevel: isCap ? 1 : 0,
        buildings: {},
        resources: {
          fertility: biome === 'fertile' ? 0.95 : biome === 'plains' ? 0.68 : biome === 'forest' ? 0.55 : biome === 'desert' ? 0.16 : 0.25,
          iron: biome === 'mountain' ? 0.92 : biome === 'tundra' ? 0.5 : 0.35 + rng.range(0, 0.35),
          oil:
            (lon > 40 && lon < 62 && lat > 18 && lat < 35) || biome === 'desert'
              ? 0.6 + rng.range(0, 0.38)
              : 0.18 + rng.range(0, 0.3),
          gold: biome === 'mountain' ? 0.45 + rng.range(0, 0.4) : 0.12 + rng.range(0, 0.25),
        },
        supply: isCap ? 100 : 88,
        inBattle: false,
        battleTimer: 0,
        captureFlash: 0,
        weather: 'clear',
      };
      provinces.push(prov);
    }
  }

  // Extract adjacency & coastal status directly from pixel ID grid
  let totalLandPixels = 0;
  const neighborSets: Set<number>[] = provinces.map(() => new Set<number>());

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const pid = idGrid[idx];
      if (pid < 0) continue;
      totalLandPixels++;
      const p = provinces[pid];
      if (x + 1 < width) {
        const right = idGrid[idx + 1];
        if (right < 0) p.isCoastal = true;
        else if (right !== pid) {
          neighborSets[pid].add(right);
          neighborSets[right].add(pid);
        }
      }
      if (y + 1 < height) {
        const down = idGrid[idx + width];
        if (down < 0) p.isCoastal = true;
        else if (down !== pid) {
          neighborSets[pid].add(down);
          neighborSets[down].add(pid);
        }
      }
      if (x > 0 && idGrid[idx - 1] < 0) p.isCoastal = true;
      if (y > 0 && idGrid[idx - width] < 0) p.isCoastal = true;
    }
  }

  for (let i = 0; i < provinces.length; i++) {
    provinces[i].neighbors = Array.from(neighborSets[i]);
    if (provinces[i].landmark === 'none' && provinces[i].isCoastal && rng.next() < 0.14) {
      provinces[i].landmark = 'port';
    }
  }

  const seaLanes = connectSeaLanes(provinces, width, height);

  // Initialize diplomatic relations between all nations
  const nationIds = Object.keys(nations);
  for (const aId of nationIds) {
    for (const bId of nationIds) {
      if (aId === bId) continue;
      const opinion = Math.round(rng.range(-25, 35));
      nations[aId].relations[bId] = {
        status: 'neutral',
        opinion,
        trust: 70,
        sinceTime: 0,
        hasTradePact: false,
        sanctioned: false,
        truceUntil: 0,
      };
    }
  }

  // Recompute initial nation totals
  recomputeNationStats(provinces, nations);

  const provinceBiomes = provinces.map((p) => p.biome);
  const provinceElevs = provinces.map((p) => p.elevation);
  const terrainBuffer = buildTerrainBuffer(
    width,
    height,
    idGrid,
    provinceBiomes,
    provinceElevs,
    bounds,
    config.seed,
    config.startingEra
  );
  const graticulePaths = buildGraticulePaths(bounds, width, height);

  const availableCountries = nationIds
    .map((id) => ({
      id,
      name: nations[id].name,
      color: nations[id].color,
      provinceCount: nations[id].provinceCount,
      isMajor: Boolean(COUNTRIES[id]?.isMajor || nations[id].provinceCount >= 4),
    }))
    .sort((a, b) => {
      if (a.isMajor !== b.isMajor) return a.isMajor ? -1 : 1;
      if (b.provinceCount !== a.provinceCount) return b.provinceCount - a.provinceCount;
      return a.name.localeCompare(b.name);
    });

  void totalActivePx;

  return {
    mapData: {
      region: config.mapRegion,
      size: config.worldSize,
      width,
      height,
      totalLandPixels: Math.max(1, totalLandPixels),
      idGrid,
      terrainBuffer,
      countryPaths,
      graticulePaths,
      seaLanes,
      seed: config.seed,
    },
    provinces,
    nations,
    availableCountries,
  };
}

function generateProceduralWorld(
  config: MatchConfig,
  width: number,
  height: number,
  density: number,
  rng: SeededRNG
): GeneratedWorld {
  const style: ProceduralMapStyle = config.proceduralStyle || 'continents';
  const idGrid = new Int32Array(width * height);
  idGrid.fill(-1);

  const landMask = new Uint8Array(width * height);
  const seed = config.seed;
  const threshold = style === 'pangaea' ? 0.36 : style === 'archipelago' ? 0.54 : 0.46;

  // Build organic coastlines via fBM + style shaping
  for (let y = 0; y < height; y++) {
    const ny = y / height;
    const ey = (ny - 0.5) * 2;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const ex = (nx - 0.5) * 2;
      const distEdge = Math.max(Math.abs(ex), Math.abs(ey));
      const radial = Math.sqrt(ex * ex * 0.85 + ey * ey);

      let n = fbm2D(nx * (style === 'archipelago' ? 8.5 : 5.2), ny * (style === 'archipelago' ? 5.2 : 3.4), seed, 5);
      if (style === 'pangaea') {
        n += (0.55 - radial) * 0.62;
      } else if (style === 'continents') {
        const ridge = Math.sin(nx * Math.PI * 2.5 + (seed % 7)) * 0.14;
        n += ridge - Math.pow(distEdge, 3.2) * 0.48;
      } else {
        n -= Math.pow(distEdge, 3.6) * 0.42;
      }
      if (n > threshold && y > 10 && y < height - 10 && x > 10 && x < width - 10) {
        landMask[y * width + x] = 1;
      }
    }
  }

  // Generate province seeds on land
  const targetProvs = Math.round(140 * density);
  const landPts: { x: number; y: number }[] = [];
  for (let y = 0; y < height; y += 6) {
    for (let x = 0; x < width; x += 6) {
      if (landMask[y * width + x]) landPts.push({ x, y });
    }
  }
  const seeds: { x: number; y: number }[] = [];
  for (let i = 0; i < Math.min(targetProvs, Math.floor(landPts.length / 4)); i++) {
    let best = landPts[rng.int(0, landPts.length - 1)];
    if (seeds.length > 0) {
      let bestMin = -1;
      for (let t = 0; t < 18; t++) {
        const cand = landPts[rng.int(0, landPts.length - 1)];
        let minD = Infinity;
        for (const s of seeds) {
          const d = (cand.x - s.x) ** 2 + (cand.y - s.y) ** 2;
          if (d < minD) minD = d;
        }
        if (minD > bestMin) {
          bestMin = minD;
          best = cand;
        }
      }
    }
    seeds.push(best);
  }

  const pSumX = new Float64Array(seeds.length);
  const pSumY = new Float64Array(seeds.length);
  const pCount = new Int32Array(seeds.length);
  const pMinX = new Int32Array(seeds.length).fill(width);
  const pMinY = new Int32Array(seeds.length).fill(height);
  const pMaxX = new Int32Array(seeds.length).fill(0);
  const pMaxY = new Int32Array(seeds.length).fill(0);
  let totalLandPixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (!landMask[idx]) continue;
      totalLandPixels++;
      let bestS = 0;
      let bestD = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const dx = x - seeds[s].x;
        const dy = y - seeds[s].y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          bestS = s;
        }
      }
      idGrid[idx] = bestS;
      pSumX[bestS] += x;
      pSumY[bestS] += y;
      pCount[bestS]++;
      if (x < pMinX[bestS]) pMinX[bestS] = x;
      if (y < pMinY[bestS]) pMinY[bestS] = y;
      if (x > pMaxX[bestS]) pMaxX[bestS] = x;
      if (y > pMaxY[bestS]) pMaxY[bestS] = y;
    }
  }

  const nationCount = Math.min(28, Math.max(12, Math.round(seeds.length / 8)));
  const nationSeeds = seeds.slice(0, nationCount);
  const nations: Record<string, Nation> = {};
  const nationColors = [
    '#3B6FB6', '#C75050', '#3F8E5B', '#D49A34', '#7A62A8', '#3E949E',
    '#C87240', '#5E8A58', '#B55078', '#4A89C7', '#8F9B42', '#B55B4A',
    '#4B9B6D', '#6E7D8C', '#C4A040', '#4A6FA5', '#9E4858', '#3B8F7C',
    '#A86C3B', '#5878B8', '#8F60A8', '#58944C', '#BA4C5A', '#46829E',
    '#C2883A', '#6A8F4A', '#9E4C40', '#4E828A',
  ];

  const baseUnitId = ERAS[config.startingEra].units[0].id;
  const provinces: Province[] = seeds.map((sd, i) => {
    const px = pCount[i] > 0 ? pSumX[i] / pCount[i] : sd.x;
    const py = pCount[i] > 0 ? pSumY[i] / pCount[i] : sd.y;
    // Assign to nearest nation seed for compact starting empires
    let nIdx = 0;
    let bestND = Infinity;
    for (let k = 0; k < nationSeeds.length; k++) {
      const d = (px - nationSeeds[k].x) ** 2 + (py - nationSeeds[k].y) ** 2;
      if (d < bestND) {
        bestND = d;
        nIdx = k;
      }
    }
    const nationId = `P${String(nIdx + 1).padStart(2, '0')}`;
    const isCap = i === nIdx;
    const { biome, elevation } = computeBiomeAndElevation(px, py, width, height, null, seed);
    return {
      id: i,
      name: `${PROCEDURAL_REALM_NAMES[nIdx % PROCEDURAL_REALM_NAMES.length]} ${isCap ? 'Capital' : `Sector ${i + 1}`}`,
      originalCountryId: nationId,
      ownerId: nationId,
      x: px,
      y: py,
      minX: pMinX[i],
      minY: pMinY[i],
      maxX: pMaxX[i],
      maxY: pMaxY[i],
      pixelCount: Math.max(1, pCount[i]),
      biome,
      elevation,
      landmark: pickLandmark(biome, isCap, false, 0, 0, rng),
      isCoastal: false,
      neighbors: [],
      seaNeighbors: [],
      population: Math.round(rng.range(1.2, 6.5) * 1_000_000),
      troops: isCap ? 70 : 30,
      unitComposition: { [baseUnitId]: isCap ? 2 : 1 },
      loyalty: isCap ? 98 : 88,
      occupationTimer: 0,
      fortLevel: isCap ? 1 : 0,
      buildings: {},
      resources: {
        fertility: biome === 'fertile' ? 0.9 : 0.45,
        iron: biome === 'mountain' ? 0.9 : 0.4,
        oil: rng.range(0.18, 0.72),
        gold: rng.range(0.1, 0.55),
      },
      supply: 95,
      inBattle: false,
      battleTimer: 0,
      captureFlash: 0,
      weather: 'clear',
    };
  });

  for (let nIdx = 0; nIdx < nationCount; nIdx++) {
    const nationId = `P${String(nIdx + 1).padStart(2, '0')}`;
    const name = PROCEDURAL_REALM_NAMES[nIdx % PROCEDURAL_REALM_NAMES.length];
    nations[nationId] = createInitialNation(
      nationId,
      name,
      name,
      nationId,
      nationColors[nIdx % nationColors.length],
      style,
      nIdx,
      config.playerCountryId === nationId,
      config.startingEra,
      0.55,
      rng
    );
  }

  const neighborSets: Set<number>[] = provinces.map(() => new Set<number>());
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const pid = idGrid[idx];
      if (pid < 0) continue;
      if (x + 1 < width) {
        const right = idGrid[idx + 1];
        if (right < 0) provinces[pid].isCoastal = true;
        else if (right !== pid) {
          neighborSets[pid].add(right);
          neighborSets[right].add(pid);
        }
      }
      if (y + 1 < height) {
        const down = idGrid[idx + width];
        if (down < 0) provinces[pid].isCoastal = true;
        else if (down !== pid) {
          neighborSets[pid].add(down);
          neighborSets[down].add(pid);
        }
      }
    }
  }
  provinces.forEach((p, i) => {
    p.neighbors = Array.from(neighborSets[i]);
  });

  const seaLanes = connectSeaLanes(provinces, width, height);
  const nationIds = Object.keys(nations);
  for (const aId of nationIds) {
    for (const bId of nationIds) {
      if (aId === bId) continue;
      nations[aId].relations[bId] = {
        status: 'neutral',
        opinion: Math.round(rng.range(-25, 35)),
        trust: 70,
        sinceTime: 0,
        hasTradePact: false,
        sanctioned: false,
        truceUntil: 0,
      };
    }
  }
  recomputeNationStats(provinces, nations);

  const terrainBuffer = buildTerrainBuffer(
    width,
    height,
    idGrid,
    provinces.map((p) => p.biome),
    provinces.map((p) => p.elevation),
    null,
    seed,
    config.startingEra
  );

  return {
    mapData: {
      region: 'procedural',
      size: config.worldSize,
      width,
      height,
      totalLandPixels: Math.max(1, totalLandPixels),
      idGrid,
      terrainBuffer,
      countryPaths: [],
      graticulePaths: buildGraticulePaths(null, width, height),
      seaLanes,
      seed,
    },
    provinces,
    nations,
    availableCountries: nationIds.map((id) => ({
      id,
      name: nations[id].name,
      color: nations[id].color,
      provinceCount: nations[id].provinceCount,
      isMajor: true,
    })),
  };
}

export function recomputeNationStats(provinces: Province[], nations: Record<string, Nation>): void {
  for (const n of Object.values(nations)) {
    n.provinceCount = 0;
    n.totalLandPixels = 0;
    n.totalPopulation = 0;
    n.totalTroops = 0;
    n.militaryPower = 0;
    n.economicScore = 0;
  }

  for (const p of provinces) {
    if (!p.ownerId) continue;
    const n = nations[p.ownerId];
    if (!n) continue;
    n.provinceCount++;
    n.totalLandPixels += p.pixelCount;
    n.totalPopulation += p.population;
    n.totalTroops += p.troops;
    n.militaryPower += p.troops * (1 + p.fortLevel * 0.25);
    n.economicScore += (p.population / 1_000_000) * 8 + p.resources.oil * 14 + p.resources.gold * 18 + Object.values(p.buildings).reduce((a, b) => a + b * 12, 0);
  }

  for (const n of Object.values(nations)) {
    n.alive = n.provinceCount > 0;
    n.economicScore = Math.round(n.economicScore + n.resources.money * 0.25);
    n.militaryPower = Math.round(n.militaryPower);
  }
}
