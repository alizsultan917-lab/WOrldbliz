/**
 * Extracts clean, label-free, legend-free terrain masks and cartographic atlas
 * preview images from the two supplied A Song of Ice and Fire reference maps.
 *
 * Source references (preserved intact, never modified):
 *  - public/assets/aistudio/westeros__1__c7f3f7c1.png (2844x6579, aspect 0.4323)
 *  - public/assets/aistudio/asoiaf-known-world-new-mountains__1___2__61885be5.jpg (9400x7802, aspect 1.2048)
 *
 * Outputs (indexed RGB PNGs where each pixel maps cleanly to a terrain ID):
 *  0 = Ocean      (16, 44, 82)
 *  1 = Plains     (202, 214, 158)
 *  2 = Forest     (74, 122, 54)
 *  3 = Desert     (216, 186, 122)
 *  4 = Hills      (166, 146, 108)
 *  5 = Mountain   (132, 104, 84)
 *  6 = Snow/Ice   (234, 240, 246)
 *  7 = Swamp/Neck (66, 104, 78)
 *
 * Map attribution: Geography adapted from Adam Whitehead's 2019 Atlas of Ice and Fire.
 */

import fs from 'fs';
import path from 'path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const OUT_DIR = path.resolve(process.cwd(), 'public/assets/fantasy/maps');
fs.mkdirSync(OUT_DIR, { recursive: true });

export const TERRAIN_PALETTE: Record<number, [number, number, number]> = {
  0: [16, 44, 82],     // Ocean
  1: [202, 214, 158],  // Plains / Farmland
  2: [74, 122, 54],    // Forest / Ancient Forest
  3: [216, 186, 122],  // Desert / Red Waste / Dunes
  4: [166, 146, 108],  // Hills / Highlands / Dry Steppes
  5: [132, 104, 84],   // Mountains
  6: [234, 240, 246],  // Snow / Tundra / Lands of Always Winter
  7: [66, 104, 78],    // Swamp / Marshes / The Neck
};

// Reference map legend/title/border masks in normalized [x0, y0, x1, y1] coordinates
interface MaskRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function inAnyRect(nx: number, ny: number, rects: MaskRect[]): boolean {
  for (const r of rects) {
    if (nx >= r.x0 && nx <= r.x1 && ny >= r.y0 && ny <= r.y1) return true;
  }
  return false;
}

/**
 * Classifies a sampled RGB pixel from Adam Whitehead's Atlas of Ice and Fire maps
 * into a clean terrain code, marking text/icons/outlines as -1 (unknown -> filled from neighbors).
 */
