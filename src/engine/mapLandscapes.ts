/**
 * Living Illustrated Cartographic Landscape System
 *
 * Architecture:
 * 1. Pre-baked Base Natural Terrain Canvas (`buildNaturalTerrainCanvas`):
 *    - Half-res derived continuous elevation & forest canopy fields (fast box-blurs + fBM value noise)
 *    - Unified NW directional sunlight (-0.72, -0.68) across every ridge, forest bed, dune, and coast
 *    - Smooth multi-band ocean bathymetry & natural turquoise coastal shallows (zero checkerboard!)
 * 2. Connected Geographical Landscape Layer (`buildLandscapeLayer`):
 *    - Spatial-bucketed (CHUNK_SIZE = 256) static world features computed ONCE per map load
 *    - Mountains: continuous range spines oriented along real heightfield ridge tangents + close-zoom crags
 *    - Forests: layered organic canopy regions (LOD 1) resolving into species-accurate individual trees (LOD 2-3)
 *    - Biomes: flowing desert dunes, rounded organic hill ridges, glacial snow ridges, marsh pools, meadow tufts
 *    - Living water: subtle curved ocean swells, rare sunlit glints, breathing coastal surf foam, compass rose
 * 3. Pre-rendered High-Craft Painterly Stamp Bank (`createLandscapeStampBank`):
 *    - 2x oversampled Canvas2D vector artwork compiled ONCE into offscreen canvases (zero DOM SVGs!)
 *    - Zero cartoonish outlines, zero isolated triangle stickers, zero lollipop trees
 * 4. Political-Map-First Rendering Order (enforced in BlitzCanvas.tsx):
 *    - Natural terrain & landscapes render BELOW the dynamic semi-transparent political fill
 *      and 100%-opaque 1px borders — impossible for any mountain or tree to obscure a border!
 */

import type { BlitzMapData } from '../types/blitz';

export type LandscapeStampId =
  // Connected mountain ridges (LOD 1) — alpine slate/snow & dry arid terracotta/ochre
  | 'ridge_alpine_a'
  | 'ridge_alpine_b'
  | 'ridge_alpine_c'
  | 'ridge_dry_a'
  | 'ridge_dry_b'
  // Detailed individual rocky peaks & crags (LOD 2-3)
  | 'peak_alpine_a'
  | 'peak_alpine_b'
  | 'peak_jagged'
  | 'peak_snow'
  | 'peak_dry_a'
  | 'peak_dry_b'
  // Continuous forest canopy clusters (LOD 1) — overhead multi-toned emerald/moss masses
  | 'canopy_temperate_a'
  | 'canopy_temperate_b'
  | 'canopy_conifer'
  | 'canopy_tropical'
  | 'canopy_boreal'
  // Individual species-accurate trees (LOD 2-3)
  | 'tree_oak_a'
  | 'tree_oak_b'
  | 'tree_olive'
  | 'tree_pine_a'
  | 'tree_pine_b'
  | 'tree_boreal_frost'
  | 'tree_tropical'
  | 'tree_palm'
  // Organic landform accents
  | 'hill_ridge_a'
  | 'hill_ridge_b'
  | 'dune_crest_a'
  | 'dune_crest_b'
  | 'glacier_ridge_a'
  | 'glacier_ridge_b'
  | 'marsh_pool_a'
  | 'marsh_pool_b'
  | 'grass_tuft_a'
  | 'grass_tuft_b'
  // Atmosphere & ocean cartography
  | 'cloud_wisp'
  | 'compass_rose';

export interface SpatialProp {
  stamp: LandscapeStampId;
  x: number;
  y: number;
  scale: number;
  /** Subtle clamped rotation (radians) so mountain ridges align to range spine while keeping NW sun */
  rot: number;
  flip: boolean;
  /** Anchor y-fraction: 0.5 for overhead canopy masses / dunes / pools, 0.78-0.86 for peaks & trees */
  anchorY: number;
  alpha: number;
}

export interface OceanWaveAnchor {
  x: number;
  y: number;
  phase: number;
  scale: number;
  speed: number;
  isGlint: boolean;
}

export interface ShoreFoamAnchor {
  x: number;
  y: number;
  nx: number;
  ny: number;
  phase: number;
  span: number;
}

export interface CloudWispAnchor {
  baseX: number;
  baseY: number;
  scale: number;
  speedX: number;
  speedY: number;
  phase: number;
  alpha: number;
}

export interface SpatialBuckets<T> {
  chunkSize: number;
  cols: number;
  rows: number;
  cells: Array<T[] | null>;
}

export interface LandscapeLayer {
  mapRef: BlitzMapData;
  width: number;
  height: number;
  /** Broad connected mountain range ridges (LOD 1) */
  mountainRidges: SpatialBuckets<SpatialProp>;
  /** Detailed close-zoom rock peaks, buttresses & snow crags (LOD 2-3) */
  mountainCrags: SpatialBuckets<SpatialProp>;
  /** Continuous multi-toned forest canopy clusters (LOD 1, fades softly beneath LOD 2-3 trees) */
  forestClusters: SpatialBuckets<SpatialProp>;
  /** Species-accurate individual trees clustered inside canopy regions (LOD 2-3) */
  trees: SpatialBuckets<SpatialProp>;
  /** Rolling hill contours, glacial ridges, dunes & marsh pools (LOD 1-2) */
  landforms: SpatialBuckets<SpatialProp>;
  /** Whisper-subtle sunlit meadow tufts (LOD 3 only) */
  meadowTufts: SpatialBuckets<SpatialProp>;
  /** Open-ocean calm wave crests & rare sunlit glints */
  waves: SpatialBuckets<OceanWaveAnchor>;
  /** Delicate breathing coastal surf ripples */
  foams: SpatialBuckets<ShoreFoamAnchor>;
  clouds: CloudWispAnchor[];
  compass: { x: number; y: number; size: number } | null;
}

export type LandscapeStampBank = Record<LandscapeStampId, HTMLCanvasElement>;

const CHUNK_SIZE = 256;

// ---------------------------------------------------------------------------
// Fast deterministic hashing & smooth value noise (zero allocations!)
// ---------------------------------------------------------------------------

function hash2(x: number, y: number, salt: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, salt: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, salt);
  const b = hash2(xi + 1, yi, salt);
  const c = hash2(xi, yi + 1, salt);
  const d = hash2(xi + 1, yi + 1, salt);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, salt: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, salt + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function createBuckets<T>(width: number, height: number, chunkSize = CHUNK_SIZE): SpatialBuckets<T> {
  const cols = Math.max(1, Math.ceil(width / chunkSize));
  const rows = Math.max(1, Math.ceil(height / chunkSize));
  return {
    chunkSize,
    cols,
    rows,
    cells: new Array(cols * rows).fill(null),
  };
}

function insertBucket<T>(buckets: SpatialBuckets<T>, x: number, y: number, item: T): void {
  const bx = Math.max(0, Math.min(buckets.cols - 1, Math.floor(x / buckets.chunkSize)));
  const by = Math.max(0, Math.min(buckets.rows - 1, Math.floor(y / buckets.chunkSize)));
  const idx = by * buckets.cols + bx;
  let list = buckets.cells[idx];
  if (!list) {
    list = [];
    buckets.cells[idx] = list;
  }
  list.push(item);
}

function sortBucketsByY(buckets: SpatialBuckets<SpatialProp>): void {
  for (let i = 0; i < buckets.cells.length; i++) {
    const list = buckets.cells[i];
    if (list && list.length > 1) {
      list.sort((a, b) => a.y - b.y);
    }
  }
}

// ---------------------------------------------------------------------------
// Fast separable box blur for continuous geographical height & canopy fields
// ---------------------------------------------------------------------------

function boxBlurField(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const inv = 1 / (radius * 2 + 1);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (radius + 1);
    for (let k = 1; k <= radius; k++) sum += src[row + Math.min(w - 1, k)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const removeIdx = Math.max(0, x - radius);
      const addIdx = Math.min(w - 1, x + radius + 1);
      sum += src[row + addIdx] - src[row + removeIdx];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * (radius + 1);
    for (let k = 1; k <= radius; k++) sum += tmp[Math.min(h - 1, k) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const removeY = Math.max(0, y - radius);
      const addY = Math.min(h - 1, y + radius + 1);
      sum += tmp[addY * w + x] - tmp[removeY * w + x];
    }
  }
  return dst;
}

function sampleBilinear(field: Float32Array, fw: number, fh: number, fx: number, fy: number): number {
  const cx = Math.max(0, Math.min(fw - 1.001, fx));
  const cy = Math.max(0, Math.min(fh - 1.001, fy));
  const x0 = cx | 0;
  const y0 = cy | 0;
  const tx = cx - x0;
  const ty = cy - y0;
  const r0 = y0 * fw;
  const r1 = (y0 + 1) * fw;
  const v00 = field[r0 + x0];
  const v10 = field[r0 + x0 + 1];
  const v01 = field[r1 + x0];
  const v11 = field[r1 + x0 + 1];
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * ty;
}

/**
 * Derive compact half-resolution continuous geographical fields from terrain codes.
 * Shared once between terrain baking and connected landscape ridge extraction!
 */
export interface DerivedGeoFields {
  fw: number;
  fh: number;
  scale: number;
  elevation: Float32Array;
  forestDensity: Float32Array;
  desertDensity: Float32Array;
  snowDensity: Float32Array;
  swampDensity: Float32Array;
}

export function buildDerivedGeoFields(map: BlitzMapData): DerivedGeoFields {
  const { width, height, terrain, seed } = map;
  const scale = width >= 1600 ? 4 : 2;
  const fw = Math.max(8, Math.ceil(width / scale));
  const fh = Math.max(8, Math.ceil(height / scale));
  const count = fw * fh;

  const rawElev = new Float32Array(count);
  const rawForest = new Float32Array(count);
  const rawDesert = new Float32Array(count);
  const rawSnow = new Float32Array(count);
  const rawSwamp = new Float32Array(count);

  const invScale2 = 1 / (scale * scale);

  for (let fy = 0; fy < fh; fy++) {
    const sy0 = fy * scale;
    const sy1 = Math.min(height, sy0 + scale);
    for (let fx = 0; fx < fw; fx++) {
      const sx0 = fx * scale;
      const sx1 = Math.min(width, sx0 + scale);
      let eSum = 0;
      let fSum = 0;
      let dSum = 0;
      let sSum = 0;
      let wSum = 0;
      let nPix = 0;

      for (let sy = sy0; sy < sy1; sy++) {
        const row = sy * width;
        for (let sx = sx0; sx < sx1; sx++) {
          const t = terrain[row + sx];
          nPix++;
          if (t === 5) eSum += 1.0;
          else if (t === 4) eSum += 0.46;
          else if (t === 6) {
            eSum += 0.24;
            sSum += 1.0;
          } else if (t === 2) {
            eSum += 0.14;
            fSum += 1.0;
          } else if (t === 3) {
            eSum += 0.11;
            dSum += 1.0;
          } else if (t === 1) {
            eSum += 0.08;
          } else if (t === 7) {
            eSum += 0.02;
            wSum += 1.0;
          }
        }
      }

      const norm = nPix > 0 ? 1 / nPix : invScale2;
      const idx = fy * fw + fx;
      rawElev[idx] = eSum * norm;
      rawForest[idx] = fSum * norm;
      rawDesert[idx] = dSum * norm;
      rawSnow[idx] = sSum * norm;
      rawSwamp[idx] = wSum * norm;
    }
  }

  // Multi-pass box blur creates true smooth Gaussian-like massifs, foothills & organic biome edges
  const elevR = scale >= 4 ? 3 : 4;
  let elevation = boxBlurField(rawElev, fw, fh, elevR);
  elevation = boxBlurField(elevation, fw, fh, Math.max(2, elevR - 1));

  // Add subtle natural ridged fBM relief so even uniform mountain regions sculpt into spines & valleys!
  const salt = (seed | 0) * 13 + 701;
  for (let fy = 0; fy < fh; fy++) {
    for (let fx = 0; fx < fw; fx++) {
      const idx = fy * fw + fx;
      const baseE = elevation[idx];
      if (baseE > 0.18) {
        const nx = (fx * scale) / 96;
        const ny = (fy * scale) / 96;
        const n1 = fbm2D(nx, ny, salt, 3);
        const ridge = 1 - Math.abs(n1 * 2 - 1); // crisp ridged multifractal feel!
        const detail = valueNoise2D((fx * scale) / 34, (fy * scale) / 34, salt + 31);
        elevation[idx] = baseE + (ridge * 0.28 + detail * 0.10 - 0.14) * Math.min(1, baseE * 1.45);
      }
    }
  }

  const bioR = scale >= 4 ? 2 : 3;
  const forestDensity = boxBlurField(rawForest, fw, fh, bioR);
  const desertDensity = boxBlurField(rawDesert, fw, fh, bioR);
  const snowDensity = boxBlurField(rawSnow, fw, fh, bioR);
  const swampDensity = boxBlurField(rawSwamp, fw, fh, Math.max(2, bioR - 1));

  return { fw, fh, scale, elevation, forestDensity, desertDensity, snowDensity, swampDensity };
}

