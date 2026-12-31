/**
 * Fantasy Map Loader & Builder.
 * Loads the real extracted terrain PNG masks (preserving natural aspect ratios!)
 * and produces a standard BlitzMapData augmented with:
 *  - Swamp/Neck (terrain=7) defensive modifiers
 *  - Mountain ridge barrier defense multipliers
 *  - Carved passable corridors along strategic passes (Moat Cailin, Twins,
 *    Bloody Gate, Golden Tooth, Boneway, Prince's Pass, Wall Gates,
 *    Steel/Sand/Stone/Demon Roads)
 */

import { FANTASY_MAPS, FANTASY_TERRAIN_COLORS } from '../../data/fantasy/maps';
import { FANTASY_PASSES } from '../../data/fantasy/passes';
import type { BlitzMapData, LandmassMeta, MapRegionId, WorldSizeId } from '../../types/blitz';
import type { FantasyMapId } from '../../types/fantasy';

const TERRAIN_PALETTE_LIST: Array<{ id: number; rgb: [number, number, number] }> =
  Object.entries(FANTASY_TERRAIN_COLORS).map(([k, rgb]) => ({ id: Number(k), rgb }));

// Defense multipliers indexed by terrain id (0..7)
export const FANTASY_TERRAIN_DEFENSE: Record<number, number> = {
  0: 0,     // Ocean
  1: 1.0,   // Plains / Farmland
  2: 1.24,  // Dense / Ancient Forest
  3: 1.32,  // Desert / Red Waste (heat & supply attrition)
  4: 1.48,  // Rocky Highlands / Hills
  5: 2.85,  // Mountains (impassable-grade ridge resistance unless at a pass!)
  6: 1.35,  // Snow / Tundra / Always Winter
  7: 1.95,  // Swamp / Marshes / The Neck
};

function nearestTerrainId(r: number, g: number, b: number): number {
  let bestId = 0;
  let bestD = Infinity;
  for (let i = 0; i < TERRAIN_PALETTE_LIST.length; i++) {
    const p = TERRAIN_PALETTE_LIST[i];
    const dr = r - p.rgb[0];
    const dg = g - p.rgb[1];
    const db = b - p.rgb[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < bestD) {
      bestD = d;
      bestId = p.id;
    }
  }
  return bestId;
}

function computeCoastDist(terrain: Uint8Array, width: number, height: number): Uint8Array {
  const total = width * height;
  const dist = new Uint8Array(total);
  const INF = 7;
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

function buildLandmasses(terrain: Uint8Array, width: number, height: number): {
  landmassIdGrid: Int32Array;
  landmasses: LandmassMeta[];
} {
  const total = width * height;
  const landmassIdGrid = new Int32Array(total);
  landmassIdGrid.fill(-1);
  const queue = new Int32Array(total);
  const landmasses: LandmassMeta[] = [];
  const minSignificantPx = Math.max(180, Math.round(total * 0.0002));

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
        else if (landmassIdGrid[ni] === -1) { landmassIdGrid[ni] = lmId; queue[tail++] = ni; }
      }
      if (cx < width - 1) {
        const ni = cur + 1;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) { landmassIdGrid[ni] = lmId; queue[tail++] = ni; }
      }
      if (cy > 0) {
        const ni = cur - width;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) { landmassIdGrid[ni] = lmId; queue[tail++] = ni; }
      }
      if (cy < height - 1) {
        const ni = cur + width;
        if (terrain[ni] === 0) isCoast = true;
        else if (landmassIdGrid[ni] === -1) { landmassIdGrid[ni] = lmId; queue[tail++] = ni; }
      }
      if (isCoast) coastRaw.push(cur);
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
 * Core terrain builder accepting sampled RGBA pixel data of target (width x height).
 * Works identically in both browser and Node headless tests!
 */
export function buildFantasyMapFromRgba(
  mapId: FantasyMapId,
  size: WorldSizeId,
  seed: number,
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): BlitzMapData {
  const total = width * height;
  const terrain = new Uint8Array(total);
  const defenseModifier = new Float32Array(total);
  let totalLandPixels = 0;

  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const t = nearestTerrainId(rgba[o], rgba[o + 1], rgba[o + 2]);
    terrain[i] = t;
    defenseModifier[i] = FANTASY_TERRAIN_DEFENSE[t] ?? 1.0;
    if (t > 0) totalLandPixels++;
  }

  // Stamp deep impassable-grade resistance on true mountain ridges & open traversable
  // strategic passes with their authored defensive multipliers!
  const mapPasses = FANTASY_PASSES.filter((p) => p.maps.includes(mapId));
  for (const pass of mapPasses) {
    const normPos = mapId === 'westeros' ? pass.westerosPos : pass.knownWorldPos;
    if (!normPos) continue;
    const px = normPos[0] * width;
    const py = normPos[1] * height;
    const r = Math.max(4, Math.round(pass.widthRadiusNorm * Math.min(width, height)));
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(px - r));
    const y0 = Math.max(0, Math.floor(py - r));
    const x1 = Math.min(width - 1, Math.ceil(px + r));
    const y1 = Math.min(height - 1, Math.ceil(py + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - px;
        const dy = y - py;
        if (dx * dx + dy * dy > r2) continue;
        const idx = y * width + x;
        if (terrain[idx] === 0) continue;
        // Pass corridor becomes traversable high-defense chokepoint (never an impenetrable wall!)
        defenseModifier[idx] = Math.min(pass.defenseBonus, Math.max(1.15, pass.movementCostMult * 1.15));
      }
    }
  }

  const coastDist = computeCoastDist(terrain, width, height);
  const { landmassIdGrid, landmasses } = buildLandmasses(terrain, width, height);

  return {
    region: 'world' as MapRegionId,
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
    bounds: { minLon: 0, maxLon: 1, minLat: 0, maxLat: 1 },
  };
}

// In-memory decoded terrain image cache so switching scenarios or restarting is instantaneous
const imageCache = new Map<FantasyMapId, HTMLImageElement>();

function loadBrowserImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

/**
 * Browser loader: fetches the extracted reference terrain PNG and samples it at
 * exact natural aspect ratio for the chosen world size.
 */
export async function loadFantasyMapData(
  mapId: FantasyMapId,
  size: WorldSizeId,
  seed: number
): Promise<BlitzMapData> {
  const meta = FANTASY_MAPS[mapId];
  const dims = meta.dimsBySize[size];
  let img = imageCache.get(mapId);
  if (!img) {
    img = await loadBrowserImage(meta.terrainAssetUrl);
    imageCache.set(mapId, img);
  }
  const off = document.createElement('canvas');
  off.width = dims.width;
  off.height = dims.height;
  const ctx = off.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, dims.width, dims.height);
  const data = ctx.getImageData(0, 0, dims.width, dims.height).data;
  return buildFantasyMapFromRgba(mapId, size, seed, data, dims.width, dims.height);
}