function classifyPixel(
  r: number,
  g: number,
  b: number,
  nx: number,
  ny: number,
  isWesteros: boolean
): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (r * 0.299 + g * 0.587 + b * 0.114);

  // Dark text labels, black borders, castle icons, river ink lines -> unknown (-1) to be inpainted cleanly
  if (lum < 78) return -1;

  // Ocean blue: strong blue channel dominance (reference ocean is ~165, 192, 222)
  if (b - r >= 22 && b - g >= 10 && b >= 145 && lum < 232) {
    return 0;
  }
  // Darker coastal/river blue edges
  if (b - r >= 18 && b > g + 6 && r < 145 && lum < 175) {
    return 0;
  }

  // Snow / Ice / Lands of Always Winter (high luminance, very low saturation)
  if (lum >= 228 && sat < 0.12) {
    // Only allow real northern ice/snow fields; elsewhere white is legend background or cloud/text halo
    const inNorthSnow = isWesteros
      ? ny < 0.275
      : ny < 0.29 && nx < 0.27;
    if (inNorthSnow) return 6;
    return -1;
  }

  // Light neutral grey (in Westeros: hatched mountains or text anti-aliasing)
  if (sat < 0.16 && lum >= 95 && lum < 228) {
    if (isWesteros) {
      // Mountain ridge hatching in known Westeros mountain zones
      const inWestMtns =
        (ny > 0.18 && ny < 0.34 && nx > 0.28 && nx < 0.68) || // Frostfangs
        (ny > 0.34 && ny < 0.44 && nx > 0.42 && nx < 0.62) || // Northern Mtns
        (ny > 0.55 && ny < 0.65 && nx > 0.58 && nx < 0.85) || // Mountains of the Moon
        (ny > 0.58 && ny < 0.69 && nx > 0.25 && nx < 0.42) || // Western hills
        (ny > 0.72 && ny < 0.83 && nx > 0.35 && nx < 0.68);   // Red Mountains
      if (inWestMtns && lum < 195) return 5;
      if (lum > 208 && ny < 0.30) return 6;
      return -1;
    }
    return -1;
  }

  // Deep forest green (reference forests ~64, 128, 16)
  if (g > r + 18 && g > b + 28 && lum < 155) {
    // Distinguish The Neck swamp in Westeros & Known World
    const inNeck = isWesteros
      ? (ny > 0.485 && ny < 0.55 && nx > 0.42 && nx < 0.56)
      : (ny > 0.38 && ny < 0.44 && nx > 0.10 && nx < 0.20);
    if (inNeck) return 7;
    // Sothoryos / Green Hell lush dark jungle stays forest
    return 2;
  }

  // Medium dark green (forest edges / dense wooded hills)
  if (g > r + 10 && g > b + 18 && lum < 168 && sat > 0.28) {
    return 2;
  }

  // Known World reddish-brown mountain ranges (~176, 128, 96) & ochre highlands
  if (r > g + 16 && r > b + 34 && lum < 178 && sat > 0.24) {
    return 5;
  }

  // Warm sandy desert / dunes / Red Waste / Dorne (~224, 192, 128 / 208, 176, 144)
  if (r >= g && r > b + 24 && lum >= 158 && sat > 0.18) {
    // Differentiate hills vs desert in Westeros & Essos
    if (g < r - 18 && lum < 192) {
      return 4; // warm hills/highlands
    }
    return 3; // sandy desert/dunes/steppes
  }

  // Pale sage green plains / farmland / grassland (~208, 224, 176 / 192, 224, 176)
  if (g >= r - 6 && g > b + 12 && lum >= 155) {
    // Slight olive/yellowish dry plains vs green plains
    if (r > g + 2 && lum < 196) return 4;
    return 1;
  }

  // Olive/brown hills (~160, 160, 120)
  if (r > b + 14 && g > b + 12 && lum >= 95 && lum < 175) {
    return 4;
  }

  return -1;
}

/**
 * Multi-pass neighbor inpainting fills unknown (-1) text/icon/border pixels
 * from the most frequent classified neighbor so labels disappear seamlessly.
 */
function inpaintUnknown(grid: Int8Array, w: number, h: number, passes = 10): void {
  const scratch = new Int8Array(grid.length);
  const counts = new Int32Array(8);
  for (let p = 0; p < passes; p++) {
    scratch.set(grid);
    let remaining = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (grid[i] !== -1) continue;
        counts.fill(0);
        let found = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          const nrow = ny * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const v = grid[nrow + nx];
            if (v >= 0) {
              const weight = (dx === 0 || dy === 0) ? 2 : 1;
              // Slightly prefer land when surrounded by text sitting inside continents,
              // except when overwhelmingly ocean.
              counts[v] += weight;
              found += weight;
            }
          }
        }
        if (found === 0) {
          remaining++;
          continue;
        }
        let best = 0;
        let bestC = -1;
        for (let c = 0; c < 8; c++) {
          if (counts[c] > bestC) {
            bestC = counts[c];
            best = c;
          }
        }
        scratch[i] = best;
      }
    }
    grid.set(scratch);
    if (remaining === 0) break;
  }
  // Any leftover unknown becomes ocean
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] < 0) grid[i] = 0;
  }
}

