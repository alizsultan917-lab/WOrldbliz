import { BLITZ_ERAS } from '../../data/blitzEras';
import { BLITZ_COMBAT_CONFIG, BLITZ_GROWTH_CONFIG } from '../../config/blitzConfig';
import type { BlitzConfig, BlitzMapData, ExpansionWave, Nation, PlacedBuilding } from '../../types/blitz';
import type { NationDoctrineProfile } from '../../types/diplomacy';

/**
 * Connected frontier segment between nation `a` (attacker/observer) and neighbor `b` (>= 0 nation id).
 * Multiple disconnected borders between two empires yield separate `Front` entries so AI can launch
 * coordinated multi-front attacks and pincers.
 */
export interface Front {
  id: string; // deterministic `${a}->${b}#${segIdx}`
  a: number;
  b: number;
  cells: number[]; // flat ownerGrid indices of b's border cells adjacent to a
  length: number; // estimated pixel border length
  anchor: [number, number]; // representative click/seed target on b's border
  avgTerrainCost: number; // mean defenseModifier across cells
  bunkerCoverage: number; // 0..1 fraction of front within defender bunker/SAM radius
}

export interface TileCostCellInput {
  isFreeOrScorched: boolean;
  isTribe: boolean;
  terrainMod: number;
  hasBunker: boolean;
  resScale: number;
}

export interface TileCostOut {
  troopCost: number;
  defenderLoss: number;
}

/**
 * Single authoritative per-cell combat cost formula shared by `BlitzSimulation.stepWaves`
 * and `WorldModel.forecast` so AI predictions match real pixel combat mechanics.
 */
export function tileCost(
  attacker: { troops: number; attackBonus: number },
  defender: { troops: number; pixels: number; defenseBonus: number } | null,
  waveTroops: number,
  cell: TileCostCellInput,
  out: TileCostOut = { troopCost: 0, defenderLoss: 0 }
): TileCostOut {
  const atkBonus = Math.max(0.2, attacker.attackBonus);
  if (cell.isFreeOrScorched || !defender) {
    out.troopCost = (BLITZ_COMBAT_CONFIG.freeTileBaseCost * cell.resScale * cell.terrainMod) / atkBonus;
    out.defenderLoss = 0;
    return out;
  }
  if (cell.isTribe) {
    out.troopCost = (BLITZ_COMBAT_CONFIG.warTileBaseCost * cell.resScale * 1.15 * cell.terrainMod) / atkBonus;
    out.defenderLoss = Math.max(12, out.troopCost);
    return out;
  }
  const cellDefMod = cell.terrainMod * (cell.hasBunker ? BLITZ_COMBAT_CONFIG.bunkerDefenseMult : 1.0);
  const defDensity = Math.max(0.5, defender.troops / Math.max(1, defender.pixels));
  const defVsAtkRatio = Math.max(
    BLITZ_COMBAT_CONFIG.minTroopRatio,
    Math.min(BLITZ_COMBAT_CONFIG.maxTroopRatio, defender.troops / Math.max(1, attacker.troops + waveTroops))
  );
  const tileBaseCost =
    BLITZ_COMBAT_CONFIG.warTileBaseCost * cell.resScale + defDensity * BLITZ_COMBAT_CONFIG.defenderDensityWeight;
  out.troopCost = (tileBaseCost * cellDefMod * defender.defenseBonus * defVsAtkRatio) / atkBonus;
  out.defenderLoss = Math.min(defender.troops, tileBaseCost / Math.max(0.75, Math.min(1.5, defVsAtkRatio)));
  return out;
}

export interface ForecastResult {
  frontId: string;
  commitTroops: number;
  cellsTaken: number;
  troopsLost: number;
  defenderTroopsLost: number;
  secondsTaken: number;
  effectiveAttack: number;
  effectiveDefense: number;
  winProbability: number;
  buildingsAtRisk: number;
}

export interface ThreatAssessment {
  attackerId: number;
  targetId: number;
  etaSeconds: number;
  militaryPower: number;
  intent: number;
  availability: number;
  threat: number;
}

