import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries50m from 'world-atlas/countries-50m.json';
import { fbm2D } from './rng';
import { BLITZ_COMBAT_CONFIG } from '../config/blitzConfig';
import type { BlitzMapData, LandmassMeta, MapRegionId, WorldSizeId } from '../types/blitz';

interface Bounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export const REGION_BOUNDS: Record<MapRegionId, Bounds> = {
  world: { minLon: -170, maxLon: 179, minLat: -56, maxLat: 76 },
  asia: { minLon: 24, maxLon: 152, minLat: -11, maxLat: 73 },
  europe: { minLon: -13, maxLon: 52, minLat: 34, maxLat: 72 },
  procedural: { minLon: -170, maxLon: 179, minLat: -56, maxLat: 76 },
};

const SIZE_DIMS: Record<WorldSizeId, { width: number; height: number }> = {
  compact: { width: 2160, height: 1140 },
  standard: { width: 3072, height: 1584 },
  large: { width: 3840, height: 1968 },
  huge: { width: 4608, height: 2340 },
};

/**
 * Ultra-fast 2-pass Chamfer/Manhattan distance transform from land pixels into ocean.
 * Values: 0 = land, 1..7 = pixel distance to nearest coastline (7 = deep open ocean).
 * Gives silky 6-step coastal glow matching high-resolution strategy atlases in ~5ms.
 */
function computeCoastDist(terrain: Uint8Array, width: number, height: number): Uint8Array {
  const total = width * height;
  const dist = new Uint8Array(total);
  const INF = 7;

  // Forward pass (top-left to bottom-right)
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      if (terrain[i] > 0) {
        dist[i] = 0;
        continue;
      }
      let d = INF;
      if (x > 0 && dist[i - 1] + 1 < d) d = dist[i - 1] + 1;
      if (y > 0 && dist[i - width] + 1 < d) d = dist[i - width] + 1;
      if (x > 0 && y > 0 && dist[i - width - 1] + 2 < d) d = dist[i - width - 1] + 2;
      if (x < width - 1 && y > 0 && dist[i - width + 1] + 2 < d) d = dist[i - width + 1] + 2;
      dist[i] = d;
    }
  }

  // Backward pass (bottom-right to top-left)
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x < width - 1 && dist[i + 1] + 1 < d) d = dist[i + 1] + 1;
      if (y < height - 1 && dist[i + width] + 1 < d) d = dist[i + width] + 1;
      if (x < width - 1 && y < height - 1 && dist[i + width + 1] + 2 < d) d = dist[i + width + 1] + 2;
      if (x > 0 && y < height - 1 && dist[i + width - 1] + 2 < d) d = dist[i + width - 1] + 2;
      dist[i] = d;
    }
  }

  return dist;
}

function computeDefenseGrid(terrain: Uint8Array): Float32Array {
  const mods = BLITZ_COMBAT_CONFIG.terrainDefense;
  const out = new Float32Array(terrain.length);
  for (let i = 0; i < terrain.length; i++) {
    out[i] = mods[terrain[i]] ?? 1.0;
  }
  return out;
}