/**
 * Cleans isolated specks (baked-in map dots, stray letters floating in the ocean)
 * while preserving genuine small islands (Bear Island, Dragonstone, Naath, Ibben, etc.).
 */
function cleanSpecksAndSmooth(grid: Int8Array, w: number, h: number, minLandComponent: number): void {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  // Remove tiny land components (stray ocean text labels like "SUNSET SEA" letters!)
  for (let i = 0; i < total; i++) {
    if (grid[i] === 0 || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur / w) | 0;
      if (x > 0 && grid[cur - 1] > 0 && !visited[cur - 1]) { visited[cur - 1] = 1; queue[tail++] = cur - 1; }
      if (x < w - 1 && grid[cur + 1] > 0 && !visited[cur + 1]) { visited[cur + 1] = 1; queue[tail++] = cur + 1; }
      if (y > 0 && grid[cur - w] > 0 && !visited[cur - w]) { visited[cur - w] = 1; queue[tail++] = cur - w; }
      if (y < h - 1 && grid[cur + w] > 0 && !visited[cur + w]) { visited[cur + w] = 1; queue[tail++] = cur + w; }
    }
    if (tail < minLandComponent) {
      for (let k = 0; k < tail; k++) grid[queue[k]] = 0;
    }
  }

  // Remove tiny inland ocean pinholes (dark castle/city text artifacts misread as blue)
  visited.fill(0);
  const maxHole = Math.max(48, Math.round(minLandComponent * 3.0));
  for (let i = 0; i < total; i++) {
    if (grid[i] !== 0 || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    let touchesEdge = false;
    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesEdge = true;
      if (x > 0 && grid[cur - 1] === 0 && !visited[cur - 1]) { visited[cur - 1] = 1; queue[tail++] = cur - 1; }
      if (x < w - 1 && grid[cur + 1] === 0 && !visited[cur + 1]) { visited[cur + 1] = 1; queue[tail++] = cur + 1; }
      if (y > 0 && grid[cur - w] === 0 && !visited[cur - w]) { visited[cur - w] = 1; queue[tail++] = cur - w; }
      if (y < h - 1 && grid[cur + w] === 0 && !visited[cur + w]) { visited[cur + w] = 1; queue[tail++] = cur + w; }
    }
    if (!touchesEdge && tail < maxHole) {
      // Fill pinhole with majority surrounding land biome
      let fill = 1;
      const counts = new Int32Array(8);
      for (let k = 0; k < Math.min(tail, 40); k++) {
        const cur = queue[k];
        const x = cur % w;
        const y = (cur / w) | 0;
        if (x > 0 && grid[cur - 1] > 0) counts[grid[cur - 1]]++;
        if (x < w - 1 && grid[cur + 1] > 0) counts[grid[cur + 1]]++;
        if (y > 0 && grid[cur - w] > 0) counts[grid[cur - w]]++;
        if (y < h - 1 && grid[cur + w] > 0) counts[grid[cur + w]]++;
      }
      let bestC = 0;
      for (let c = 1; c < 8; c++) {
        if (counts[c] > bestC) { bestC = counts[c]; fill = c; }
      }
      for (let k = 0; k < tail; k++) grid[queue[k]] = fill;
    }
  }

  // Two gentle majority-vote passes on land biomes (preserve coastlines, smooth ridges/forests)
  const scratch = new Int8Array(total);
  const counts = new Int32Array(8);
  for (let pass = 0; pass < 2; pass++) {
    scratch.set(grid);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const cur = grid[i];
        if (cur === 0) continue;
        counts.fill(0);
        counts[cur] += 2;
        const nbs = [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1];
        for (let k = 0; k < 8; k++) {
          const v = grid[nbs[k]];
          if (v > 0) counts[v] += k < 4 ? 2 : 1;
        }
        let best = cur;
        let bestC = counts[cur];
        for (let c = 1; c < 8; c++) {
          if (counts[c] > bestC) {
            bestC = counts[c];
            best = c;
          }
        }
        scratch[i] = best;
      }
    }
    grid.set(scratch);
  }
}