export interface WorldModelHost {
  map: BlitzMapData;
  config: BlitzConfig;
  ownerGrid: Int16Array;
  nations: Nation[];
  buildings: PlacedBuilding[];
  waves: ExpansionWave[];
  elapsedSeconds: number;
  getSlotRadius: (slot: 'bunker' | 'sam') => number;
  isSameOrAllied: (aId: number, bId: number) => boolean;
  isTruceActive: (aId: number, bId: number) => boolean;
  getActiveWarsWith: (nationId: number) => number[];
  getRelationStats: (fromId: number, toId: number) => { hostility: number; trust: number };
  getProfile: (nationId: number) => NationDoctrineProfile;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class WorldModel {
  public readonly coarseCellSize: number;
  public readonly gw: number;
  public readonly gh: number;
  private readonly coarseWater: Uint8Array;
  private readonly coarseLand: Uint8Array;
  private readonly coarseTerrainCost: Float32Array;
  private readonly coarseOwner: Int16Array;

  // etaMatrix[i * maxNations + j] in seconds (Infinity if disconnected)
  private etaMatrix: Float32Array;
  private maxNations: number;
  private dijkstraDirty: Uint8Array;
  private dijkstraCursor = 0;

  // Connected fronts per attacker nation id
  private frontsByNation = new Map<number, Front[]>();
  private frontsByPair = new Map<string, Front[]>();
  private frontsDirty = true;
  private lastFrontRebuildTime = -999;

  // Per-nation coastal cells index (ownerGrid indices that border ocean)
  private coastalMask: Uint8Array;
  private coastCellsByNation = new Map<number, number[]>();
  private coastDirty = new Set<number>();
  private allCoastsBuilt = false;

  // Reusable Dijkstra scratch buffers (zero per-call allocation!)
  private readonly distBuf: Float32Array;
  private readonly closedBuf: Uint8Array;
  private readonly heapNodes: Int32Array;
  private readonly heapDists: Float32Array;

  // Fitted steepness constant k for winProbability = 1 / (1 + exp(-k * ln(effAtk / effDef)))
  public static readonly FORECAST_WIN_K = 2.65;

  constructor(private readonly host: WorldModelHost) {
    const { width, height, terrain, defenseModifier } = host.map;
    // Target ~10k–14k coarse cells across all world sizes so Dijkstra always stays sub-millisecond
    const targetCells = 11_000;
    this.coarseCellSize = Math.max(8, Math.min(20, Math.round(Math.sqrt((width * height) / targetCells))));
    this.gw = Math.ceil(width / this.coarseCellSize);
    this.gh = Math.ceil(height / this.coarseCellSize);
    const total = this.gw * this.gh;

    this.coarseWater = new Uint8Array(total);
    this.coarseLand = new Uint8Array(total);
    this.coarseTerrainCost = new Float32Array(total);
    this.coarseOwner = new Int16Array(total);
    this.coarseOwner.fill(-1);

    for (let gy = 0; gy < this.gh; gy++) {
      const y0 = gy * this.coarseCellSize;
      const y1 = Math.min(height, y0 + this.coarseCellSize);
      for (let gx = 0; gx < this.gw; gx++) {
        const x0 = gx * this.coarseCellSize;
        const x1 = Math.min(width, x0 + this.coarseCellSize);
        let water = 0;
        let land = 0;
        let terrSum = 0;
        const step = Math.max(1, Math.floor(this.coarseCellSize / 3));
        for (let y = y0; y < y1; y += step) {
          const row = y * width;
          for (let x = x0; x < x1; x += step) {
            const idx = row + x;
            if (terrain[idx] === 0) {
              water++;
            } else {
              land++;
              terrSum += defenseModifier[idx] || 1.0;
            }
          }
        }
        const gi = gy * this.gw + gx;
        this.coarseLand[gi] = land > 0 ? 1 : 0;
        this.coarseWater[gi] = water > 0 && water >= Math.max(1, Math.floor((land + water) * 0.35)) ? 1 : 0;
        this.coarseTerrainCost[gi] = land > 0 ? terrSum / land : 1.0;
      }
    }

    this.maxNations = Math.max(32, host.nations.length + 4);
    this.etaMatrix = new Float32Array(this.maxNations * this.maxNations);
    this.etaMatrix.fill(Infinity);
    this.dijkstraDirty = new Uint8Array(this.maxNations);
    this.dijkstraDirty.fill(1);

    this.distBuf = new Float32Array(total);
    this.closedBuf = new Uint8Array(total);
    this.heapNodes = new Int32Array(total * 4);
    this.heapDists = new Float32Array(total * 4);

    // Static coastal terrain bitmask (any land pixel with >=1 cardinal ocean neighbor)
    this.coastalMask = new Uint8Array(width * height);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const i = row + x;
        if (terrain[i] === 0) continue;
        if (terrain[i - 1] === 0 || terrain[i + 1] === 0 || terrain[i - width] === 0 || terrain[i + width] === 0) {
          this.coastalMask[i] = 1;
        }
      }
    }
  }

  public notifyCellOwnerChanged(idx: number, prevOwner: number, nextOwner: number): void {
    this.frontsDirty = true;
    if (this.coastalMask[idx]) {
      if (prevOwner >= 0) this.coastDirty.add(prevOwner);
      if (nextOwner >= 0) this.coastDirty.add(nextOwner);
    }
    if (prevOwner >= 0 && prevOwner < this.maxNations) this.dijkstraDirty[prevOwner] = 1;
    if (nextOwner >= 0 && nextOwner < this.maxNations) this.dijkstraDirty[nextOwner] = 1;
  }

  public markAllDirty(): void {
    this.frontsDirty = true;
    this.allCoastsBuilt = false;
    this.dijkstraDirty.fill(1);
  }

  /**
   * Synchronize coarse owners & rebuild connected fronts + time-sliced Dijkstra ETA tables
   * within a tight per-frame time budget.
   */
  public tick(maxBudgetMs = 0.85, forceFull = false): void {
    const startMs = performance.now();
    this.ensureAllCoastsBuilt();

    if (
      forceFull ||
      (this.frontsDirty && this.host.elapsedSeconds - this.lastFrontRebuildTime >= 0.45) ||
      this.frontsByNation.size === 0
    ) {
      this.rebuildFronts();
    }

    const nCount = this.host.nations.length;
    if (nCount > this.maxNations) {
      this.maxNations = nCount + 8;
      this.etaMatrix = new Float32Array(this.maxNations * this.maxNations);
      this.etaMatrix.fill(Infinity);
      this.dijkstraDirty = new Uint8Array(this.maxNations);
      this.dijkstraDirty.fill(1);
    }

    // Refresh coarse ownership grid cheaply on demand when running Dijkstra updates
    let refreshedCoarse = false;
    const maxUpdates = forceFull ? nCount : 3;
    let updates = 0;

    for (let step = 0; step < nCount && updates < maxUpdates; step++) {
      const nid = (this.dijkstraCursor + step) % nCount;
      const nation = this.host.nations[nid];
      if (!nation || !nation.alive || nation.pixels <= 0) {
        this.dijkstraDirty[nid] = 0;
        continue;
      }
      if (!forceFull && !this.dijkstraDirty[nid]) continue;
      if (!refreshedCoarse) {
        this.syncCoarseOwners();
        refreshedCoarse = true;
      }
      this.runDijkstraForNation(nid);
      this.dijkstraDirty[nid] = 0;
      updates++;
      if (!forceFull && performance.now() - startMs >= maxBudgetMs) {
        this.dijkstraCursor = (nid + 1) % nCount;
        return;
      }
    }
    this.dijkstraCursor = (this.dijkstraCursor + 1) % Math.max(1, nCount);
  }

  private ensureAllCoastsBuilt(): void {
    if (!this.allCoastsBuilt) {
      this.coastCellsByNation.clear();
      const { ownerGrid, nations } = this.host;
      for (const n of nations) {
        if (n?.alive) this.coastCellsByNation.set(n.id, []);
      }
      const total = ownerGrid.length;
      for (let i = 0; i < total; i++) {
        if (!this.coastalMask[i]) continue;
        const o = ownerGrid[i];
        if (o >= 0) {
          let list = this.coastCellsByNation.get(o);
          if (!list) {
            list = [];
            this.coastCellsByNation.set(o, list);
          }
          list.push(i);
        }
      }
      this.coastDirty.clear();
      this.allCoastsBuilt = true;
      return;
    }

    if (this.coastDirty.size === 0) return;
    // Rebuild only dirty nations with coastal pixels inside bounded nation bounding sweep or full coastal pass
    const { width, height } = this.host.map;
    const { ownerGrid, nations } = this.host;
    for (const nid of this.coastDirty) {
      const n = nations[nid];
      if (!n || !n.alive) {
        this.coastCellsByNation.delete(nid);
        continue;
      }
      this.coastCellsByNation.set(nid, []);
    }
    // If many nations changed at once, a single linear sweep of coastalMask (tiny fast typed array check) updates all dirty owners
    if (this.coastDirty.size >= 3) {
      const dirtySet = this.coastDirty;
      for (let i = 0; i < ownerGrid.length; i++) {
        if (!this.coastalMask[i]) continue;
        const o = ownerGrid[i];
        if (o >= 0 && dirtySet.has(o)) {
          this.coastCellsByNation.get(o)?.push(i);
        }
      }
    } else {
      for (const nid of this.coastDirty) {
        const n = nations[nid];
        if (!n || !n.alive) continue;
        const list = this.coastCellsByNation.get(nid)!;
        const span = Math.min(width, Math.max(80, Math.ceil(Math.sqrt(Math.max(16, n.pixels)) * 3.8)));
        const x0 = Math.max(1, Math.floor(n.x - span));
        const x1 = Math.min(width - 2, Math.ceil(n.x + span));
        const y0 = Math.max(1, Math.floor(n.y - span));
        const y1 = Math.min(height - 2, Math.ceil(n.y + span));
        for (let y = y0; y <= y1; y++) {
          const row = y * width;
          for (let x = x0; x <= x1; x++) {
            const i = row + x;
            if (this.coastalMask[i] && ownerGrid[i] === nid) list.push(i);
          }
        }
        // Fallback if exclave lies outside centroid span
        if (list.length === 0) {
          for (let i = 0; i < ownerGrid.length; i++) {
            if (this.coastalMask[i] && ownerGrid[i] === nid) list.push(i);
          }
        }
      }
    }
    this.coastDirty.clear();
  }

  public getCoastalCells(nationId: number): number[] {
    this.ensureAllCoastsBuilt();
    return this.coastCellsByNation.get(nationId) ?? [];
  }

  /** Fast O(|coast|) lookup for closest coastal cell of `nationId` to target `(tx, ty)`. */
  public findClosestCoastCell(nationId: number, tx: number, ty: number): [number, number] | null {
    const cells = this.getCoastalCells(nationId);
    if (cells.length === 0) return null;
    const { width } = this.host.map;
    const stride = cells.length > 600 ? Math.ceil(cells.length / 400) : 1;
    let bestD2 = Infinity;
    let bestX = 0;
    let bestY = 0;
    for (let i = 0; i < cells.length; i += stride) {
      const idx = cells[i];
      const x = idx % width;
      const y = (idx / width) | 0;
      const d2 = (x - tx) * (x - tx) + (y - ty) * (y - ty);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = x;
        bestY = y;
      }
    }
    return bestD2 < Infinity ? [bestX, bestY] : null;
  }

  public rebuildFronts(): void {
    this.frontsByNation.clear();
    this.frontsByPair.clear();
    this.frontsDirty = false;
    this.lastFrontRebuildTime = this.host.elapsedSeconds;

    const { width, height, defenseModifier } = this.host.map;
    const { ownerGrid, nations, buildings } = this.host;
    const stride = width >= 2000 ? 3 : 2;

    // Pre-collect bunkers/SAMs per nation for fast bunkerCoverage calculation
    const bunkerR = this.host.getSlotRadius('bunker');
    const bunkerR2 = bunkerR * bunkerR;
    const defBldgByOwner = new Map<number, PlacedBuilding[]>();
    for (let bi = 0; bi < buildings.length; bi++) {
      const b = buildings[bi];
      if (b.type === 'bunker' || b.type === 'sam') {
        let list = defBldgByOwner.get(b.ownerId);
        if (!list) {
          list = [];
          defBldgByOwner.set(b.ownerId, list);
        }
        list.push(b);
      }
    }

    // Collect directed border contacts (attacker a -> defender cell idx of b)
    const rawByPair = new Map<string, number[]>();
    const pushBorder = (a: number, b: number, bCellIdx: number) => {
      if (a < 0 || b < 0 || a === b) return;
      if (!nations[a]?.alive || !nations[b]?.alive) return;
      const key = `${a}>${b}`;
      let list = rawByPair.get(key);
      if (!list) {
        list = [];
        rawByPair.set(key, list);
      }
      list.push(bCellIdx);
    };

    for (let y = stride; y < height - stride; y += stride) {
      const row = y * width;
      for (let x = stride; x < width - stride; x += stride) {
        const i = row + x;
        const o = ownerGrid[i];
        if (o < 0) continue;

        const rIdx = i + stride;
        const or = ownerGrid[rIdx];
        if (or >= 0 && or !== o) {
          pushBorder(o, or, rIdx);
          pushBorder(or, o, i);
        }
        const dIdx = i + stride * width;
        const od = ownerGrid[dIdx];
        if (od >= 0 && od !== o) {
          pushBorder(o, od, dIdx);
          pushBorder(od, o, i);
        }
      }
    }

    // Group each pair's border points into spatially connected front segments!
    const connectDist = stride * 6.5;
    const connectDist2 = connectDist * connectDist;

    for (const [key, pts] of rawByPair.entries()) {
      const sep = key.indexOf('>');
      const a = Number(key.slice(0, sep));
      const b = Number(key.slice(sep + 1));
      const n = pts.length;
      const visited = new Uint8Array(n);
      const defBldgs = defBldgByOwner.get(b);
      const pairFronts: Front[] = [];
      let segIdx = 0;

      for (let i = 0; i < n; i++) {
        if (visited[i]) continue;
        visited[i] = 1;
        const comp: number[] = [pts[i]];
        const q: number[] = [i];
        let head = 0;
        while (head < q.length) {
          const ci = q[head++];
          const cIdx = pts[ci];
          const cx = cIdx % width;
          const cy = (cIdx / width) | 0;
          for (let j = 0; j < n; j++) {
            if (visited[j]) continue;
            const jIdx = pts[j];
            const jx = jIdx % width;
            const jy = (jIdx / width) | 0;
            const dx = jx - cx;
            const dy = jy - cy;
            if (dx * dx + dy * dy <= connectDist2) {
              visited[j] = 1;
              q.push(j);
              comp.push(jIdx);
            }
          }
        }

        // Compute anchor (closest sampled cell to component median) & terrain/bunker stats
        let sx = 0;
        let sy = 0;
        let terrSum = 0;
        let bunkHits = 0;
        for (let k = 0; k < comp.length; k++) {
          const cIdx = comp[k];
          const cx = cIdx % width;
          const cy = (cIdx / width) | 0;
          sx += cx;
          sy += cy;
          terrSum += defenseModifier[cIdx] || 1.0;
          if (defBldgs) {
            for (let bi = 0; bi < defBldgs.length; bi++) {
              const bd = defBldgs[bi];
              const dx = bd.x - cx;
              const dy = bd.y - cy;
              if (dx * dx + dy * dy <= bunkerR2) {
                bunkHits++;
                break;
              }
            }
          }
        }
        const meanX = sx / comp.length;
        const meanY = sy / comp.length;
        let anchorIdx = comp[0];
        let bestAnchorD2 = Infinity;
        for (let k = 0; k < comp.length; k++) {
          const cIdx = comp[k];
          const cx = cIdx % width;
          const cy = (cIdx / width) | 0;
          const d2 = (cx - meanX) ** 2 + (cy - meanY) ** 2;
          if (d2 < bestAnchorD2) {
            bestAnchorD2 = d2;
            anchorIdx = cIdx;
          }
        }
        const anchor: [number, number] = [anchorIdx % width, (anchorIdx / width) | 0];

        const front: Front = {
          id: `${a}>${b}#${segIdx++}`,
          a,
          b,
          cells: comp,
          length: comp.length * stride,
          anchor,
          avgTerrainCost: terrSum / comp.length,
          bunkerCoverage: bunkHits / comp.length,
        };
        pairFronts.push(front);
      }

      // Sort largest connected front first so primary fronts have stable indices
      pairFronts.sort((f1, f2) => f2.length - f1.length);
      for (let k = 0; k < pairFronts.length; k++) {
        pairFronts[k].id = `${a}>${b}#${k}`;
      }
      this.frontsByPair.set(key, pairFronts);
      let nList = this.frontsByNation.get(a);
      if (!nList) {
        nList = [];
        this.frontsByNation.set(a, nList);
      }
      for (const f of pairFronts) nList.push(f);
    }
  }

  public getFrontsForNation(nationId: number): Front[] {
    if (this.frontsByNation.size === 0 && this.host.nations.some((n) => n?.alive)) {
      this.rebuildFronts();
    }
    return this.frontsByNation.get(nationId) ?? [];
  }

  public getFrontsBetween(a: number, b: number): Front[] {
    if (this.frontsByNation.size === 0 && this.host.nations.some((n) => n?.alive)) {
      this.rebuildFronts();
    }
    return this.frontsByPair.get(`${a}>${b}`) ?? [];
  }

  private syncCoarseOwners(): void {
    const { width, height } = this.host.map;
    const { ownerGrid } = this.host;
    const cs = this.coarseCellSize;
    const half = cs >> 1;
    for (let gy = 0; gy < this.gh; gy++) {
      const py = Math.min(height - 1, gy * cs + half);
      const row = py * width;
      const gRow = gy * this.gw;
      for (let gx = 0; gx < this.gw; gx++) {
        const gi = gRow + gx;
        if (!this.coarseLand[gi]) {
          this.coarseOwner[gi] = -2;
          continue;
        }
        const px = Math.min(width - 1, gx * cs + half);
        this.coarseOwner[gi] = ownerGrid[row + px];
      }
    }
  }

  /**
   * Multi-source Dijkstra over the coarse map grid from all border/coastal cells of `srcNationId`.
   * Computes exact travel time `eta(srcNationId, targetNationId)` in seconds (both land and sea legs).
   */
  private runDijkstraForNation(srcId: number): void {
    const { gw, gh, coarseCellSize: cs } = this;
    const total = gw * gh;
    const dist = this.distBuf;
    const closed = this.closedBuf;
    dist.fill(1e9);
    closed.fill(0);

    let heapLen = 0;
    const push = (node: number, d: number) => {
      let i = heapLen++;
      this.heapNodes[i] = node;
      this.heapDists[i] = d;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.heapDists[p] <= this.heapDists[i]) break;
        const tn = this.heapNodes[p];
        const td = this.heapDists[p];
        this.heapNodes[p] = this.heapNodes[i];
        this.heapDists[p] = this.heapDists[i];
        this.heapNodes[i] = tn;
        this.heapDists[i] = td;
        i = p;
      }
    };
    const pop = (): number => {
      const top = this.heapNodes[0];
      heapLen--;
      if (heapLen > 0) {
        this.heapNodes[0] = this.heapNodes[heapLen];
        this.heapDists[0] = this.heapDists[heapLen];
        let i = 0;
        while (true) {
          let best = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < heapLen && this.heapDists[l] < this.heapDists[best]) best = l;
          if (r < heapLen && this.heapDists[r] < this.heapDists[best]) best = r;
          if (best === i) break;
          const tn = this.heapNodes[i];
          const td = this.heapDists[i];
          this.heapNodes[i] = this.heapNodes[best];
          this.heapDists[i] = this.heapDists[best];
          this.heapNodes[best] = tn;
          this.heapDists[best] = td;
          i = best;
        }
      }
      return top;
    };

    const src = this.host.nations[srcId];
    const eraSpeed = BLITZ_ERAS[this.host.config.startingEra].boatSpeed;
    const boatPxPerSec = Math.max(24, eraSpeed * 42 * (this.host.map.width / 1280));
    const seaSecPerCell = cs / boatPxPerSec;
    const landBaseSecPerCell = cs / 18; // ~18 px/sec front advance average

    // Multi-source seed from all coarse cells belonging to srcId (or its centroid if tiny)
    let seedCount = 0;
    for (let gi = 0; gi < total; gi++) {
      if (this.coarseOwner[gi] === srcId) {
        dist[gi] = 0;
        push(gi, 0);
        seedCount++;
      }
    }
    if (seedCount === 0 && src) {
      const gx = clamp(Math.floor(src.x / cs), 0, gw - 1);
      const gy = clamp(Math.floor(src.y / cs), 0, gh - 1);
      const gi = gy * gw + gx;
      dist[gi] = 0;
      push(gi, 0);
    }

    const rowOff = srcId * this.maxNations;
    for (let j = 0; j < this.host.nations.length; j++) {
      this.etaMatrix[rowOff + j] = j === srcId ? 0 : Infinity;
    }

    const DIRS: [number, number, number][] = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.4142],
      [-1, 1, 1.4142],
      [1, -1, 1.4142],
      [-1, -1, 1.4142],
    ];

    while (heapLen > 0) {
      const cur = pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      const curD = dist[cur];
      const curOwner = this.coarseOwner[cur];
      if (curOwner >= 0 && curOwner !== srcId && curOwner < this.host.nations.length) {
        if (curD < this.etaMatrix[rowOff + curOwner]) {
          this.etaMatrix[rowOff + curOwner] = curD;
        }
      }

      const cx = cur % gw;
      const cy = (cur / gw) | 0;
      const curIsWater = this.coarseLand[cur] === 0 && this.coarseWater[cur] === 1;

      for (let d = 0; d < 8; d++) {
        const nx = cx + DIRS[d][0];
        const ny = cy + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const ni = ny * gw + nx;
        if (closed[ni]) continue;

        const nextIsLand = this.coarseLand[ni] === 1;
        const nextIsWater = this.coarseWater[ni] === 1;
        if (!nextIsLand && !nextIsWater) continue;

        const nextOwner = this.coarseOwner[ni];
        let stepSec: number;
        if (nextIsLand && !curIsWater) {
          if (nextOwner === srcId) {
            stepSec = 0.04;
          } else if (nextOwner >= 0 && this.host.isSameOrAllied(srcId, nextOwner)) {
            stepSec = 0.12;
          } else if (nextOwner < 0) {
            stepSec = landBaseSecPerCell * this.coarseTerrainCost[ni] * 0.65;
          } else {
            stepSec = landBaseSecPerCell * this.coarseTerrainCost[ni] * 1.15;
          }
        } else if (nextIsWater && !nextIsLand) {
          // Sea transition: add coastal embarkation delay when stepping from land into water
          const embarkDelay = !curIsWater ? 2.2 : 0;
          stepSec = embarkDelay + seaSecPerCell;
        } else {
          // Beach landing transition (water -> land) or mixed coastal cell
          const beachDelay = curIsWater ? 1.0 : 0;
          stepSec = beachDelay + landBaseSecPerCell * this.coarseTerrainCost[ni];
        }

        const nd = curD + stepSec * DIRS[d][2];
        if (nd < dist[ni]) {
          dist[ni] = nd;
          push(ni, nd);
        }
      }
    }
  }

  /** Travel ETA in seconds from nation `i` to nation `j` via land terrain & sea lanes. */
  public eta(i: number, j: number): number {
    if (i === j) return 0;
    if (i < 0 || j < 0 || i >= this.host.nations.length || j >= this.host.nations.length) return Infinity;
    if (this.dijkstraDirty[i]) {
      this.syncCoarseOwners();
      this.runDijkstraForNation(i);
      this.dijkstraDirty[i] = 0;
    }
    return this.etaMatrix[i * this.maxNations + j] ?? Infinity;
  }

  /**
   * Batch combat forecast over a specific `Front` and committed troop count,
   * using the exact `tileCost` formula plus defender losses, growth curve, and reinforcement flow.
   */
  public forecast(front: Front, commitTroops: number): ForecastResult {
    const atk = this.host.nations[front.a];
    const def = this.host.nations[front.b];
    if (!atk || !def || !atk.alive || !def.alive || commitTroops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
      return {
        frontId: front.id,
        commitTroops: Math.max(0, commitTroops),
        cellsTaken: 0,
        troopsLost: 0,
        defenderTroopsLost: 0,
        secondsTaken: 0,
        effectiveAttack: 0,
        effectiveDefense: 1,
        winProbability: 0,
        buildingsAtRisk: 0,
      };
    }

    const resScale = BLITZ_COMBAT_CONFIG.resScaleBySize[this.host.config.worldSize] ?? 0.11;
    const widthFactor = BLITZ_COMBAT_CONFIG.frontWidthFactorBySize[this.host.config.worldSize] ?? 10.5;
    const eraGrow = BLITZ_ERAS[this.host.config.startingEra].growthMult;

    let simWave = commitTroops;
    let simAtkHome = Math.max(0, atk.troops - commitTroops);
    let simDefTroops = def.troops;
    let simDefPixels = Math.max(1, def.pixels);
    let cellsTaken = 0;
    let sec = 0;

    // Count defender buildings near the front corridor for tactical value / resistance
    let buildingsAtRisk = 0;
    const nearFrontR2 = Math.max(30, front.length * 1.4) ** 2;
    for (let bi = 0; bi < this.host.buildings.length; bi++) {
      const b = this.host.buildings[bi];
      if (b.ownerId === def.id) {
        const dx = b.x - front.anchor[0];
        const dy = b.y - front.anchor[1];
        if (dx * dx + dy * dy <= nearFrontR2) buildingsAtRisk++;
      }
    }

    const batchDt = 0.5;
    const maxHorizon = 24;
    const costOut: TileCostOut = { troopCost: 0, defenderLoss: 0 };
    const startBunkerFrac = front.bunkerCoverage;

    while (sec < maxHorizon && simWave > BLITZ_COMBAT_CONFIG.minActiveWaveTroops && simDefPixels > 0) {
      // Defender natural troop growth during combat batch (bounded by remaining territory capacity)
      const capScale = simDefPixels / Math.max(1, def.pixels);
      const effCap = Math.max(BLITZ_GROWTH_CONFIG.baseTroopCap, def.troopCap * capScale);
      if (simDefTroops < effCap) {
        const ratio = clamp(simDefTroops / Math.max(1, effCap), 0, 1);
        const rate =
          (BLITZ_GROWTH_CONFIG.base +
            BLITZ_GROWTH_CONFIG.coeff * Math.pow(Math.max(1, simDefTroops), BLITZ_GROWTH_CONFIG.exponent)) *
          (1 - ratio) *
          def.growthBonus *
          eraGrow;
        simDefTroops = Math.min(effCap, simDefTroops + rate * batchDt);
      }

      // Compute war advance speed matching computeFrontDepthRate()
      const burn = Math.max(
        BLITZ_COMBAT_CONFIG.warFloorTroopsPerSec,
        simWave * BLITZ_COMBAT_CONFIG.warBurnFrac
      );
      const simRatio = Math.max(
        BLITZ_COMBAT_CONFIG.minTroopRatio,
        Math.min(BLITZ_COMBAT_CONFIG.maxTroopRatio, simDefTroops / Math.max(1, simAtkHome + simWave))
      );
      const defDensity = Math.max(0.5, simDefTroops / Math.max(1, simDefPixels));
      const estTileCost = Math.max(
        1.5,
        ((BLITZ_COMBAT_CONFIG.warTileBaseCost * resScale + defDensity * BLITZ_COMBAT_CONFIG.defenderDensityWeight) *
          front.avgTerrainCost *
          (1 + startBunkerFrac * 0.5) *
          def.defenseBonus *
          simRatio) /
          Math.max(0.2, atk.attackBonus)
      );
      const rawCellsPerSec = Math.min(
        BLITZ_COMBAT_CONFIG.warMaxRateBySize[this.host.config.worldSize] ?? 600,
        (burn / estTileCost) * (widthFactor / 10.5)
      );
      const batchCells = Math.max(1, Math.min(simDefPixels, Math.round(rawCellsPerSec * batchDt)));

      // Step tileCost across this batch (blending fortified and unfortified tiles according to front coverage)
      const bunkerTiles = Math.round(batchCells * startBunkerFrac);
      const plainTiles = batchCells - bunkerTiles;

      if (bunkerTiles > 0) {
        tileCost(
          { troops: simAtkHome, attackBonus: atk.attackBonus },
          { troops: simDefTroops, pixels: simDefPixels, defenseBonus: def.defenseBonus },
          simWave,
          { isFreeOrScorched: false, isTribe: false, terrainMod: front.avgTerrainCost, hasBunker: true, resScale },
          costOut
        );
        const affordableBunker = Math.min(bunkerTiles, Math.floor(simWave / Math.max(0.05, costOut.troopCost)));
        simWave -= affordableBunker * costOut.troopCost;
        simDefTroops = Math.max(0, simDefTroops - affordableBunker * costOut.defenderLoss);
        cellsTaken += affordableBunker;
        simDefPixels = Math.max(0, simDefPixels - affordableBunker);
        if (affordableBunker < bunkerTiles) {
          sec += batchDt * (affordableBunker / Math.max(1, batchCells));
          break;
        }
      }

      if (plainTiles > 0 && simDefPixels > 0) {
        tileCost(
          { troops: simAtkHome, attackBonus: atk.attackBonus },
          { troops: simDefTroops, pixels: simDefPixels, defenseBonus: def.defenseBonus },
          simWave,
          { isFreeOrScorched: false, isTribe: false, terrainMod: front.avgTerrainCost, hasBunker: false, resScale },
          costOut
        );
        const affordablePlain = Math.min(plainTiles, Math.floor(simWave / Math.max(0.05, costOut.troopCost)));
        simWave -= affordablePlain * costOut.troopCost;
        simDefTroops = Math.max(0, simDefTroops - affordablePlain * costOut.defenderLoss);
        cellsTaken += affordablePlain;
        simDefPixels = Math.max(0, simDefPixels - affordablePlain);
        if (affordablePlain < plainTiles) {
          sec += batchDt * (affordablePlain / Math.max(1, batchCells));
          break;
        }
      }

      sec += batchDt;
    }

    const troopsLost = Math.max(0, commitTroops - Math.max(0, simWave));
    const defenderTroopsLost = Math.max(0, def.troops - simDefTroops);

    // Compute calibrated winProbability = 1 / (1 + exp(-k * ln(effectiveAttack / effectiveDefense)))
    // Incorporates remaining momentum, front bunker/terrain hardening, and full-conquest ratio
    const effectiveAttack = commitTroops * atk.attackBonus * (1 + Math.min(0.45, front.length / 400));
    const effectiveDefense =
      Math.max(120, def.troops * 0.72 + simDefPixels * 1.1) *
      def.defenseBonus *
      front.avgTerrainCost *
      (1 + startBunkerFrac * 0.65);

    const logRatio = Math.log(Math.max(1e-4, effectiveAttack / Math.max(1, effectiveDefense)));
    const winProbability = 1 / (1 + Math.exp(-WorldModel.FORECAST_WIN_K * logRatio));

    return {
      frontId: front.id,
      commitTroops,
      cellsTaken,
      troopsLost,
      defenderTroopsLost,
      secondsTaken: sec,
      effectiveAttack,
      effectiveDefense,
      winProbability,
      buildingsAtRisk,
    };
  }

  /**
   * Share of `j`'s army NOT tied down on other active fronts.
   */
  public getAvailability(nationId: number, excludeEnemyId = -1): number {
    const n = this.host.nations[nationId];
    if (!n || !n.alive) return 0;
    let tiedTroops = 0;
    for (let i = 0; i < this.host.waves.length; i++) {
      const w = this.host.waves[i];
      if (!w.active) continue;
      if (w.ownerId === nationId && w.targetId !== excludeEnemyId) {
        tiedTroops += w.troops;
      } else if (w.targetId === nationId && w.ownerId !== excludeEnemyId) {
        tiedTroops += w.troops * 0.85;
      }
    }
    const totalPool = Math.max(1, n.troops + tiedTroops);
    const activeOthers = this.host.getActiveWarsWith(nationId).filter((id) => id !== excludeEnemyId).length;
    const frontTiePenalty = Math.min(0.45, activeOthers * 0.16);
    return clamp(1 - tiedTroops / totalPool - frontTiePenalty, 0.15, 1.0);
  }

  /**
   * Threat `j -> i` using true Dijkstra/Sea `eta(j, i)` (never centroid Euclidean distance).
   */
  public assessThreat(attackerId: number, targetId: number): ThreatAssessment {
    const atk = this.host.nations[attackerId];
    const tgt = this.host.nations[targetId];
    if (!atk || !tgt || !atk.alive || !tgt.alive || attackerId === targetId) {
      return { attackerId, targetId, etaSeconds: Infinity, militaryPower: 0, intent: 0, availability: 0, threat: 0 };
    }
    if (this.host.isSameOrAllied(attackerId, targetId)) {
      return { attackerId, targetId, etaSeconds: this.eta(attackerId, targetId), militaryPower: 0, intent: 0, availability: 0, threat: 0 };
    }

    const etaSec = this.eta(attackerId, targetId);
    if (!Number.isFinite(etaSec) || etaSec > 180) {
      return { attackerId, targetId, etaSeconds: etaSec, militaryPower: 0, intent: 0, availability: 0, threat: 0 };
    }

    const rel = this.host.getRelationStats(attackerId, targetId);
    const atkProf = this.host.getProfile(attackerId);
    const atWar = this.host.getActiveWarsWith(attackerId).includes(targetId);
    const underTruce = this.host.isTruceActive(attackerId, targetId);

    const militaryPower = atk.troops * (0.72 + 0.28 * atk.attackBonus);
    const opportunityOfTarget = clamp((atk.troops / Math.max(150, tgt.troops) - 0.85) * 0.35 + (1 - tgt.troops / Math.max(1, tgt.troopCap)) * 0.2, 0, 0.45);
    const base = 0.22 + (atkProf.traits.aggression / 100) * 0.28;
    const rawIntent =
      base +
      (rel.hostility / 100) * 0.42 -
      (rel.trust / 100) * 0.32 +
      opportunityOfTarget +
      (atWar ? 0.5 : 0) -
      (underTruce ? 0.65 : 0);
    const intent = clamp(rawIntent, underTruce && !atWar ? 0.04 : 0.08, 1.0);
    const availability = this.getAvailability(attackerId, targetId);

    const tau = 28; // decay constant in seconds of travel ETA
    const threat = militaryPower * Math.exp(-etaSec / tau) * intent * availability;

    return {
      attackerId,
      targetId,
      etaSeconds: etaSec,
      militaryPower,
      intent,
      availability,
      threat,
    };
  }

  public getAllThreatsAgainst(targetId: number): ThreatAssessment[] {
    const out: ThreatAssessment[] = [];
    for (const n of this.host.nations) {
      if (!n || !n.alive || n.id === targetId) continue;
      const t = this.assessThreat(n.id, targetId);
      if (t.threat > 1) out.push(t);
    }
    out.sort((a, b) => b.threat - a.threat);
    return out;
  }

  /**
   * Required home reserve:
   *   reserveNeeded = max(minReserve * cap, (top1 + top2 threats) * doctrineCaution)
   */
  public computeReserveNeeded(nationId: number, minReserveRatio: number, doctrineCaution: number): number {
    const n = this.host.nations[nationId];
    if (!n || !n.alive) return 0;
    const threats = this.getAllThreatsAgainst(nationId);
    const topTwo = (threats[0]?.threat ?? 0) + (threats[1]?.threat ?? 0);
    const threatReserve = topTwo * 0.48 * clamp(doctrineCaution, 0.7, 1.55);
    const minCapReserve = minReserveRatio * n.troopCap * 0.72;
    const hardFloor = Math.min(n.troops, Math.max(150, n.troops * clamp(minReserveRatio, 0.16, 0.38)));
    return Math.min(n.troops, Math.round(Math.max(hardFloor, minCapReserve, Math.min(n.troopCap * 0.58, threatReserve))));
  }
}