function buildLandmassRegistry(
  terrain: Uint8Array,
  width: number,
  height: number
): { landmassIdGrid: Int32Array; landmasses: LandmassMeta[] } {
  const total = width * height;
  const landmassIdGrid = new Int32Array(total);
  landmassIdGrid.fill(-1);
  const queue = new Int32Array(total);
  const landmasses: LandmassMeta[] = [];
  const minSignificantPx = Math.max(220, Math.round(total * 0.00018));

  for (let i = 0; i < total; i++) {
    if (terrain[i] === 0 || landmassIdGrid[i] !== -1) continue;
    const lmId = landmasses.length;
    landmassIdGrid[i] = lmId;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;

    let sumX = 0;
    let sumY = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    const coastRaw: number[] = [];

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = (cur / width) | 0;
      sumX += cx;
      sumY += cy;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      let isCoast = cx === 0 || cy === 0 || cx === width - 1 || cy === height - 1;
      if (cx > 0) {
        const ni = cur - 1;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) {
          landmassIdGrid[ni] = lmId;
          queue[tail++] = ni;
        }
      }
      if (cx < width - 1) {
        const ni = cur + 1;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) {
          landmassIdGrid[ni] = lmId;
          queue[tail++] = ni;
        }
      }
      if (cy > 0) {
        const ni = cur - width;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) {
          landmassIdGrid[ni] = lmId;
          queue[tail++] = ni;
        }
      }
      if (cy < height - 1) {
        const ni = cur + width;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) {
          landmassIdGrid[ni] = lmId;
          queue[tail++] = ni;
        }
      }
      if (isCoast) {
        coastRaw.push(cur);
      }
    }

    const totalPixels = tail;
    const coastSamples: Array<[number, number]> = [];
    if (coastRaw.length > 0 && totalPixels >= minSignificantPx) {
      const take = Math.min(200, coastRaw.length);
      const stride = coastRaw.length / take;
      for (let s = 0; s < take; s++) {
        const cIdx = coastRaw[Math.floor(s * stride)];
        coastSamples.push([cIdx % width, (cIdx / width) | 0]);
      }
    }

    landmasses.push({
      id: lmId,
      totalPixels,
      cx: sumX / totalPixels,
      cy: sumY / totalPixels,
      radius: Math.max(16, Math.hypot(maxX - minX, maxY - minY) * 0.5),
      isSignificant: totalPixels >= minSignificantPx,
      coastSamples,
    });
  }

  return { landmassIdGrid, landmasses };
}

/**
 * Cellular automata smoothing pass to eliminate harsh stair-stepping on
 * coastlines and interior terrain biome edges while keeping real-world shapes intact.
 */
function smoothTerrainAndCoast(terrain: Uint8Array, width: number, height: number): number {
  const total = width * height;
  const scratch = new Uint8Array(total);
  const counts = new Uint8Array(7);

  // Pass 1: Gentle coastline cleanup (remove isolated 1-cell specks, fill tiny 1-cell pinholes)
  scratch.set(terrain);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const t = terrain[i];
      let landN = 0;
      if (terrain[i - 1] > 0) landN++;
      if (terrain[i + 1] > 0) landN++;
      if (terrain[i - width] > 0) landN++;
      if (terrain[i + width] > 0) landN++;
      if (terrain[i - width - 1] > 0) landN++;
      if (terrain[i - width + 1] > 0) landN++;
      if (terrain[i + width - 1] > 0) landN++;
      if (terrain[i + width + 1] > 0) landN++;

      if (t > 0 && landN <= 1) {
        scratch[i] = 0; // prune stray 1px speck
      } else if (t === 0 && landN >= 7) {
        // fill 1px inland pinhole with first valid land neighbor
        scratch[i] =
          terrain[i - 1] || terrain[i + 1] || terrain[i - width] || terrain[i + width] || 1;
      }
    }
  }
  terrain.set(scratch);

  // Pass 2: Majority-vote smoothing across land biomes (1..6) so desert/grass/hills flow smoothly
  let landCount = 0;
  for (let pass = 0; pass < 2; pass++) {
    scratch.set(terrain);
    landCount = 0;
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const i = row + x;
        const cur = terrain[i];
        if (cur === 0) continue;
        landCount++;
        counts[1] = 0;
        counts[2] = 0;
        counts[3] = 0;
        counts[4] = 0;
        counts[5] = 0;
        counts[6] = 0;
        // Cardinal neighbors weighted 2x, diagonals 1x, self 2x -> smooth organic curves
        counts[cur] += 2;
        const n0 = terrain[i - 1];
        const n1 = terrain[i + 1];
        const n2 = terrain[i - width];
        const n3 = terrain[i + width];
        const n4 = terrain[i - width - 1];
        const n5 = terrain[i - width + 1];
        const n6 = terrain[i + width - 1];
        const n7 = terrain[i + width + 1];
        if (n0 > 0) counts[n0] += 2;
        if (n1 > 0) counts[n1] += 2;
        if (n2 > 0) counts[n2] += 2;
        if (n3 > 0) counts[n3] += 2;
        if (n4 > 0) counts[n4] += 1;
        if (n5 > 0) counts[n5] += 1;
        if (n6 > 0) counts[n6] += 1;
        if (n7 > 0) counts[n7] += 1;

        let best = cur;
        let bestC = counts[cur];
        for (let b = 1; b <= 6; b++) {
          if (counts[b] > bestC) {
            bestC = counts[b];
            best = b;
          }
        }
        scratch[i] = best;
      }
    }
    terrain.set(scratch);
  }
  return landCount;
}