// ---------------------------------------------------------------------------
// 1. Pre-Baked Hand-Painted Base Natural Terrain Canvas
// ---------------------------------------------------------------------------

/**
 * Generates a rich, painterly, hillshaded natural atlas canvas ONCE per map load.
 * Contains:
 * - Multi-band oceanic bathymetry with turquoise shallows wrapping coastlines smoothly
 * - Continuous hillshaded mountain ranges (warm NW sunlit crests vs cool blue-grey SE slopes)
 * - Overhead lush forest canopy textures (matching deep emerald/moss/olive/yellow-green palettes)
 * - Flowing wind-swept sandy dunes, soft rolling hills, glacial snow shadows & dark marsh pools
 */
export function buildNaturalTerrainCanvas(map: BlitzMapData, sharedGeo?: DerivedGeoFields): HTMLCanvasElement {
  const { width, height, terrain, coastDist, seed } = map;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;

  const geo = sharedGeo ?? buildDerivedGeoFields(map);
  const { fw, fh, scale, elevation, forestDensity, desertDensity, snowDensity, swampDensity } = geo;
  const invScale = 1 / scale;
  const salt = (seed | 0) * 17 + 239;

  // Global NW sunlight vector normalized
  const lx = -0.72;
  const ly = -0.68;

  // Precompute a compact 256×256 tileable noise table for ultra-fast rich micro-texture (zero per-pixel fBM cost!)
  const NT = 256;
  const nMask = NT - 1;
  const microNoise = new Float32Array(NT * NT);
  const canopyNoise = new Float32Array(NT * NT);
  const duneNoise = new Float32Array(NT * NT);
  for (let y = 0; y < NT; y++) {
    for (let x = 0; x < NT; x++) {
      // Seamless periodic noise via sine/hash blending
      const u = x / NT;
      const v = y / NT;
      const w1 = Math.sin(u * Math.PI * 2 * 3 + Math.cos(v * Math.PI * 2 * 2) * 1.1);
      const w2 = Math.cos(v * Math.PI * 2 * 4 - Math.sin(u * Math.PI * 2 * 3) * 0.9);
      microNoise[y * NT + x] = (w1 * 0.5 + w2 * 0.5) * 0.5 + 0.5;

      // Multi-lobe overhead forest canopy crown pattern (bright crowns, dark shadow pockets!)
      const cA = Math.sin(u * Math.PI * 2 * 9 + w1 * 0.85) * Math.cos(v * Math.PI * 2 * 9 + w2 * 0.85);
      const cB = Math.sin((u + v) * Math.PI * 2 * 13 + w2 * 0.6) * Math.sin((u - v) * Math.PI * 2 * 11 - w1 * 0.6);
      const cC = (hash2(x, y, salt + 99) - 0.5) * 0.25;
      canopyNoise[y * NT + x] = Math.max(0, Math.min(1, 0.5 + cA * 0.30 + cB * 0.24 + cC));

      // Flowing longitudinal wind-swept sand dune waves
      const dPhase = (u * 5 + v * 2.2) * Math.PI * 2 + Math.sin(v * Math.PI * 2 * 2 + u * Math.PI * 2) * 1.5;
      const dWave = Math.sin(dPhase) + 0.34 * Math.sin(dPhase * 2 - 0.65); // asymmetric sunlit/leeward dune slope
      duneNoise[y * NT + x] = dWave * 0.5 + 0.5;
    }
  }

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    const fy = y * invScale;
    const ny = (y & nMask) * NT;
    const nyCan = ((y + (y >> 4)) & nMask) * NT;
    const latFrac = Math.abs(y / Math.max(1, height) - 0.5) * 2; // 0 = equator, 1 = poles

    // Row-level slow value-noise gradient for organic continental color drift
    const gRow = Math.min(fh - 1, Math.max(0, fy | 0)) * fw;
    const gRowN = Math.max(0, (fy | 0) - 1) * fw;
    const gRowS = Math.min(fh - 1, (fy | 0) + 1) * fw;

    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const o = idx * 4;
      const t = terrain[idx];

      // ------------------------------------------------------------------
      // OCEAN & COASTAL BATHYMETRY
      // ------------------------------------------------------------------
      if (t === 0) {
        const d = coastDist[idx];
        const mN = microNoise[ny + (x & nMask)];
        const depthVar = (mN - 0.5) * 0.65;
        let r: number;
        let g: number;
        let b: number;

        if (d <= 1) {
          // Luminous turquoise shallow water kissing the coastline
          r = 76 + depthVar * 14;
          g = 152 + depthVar * 16;
          b = 172 + depthVar * 14;
        } else if (d === 2) {
          r = 49 + depthVar * 11;
          g = 118 + depthVar * 14;
          b = 148 + depthVar * 12;
        } else if (d === 3) {
          r = 34 + depthVar * 8;
          g = 86 + depthVar * 11;
          b = 123 + depthVar * 10;
        } else if (d === 4) {
          r = 25 + depthVar * 7;
          g = 67 + depthVar * 9;
          b = 104 + depthVar * 8;
        } else {
          // Deep calm cartographic ocean with subtle abyssal current modulation
          const deepWave = Math.sin(x * 0.009 + y * 0.005 + mN * 1.6) * 0.5 + 0.5;
          r = 16 + deepWave * 8 + depthVar * 5;
          g = 41 + deepWave * 15 + depthVar * 7;
          b = 76 + deepWave * 19 + depthVar * 8;
        }

        // Delicate coastal shadow just next to high landmasses (NW sun casts water sheen)
        if (d === 1 && y > 0 && x > 0) {
          if (terrain[idx - width] > 0 || terrain[idx - 1] > 0) {
            r -= 7;
            g -= 8;
            b -= 6;
          }
        }

        data[o] = clampByte(r);
        data[o + 1] = clampByte(g);
        data[o + 2] = clampByte(b);
        data[o + 3] = 255;
        continue;
      }

      // ------------------------------------------------------------------
      // LAND: Unified Continuous Hillshade + Organic Biome Blending
      // ------------------------------------------------------------------
      const fx = x * invScale;
      const gx = Math.min(fw - 1, Math.max(0, fx | 0));
      const gxW = Math.max(0, gx - 1);
      const gxE = Math.min(fw - 1, gx + 1);

      const e = sampleBilinear(elevation, fw, fh, fx, fy);
      const fD = sampleBilinear(forestDensity, fw, fh, fx, fy);
      const dD = sampleBilinear(desertDensity, fw, fh, fx, fy);
      const sD = sampleBilinear(snowDensity, fw, fh, fx, fy);
      const wD = sampleBilinear(swampDensity, fw, fh, fx, fy);

      // Finite-difference slope normal from smooth massif heightfield
      const dzdx = (elevation[gRow + gxE] - elevation[gRow + gxW]) * 4.2;
      const dzdy = (elevation[gRowS + gx] - elevation[gRowN + gx]) * 4.2;
      const shadeDot = dzdx * lx + dzdy * ly; // >0 = facing NW sun, <0 = facing SE shadow
      const slopeMag = Math.min(1, Math.hypot(dzdx, dzdy));

      const mN = microNoise[ny + (x & nMask)];
      const cN = canopyNoise[nyCan + (((x * 3) >> 1) & nMask)];
      const duneN = duneNoise[(((y >> 1) + (x >> 3)) & nMask) * NT + ((x >> 1) & nMask)];
      const grain = (hash2(x, y, salt) - 0.5) * 6;

      // Base warm meadow plains color (soft organic sage/meadow/golden grass variation)
      const goldenBias = (1 - latFrac) * 0.55 + (mN - 0.5) * 0.35;
      let r = 158 + goldenBias * 28 + (mN - 0.5) * 14;
      let g = 169 + goldenBias * 8 + (mN - 0.5) * 16;
      let b = 104 - goldenBias * 6 + (mN - 0.5) * 10;

      // Soft organic Forest canopy blend (deep emerald, rich moss, sunlit yellow-green crowns!)
      const forestMix = smoothstep(0.08, 0.72, fD * 0.78 + (t === 2 ? 0.32 : 0));
      if (forestMix > 0.01) {
        const boreal = smoothstep(0.56, 0.85, latFrac);
        const trop = smoothstep(0.32, 0.08, latFrac);
        // Canopy highlight & shadow pockets directly inspired by overhead forest photo
        const canopyLit = smoothstep(0.18, 0.86, cN);
        let fr = 40 + canopyLit * 56 + trop * -6 + boreal * 6;
        let fg = 74 + canopyLit * 68 + trop * 8 + boreal * -12;
        let fb = 39 + canopyLit * 22 + trop * -4 + boreal * 10;
        // Soft recessed shadow crevices inside deep woods
        const deepShade = Math.max(0, 0.42 - cN) * 1.1;
        fr -= deepShade * 28;
        fg -= deepShade * 34;
        fb -= deepShade * 22;

        r = r * (1 - forestMix) + fr * forestMix;
        g = g * (1 - forestMix) + fg * forestMix;
        b = b * (1 - forestMix) + fb * forestMix;
      }

      // Soft Desert blend with wind-swept dune shading
      const desertMix = smoothstep(0.10, 0.72, dD * 0.76 + (t === 3 ? 0.30 : 0));
      if (desertMix > 0.01) {
        const dShade = (duneN - 0.5) * 26;
        const dr = 212 + dShade + (mN - 0.5) * 12;
        const dg = 181 + dShade * 0.86 + (mN - 0.5) * 10;
        const db = 128 + dShade * 0.62 + (mN - 0.5) * 8;
        r = r * (1 - desertMix) + dr * desertMix;
        g = g * (1 - desertMix) + dg * desertMix;
        b = b * (1 - desertMix) + db * desertMix;
      }

      // Soft Swamp / Wetland blend (mossy greens + occasional dark marsh sheen)
      const swampMix = smoothstep(0.08, 0.68, wD * 0.80 + (t === 7 ? 0.34 : 0));
      if (swampMix > 0.01) {
        const puddle = smoothstep(0.62, 0.84, cN * 0.6 + mN * 0.4);
        const sr = (72 + (mN - 0.5) * 14) * (1 - puddle) + 42 * puddle;
        const sg = (98 + (mN - 0.5) * 14) * (1 - puddle) + 68 * puddle;
        const sb = (69 + (mN - 0.5) * 10) * (1 - puddle) + 66 * puddle;
        r = r * (1 - swampMix) + sr * swampMix;
        g = g * (1 - swampMix) + sg * swampMix;
        b = b * (1 - swampMix) + sb * swampMix;
      }

      // Rolling Hills elevation tint (warm sage-earth uplands)
      const hillMix = smoothstep(0.24, 0.56, e) * (1 - smoothstep(0.55, 0.85, e));
      if (hillMix > 0.01) {
        const isDry = desertMix > 0.45;
        const hr = isDry ? 176 : 122;
        const hg = isDry ? 146 : 129;
        const hb = isDry ? 102 : 89;
        const hm = hillMix * 0.48;
        r = r * (1 - hm) + hr * hm;
        g = g * (1 - hm) + hg * hm;
        b = b * (1 - hm) + hb * hm;
      }

      // Connected Mountain Massif Stone & Snow Coloring
      const mtnMix = smoothstep(0.46, 0.84, e * 0.85 + (t === 5 ? 0.24 : 0));
      if (mtnMix > 0.01) {
        const dryRock = desertMix > 0.42 && latFrac < 0.42;
        const rockBaseR = dryRock ? 156 : 128;
        const rockBaseG = dryRock ? 126 : 128;
        const rockBaseB = dryRock ? 98 : 132;
        // Alpine snow line depends on both height & latitude
        const snowLine = Math.max(0.48, 0.88 - latFrac * 0.36);
        const snowAmt = smoothstep(snowLine, snowLine + 0.22, e + (shadeDot > 0 ? 0.07 : -0.05) + (mN - 0.5) * 0.08);

        const mr = rockBaseR * (1 - snowAmt) + 228 * snowAmt;
        const mg = rockBaseG * (1 - snowAmt) + 234 * snowAmt;
        const mb = rockBaseB * (1 - snowAmt) + 240 * snowAmt;

        r = r * (1 - mtnMix) + mr * mtnMix;
        g = g * (1 - mtnMix) + mg * mtnMix;
        b = b * (1 - mtnMix) + mb * mtnMix;
      }

      // Snow & Tundra blend (soft icy-blue shadows + creamy overcast snow)
      const snowMix = smoothstep(0.08, 0.72, sD * 0.78 + (t === 6 ? 0.30 : 0));
      if (snowMix > 0.01) {
        const icyShadow = smoothstep(0.32, 0.75, 1 - mN) * 0.35;
        const tr = 224 - icyShadow * 46;
        const tg = 232 - icyShadow * 30;
        const tb = 238 - icyShadow * 12;
        r = r * (1 - snowMix) + tr * snowMix;
        g = g * (1 - snowMix) + tg * snowMix;
        b = b * (1 - snowMix) + tb * snowMix;
      }

      // Apply unified NW→SE directional hillshade!
      // Warm sunlit cream-gold highlights on NW crests; cool blue-slate shadows on SE slopes
      const lit = Math.max(-1, Math.min(1, shadeDot * 1.65));
      if (lit >= 0) {
        const s = lit * (0.24 + slopeMag * 0.20);
        r += s * 78;
        g += s * 72;
        b += s * 54;
      } else {
        const s = -lit * (0.26 + slopeMag * 0.22);
        r -= s * 76;
        g -= s * 66;
        b -= s * 44; // Cool blue-slate shadow retention!
      }

      // Subtle hand-illustrated shoreline sandbar / bank shading directly touching water
      const touchesWater =
        (x > 0 && terrain[idx - 1] === 0) ||
        (x < width - 1 && terrain[idx + 1] === 0) ||
        (y > 0 && terrain[idx - width] === 0) ||
        (y < height - 1 && terrain[idx + width] === 0);
      if (touchesWater) {
        if (t === 6) {
          r = r * 0.85 + 22;
          g = g * 0.88 + 26;
          b = b * 0.90 + 30;
        } else {
          // Subtle warm coastal shore ink/bank shading
          r = r * 0.78 + 28;
          g = g * 0.76 + 24;
          b = b * 0.72 + 16;
        }
      } else if (
        (x > 1 && terrain[idx - 2] === 0) ||
        (x < width - 2 && terrain[idx + 2] === 0) ||
        (y > 1 && terrain[idx - width * 2] === 0) ||
        (y < height - 2 && terrain[idx + width * 2] === 0)
      ) {
        // Soft pale warm coastal bevel inside 2px from shore
        r += 7;
        g += 5;
        b += 1;
      }

      data[o] = clampByte(r + grain * 0.65);
      data[o + 1] = clampByte(g + grain * 0.65);
      data[o + 2] = clampByte(b + grain * 0.60);
      data[o + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// 2. High-Craft Painterly Offscreen Stamp Bank (compiled ONCE, 2x oversampled)
// ---------------------------------------------------------------------------

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return [c, ctx];
}

function drawRadialBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colorInner: string,
  colorOuter: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(-rx * 0.24, -rx * 0.26, rx * 0.08, 0, 0, rx);
  g.addColorStop(0, colorInner);
  g.addColorStop(1, colorOuter);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a sculpted, asymmetric, multi-faceted mountain ridge massif with NW sunlit face,
 * cool slate-blue SE shadow face, delicate rock striations, snow crest, and soft foothills.
 * Zero black triangle outlines!
 */
function paintMountainRidge(
  w: number,
  h: number,
  peaks: Array<{ x: number; y: number; leftW: number; rightW: number; snow: number }>,
  palette: {
    litTop: string;
    litBase: string;
    shadeTop: string;
    shadeBase: string;
    snowLit: string;
    snowShade: string;
    ridgeInk: string;
    foothill: string;
  },
  seed: number
): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const baseY = h * 0.78;

  // Soft cast shadow falling SE underneath the massif
  ctx.save();
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    const grad = ctx.createRadialGradient(
      p.x + p.rightW * 0.30,
      baseY + h * 0.02,
      4,
      p.x + p.rightW * 0.26,
      baseY + h * 0.03,
      p.rightW * 1.12
    );
    grad.addColorStop(0, 'rgba(26, 36, 48, 0.28)');
    grad.addColorStop(1, 'rgba(26, 36, 48, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(p.x + p.rightW * 0.22, baseY + h * 0.03, p.rightW * 1.05, h * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Draw peaks back-to-front by Y so shorter foothills naturally sit in front of tall main peaks
  const ordered = [...peaks].sort((a, b) => a.y - b.y);
  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    const r0 = hash2(i, seed, 11);
    const r1 = hash2(i, seed, 29);
    const spineMidX = p.x + (r0 - 0.52) * (p.leftW + p.rightW) * 0.14;
    const spineFootX = p.x + (r1 - 0.46) * (p.leftW + p.rightW) * 0.20;
    const shoulderLX = p.x - p.leftW * (0.58 + r0 * 0.16);
    const shoulderLY = p.y + (baseY - p.y) * (0.48 + r1 * 0.10);
    const shoulderRX = p.x + p.rightW * (0.54 + r1 * 0.18);
    const shoulderRY = p.y + (baseY - p.y) * (0.50 + r0 * 0.12);
    const spineMidY = p.y + (baseY - p.y) * 0.48;

    // 1. NW Sunlit Face (warm stone / cream)
    const litGrad = ctx.createLinearGradient(p.x - p.leftW * 0.6, p.y, p.x + p.rightW * 0.15, baseY);
    litGrad.addColorStop(0, palette.litTop);
    litGrad.addColorStop(0.68, palette.litBase);
    litGrad.addColorStop(1, palette.foothill);
    ctx.fillStyle = litGrad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(shoulderLX * 0.55 + p.x * 0.45, p.y + (shoulderLY - p.y) * 0.42, shoulderLX, shoulderLY);
    ctx.quadraticCurveTo(p.x - p.leftW * 0.92, baseY - 2, p.x - p.leftW, baseY);
    ctx.lineTo(spineFootX, baseY + h * 0.04);
    ctx.quadraticCurveTo(spineMidX, spineMidY, p.x, p.y);
    ctx.closePath();
    ctx.fill();

    // 2. SE Shadowed Face (cool blue-grey slate / warm dark umber)
    const shadeGrad = ctx.createLinearGradient(p.x, p.y, p.x + p.rightW * 0.85, baseY);
    shadeGrad.addColorStop(0, palette.shadeTop);
    shadeGrad.addColorStop(0.75, palette.shadeBase);
    shadeGrad.addColorStop(1, 'rgba(58, 66, 72, 0.25)');
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(spineMidX, spineMidY, spineFootX, baseY + h * 0.04);
    ctx.lineTo(p.x + p.rightW, baseY + h * 0.01);
    ctx.quadraticCurveTo(p.x + p.rightW * 0.88, baseY - 4, shoulderRX, shoulderRY);
    ctx.quadraticCurveTo(shoulderRX * 0.5 + p.x * 0.5, p.y + (shoulderRY - p.y) * 0.45, p.x, p.y);
    ctx.closePath();
    ctx.fill();

    // 3. Secondary internal rock facets & spur ribs for genuine geological depth
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = palette.shadeBase;
    ctx.beginPath();
    ctx.moveTo(spineMidX, spineMidY);
    ctx.lineTo(p.x + p.rightW * 0.42, baseY + h * 0.01);
    ctx.lineTo(p.x + p.rightW * 0.66, shoulderRY + (baseY - shoulderRY) * 0.45);
    ctx.lineTo(shoulderRX * 0.4 + p.x * 0.6, p.y + (shoulderRY - p.y) * 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.26;
    ctx.fillStyle = palette.litTop;
    ctx.beginPath();
    ctx.moveTo(p.x - p.leftW * 0.22, p.y + (baseY - p.y) * 0.34);
    ctx.lineTo(p.x - p.leftW * 0.56, baseY - 2);
    ctx.lineTo(p.x - p.leftW * 0.28, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Natural jagged Snow Cap wrapping both lit & shaded upper slopes
    if (p.snow > 0.05) {
      const snowBot = p.y + (baseY - p.y) * (0.28 + p.snow * 0.24);
      const sLitL = p.x - p.leftW * (0.34 + p.snow * 0.16);
      const sShadeR = p.x + p.rightW * (0.30 + p.snow * 0.14);

      ctx.fillStyle = palette.snowLit;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(sLitL, snowBot - 2);
      ctx.lineTo(p.x - p.leftW * 0.18, snowBot + 7);
      ctx.lineTo(p.x - p.leftW * 0.05, snowBot - 1);
      ctx.lineTo(spineMidX * 0.5 + p.x * 0.5, snowBot + 9);
      ctx.lineTo(p.x, p.y + (snowBot - p.y) * 0.55);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = palette.snowShade;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(spineMidX * 0.5 + p.x * 0.5, snowBot + 9);
      ctx.lineTo(p.x + p.rightW * 0.12, snowBot + 3);
      ctx.lineTo(p.x + p.rightW * 0.24, snowBot + 8);
      ctx.lineTo(sShadeR, snowBot - 3);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Delicate inked spine ridge highlight (atlas-style finesse, never thick black outlines!)
    ctx.strokeStyle = palette.ridgeInk;
    ctx.lineWidth = Math.max(1.0, h * 0.015);
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(spineMidX, spineMidY, spineFootX, baseY + h * 0.02);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Gentle sunlit hatch lines on the left flank (classic hand-drawn map engraving touch)
    ctx.strokeStyle = palette.ridgeInk;
    ctx.lineWidth = Math.max(0.7, h * 0.008);
    ctx.globalAlpha = 0.20;
    for (let k = 1; k <= 3; k++) {
      const f = k * 0.22;
      ctx.beginPath();
      ctx.moveTo(p.x + (spineMidX - p.x) * f + 2, p.y + (spineMidY - p.y) * f);
      ctx.lineTo(p.x + p.rightW * (0.18 + f * 0.38), p.y + (baseY - p.y) * (0.34 + f * 0.42));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Smooth bottom fade mask so mountain bases melt organically into terrain (zero hard cut line!)
  ctx.globalCompositeOperation = 'destination-in';
  const maskG = ctx.createLinearGradient(0, baseY - h * 0.12, 0, h);
  maskG.addColorStop(0, 'rgba(0,0,0,1)');
  maskG.addColorStop(0.72, 'rgba(0,0,0,0.88)');
  maskG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = maskG;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  return c;
}

/**
 * Paint a lush, continuous, overhead multi-toned forest canopy cluster
 * inspired directly by aerial emerald/moss/olive forest photography (`image_567fae92.png`).
 */
function paintForestCanopyCluster(
  w: number,
  h: number,
  tones: { shadow: string; deep: string; mid: string; bright: string; highlight: string },
  lobes: number,
  seed: number,
  spiky = false
): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  // 1. Deep soft ground shadow under SE edge of canopy mass
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + hash2(i, seed, 3);
    const dist = w * (0.10 + hash2(i, seed, 7) * 0.18);
    drawRadialBlob(
      ctx,
      cx + Math.cos(a) * dist + w * 0.04,
      cy + Math.sin(a) * dist + h * 0.05,
      w * 0.18,
      h * 0.16,
      'rgba(12, 26, 14, 0.28)',
      'rgba(12, 26, 14, 0)'
    );
  }

  // 2. Dark recessed interior foliage bed
  for (let i = 0; i < lobes; i++) {
    const r0 = hash2(i, seed, 13);
    const r1 = hash2(i, seed, 23);
    const r2 = hash2(i, seed, 41);
    const ang = r0 * Math.PI * 2;
    const rad = Math.sqrt(r1) * w * 0.30;
    const lx = cx + Math.cos(ang) * rad;
    const ly = cy + Math.sin(ang) * rad * 0.86;
    const cr = w * (0.11 + r2 * 0.09);
    drawRadialBlob(ctx, lx + 2, ly + 2, cr * 1.08, cr * 0.96, tones.shadow, 'rgba(18, 34, 18, 0)');
  }

  // 3. Individual layered organic tree-crown puffs inside the cluster
  for (let i = 0; i < lobes; i++) {
    const r0 = hash2(i, seed, 53);
    const r1 = hash2(i, seed, 71);
    const r2 = hash2(i, seed, 89);
    const ang = r0 * Math.PI * 2;
    const rad = Math.sqrt(r1) * w * 0.31;
    const lx = cx + Math.cos(ang) * rad;
    const ly = cy + Math.sin(ang) * rad * 0.86;
    const cr = w * (0.09 + r2 * 0.075);

    if (spiky) {
      // Feathered conifer star/crown viewed slightly obliquely
      ctx.save();
      ctx.translate(lx, ly);
      const pts = 7 + ((r0 * 3) | 0);
      const g = ctx.createRadialGradient(-cr * 0.26, -cr * 0.26, cr * 0.1, 0, 0, cr * 1.08);
      g.addColorStop(0, r2 > 0.65 ? tones.highlight : tones.bright);
      g.addColorStop(0.55, tones.mid);
      g.addColorStop(1, tones.deep);
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let k = 0; k < pts * 2; k++) {
        const ka = (k / (pts * 2)) * Math.PI * 2 + r1 * 0.8;
        const kr = k % 2 === 0 ? cr * (0.94 + hash2(i, k, seed) * 0.22) : cr * 0.56;
        const px = Math.cos(ka) * kr;
        const py = Math.sin(ka) * kr * 0.92;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // Lush billowing broadleaf crown cluster (deep base + sunlit NW rim)
      drawRadialBlob(ctx, lx + 1.5, ly + 1.8, cr, cr * 0.92, tones.deep, tones.shadow);
      drawRadialBlob(
        ctx,
        lx - cr * 0.12,
        ly - cr * 0.14,
        cr * 0.84,
        cr * 0.78,
        r2 > 0.62 ? tones.highlight : tones.bright,
        tones.mid
      );
      // Tiny sunlit leaf-crown dot on NW crest
      if (r1 > 0.36) {
        ctx.fillStyle = tones.highlight;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        ctx.ellipse(lx - cr * 0.24, ly - cr * 0.26, cr * 0.32, cr * 0.22, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  return c;
}

/**
 * Paint a refined individual broadleaf tree (close-zoom LOD 2-3) — organic multi-lobed crown,
 * subtle woody trunk, sunlit NW canopy tufts, SE cast shadow. Zero lollipop circles!
 */
function paintBroadleafTree(
  size: number,
  tones: { shadow: string; deep: string; mid: string; bright: string; highlight: string; trunk: string },
  seed: number,
  wide = false
): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;
  const baseY = size * 0.84;

  // Soft elliptical cast shadow trailing SE
  ctx.fillStyle = 'rgba(18, 28, 16, 0.26)';
  ctx.beginPath();
  ctx.ellipse(cx + size * 0.10, baseY + size * 0.01, size * (wide ? 0.28 : 0.22), size * 0.09, 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Graceful tapered trunk
  ctx.fillStyle = tones.trunk;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.042, baseY + 1);
  ctx.lineTo(cx - size * 0.018, baseY - size * 0.30);
  ctx.lineTo(cx + size * 0.018, baseY - size * 0.30);
  ctx.lineTo(cx + size * 0.048, baseY + 1);
  ctx.closePath();
  ctx.fill();

  // Recessed lower foliage puffs (gives natural 3D volume!)
  const puffs = [
    { ox: -0.22, oy: -0.40, r: 0.20 },
    { ox: 0.20, oy: -0.38, r: 0.21 },
    { ox: 0.0, oy: -0.46, r: 0.24 },
    { ox: -0.14, oy: -0.56, r: 0.18 },
    { ox: 0.15, oy: -0.55, r: 0.17 },
    { ox: -0.02, oy: -0.64, r: 0.17 },
  ];
  const spread = wide ? 1.18 : 0.96;

  // Pass 1: deep shaded canopy underside
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const jx = (hash2(i, seed, 5) - 0.5) * 0.06;
    const jy = (hash2(i, seed, 11) - 0.5) * 0.05;
    drawRadialBlob(
      ctx,
      cx + (p.ox * spread + jx) * size + 1.5,
      baseY + (p.oy + jy) * size + 2.5,
      p.r * size * (wide ? 1.08 : 0.98),
      p.r * size * 0.88,
      tones.deep,
      tones.shadow
    );
  }

  // Pass 2: rich midtone & sunlit NW foliage crowns
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const jx = (hash2(i, seed, 5) - 0.5) * 0.06;
    const jy = (hash2(i, seed, 11) - 0.5) * 0.05;
    const px = cx + (p.ox * spread + jx) * size;
    const py = baseY + (p.oy + jy) * size;
    const pr = p.r * size * (wide ? 0.92 : 0.84);
    const isSunlit = p.ox <= 0.06 || p.oy <= -0.52;
    drawRadialBlob(
      ctx,
      px - pr * 0.14,
      py - pr * 0.14,
      pr,
      pr * 0.86,
      isSunlit ? tones.highlight : tones.bright,
      tones.mid
    );
  }

  return c;
}

/**
 * Paint a tall feathered layered conifer / spruce / boreal frost pine (close-zoom LOD 2-3).
 */
function paintConiferTree(
  w: number,
  h: number,
  tones: { shadow: string; deep: string; mid: string; lit: string; trunk: string; frost?: string },
  tiers: number,
  seed: number
): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const cx = w * 0.5;
  const baseY = h * 0.86;

  // Cast shadow SE
  ctx.fillStyle = 'rgba(14, 24, 18, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx + w * 0.12, baseY, w * 0.24, h * 0.075, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = tones.trunk;
  ctx.fillRect(cx - w * 0.04, baseY - h * 0.22, w * 0.08, h * 0.23);

  // Layered feathered branch whorls from bottom to apex
  for (let i = 0; i < tiers; i++) {
    const f = i / Math.max(1, tiers - 1); // 0 = bottom, 1 = top
    const ty = baseY - h * (0.14 + f * 0.58);
    const tw = w * (0.36 - f * 0.20) * (0.94 + hash2(i, seed, 19) * 0.14);
    const th = h * (0.20 - f * 0.04);

    // Shadow side (SE right half)
    ctx.fillStyle = tones.deep;
    ctx.beginPath();
    ctx.moveTo(cx, ty - th);
    ctx.quadraticCurveTo(cx + tw * 0.45, ty - th * 0.25, cx + tw, ty + th * 0.16);
    ctx.quadraticCurveTo(cx + tw * 0.45, ty + th * 0.06, cx + tw * 0.18, ty + th * 0.26);
    ctx.lineTo(cx, ty + th * 0.08);
    ctx.closePath();
    ctx.fill();

    // Sunlit side (NW left half)
    ctx.fillStyle = f > 0.55 ? tones.lit : tones.mid;
    ctx.beginPath();
    ctx.moveTo(cx, ty - th);
    ctx.quadraticCurveTo(cx - tw * 0.46, ty - th * 0.25, cx - tw, ty + th * 0.14);
    ctx.quadraticCurveTo(cx - tw * 0.42, ty + th * 0.04, cx - tw * 0.18, ty + th * 0.24);
    ctx.lineTo(cx, ty + th * 0.08);
    ctx.closePath();
    ctx.fill();

    // Subtle boreal frost dusting on sunlit branch tips
    if (tones.frost && i >= 1) {
      ctx.fillStyle = tones.frost;
      ctx.globalAlpha = 0.56 + f * 0.26;
      ctx.beginPath();
      ctx.moveTo(cx, ty - th);
      ctx.lineTo(cx - tw * 0.68, ty - th * 0.12);
      ctx.quadraticCurveTo(cx - tw * 0.30, ty - th * 0.22, cx, ty - th * 0.40);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  return c;
}

function paintPalmTree(size: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const bx = size * 0.46;
  const by = size * 0.86;
  const tx = size * 0.54;
  const ty = size * 0.34;

  // Soft cast shadow
  ctx.fillStyle = 'rgba(30, 26, 16, 0.20)';
  ctx.beginPath();
  ctx.ellipse(bx + size * 0.16, by, size * 0.22, size * 0.07, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Naturally curved ringed trunk
  ctx.strokeStyle = '#6f5336';
  ctx.lineWidth = size * 0.06;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.quadraticCurveTo(size * 0.39, size * 0.58, tx, ty);
  ctx.stroke();

  ctx.strokeStyle = '#92724d';
  ctx.lineWidth = size * 0.025;
  ctx.beginPath();
  ctx.moveTo(bx - 1, by - 1);
  ctx.quadraticCurveTo(size * 0.37, size * 0.58, tx - 1, ty);
  ctx.stroke();

  // Graceful arcing palm fronds
  const fronds = [
    { ang: -2.6, len: 0.36, droop: 0.16, col: '#4e7e34' },
    { ang: -2.0, len: 0.34, droop: 0.10, col: '#71a146' },
    { ang: -1.1, len: 0.32, droop: 0.08, col: '#7daa4c' },
    { ang: -0.35, len: 0.35, droop: 0.16, col: '#477631' },
    { ang: 0.28, len: 0.33, droop: 0.20, col: '#315923' },
    { ang: 2.65, len: 0.32, droop: 0.18, col: '#386228' },
  ];
  for (const fr of fronds) {
    const ex = tx + Math.cos(fr.ang) * size * fr.len;
    const ey = ty + Math.sin(fr.ang) * size * fr.len + size * fr.droop;
    const mx = (tx + ex) * 0.5;
    const my = Math.min(ty, ey) - size * 0.06;
    ctx.strokeStyle = fr.col;
    ctx.lineWidth = size * 0.06;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
  }
  return c;
}

function paintHillRidge(w: number, h: number, seed: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const b1 = h * 0.72;
  const g1 = ctx.createLinearGradient(w * 0.2, h * 0.24, w * 0.65, b1);
  g1.addColorStop(0, 'rgba(182, 184, 128, 0.72)');
  g1.addColorStop(0.55, 'rgba(128, 138, 92, 0.45)');
  g1.addColorStop(1, 'rgba(92, 106, 70, 0)');
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, b1);
  ctx.bezierCurveTo(w * 0.26, h * (0.28 + hash2(1, seed, 3) * 0.12), w * 0.54, h * 0.26, w * 0.94, b1);
  ctx.closePath();
  ctx.fill();

  // Gentle soft shadow ridge line (NW lit, SE shadowed!)
  ctx.strokeStyle = 'rgba(72, 82, 54, 0.36)';
  ctx.lineWidth = h * 0.05;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, b1 * 0.80);
  ctx.bezierCurveTo(w * 0.36, h * 0.36, w * 0.58, h * 0.36, w * 0.80, b1 * 0.84);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(220, 224, 168, 0.40)';
  ctx.lineWidth = h * 0.035;
  ctx.beginPath();
  ctx.moveTo(w * 0.19, b1 * 0.76);
  ctx.bezierCurveTo(w * 0.36, h * 0.32, w * 0.56, h * 0.32, w * 0.76, b1 * 0.78);
  ctx.stroke();

  return c;
}

function paintDuneCrest(w: number, h: number, flipCurve = false): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const sy = flipCurve ? 0.62 : 0.42;
  const ey = flipCurve ? 0.42 : 0.62;

  // Soft warm terracotta leeward shadow sweeping SE
  const sh = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.88);
  sh.addColorStop(0, 'rgba(164, 114, 62, 0.42)');
  sh.addColorStop(1, 'rgba(164, 114, 62, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h * sy);
  ctx.bezierCurveTo(w * 0.35, h * 0.24, w * 0.66, h * 0.78, w * 0.94, h * ey);
  ctx.lineTo(w * 0.90, h * 0.88);
  ctx.lineTo(w * 0.12, h * 0.88);
  ctx.closePath();
  ctx.fill();

  // Crisp sunlit golden dune ridge edge
  ctx.strokeStyle = 'rgba(248, 232, 186, 0.62)';
  ctx.lineWidth = Math.max(1.8, h * 0.06);
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h * sy);
  ctx.bezierCurveTo(w * 0.35, h * 0.24, w * 0.66, h * 0.78, w * 0.94, h * ey);
  ctx.stroke();

  return c;
}

function paintGlacierRidge(w: number, h: number, seed: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const b = h * 0.78;
  const pX = w * (0.44 + hash2(1, seed, 7) * 0.12);
  const pY = h * 0.22;

  ctx.fillStyle = 'rgba(242, 248, 254, 0.82)';
  ctx.beginPath();
  ctx.moveTo(pX, pY);
  ctx.lineTo(w * 0.10, b);
  ctx.lineTo(w * 0.46, b + 3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(138, 174, 202, 0.66)';
  ctx.beginPath();
  ctx.moveTo(pX, pY);
  ctx.lineTo(w * 0.46, b + 3);
  ctx.lineTo(w * 0.90, b - 2);
  ctx.closePath();
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createLinearGradient(0, b - h * 0.16, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function paintMarshPool(w: number, h: number, seed: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const g = ctx.createRadialGradient(w * 0.46, h * 0.48, 4, w * 0.5, h * 0.54, w * 0.42);
  g.addColorStop(0, 'rgba(54, 96, 102, 0.72)');
  g.addColorStop(0.68, 'rgba(42, 76, 74, 0.55)');
  g.addColorStop(1, 'rgba(54, 82, 56, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.56, w * 0.38, h * 0.24, (hash2(1, seed, 9) - 0.5) * 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Delicate reed tufts around rim
  ctx.strokeStyle = 'rgba(92, 118, 72, 0.78)';
  ctx.lineWidth = Math.max(1.2, h * 0.032);
  for (let i = 0; i < 6; i++) {
    const rx = w * (0.18 + hash2(i, seed, 3) * 0.64);
    const ry = h * (0.36 + hash2(i, seed, 11) * 0.28);
    ctx.beginPath();
    ctx.moveTo(rx, ry + 5);
    ctx.lineTo(rx - 2 + (i % 2) * 4, ry - 8);
    ctx.stroke();
  }
  return c;
}

function paintGrassTuft(size: number, seed: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;
  const by = size * 0.80;
  ctx.strokeStyle = 'rgba(96, 118, 56, 0.56)';
  ctx.lineWidth = Math.max(1.2, size * 0.045);
  const blades = [-0.28, -0.10, 0.08, 0.24];
  for (let i = 0; i < blades.length; i++) {
    const b = blades[i];
    const h = size * (0.28 + hash2(i, seed, 5) * 0.20);
    ctx.beginPath();
    ctx.moveTo(cx + b * size * 0.45, by);
    ctx.quadraticCurveTo(cx + b * size * 0.7, by - h * 0.5, cx + b * size * 1.1, by - h);
    ctx.stroke();
  }
  return c;
}

function paintCloudWisp(w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const puffs = [
    [0.24, 0.56, 0.20, 0.16],
    [0.42, 0.46, 0.25, 0.21],
    [0.62, 0.50, 0.24, 0.19],
    [0.78, 0.58, 0.17, 0.14],
    [0.50, 0.62, 0.28, 0.16],
  ];
  for (const [px, py, rx, ry] of puffs) {
    drawRadialBlob(ctx, w * px, h * py, w * rx, h * ry, 'rgba(244, 248, 255, 0.58)', 'rgba(244, 248, 255, 0)');
  }
  return c;
}

function paintCompassRose(size: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.42;

  ctx.strokeStyle = 'rgba(218, 232, 244, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle rhumb cross lines
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? r * 1.02 : r * 0.64;
    ctx.strokeStyle = 'rgba(205, 224, 240, 0.26)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }

  // 4 cardinal split stars
  const drawPoint = (ang: number, len: number, width: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(232, 240, 246, 0.76)';
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(-width, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(84, 118, 148, 0.65)';
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(width, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  for (let i = 0; i < 4; i++) {
    drawPoint((i * Math.PI) / 2 + Math.PI / 4, r * 0.56, r * 0.10);
  }
  for (let i = 0; i < 4; i++) {
    drawPoint((i * Math.PI) / 2, i === 0 ? r * 0.96 : r * 0.80, r * 0.14);
  }

  ctx.fillStyle = 'rgba(232, 240, 246, 0.80)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

export function createLandscapeStampBank(): LandscapeStampBank {
  const alpinePalette = {
    litTop: '#d7cfc0',
    litBase: '#9f968a',
    shadeTop: '#636f7d',
    shadeBase: '#3c4654',
    snowLit: '#f2f6f9',
    snowShade: '#b8cbda',
    ridgeInk: '#2f3842',
    foothill: 'rgba(130, 128, 108, 0.25)',
  };

  const dryPalette = {
    litTop: '#e0c69c',
    litBase: '#b89468',
    shadeTop: '#876548',
    shadeBase: '#5d4534',
    snowLit: '#eadfc8',
    snowShade: '#c6b496',
    ridgeInk: '#493528',
    foothill: 'rgba(176, 140, 98, 0.25)',
  };

  const tempTonesA = {
    shadow: '#172e17',
    deep: '#244722',
    mid: '#3b6d31',
    bright: '#5f8f3d',
    highlight: '#89ae4f',
    trunk: '#523c28',
  };
  const tempTonesB = {
    shadow: '#192b16',
    deep: '#2b4a21',
    mid: '#4a7230',
    bright: '#72943e',
    highlight: '#9db453',
    trunk: '#58412b',
  };
  const coniferTones = {
    shadow: '#112218',
    deep: '#1a3625',
    mid: '#285236',
    bright: '#3a6e44',
    highlight: '#538652',
    trunk: '#453224',
  };
  const borealTones = {
    shadow: '#182628',
    deep: '#233b3c',
    mid: '#345452',
    bright: '#4c706b',
    highlight: '#9fb8be',
    trunk: '#42362e',
    frost: '#dce9ee',
  };
  const tropTones = {
    shadow: '#0f2715',
    deep: '#194121',
    mid: '#286431',
    bright: '#41873c',
    highlight: '#6ead49',
    trunk: '#4a3826',
  };

  return {
    // Connected mountain ridges (LOD 1)
    ridge_alpine_a: paintMountainRidge(
      192,
      104,
      [
        { x: 46, y: 42, leftW: 40, rightW: 36, snow: 0.45 },
        { x: 96, y: 18, leftW: 54, rightW: 52, snow: 0.72 },
        { x: 146, y: 38, leftW: 40, rightW: 40, snow: 0.50 },
      ],
      alpinePalette,
      101
    ),
    ridge_alpine_b: paintMountainRidge(
      180,
      96,
      [
        { x: 44, y: 32, leftW: 42, rightW: 38, snow: 0.55 },
        { x: 88, y: 26, leftW: 46, rightW: 44, snow: 0.62 },
        { x: 132, y: 44, leftW: 38, rightW: 38, snow: 0.35 },
      ],
      alpinePalette,
      202
    ),
    ridge_alpine_c: paintMountainRidge(
      204,
      100,
      [
        { x: 38, y: 48, leftW: 34, rightW: 32, snow: 0.28 },
        { x: 78, y: 22, leftW: 48, rightW: 44, snow: 0.68 },
        { x: 124, y: 16, leftW: 52, rightW: 52, snow: 0.78 },
        { x: 166, y: 46, leftW: 34, rightW: 34, snow: 0.32 },
      ],
      alpinePalette,
      303
    ),
    ridge_dry_a: paintMountainRidge(
      184,
      96,
      [
        { x: 46, y: 38, leftW: 42, rightW: 38, snow: 0 },
        { x: 98, y: 20, leftW: 52, rightW: 50, snow: 0.08 },
        { x: 146, y: 44, leftW: 38, rightW: 36, snow: 0 },
      ],
      dryPalette,
      404
    ),
    ridge_dry_b: paintMountainRidge(
      172,
      88,
      [
        { x: 52, y: 26, leftW: 46, rightW: 42, snow: 0 },
        { x: 112, y: 34, leftW: 48, rightW: 46, snow: 0 },
      ],
      dryPalette,
      505
    ),

    // Close-zoom sculpted individual peaks & crags (LOD 2-3)
    peak_alpine_a: paintMountainRidge(120, 92, [{ x: 58, y: 14, leftW: 48, rightW: 50, snow: 0.68 }], alpinePalette, 601),
    peak_alpine_b: paintMountainRidge(
      132,
      88,
      [
        { x: 48, y: 24, leftW: 38, rightW: 36, snow: 0.50 },
        { x: 84, y: 14, leftW: 42, rightW: 42, snow: 0.68 },
      ],
      alpinePalette,
      602
    ),
    peak_jagged: paintMountainRidge(
      128,
      94,
      [
        { x: 34, y: 34, leftW: 26, rightW: 24, snow: 0.32 },
        { x: 64, y: 10, leftW: 42, rightW: 40, snow: 0.78 },
        { x: 94, y: 30, leftW: 26, rightW: 26, snow: 0.40 },
      ],
      alpinePalette,
      603
    ),
    peak_snow: paintMountainRidge(124, 90, [{ x: 62, y: 12, leftW: 50, rightW: 50, snow: 0.92 }], alpinePalette, 604),
    peak_dry_a: paintMountainRidge(116, 84, [{ x: 58, y: 16, leftW: 46, rightW: 48, snow: 0 }], dryPalette, 605),
    peak_dry_b: paintMountainRidge(
      128,
      84,
      [
        { x: 46, y: 22, leftW: 36, rightW: 34, snow: 0 },
        { x: 86, y: 28, leftW: 36, rightW: 36, snow: 0 },
      ],
      dryPalette,
      606
    ),

    // Continuous forest canopy masses (LOD 1)
    canopy_temperate_a: paintForestCanopyCluster(128, 112, tempTonesA, 22, 111, false),
    canopy_temperate_b: paintForestCanopyCluster(128, 112, tempTonesB, 22, 222, false),
    canopy_conifer: paintForestCanopyCluster(124, 108, coniferTones, 20, 333, true),
    canopy_tropical: paintForestCanopyCluster(132, 116, tropTones, 26, 444, false),
    canopy_boreal: paintForestCanopyCluster(124, 108, borealTones, 18, 555, true),

    // Individual species-accurate trees (LOD 2-3)
    tree_oak_a: paintBroadleafTree(76, tempTonesA, 701, true),
    tree_oak_b: paintBroadleafTree(72, tempTonesB, 702, false),
    tree_olive: paintBroadleafTree(70, { ...tempTonesB, mid: '#5d7a3c', bright: '#7c9449', highlight: '#a1b25f' }, 703, true),
    tree_pine_a: paintConiferTree(62, 84, { shadow: coniferTones.shadow, deep: coniferTones.deep, mid: coniferTones.mid, lit: coniferTones.bright, trunk: coniferTones.trunk }, 5, 704),
    tree_pine_b: paintConiferTree(58, 88, { shadow: coniferTones.shadow, deep: '#173123', mid: '#264d34', lit: '#396943', trunk: coniferTones.trunk }, 6, 705),
    tree_boreal_frost: paintConiferTree(60, 84, { shadow: borealTones.shadow, deep: borealTones.deep, mid: borealTones.mid, lit: borealTones.bright, trunk: borealTones.trunk, frost: borealTones.frost }, 5, 706),
    tree_tropical: paintBroadleafTree(80, tropTones, 707, true),
    tree_palm: paintPalmTree(76),

    // Organic landforms
    hill_ridge_a: paintHillRidge(112, 56, 801),
    hill_ridge_b: paintHillRidge(104, 52, 802),
    dune_crest_a: paintDuneCrest(116, 48, false),
    dune_crest_b: paintDuneCrest(112, 46, true),
    glacier_ridge_a: paintGlacierRidge(104, 64, 901),
    glacier_ridge_b: paintGlacierRidge(96, 60, 902),
    marsh_pool_a: paintMarshPool(92, 54, 1001),
    marsh_pool_b: paintMarshPool(84, 50, 1002),
    grass_tuft_a: paintGrassTuft(36, 1101),
    grass_tuft_b: paintGrassTuft(34, 1102),

    cloud_wisp: paintCloudWisp(220, 110),
    compass_rose: paintCompassRose(192),
  };
}

// ---------------------------------------------------------------------------
// 3. Connected Geographical Placement Engine (computed ONCE per map load)
// ---------------------------------------------------------------------------

export function buildLandscapeLayer(map: BlitzMapData, sharedGeo?: DerivedGeoFields): LandscapeLayer {
  const { width, height, terrain, coastDist } = map;
  const area = width * height;

  const mountainRidges = createBuckets<SpatialProp>(width, height);
  const mountainCrags = createBuckets<SpatialProp>(width, height);
  const forestClusters = createBuckets<SpatialProp>(width, height);
  const trees = createBuckets<SpatialProp>(width, height);
  const landforms = createBuckets<SpatialProp>(width, height);
  const meadowTufts = createBuckets<SpatialProp>(width, height);
  const waves = createBuckets<OceanWaveAnchor>(width, height);
  const foams = createBuckets<ShoreFoamAnchor>(width, height);

  const geo = sharedGeo ?? buildDerivedGeoFields(map);
  const { fw, fh, scale: gScale, elevation } = geo;
  const invG = 1 / gScale;

  // Verify safe land box so large mountain/forest art never spills into the ocean
  const isLandSafe = (x: number, y: number, pad: number): boolean => {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < pad || iy < pad || ix >= width - pad || iy >= height - pad) return false;
    if (terrain[iy * width + ix] === 0) return false;
    if (terrain[(iy - pad) * width + ix] === 0) return false;
    if (terrain[(iy + pad) * width + ix] === 0) return false;
    if (terrain[iy * width + (ix - pad)] === 0) return false;
    if (terrain[iy * width + (ix + pad)] === 0) return false;
    return true;
  };

  // Compute local mountain ridge orientation (tangent to elevation gradient!)
  const getRidgeAngle = (wx: number, wy: number): number => {
    const gx = Math.max(1, Math.min(fw - 2, (wx * invG) | 0));
    const gy = Math.max(1, Math.min(fh - 2, (wy * invG) | 0));
    const dx = elevation[gy * fw + (gx + 1)] - elevation[gy * fw + (gx - 1)];
    const dy = elevation[(gy + 1) * fw + gx] - elevation[(gy - 1) * fw + gx];
    if (dx * dx + dy * dy < 0.0001) return 0;
    // Tangent angle perpendicular to gradient, folded into [-26deg, +26deg] so NW sunlight stays consistent!
    let ang = Math.atan2(dy, dx) + Math.PI * 0.5;
    while (ang > Math.PI * 0.5) ang -= Math.PI;
    while (ang < -Math.PI * 0.5) ang += Math.PI;
    return Math.max(-0.44, Math.min(0.44, ang * 0.65));
  };

  const sizeNorm = Math.max(0.55, Math.min(1.55, Math.sqrt(area / (2400 * 1200))));

  // ------------------------------------------------------------------
  // A. CONNECTED MOUNTAIN RIDGES (LOD 1) + CLOSE-ZOOM CRAGS (LOD 2-3)
  // ------------------------------------------------------------------
  const ridgeStep = Math.max(16, Math.round(21 * sizeNorm));
  const placedRidges: Array<[number, number]> = [];
  const ridgeCountCap = 460;

  for (let gy = ridgeStep; gy < height - ridgeStep && placedRidges.length < ridgeCountCap; gy += ridgeStep) {
    for (let gx = ridgeStep; gx < width - ridgeStep && placedRidges.length < ridgeCountCap; gx += ridgeStep) {
      const r0 = hash2(gx, gy, 17);
      const r1 = hash2(gx, gy, 43);
      const r2 = hash2(gx, gy, 79);
      const jx = gx + (r0 - 0.5) * ridgeStep * 0.68;
      const jy = gy + (r1 - 0.5) * ridgeStep * 0.68;
      if (!isLandSafe(jx, jy, Math.max(3, Math.round(ridgeStep * 0.22)))) continue;
      const idx = (jy | 0) * width + (jx | 0);
      const t = terrain[idx];
      if (t !== 5) {
        // Also populate tall high-elevation hill shoulders adjacent to mountain ranges so ranges feel connected
        const elev = sampleBilinear(elevation, fw, fh, jx * invG, jy * invG);
        if (t !== 4 || elev < 0.50 || r0 < 0.45) continue;
      }

      const latFrac = Math.abs(jy / Math.max(1, height) - 0.5) * 2;
      const dry = latFrac < 0.34 && (jx > 12 && terrain[idx - 12] === 3 || terrain[Math.min(terrain.length - 1, idx + 12)] === 3);
      const rot = getRidgeAngle(jx, jy);
      const sc = (0.28 + r2 * 0.14) * sizeNorm * (t === 5 ? 1.0 : 0.78);
      const stamp: LandscapeStampId = dry
        ? r1 < 0.55 ? 'ridge_dry_a' : 'ridge_dry_b'
        : r1 < 0.36 ? 'ridge_alpine_a' : r1 < 0.72 ? 'ridge_alpine_b' : 'ridge_alpine_c';

      insertBucket(mountainRidges, jx, jy, {
        stamp,
        x: jx,
        y: jy,
        scale: sc,
        rot,
        flip: r2 > 0.5,
        anchorY: 0.74,
        alpha: t === 5 ? 0.90 : 0.76,
      });
      placedRidges.push([jx, jy]);

      // Populate 2-3 cohesive secondary rocky peaks / crags anchored INSIDE this range (LOD 2-3 only!)
      const subCount = t === 5 ? (2 + (r0 > 0.38 ? 1 : 0)) : 2;
      for (let s = 0; s < subCount; s++) {
        const sr0 = hash2(gx + s * 13, gy + s * 29, 131);
        const sr1 = hash2(gx + s * 17, gy + s * 31, 157);
        const sr2 = hash2(gx + s * 23, gy + s * 37, 173);
        const ox = Math.cos(rot) * (sr0 - 0.5) * ridgeStep * 1.18 - Math.sin(rot) * (sr1 - 0.5) * ridgeStep * 0.58;
        const oy = Math.sin(rot) * (sr0 - 0.5) * ridgeStep * 1.18 + Math.cos(rot) * (sr1 - 0.5) * ridgeStep * 0.58;
        const cx = jx + ox;
        const cy = jy + oy;
        if (!isLandSafe(cx, cy, 3)) continue;
        const ct = terrain[(cy | 0) * width + (cx | 0)];
        if (ct !== 5 && ct !== 4) continue;

        let pStamp: LandscapeStampId;
        if (dry) {
          pStamp = sr2 < 0.55 ? 'peak_dry_a' : 'peak_dry_b';
        } else if (latFrac > 0.58) {
          pStamp = sr2 < 0.62 ? 'peak_snow' : 'peak_jagged';
        } else {
          pStamp = sr2 < 0.34 ? 'peak_alpine_a' : sr2 < 0.68 ? 'peak_alpine_b' : 'peak_jagged';
        }
        insertBucket(mountainCrags, cx, cy, {
          stamp: pStamp,
          x: cx,
          y: cy,
          scale: (0.17 + sr1 * 0.13) * sizeNorm,
          rot: (sr0 - 0.5) * 0.12,
          flip: sr2 > 0.5,
          anchorY: 0.78,
          alpha: 0.94,
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // B. CONTINUOUS FOREST CANOPY REGIONS (LOD 1) + NESTED TREES (LOD 2-3)
  // ------------------------------------------------------------------
  const forestStep = Math.max(22, Math.round(30 * sizeNorm));
  let clusterCount = 0;
  const clusterCap = 680;
  const treeCap = 2400;
  let treeCount = 0;

  for (let gy = forestStep; gy < height - forestStep && clusterCount < clusterCap; gy += forestStep) {
    for (let gx = forestStep; gx < width - forestStep && clusterCount < clusterCap; gx += forestStep) {
      const r0 = hash2(gx, gy, 211);
      const r1 = hash2(gx, gy, 239);
      const r2 = hash2(gx, gy, 263);
      const jx = gx + (r0 - 0.5) * forestStep * 0.76;
      const jy = gy + (r1 - 0.5) * forestStep * 0.76;
      if (!isLandSafe(jx, jy, Math.max(4, Math.round(forestStep * 0.25)))) continue;
      const idx = (jy | 0) * width + (jx | 0);
      if (terrain[idx] !== 2) continue;

      const latFrac = Math.abs(jy / Math.max(1, height) - 0.5) * 2;
      const isBoreal = latFrac > 0.60;
      const isConifer = !isBoreal && (latFrac > 0.44 || r1 < 0.28);
      const isTropical = latFrac < 0.22;

      const cStamp: LandscapeStampId = isBoreal
        ? 'canopy_boreal'
        : isConifer
        ? 'canopy_conifer'
        : isTropical
        ? 'canopy_tropical'
        : r2 < 0.55
        ? 'canopy_temperate_a'
        : 'canopy_temperate_b';

      const cScale = (0.36 + r2 * 0.16) * sizeNorm;
      insertBucket(forestClusters, jx, jy, {
        stamp: cStamp,
        x: jx,
        y: jy,
        scale: cScale,
        rot: r0 * Math.PI * 2,
        flip: r2 > 0.5,
        anchorY: 0.5,
        alpha: isTropical ? 0.88 : 0.82,
      });
      clusterCount++;

      // Populate 3-4 individual species-accurate trees STRICTLY INSIDE this forest canopy mass!
      // Hidden automatically at overview/strategic zoom (zero draw cost!).
      if (treeCount < treeCap) {
        const treesInCluster = isTropical ? 4 : 3;
        const spreadR = forestStep * 0.52;
        for (let k = 0; k < treesInCluster && treeCount < treeCap; k++) {
          const tr0 = hash2(gx + k * 19, gy + k * 37, 307);
          const tr1 = hash2(gx + k * 23, gy + k * 41, 331);
          const tr2 = hash2(gx + k * 29, gy + k * 43, 353);
          const ang = (k / treesInCluster) * Math.PI * 2 + tr0 * 1.4;
          const dist = Math.sqrt(tr1) * spreadR;
          const tx = jx + Math.cos(ang) * dist;
          const ty = jy + Math.sin(ang) * dist;
          if (!isLandSafe(tx, ty, 3)) continue;
          if (terrain[(ty | 0) * width + (tx | 0)] !== 2) continue;

          let tStamp: LandscapeStampId;
          if (isBoreal) {
            tStamp = 'tree_boreal_frost';
          } else if (isConifer) {
            tStamp = tr2 < 0.5 ? 'tree_pine_a' : 'tree_pine_b';
          } else if (isTropical) {
            tStamp = tr2 > 0.78 ? 'tree_palm' : tr2 > 0.35 ? 'tree_tropical' : 'tree_oak_a';
          } else {
            tStamp = tr2 < 0.36 ? 'tree_oak_a' : tr2 < 0.72 ? 'tree_oak_b' : 'tree_olive';
          }

          insertBucket(trees, tx, ty, {
            stamp: tStamp,
            x: tx,
            y: ty,
            scale: (0.19 + tr1 * 0.12) * sizeNorm,
            rot: 0,
            flip: tr0 > 0.5,
            anchorY: 0.85,
            alpha: 0.94,
          });
          treeCount++;
        }
      }
    }
  }

  // ------------------------------------------------------------------
  // C. HILLS, DUNES, GLACIERS, MARSH POOLS & MEADOW TUFTS
  // ------------------------------------------------------------------
  const formStep = Math.max(24, Math.round(36 * sizeNorm));
  let formCount = 0;
  let tuftCount = 0;
  for (let gy = formStep; gy < height - formStep; gy += formStep) {
    for (let gx = formStep; gx < width - formStep; gx += formStep) {
      const r0 = hash2(gx, gy, 401);
      const r1 = hash2(gx, gy, 421);
      const r2 = hash2(gx, gy, 443);
      const jx = gx + (r0 - 0.5) * formStep * 0.74;
      const jy = gy + (r1 - 0.5) * formStep * 0.74;
      if (!isLandSafe(jx, jy, Math.max(4, Math.round(formStep * 0.24)))) continue;
      const idx = (jy | 0) * width + (jx | 0);
      const t = terrain[idx];
      const latFrac = Math.abs(jy / Math.max(1, height) - 0.5) * 2;

      if (t === 4 && r0 > 0.32 && formCount < 600) {
        insertBucket(landforms, jx, jy, {
          stamp: r1 < 0.5 ? 'hill_ridge_a' : 'hill_ridge_b',
          x: jx,
          y: jy,
          scale: (0.30 + r2 * 0.14) * sizeNorm,
          rot: (r0 - 0.5) * 0.18,
          flip: r2 > 0.5,
          anchorY: 0.72,
          alpha: 0.72,
        });
        formCount++;
      } else if (t === 3 && r0 > 0.38 && formCount < 600) {
        // Rare oasis palm in lower-latitude deserts near coasts, otherwise flowing dune ridges!
        if (r1 > 0.90 && latFrac < 0.34 && coastDist[idx] === 0) {
          insertBucket(trees, jx, jy, {
            stamp: 'tree_palm',
            x: jx,
            y: jy,
            scale: (0.20 + r2 * 0.08) * sizeNorm,
            rot: 0,
            flip: r2 > 0.5,
            anchorY: 0.85,
            alpha: 0.90,
          });
        } else {
          insertBucket(landforms, jx, jy, {
            stamp: r1 < 0.5 ? 'dune_crest_a' : 'dune_crest_b',
            x: jx,
            y: jy,
            scale: (0.30 + r2 * 0.18) * sizeNorm,
            rot: (r0 - 0.5) * 0.22,
            flip: r2 > 0.5,
            anchorY: 0.55,
            alpha: 0.68,
          });
          formCount++;
        }
      } else if (t === 6 && r0 > 0.44 && formCount < 600) {
        insertBucket(landforms, jx, jy, {
          stamp: r1 < 0.5 ? 'glacier_ridge_a' : 'glacier_ridge_b',
          x: jx,
          y: jy,
          scale: (0.28 + r2 * 0.16) * sizeNorm,
          rot: (r0 - 0.5) * 0.14,
          flip: r2 > 0.5,
          anchorY: 0.76,
          alpha: 0.78,
        });
        formCount++;
      } else if (t === 7 && r0 > 0.30 && formCount < 600) {
        insertBucket(landforms, jx, jy, {
          stamp: r1 < 0.5 ? 'marsh_pool_a' : 'marsh_pool_b',
          x: jx,
          y: jy,
          scale: (0.28 + r2 * 0.14) * sizeNorm,
          rot: (r0 - 0.5) * 0.15,
          flip: r2 > 0.5,
          anchorY: 0.55,
          alpha: 0.82,
        });
        formCount++;
      } else if (t === 1 && r0 > 0.50 && tuftCount < 420) {
        // Sparse sunlit grass tufts visible ONLY at close zoom (generous breathing room!)
        insertBucket(meadowTufts, jx, jy, {
          stamp: r1 < 0.5 ? 'grass_tuft_a' : 'grass_tuft_b',
          x: jx,
          y: jy,
          scale: (0.24 + r2 * 0.12) * sizeNorm,
          rot: 0,
          flip: r2 > 0.5,
          anchorY: 0.8,
          alpha: 0.54,
        });
        tuftCount++;
      }
    }
  }

  // Painter's Y-sort inside every spatial bucket so southern peaks/trees overlap northern bases naturally!
  sortBucketsByY(mountainRidges);
  sortBucketsByY(mountainCrags);
  sortBucketsByY(forestClusters);
  sortBucketsByY(trees);
  sortBucketsByY(landforms);
  sortBucketsByY(meadowTufts);

  // ------------------------------------------------------------------
  // D. OPEN-OCEAN WAVES, COASTAL FOAM & COMPASS ROSE
  // ------------------------------------------------------------------
  const waveStep = Math.max(54, Math.round(Math.sqrt(area / 135)));
  for (let y = Math.floor(waveStep * 0.5); y < height - 10; y += waveStep) {
    for (let x = Math.floor(waveStep * 0.5); x < width - 10; x += waveStep) {
      const r0 = hash2(x, y, 71);
      const r1 = hash2(x, y, 89);
      const r2 = hash2(x, y, 107);
      const wx = Math.max(8, Math.min(width - 9, Math.round(x + (r0 - 0.5) * waveStep * 0.72)));
      const wy = Math.max(8, Math.min(height - 9, Math.round(y + (r1 - 0.5) * waveStep * 0.72)));
      const idx = wy * width + wx;
      if (terrain[idx] !== 0 || coastDist[idx] < 4) continue;
      if (r2 < 0.28) continue;
      insertBucket(waves, wx, wy, {
        x: wx,
        y: wy,
        phase: r0 * Math.PI * 2,
        scale: (0.76 + r1 * 0.58) * Math.max(0.7, Math.min(1.5, waveStep / 80)),
        speed: 0.62 + r2 * 0.45,
        isGlint: r2 > 0.82,
      });
    }
  }

  // Evenly bucketed coastal shoreline surf ripples (coastDist === 1) with 8-neighbor normal
  const MAX_FOAMS = 240;
  const scanStride = Math.max(3, Math.floor(Math.min(width, height) / 360));
  const fBucketSize = Math.max(26, Math.round(Math.sqrt(area / 420)));
  const fBucketCols = Math.ceil(width / fBucketSize);
  const seenBuckets = new Set<number>();
  const foamCandidates: ShoreFoamAnchor[] = [];
  const margin = Math.max(2, scanStride);
  for (let y = margin; y < height - margin; y += scanStride) {
    const rowOff = y * width;
    const by = Math.floor(y / fBucketSize) * fBucketCols;
    for (let x = margin; x < width - margin; x += scanStride) {
      const idx = rowOff + x;
      if (terrain[idx] !== 0 || coastDist[idx] !== 1) continue;
      const bKey = by + Math.floor(x / fBucketSize);
      if (seenBuckets.has(bKey)) continue;
      let nx = 0;
      let ny = 0;
      if (terrain[idx - 1] > 0) nx += 1;
      if (terrain[idx + 1] > 0) nx -= 1;
      if (terrain[idx - width] > 0) ny += 1;
      if (terrain[idx + width] > 0) ny -= 1;
      if (nx === 0 && ny === 0) {
        if (terrain[idx - width - 1] > 0) { nx += 1; ny += 1; }
        if (terrain[idx - width + 1] > 0) { nx -= 1; ny += 1; }
        if (terrain[idx + width - 1] > 0) { nx += 1; ny -= 1; }
        if (terrain[idx + width + 1] > 0) { nx -= 1; ny -= 1; }
      }
      const len = Math.hypot(nx, ny);
      if (len < 0.1) continue;
      seenBuckets.add(bKey);
      const r = hash2(x, y, 131);
      const unx = nx / len;
      const uny = ny / len;
      foamCandidates.push({
        x: x + unx * 0.9,
        y: y + uny * 0.9,
        nx: unx,
        ny: uny,
        phase: r * Math.PI * 2,
        span: Math.max(2.8, Math.min(7.5, fBucketSize * 0.12)),
      });
    }
  }
  const fPickStep = foamCandidates.length > MAX_FOAMS ? foamCandidates.length / MAX_FOAMS : 1;
  const fCount = Math.min(MAX_FOAMS, foamCandidates.length);
  for (let i = 0; i < fCount; i++) {
    const f = foamCandidates[Math.min(foamCandidates.length - 1, Math.floor(i * fPickStep))];
    insertBucket(foams, f.x, f.y, f);
  }

  // Calm open-ocean pocket for low-contrast cartographic Compass Rose
  let compass: LandscapeLayer['compass'] = null;
  let bestScore = -1;
  const cStep = Math.max(28, Math.floor(Math.min(width, height) / 14));
  for (let y = Math.floor(height * 0.54); y < height - cStep; y += cStep) {
    for (let x = Math.floor(cStep * 1.1); x < width - cStep; x += cStep) {
      const idx = y * width + x;
      if (terrain[idx] !== 0 || coastDist[idx] < 5) continue;
      let openCount = 0;
      const checkR = Math.round(Math.min(width, height) * 0.08);
      const inc = Math.max(6, Math.floor(checkR / 3));
      for (let dy = -checkR; dy <= checkR; dy += inc) {
        for (let dx = -checkR; dx <= checkR; dx += inc) {
          const cx = x + dx;
          const cy = y + dy;
          if (cx >= 0 && cy >= 0 && cx < width && cy < height && terrain[cy * width + cx] === 0) {
            openCount++;
          }
        }
      }
      const cornerBias = x < width * 0.28 || x > width * 0.72 ? 4 : 0;
      const score = openCount + cornerBias;
      if (score > bestScore && openCount >= 18) {
        bestScore = score;
        compass = { x, y, size: Math.max(58, Math.min(186, Math.min(width, height) * 0.145)) };
      }
    }
  }

  // 5 ultra-subtle slow-drifting high-altitude cloud wisps
  const clouds: CloudWispAnchor[] = [];
  for (let i = 0; i < 5; i++) {
    const r0 = hash2(i, 7, 211);
    const r1 = hash2(i, 19, 223);
    clouds.push({
      baseX: r0 * width,
      baseY: (0.12 + r1 * 0.76) * height,
      scale: (0.95 + (i % 3) * 0.35) * Math.max(0.9, width / 920),
      speedX: 3.4 + r0 * 3.0,
      speedY: (r1 - 0.5) * 0.65,
      phase: i * 1.3,
      alpha: 0.036 + (i % 2) * 0.014,
    });
  }

  return {
    mapRef: map,
    width,
    height,
    mountainRidges,
    mountainCrags,
    forestClusters,
    trees,
    landforms,
    meadowTufts,
    waves,
    foams,
    clouds,
    compass,
  };
}

// ---------------------------------------------------------------------------
// 4. Spatial-Bucketed, Seamless Zoom-Adaptive Render Functions
// ---------------------------------------------------------------------------

function forEachVisibleBucket<T>(
  buckets: SpatialBuckets<T>,
  minWX: number,
  minWY: number,
  maxWX: number,
  maxWY: number,
  pad: number,
  fn: (list: T[]) => void
): void {
  const bx0 = Math.max(0, Math.floor((minWX - pad) / buckets.chunkSize));
  const by0 = Math.max(0, Math.floor((minWY - pad) / buckets.chunkSize));
  const bx1 = Math.min(buckets.cols - 1, Math.floor((maxWX + pad) / buckets.chunkSize));
  const by1 = Math.min(buckets.rows - 1, Math.floor((maxWY + pad) / buckets.chunkSize));
  for (let by = by0; by <= by1; by++) {
    const rowOff = by * buckets.cols;
    for (let bx = bx0; bx <= bx1; bx++) {
      const list = buckets.cells[rowOff + bx];
      if (list) fn(list);
    }
  }
}

function drawSpatialPropList(
  ctx: CanvasRenderingContext2D,
  bank: LandscapeStampBank,
  list: SpatialProp[],
  minWX: number,
  minWY: number,
  maxWX: number,
  maxWY: number,
  opacityMult: number
): void {
  const pad = 80;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.x < minWX - pad || p.x > maxWX + pad || p.y < minWY - pad || p.y > maxWY + pad) continue;
    const a = p.alpha * opacityMult;
    if (a < 0.025) continue;
    const img = bank[p.stamp];
    const dw = img.width * p.scale;
    const dh = img.height * p.scale;
    ctx.globalAlpha = a;

    if (p.rot !== 0 || p.flip) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.rot !== 0) ctx.rotate(p.rot);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -dw * 0.5, -dh * p.anchorY, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(img, p.x - dw * 0.5, p.y - dh * p.anchorY, dw, dh);
    }
  }
}

/**
 * Draw restrained living ocean wave crests, occasional sunlit glints, delicate coastal foam,
 * and the calm cartographic compass rose. Strictly inside water!
 */
export function drawOceanAnimations(
  ctx: CanvasRenderingContext2D,
  layer: LandscapeLayer,
  bank: LandscapeStampBank,
  minWX: number,
  minWY: number,
  maxWX: number,
  maxWY: number,
  zoom: number,
  nowMs: number,
  reducedMotion: boolean
): void {
  const tSec = reducedMotion ? 0 : nowMs * 0.001;
  const invZoom = 1 / Math.max(0.55, zoom);

  if (layer.compass) {
    const { x, y, size } = layer.compass;
    if (x + size > minWX && x - size < maxWX && y + size > minWY && y - size < maxWY) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.14, Math.min(0.32, 0.28 - zoom * 0.01));
      ctx.drawImage(bank.compass_rose, x - size * 0.5, y - size * 0.5, size, size);
      ctx.restore();
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.55, 0.95 * Math.min(1.25, invZoom * 0.80));

  forEachVisibleBucket(layer.waves, minWX, minWY, maxWX, maxWY, 28, (list) => {
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.x < minWX - 22 || w.x > maxWX + 22 || w.y < minWY - 22 || w.y > maxWY + 22) continue;
      const cycle = Math.sin(tSec * w.speed + w.phase);
      const wx = w.x + cycle * 2.6 * w.scale;
      const wy = w.y + Math.cos(tSec * w.speed * 0.65 + w.phase) * 0.7 * w.scale;

      if (w.isGlint) {
        const gAlpha = Math.max(0, cycle) * 0.22;
        if (gAlpha < 0.035) continue;
        ctx.fillStyle = `rgba(220, 244, 255, ${gAlpha})`;
        const gs = Math.max(0.85, 1.5 * invZoom * 0.65);
        ctx.fillRect(wx - gs * 1.4, wy - gs * 0.28, gs * 2.8, gs * 0.56);
        ctx.fillRect(wx - gs * 0.28, wy - gs * 1.2, gs * 0.56, gs * 2.4);
        continue;
      }

      const alpha = 0.09 + (cycle * 0.5 + 0.5) * 0.13;
      const r = 7.2 * w.scale;
      ctx.strokeStyle = `rgba(188, 228, 248, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(wx - r, wy);
      ctx.quadraticCurveTo(wx - r * 0.5, wy - 2.1 * w.scale, wx, wy);
      ctx.quadraticCurveTo(wx + r * 0.5, wy + 1.6 * w.scale, wx + r, wy);
      ctx.stroke();
    }
  });

  // Delicate breathing shoreline surf ripples (fades in gently starting strategic zoom)
  const foamFade = smoothstep(0.60, 1.25, zoom);
  if (foamFade > 0.03) {
    ctx.lineWidth = Math.max(0.5, 0.9 * Math.min(1.15, invZoom * 0.70));
    forEachVisibleBucket(layer.foams, minWX, minWY, maxWX, maxWY, 18, (list) => {
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        if (f.x < minWX - 14 || f.x > maxWX + 14 || f.y < minWY - 14 || f.y > maxWY + 14) continue;
        const pulse = (tSec * 0.36 + f.phase / (Math.PI * 2)) % 1;
        const alpha = Math.sin(pulse * Math.PI) * 0.28 * foamFade;
        if (alpha < 0.03) continue;
        const dist = pulse * 1.9;
        const fx = f.x + f.nx * dist;
        const fy = f.y + f.ny * dist;
        const tx = -f.ny * f.span;
        const ty = f.nx * f.span;
        ctx.strokeStyle = `rgba(218, 244, 255, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(fx - tx, fy - ty);
        ctx.quadraticCurveTo(fx + f.nx * 0.95, fy + f.ny * 0.95, fx + tx, fy + ty);
        ctx.stroke();
      }
    });
  }
  ctx.restore();
}

/**
 * Draw the complete natural landscape UNDERNEATH the political ownership layer!
 * Smooth continuous zoom-adaptive crossfades (zero popping!):
 * - Overview (zoom < 0.85): broad hillshaded terrain & continuous forest beds + soft canopy clusters
 * - Strategic (zoom 0.85 - 1.8): connected mountain range ridges + rolling hills + rich canopy masses
 * - Regional (zoom 1.5 - 3.0): individual trees emerge inside forests; detailed rocky peaks appear inside ranges
 * - Close (zoom > 2.4): crisp full-detail trees, snow crags, dunes, marsh reeds, & whisper meadow tufts
 */
export function drawLandscapeStamps(
  ctx: CanvasRenderingContext2D,
  layer: LandscapeLayer,
  bank: LandscapeStampBank,
  minWX: number,
  minWY: number,
  maxWX: number,
  maxWY: number,
  zoom: number
): void {
  // Continuous smoothstep LOD weights — zero hard pops or flickering!
  const canopyWeight = (0.48 + 0.52 * smoothstep(0.32, 0.95, zoom)) * (1 - 0.60 * smoothstep(1.9, 3.6, zoom));
  const ridgeWeight = (0.28 + 0.72 * smoothstep(0.55, 1.35, zoom)) * (1 - 0.42 * smoothstep(2.2, 3.8, zoom));
  const landformWeight = smoothstep(0.68, 1.55, zoom);
  const cragWeight = smoothstep(1.38, 2.55, zoom);
  const treeWeight = smoothstep(1.32, 2.45, zoom);
  const meadowWeight = smoothstep(2.25, 3.55, zoom);

  ctx.save();
  ctx.imageSmoothingEnabled = true;

  // 1. Continuous overhead forest canopy masses (always underneath individual trees)
  if (canopyWeight > 0.03) {
    forEachVisibleBucket(layer.forestClusters, minWX, minWY, maxWX, maxWY, 64, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, canopyWeight);
    });
  }

  // 2. Gentle landform contours (rolling hills, desert dune ridges, glaciers, marsh pools)
  if (landformWeight > 0.03) {
    forEachVisibleBucket(layer.landforms, minWX, minWY, maxWX, maxWY, 64, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, landformWeight);
    });
  }

  // 3. Connected geographical mountain ridges
  if (ridgeWeight > 0.03) {
    forEachVisibleBucket(layer.mountainRidges, minWX, minWY, maxWX, maxWY, 92, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, ridgeWeight);
    });
  }

  // 4. Close-zoom detailed rocky peaks, buttresses & snow caps inside ranges
  if (cragWeight > 0.03) {
    forEachVisibleBucket(layer.mountainCrags, minWX, minWY, maxWX, maxWY, 72, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, cragWeight);
    });
  }

  // 5. Close-zoom whisper meadow tufts (LOD 3 only)
  if (meadowWeight > 0.03) {
    forEachVisibleBucket(layer.meadowTufts, minWX, minWY, maxWX, maxWY, 28, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, meadowWeight);
    });
  }

  // 6. Close-zoom species-accurate individual trees nested inside forest canopies
  if (treeWeight > 0.03) {
    forEachVisibleBucket(layer.trees, minWX, minWY, maxWX, maxWY, 52, (list) => {
      drawSpatialPropList(ctx, bank, list, minWX, minWY, maxWX, maxWY, treeWeight);
    });
  }

  ctx.restore();
}

/**
 * Draw subtle slow-drifting high-altitude cloud wisps across the map (fades out cleanly at combat zoom).
 */
export function drawDriftingClouds(
  ctx: CanvasRenderingContext2D,
  layer: LandscapeLayer,
  bank: LandscapeStampBank,
  zoom: number,
  nowMs: number,
  reducedMotion: boolean
): void {
  if (zoom > 2.2) return;
  const tSec = reducedMotion ? 0 : nowMs * 0.001;
  const img = bank.cloud_wisp;
  const zoomFade = zoom > 1.3 ? 1 - (zoom - 1.3) / 0.9 : 1;
  ctx.save();
  for (let i = 0; i < layer.clouds.length; i++) {
    const c = layer.clouds[i];
    const cx = ((c.baseX + tSec * c.speedX) % (layer.width + 260)) - 130;
    const cy = c.baseY + Math.sin(tSec * 0.07 + c.phase) * 14 * c.speedY;
    const dw = img.width * c.scale;
    const dh = img.height * c.scale;
    ctx.globalAlpha = c.alpha * zoomFade;
    ctx.drawImage(img, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
  }
  ctx.restore();
}