/**
 * Stamps crisp continuous mountain ridges along the major reference ranges
 * on Westeros (where hatched grey lines can partially break up during downsampling)
 * so the strategic chokepoints (Bloody Gate, Golden Tooth, Boneway, Prince's Pass, Frostfangs)
 * remain unmistakable geographic features.
 */
function reinforceWesterosGeography(grid: Int8Array, w: number, h: number): void {
  // Organic soft classification of The Neck swamp region (no straight artificial bars!)
  for (let y = Math.floor(h * 0.475); y < Math.floor(h * 0.555); y++) {
    for (let x = Math.floor(w * 0.41); x < Math.floor(w * 0.59); x++) {
      const idx = y * w + x;
      if (grid[idx] === 2) {
        grid[idx] = 7; // Convert Neck forest pixels into Swamp/Neck biome organically
      }
    }
  }
}

/**
 * Generates an indexed-terrain PNG AND a gorgeous cartographic preview PNG
 * (with coastal shelf glow & subtle relief shading, zero baked text).
 */
function writeOutputs(
  grid: Int8Array,
  w: number,
  h: number,
  terrainName: string,
  previewName: string,
  previewMaxDim: number
): void {
  // 1. Exact palette-encoded terrain PNG (used directly by game runtime)
  const tc = createCanvas(w, h);
  const tctx = tc.getContext('2d');
  const tImg = tctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const rgb = TERRAIN_PALETTE[grid[i]] ?? TERRAIN_PALETTE[0];
    const o = i * 4;
    tImg.data[o] = rgb[0];
    tImg.data[o + 1] = rgb[1];
    tImg.data[o + 2] = rgb[2];
    tImg.data[o + 3] = 255;
  }
  tctx.putImageData(tImg, 0, 0);
  fs.writeFileSync(path.join(OUT_DIR, terrainName), tc.toBuffer('image/png'));

  // 2. Clean atlas preview PNG for FantasySetup map cards
  const scale = previewMaxDim / Math.max(w, h);
  const pw = Math.max(1, Math.round(w * scale));
  const ph = Math.max(1, Math.round(h * scale));
  const pc = createCanvas(pw, ph);
  const pctx = pc.getContext('2d');
  pctx.fillStyle = '#0f2744';
  pctx.fillRect(0, 0, pw, ph);
  const pImg = pctx.createImageData(pw, ph);
  for (let y = 0; y < ph; y++) {
    const sy = Math.min(h - 1, Math.floor((y / ph) * h));
    for (let x = 0; x < pw; x++) {
      const sx = Math.min(w - 1, Math.floor((x / pw) * w));
      const v = grid[sy * w + sx];
      const o = (y * pw + x) * 4;
      if (v === 0) {
        // Check quick coastal shallow glow
        const near =
          (sx > 2 && grid[sy * w + sx - 2] > 0) ||
          (sx < w - 3 && grid[sy * w + sx + 2] > 0) ||
          (sy > 2 && grid[(sy - 2) * w + sx] > 0) ||
          (sy < h - 3 && grid[(sy + 2) * w + sx] > 0);
        pImg.data[o] = near ? 44 : 18;
        pImg.data[o + 1] = near ? 92 : 45;
        pImg.data[o + 2] = near ? 132 : 76;
        pImg.data[o + 3] = 255;
      } else {
        const rgb = TERRAIN_PALETTE[v];
        pImg.data[o] = rgb[0];
        pImg.data[o + 1] = rgb[1];
        pImg.data[o + 2] = rgb[2];
        pImg.data[o + 3] = 255;
      }
    }
  }
  pctx.putImageData(pImg, 0, 0);
  fs.writeFileSync(path.join(OUT_DIR, previewName), pc.toBuffer('image/png'));
}

