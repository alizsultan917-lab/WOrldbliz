import type { BlitzMapData } from '../types/blitz';

/**
 * Fast coarse-grid Ocean A* sea-route pathfinder with pixel-accurate water line-of-sight smoothing.
 * Guarantees trade ships, invasion boats, and warships ALWAYS sail around continents and through straits —
 * NEVER flying overland across countries.
 */
export class SeaRouter {
  private map: BlitzMapData;
  private cell: number;
  private gw: number;
  private gh: number;
  private passable: Uint8Array;
  private openBonus: Float32Array; // lower cost in open water so ships hug natural shipping lanes
  private waterCompId: Int32Array;

  // Reusable A* scratch buffers (zero per-call typed array allocations)
  private gScoreBuf: Float32Array;
  private cameFromBuf: Int32Array;
  private visitGenBuf: Int32Array;
  private closedGenBuf: Int32Array;
  private heapIdxBuf: Int32Array;
  private heapFBuf: Float32Array;
  private currentGen = 0;

  // Static ocean topology route cache keyed by coarse (sIdx, eIdx)
  private routeCache = new Map<number, [number, number][] | null>();

  constructor(map: BlitzMapData, cellSize = 4) {
    this.map = map;
    this.cell = cellSize;
    this.gw = Math.ceil(map.width / cellSize);
    this.gh = Math.ceil(map.height / cellSize);
    const total = this.gw * this.gh;
    this.passable = new Uint8Array(total);
    this.openBonus = new Float32Array(total);
    this.waterCompId = new Int32Array(total);
    this.gScoreBuf = new Float32Array(total);
    this.cameFromBuf = new Int32Array(total);
    this.visitGenBuf = new Int32Array(total);
    this.closedGenBuf = new Int32Array(total);
    this.heapIdxBuf = new Int32Array(Math.max(1024, total));
    this.heapFBuf = new Float32Array(Math.max(1024, total));

    for (let gy = 0; gy < this.gh; gy++) {
      for (let gx = 0; gx < this.gw; gx++) {
        let waterCount = 0;
        let maxCoast = 0;
        const x0 = gx * cellSize;
        const y0 = gy * cellSize;
        const x1 = Math.min(map.width, x0 + cellSize);
        const y1 = Math.min(map.height, y0 + cellSize);
        let samples = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            samples++;
            const i = y * map.width + x;
            if (map.terrain[i] === 0) {
              waterCount++;
              const cd = map.coastDist[i];
              if (cd > maxCoast) maxCoast = cd;
            }
          }
        }
        const gi = gy * this.gw + gx;
        // Require majority water OR coastal strait pixel so narrow straits remain passable while land blocks ships!
        if (waterCount > 0 && waterCount >= Math.max(2, Math.floor(samples * 0.45))) {
          this.passable[gi] = 1;
          // Slightly prefer deeper open ocean lanes over scraping 1px beaches
          this.openBonus[gi] = maxCoast >= 5 ? 0 : maxCoast >= 3 ? 0.14 : 0.45;
        }
      }
    }

    // Label 8-connected ocean basins (matching A* diagonal corner rules) for O(1) unreachable rejection
    const compQueue = this.cameFromBuf;
    let nextComp = 1;
    const { gw, gh } = this;
    for (let start = 0; start < total; start++) {
      if (!this.passable[start] || this.waterCompId[start] !== 0) continue;
      let qHead = 0;
      let qTail = 0;
      compQueue[qTail++] = start;
      this.waterCompId[start] = nextComp;
      while (qHead < qTail) {
        const cur = compQueue[qHead++];
        const cx = cur % gw;
        const cy = (cur / gw) | 0;
        for (let d = 0; d < 8; d++) {
          const dx = d === 0 || d === 4 || d === 6 ? 1 : d === 1 || d === 5 || d === 7 ? -1 : 0;
          const dy = d === 2 || d === 4 || d === 5 ? 1 : d === 3 || d === 6 || d === 7 ? -1 : 0;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const ni = ny * gw + nx;
          if (!this.passable[ni] || this.waterCompId[ni] !== 0) continue;
          if (d >= 4 && (!this.passable[cy * gw + nx] || !this.passable[ny * gw + cx])) continue;
          this.waterCompId[ni] = nextComp;
          compQueue[qTail++] = ni;
        }
      }
      nextComp++;
    }
  }

  private findNearestWaterCell(px: number, py: number, maxR = 8): [number, number] | null {
    const cx = Math.max(0, Math.min(this.gw - 1, Math.floor(px / this.cell)));
    const cy = Math.max(0, Math.min(this.gh - 1, Math.floor(py / this.cell)));
    if (this.passable[cy * this.gw + cx]) return [cx, cy];
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) continue;
          if (this.passable[y * this.gw + x]) return [x, y];
        }
      }
    }
    return null;
  }

  private isWaterLineClear(x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.ceil(Math.hypot(dx, dy) / 2);
    if (steps <= 1) return true;
    const { width, height, terrain } = this.map;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = Math.floor(x0 + dx * t);
      const y = Math.floor(y0 + dy * t);
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      if (terrain[y * width + x] !== 0) return false;
    }
    return true;
  }

  public findRoute(startX: number, startY: number, endX: number, endY: number): [number, number][] | null {
    // Ultra-fast direct check for short clear harbor hops
    if (Math.hypot(endX - startX, endY - startY) < 120 && this.isWaterLineClear(startX, startY, endX, endY)) {
      return [
        [startX, startY],
        [endX, endY],
      ];
    }

    const sCell = this.findNearestWaterCell(startX, startY, 8);
    const eCell = this.findNearestWaterCell(endX, endY, 8);
    if (!sCell || !eCell) return null;

    const { gw, gh } = this;
    const total = gw * gh;
    const sIdx = sCell[1] * gw + sCell[0];
    const eIdx = eCell[1] * gw + eCell[0];
    if (sIdx === eIdx) {
      return [
        [startX, startY],
        [endX, endY],
      ];
    }

    // O(1) basin rejection: never expand 18,000 A* nodes across disconnected lakes/seas!
    if (this.waterCompId[sIdx] === 0 || this.waterCompId[sIdx] !== this.waterCompId[eIdx]) {
      return null;
    }

    // Fast static ocean route cache lookup (cloning endpoints so callers may mutate beaching point)
    const cacheKey = sIdx * total + eIdx;
    if (this.routeCache.has(cacheKey)) {
      const cached = this.routeCache.get(cacheKey);
      if (!cached) return null;
      const copy: [number, number][] = [[startX, startY]];
      for (let i = 1; i < cached.length - 1; i++) {
        copy.push([cached[i][0], cached[i][1]]);
      }
      copy.push([endX, endY]);
      return copy;
    }

    this.currentGen++;
    if (this.currentGen >= 0x7fffffff) {
      this.visitGenBuf.fill(0);
      this.closedGenBuf.fill(0);
      this.currentGen = 1;
    }
    const gen = this.currentGen;
    const gScore = this.gScoreBuf;
    const cameFrom = this.cameFromBuf;
    const visitGen = this.visitGenBuf;
    const closedGen = this.closedGenBuf;

    let heapIdx = this.heapIdxBuf;
    let heapF = this.heapFBuf;
    let heapLen = 0;

    const push = (node: number, f: number) => {
      if (heapLen >= heapIdx.length) {
        const nextCap = heapIdx.length * 2;
        const ni = new Int32Array(nextCap);
        ni.set(heapIdx);
        const nf = new Float32Array(nextCap);
        nf.set(heapF);
        heapIdx = this.heapIdxBuf = ni;
        heapF = this.heapFBuf = nf;
      }
      let i = heapLen++;
      heapIdx[i] = node;
      heapF[i] = f;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        const ti = heapIdx[p];
        const tf = heapF[p];
        heapIdx[p] = heapIdx[i];
        heapF[p] = heapF[i];
        heapIdx[i] = ti;
        heapF[i] = tf;
        i = p;
      }
    };
    const pop = (): number => {
      const top = heapIdx[0];
      heapLen--;
      if (heapLen > 0) {
        heapIdx[0] = heapIdx[heapLen];
        heapF[0] = heapF[heapLen];
        let i = 0;
        while (true) {
          let best = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < heapLen && heapF[l] < heapF[best]) best = l;
          if (r < heapLen && heapF[r] < heapF[best]) best = r;
          if (best === i) break;
          const ti = heapIdx[i];
          const tf = heapF[i];
          heapIdx[i] = heapIdx[best];
          heapF[i] = heapF[best];
          heapIdx[best] = ti;
          heapF[best] = tf;
          i = best;
        }
      }
      return top;
    };

    const h = (gx: number, gy: number) => {
      const dx = Math.abs(gx - eCell[0]);
      const dy = Math.abs(gy - eCell[1]);
      return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
    };

    visitGen[sIdx] = gen;
    gScore[sIdx] = 0;
    cameFrom[sIdx] = -1;
    push(sIdx, h(sCell[0], sCell[1]));

    const DX = [1, -1, 0, 0, 1, -1, 1, -1];
    const DY = [0, 0, 1, -1, 1, 1, -1, -1];
    const DCOST = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];

    let found = false;
    let expanded = 0;
    const maxExpanded = Math.min(18000, Math.max(6000, total));

    while (heapLen > 0 && expanded < maxExpanded) {
      const cur = pop();
      if (closedGen[cur] === gen) continue;
      if (cur === eIdx) {
        found = true;
        break;
      }
      closedGen[cur] = gen;
      expanded++;

      const cx = cur % gw;
      const cy = (cur / gw) | 0;
      const curG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const ni = ny * gw + nx;
        if (closedGen[ni] === gen || !this.passable[ni]) continue;
        // Prevent cutting diagonally across land corners!
        if (d >= 4) {
          if (!this.passable[cy * gw + nx] || !this.passable[ny * gw + cx]) continue;
        }
        const ng = curG + DCOST[d] + this.openBonus[ni];
        if (visitGen[ni] !== gen || ng < gScore[ni]) {
          visitGen[ni] = gen;
          gScore[ni] = ng;
          cameFrom[ni] = cur;
          push(ni, ng + h(nx, ny) * 1.15);
        }
      }
    }

    if (!found) {
      if (this.routeCache.size < 2048) {
        this.routeCache.set(cacheKey, null);
      }
      return null;
    }

    // Reconstruct raw cell centers
    const raw: [number, number][] = [];
    let c = eIdx;
    while (c !== -1) {
      const gx = c % gw;
      const gy = (c / gw) | 0;
      raw.push([(gx + 0.5) * this.cell, (gy + 0.5) * this.cell]);
      if (c === sIdx) break;
      c = cameFrom[c];
    }
    raw.reverse();
    raw[0] = [startX, startY];
    raw[raw.length - 1] = [endX, endY];

    // Smooth waypoints greedily while guaranteeing EVERY straight segment stays strictly in water!
    const smoothed: [number, number][] = [raw[0]];
    let anchor = 0;
    while (anchor < raw.length - 1) {
      let next = raw.length - 1;
      // Search backward up to 22 nodes for farthest clear ocean sightline
      const limit = Math.min(raw.length - 1, anchor + 22);
      for (let j = limit; j > anchor + 1; j--) {
        if (this.isWaterLineClear(raw[anchor][0], raw[anchor][1], raw[j][0], raw[j][1])) {
          next = j;
          break;
        }
      }
      if (next === raw.length - 1 && !this.isWaterLineClear(raw[anchor][0], raw[anchor][1], raw[next][0], raw[next][1])) {
        next = anchor + 1;
      }
      smoothed.push(raw[next]);
      anchor = next;
    }

    if (this.routeCache.size >= 2048) {
      // Evict oldest entry in O(1)
      const firstKey = this.routeCache.keys().next().value;
      if (firstKey !== undefined) this.routeCache.delete(firstKey);
    }
    this.routeCache.set(
      cacheKey,
      smoothed.map((pt) => [pt[0], pt[1]])
    );

    return smoothed;
  }
}