const EXCLUDED_ISOS = new Set(['010', '260']); // Exclude Antarctica

interface GeoFeature {
  type: 'Feature';
  id?: string | number;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export function lonLatToPixel(
  lon: number,
  lat: number,
  bounds: Bounds,
  width: number,
  height: number
): [number, number] {
  const x = ((lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * width;
  const y = ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * height;
  return [x, y];
}

export function pixelToLonLat(
  x: number,
  y: number,
  bounds: Bounds,
  width: number,
  height: number
): [number, number] {
  const lon = bounds.minLon + (x / width) * (bounds.maxLon - bounds.minLon);
  const lat = bounds.maxLat - (y / height) * (bounds.maxLat - bounds.minLat);
  return [lon, lat];
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  feat: GeoFeature,
  bounds: Bounds,
  width: number,
  height: number
): void {
  const polys =
    feat.geometry.type === 'Polygon'
      ? [feat.geometry.coordinates as number[][][]]
      : (feat.geometry.coordinates as number[][][][]);
  for (const poly of polys) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      let prevLon = ring[0][0];
      for (let i = 0; i < ring.length; i++) {
        const lon = ring[i][0];
        const lat = ring[i][1];
        const [x, y] = lonLatToPixel(lon, lat, bounds, width, height);
        if (i === 0 || Math.abs(lon - prevLon) > 180) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        prevLon = lon;
      }
      ctx.closePath();
    }
  }
}

export function generateBlitzMap(
  region: MapRegionId,
  size: WorldSizeId,
  seed: number
): BlitzMapData {
  const { width, height } = SIZE_DIMS[size];
  const bounds = REGION_BOUNDS[region];
  const terrain = new Uint8Array(width * height); // 0 = ocean
  let totalLandPixels = 0;

  if (region === 'procedural') {
    for (let y = 0; y < height; y++) {
      const ny = y / height;
      const ey = (ny - 0.5) * 2;
      for (let x = 0; x < width; x++) {
        const nx = x / width;
        const ex = (nx - 0.5) * 2;
        const edge = Math.max(Math.abs(ex), Math.abs(ey));
        const n =
          fbm2D(nx * 5.4, ny * 3.6, seed, 5) +
          Math.sin(nx * Math.PI * 2.4 + (seed % 5)) * 0.12 -
          Math.pow(edge, 3.1) * 0.45;
        if (n > 0.45 && x > 6 && x < width - 6 && y > 6 && y < height - 6) {
          const elev = fbm2D(nx * 14, ny * 9, seed + 51, 3);
          const moist = fbm2D(nx * 9 + 2, ny * 6 + 1, seed + 99, 3);
          const absLat = Math.abs((ny - 0.5) * 140);
          const idx = y * width + x;
          if (absLat > 58) terrain[idx] = 6;
          else if (elev > 0.72) terrain[idx] = 5;
          else if (elev > 0.6) terrain[idx] = 4;
          else if (moist < 0.42 && absLat < 38) terrain[idx] = 3;
          else if (moist > 0.54) terrain[idx] = 2;
          else terrain[idx] = 1;
          totalLandPixels++;
        }
      }
    }
    totalLandPixels = smoothTerrainAndCoast(terrain, width, height) || totalLandPixels;
    const coastDist = computeCoastDist(terrain, width, height);
    const defenseModifier = computeDefenseGrid(terrain);
    const { landmassIdGrid, landmasses } = buildLandmassRegistry(terrain, width, height);
    return {
      region,
      size,
      width,
      height,
      terrain,
      coastDist,
      defenseModifier,
      landmassIdGrid,
      landmasses,
      totalLandPixels: Math.max(1, totalLandPixels),
      seed,
      bounds,
    };
  }

  // Real-world Natural Earth landmass mask
  const topo = countries50m as unknown as Topology<{ countries: GeometryCollection }>;
  const collection = feature(topo, topo.objects.countries) as unknown as {
    features: GeoFeature[];
  };

  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();

  for (const feat of collection.features) {
    const iso = String(feat.id ?? '').padStart(3, '0');
    if (EXCLUDED_ISOS.has(iso)) continue;
    drawPolygonPath(ctx, feat, bounds, width, height);
  }
  ctx.fill('evenodd');

  const data = ctx.getImageData(0, 0, width, height).data;

  // Assign realistic pixel terrain (matching reference screenshots: sandy tan plains, lush green grass, brown hills, stone mountains!)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (data[idx * 4 + 3] < 120) continue;

      const [lon, lat] = pixelToLonLat(x, y, bounds, width, height);
      const absLat = Math.abs(lat);
      const elev = fbm2D(lon / 11, lat / 9.5, seed + 19, 4);
      const moist = fbm2D(lon / 14 + 3.1, lat / 12 + 1.7, seed + 73, 3);

      // Major real-world mountain zones
      const inHimalayas = lon > 70 && lon < 102 && lat > 27 && lat < 38;
      const inAlps = lon > 6 && lon < 16 && lat > 44 && lat < 48;
      const inAndes = lon > -77 && lon < -65 && lat > -48 && lat < 9;
      const inRockies = lon > -122 && lon < -104 && lat > 34 && lat < 58;
      // Major desert / tan outback zones
      const inSahara = lon > -16 && lon < 33 && lat > 15 && lat < 31;
      const inArabia = lon > 36 && lon < 59 && lat > 14 && lat < 30;
      const inOutback = lon > 116 && lon < 141 && lat > -30 && lat < -17;
      const inGobi = lon > 84 && lon < 114 && lat > 38 && lat < 47;

      let t = 2; // lush green default
      if (absLat > 63 || (lat > 60 && lon > -65 && lon < -15)) {
        t = 6; // tundra/snow
      } else if (inHimalayas || inAlps || (inAndes && elev > 0.45) || (inRockies && elev > 0.56) || elev > 0.75) {
        t = 5; // mountains
      } else if (elev > 0.61) {
        t = 4; // hills
      } else if (inSahara || inArabia || inOutback || inGobi || (absLat > 16 && absLat < 33 && moist < 0.48)) {
        t = 3; // sandy desert / plains
      } else if (moist > 0.5) {
        t = 2; // green grass/forest
      } else {
        t = 1; // warm tan plains
      }

      terrain[idx] = t;
      totalLandPixels++;
    }
  }

  totalLandPixels = smoothTerrainAndCoast(terrain, width, height) || totalLandPixels;
  const coastDist = computeCoastDist(terrain, width, height);
  const defenseModifier = computeDefenseGrid(terrain);
  const { landmassIdGrid, landmasses } = buildLandmassRegistry(terrain, width, height);
  return {
    region,
    size,
    width,
    height,
    terrain,
    coastDist,
    defenseModifier,
    landmassIdGrid,
    landmasses,
    totalLandPixels: Math.max(1, totalLandPixels),
    seed,
    bounds,
  };
}