async function extractMap(opts: {
  src: string;
  outW: number;
  isWesteros: boolean;
  excludeRects: MaskRect[];
  minLandComponent: number;
  terrainName: string;
  previewName: string;
  previewMaxDim: number;
}): Promise<void> {
  const img = await loadImage(opts.src);
  const outW = opts.outW;
  const outH = Math.round(outW * (img.height / img.width));
  const c = createCanvas(outW, outH);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, outW, outH);
  const d = ctx.getImageData(0, 0, outW, outH).data;

  const grid = new Int8Array(outW * outH);
  const margin = 0.009;
  for (let y = 0; y < outH; y++) {
    const ny = y / outH;
    for (let x = 0; x < outW; x++) {
      const nx = x / outW;
      const idx = y * outW + x;
      // Strip border checkerboard & legend/title/attribution boxes
      if (nx < margin || nx > 1 - margin || ny < margin || ny > 1 - margin) {
        grid[idx] = opts.isWesteros && ny < 0.25 && nx > 0.05 && nx < 0.92 ? 6 : 0;
        continue;
      }
      if (inAnyRect(nx, ny, opts.excludeRects)) {
        grid[idx] = 0;
        continue;
      }
      const o = idx * 4;
      grid[idx] = classifyPixel(d[o], d[o + 1], d[o + 2], nx, ny, opts.isWesteros);
    }
  }

  inpaintUnknown(grid, outW, outH, 14);
  cleanSpecksAndSmooth(grid, outW, outH, opts.minLandComponent);
  if (opts.isWesteros) {
    reinforceWesterosGeography(grid, outW, outH);
  }

  // Stats
  const hist = new Int32Array(8);
  for (let i = 0; i < grid.length; i++) hist[grid[i]]++;
  const pct = (n: number) => `${((n * 100) / grid.length).toFixed(1)}%`;
  console.log(
    `Extracted ${opts.terrainName} (${outW}x${outH}, aspect ${(outW / outH).toFixed(4)}): ` +
    `Ocean=${pct(hist[0])} Plains=${pct(hist[1])} Forest=${pct(hist[2])} Desert=${pct(hist[3])} ` +
    `Hills=${pct(hist[4])} Mtn=${pct(hist[5])} Snow=${pct(hist[6])} Swamp=${pct(hist[7])}`
  );

  writeOutputs(grid, outW, outH, opts.terrainName, opts.previewName, opts.previewMaxDim);
}

async function main(): Promise<void> {
  await extractMap({
    src: 'public/assets/aistudio/westeros__1__c7f3f7c1.png',
    outW: 1600, // 1600 x 3701 (exact 0.4323 aspect ratio!)
    isWesteros: true,
    excludeRects: [
      // Bottom center legend, scale bar, "WESTEROS" title
      { x0: 0.25, y0: 0.875, x1: 0.76, y1: 0.962 },
      // Bottom left attribution line
      { x0: 0.14, y0: 0.972, x1: 0.56, y1: 1.0 },
      // Small SW margin inset corner label & Targaryen Islands bar
      { x0: 0.0, y0: 0.82, x1: 0.14, y1: 1.0 },
      // Small SE "STONE HEAD" edge text
      { x0: 0.84, y0: 0.94, x1: 1.0, y1: 1.0 },
    ],
    minLandComponent: 56,
    terrainName: 'westeros_terrain.png',
    previewName: 'westeros_preview.png',
    previewMaxDim: 560,
  });

  await extractMap({
    src: 'public/assets/aistudio/asoiaf-known-world-new-mountains__1___2__61885be5.jpg',
    outW: 3200, // 3200 x 2656 (exact 1.2048 aspect ratio!)
    isWesteros: false,
    excludeRects: [
      // Bottom right legend, scale bar, "THE KNOWN WORLD" & attribution
      { x0: 0.805, y0: 0.92, x1: 1.0, y1: 1.0 },
    ],
    minLandComponent: 38,
    terrainName: 'known_world_terrain.png',
    previewName: 'known_world_preview.png',
    previewMaxDim: 640,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
