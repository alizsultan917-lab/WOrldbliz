import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import {
  BlitzSimulation,
  OWNER_FREE,
  tribeOwnerCode,
} from '../src/engine/blitzSim';
import type { BlitzConfig } from '../src/types/blitz';

function installHeadlessDomStubs(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.window) {
    g.window = {
      AudioContext: undefined,
      webkitAudioContext: undefined,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }
  if (!g.document) {
    g.document = {
      createElement: (tag: string) => {
        if (tag === 'canvas') return createCanvas(1, 1);
        throw new Error(`Headless stub: unsupported element "${tag}"`);
      },
    };
  }
}

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string): void {
  if (cond) {
    passed++;
    console.log(`PASS: ${msg}`);
  } else {
    failed++;
    console.error(`FAIL: ${msg}`);
  }
}

function makeSim(overrides: Partial<BlitzConfig> = {}): BlitzSimulation {
  const sim = new BlitzSimulation({
    mapRegion: 'procedural',
    worldSize: 'compact',
    startingEra: 'modern',
    matchDurationMinutes: null,
    goalAreaPercent: 80,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed: 42,
    ...overrides,
  });
  sim.startNow();
  return sim;
}

function countOwnerCells(sim: BlitzSimulation, ownerCode: number): number {
  let c = 0;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === ownerCode) c++;
  }
  return c;
}

function paintCleanTerritory(
  sim: BlitzSimulation,
  ownerCode: number,
  cx: number,
  cy: number,
  halfW: number
): number[] {
  const internal = sim as unknown as {
    setOwner: (idx: number, next: number, killerId?: number) => void;
    suppressSetOwnerDeath: boolean;
  };
  const { width, height, terrain } = sim.map;
  const painted: number[] = [];
  internal.suppressSetOwnerDeath = true;
  for (let y = Math.max(1, cy - halfW); y <= Math.min(height - 2, cy + halfW); y++) {
    for (let x = Math.max(1, cx - halfW); x <= Math.min(width - 2, cx + halfW); x++) {
      const idx = y * width + x;
      if (terrain[idx] === 0) continue;
      internal.setOwner(idx, ownerCode);
      painted.push(idx);
    }
  }
  internal.suppressSetOwnerDeath = false;
  return painted;
}

function findDryPatch(sim: BlitzSimulation, minSide = 25): [number, number] {
  const { width, height, terrain } = sim.map;
  for (let y = minSide; y < height - minSide; y += 6) {
    for (let x = minSide; x < width - minSide; x += 6) {
      let allLand = true;
      for (let dy = -Math.floor(minSide / 2); dy <= Math.floor(minSide / 2) && allLand; dy += 3) {
        for (let dx = -Math.floor(minSide / 2); dx <= Math.floor(minSide / 2); dx += 3) {
          if (terrain[(y + dy) * width + (x + dx)] === 0) {
            allLand = false;
            break;
          }
        }
      }
      if (allLand) return [x, y];
    }
  }
  return [Math.floor(width / 2), Math.floor(height / 2)];
}

function findCoastPair(
  sim: BlitzSimulation
): { landX: number; landY: number; waterX: number; waterY: number } | null {
  const { width, height, terrain } = sim.map;
  for (let y = 12; y < height - 12; y += 3) {
    for (let x = 12; x < width - 12; x += 3) {
      const idx = y * width + x;
      if (terrain[idx] === 0) continue;
      for (const [dx, dy] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ]) {
        const wx = x + dx * 3;
        const wy = y + dy * 3;
        if (wx > 2 && wx < width - 3 && wy > 2 && wy < height - 3 && terrain[wy * width + wx] === 0) {
          return { landX: x, landY: y, waterX: wx, waterY: wy };
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Bug 1: esbuild constraint matches vite peer dependency cleanly
// ---------------------------------------------------------------------------
function testBug1EsbuildVersion(): void {
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const lockPath = path.resolve(process.cwd(), 'package-lock.json');
  const esbuildPkgPath = path.resolve(process.cwd(), 'node_modules/esbuild/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  let installedEsbuild = '';
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    installedEsbuild = String(lock.packages?.['node_modules/esbuild']?.version || '');
  } else if (fs.existsSync(esbuildPkgPath)) {
    const esbuildPkg = JSON.parse(fs.readFileSync(esbuildPkgPath, 'utf8'));
    installedEsbuild = String(esbuildPkg.version || '');
  }
  const esbuildSpec = String(pkg.dependencies?.esbuild || pkg.devDependencies?.esbuild || '');
  const minorMatch = installedEsbuild.match(/^0\.(\d+)\./);
  const minor = minorMatch ? Number(minorMatch[1]) : 0;
  assert(
    !esbuildSpec.includes('0.25') && minor >= 27,
    `Bug 1: esbuild updated beyond 0.25 (spec=${esbuildSpec}, installed=${installedEsbuild})`
  );
}

// ---------------------------------------------------------------------------
// Bug 2: Auto-expand picks real frontier (free first, then tribes; never nations)
// ---------------------------------------------------------------------------
function testBug2AutoExpand(): void {
  const sim = makeSim({ seed: 7 });
  const player = sim.getPlayer();
  const [px, py] = findDryPatch(sim, 30);

  paintCleanTerritory(sim, OWNER_FREE, px, py, 14);
  paintCleanTerritory(sim, player.id, px, py, 5);
  player.x = px;
  player.y = py;
  player.troops = Math.max(player.troopCap * 0.7, 8000);
  sim.protectionRemaining = 0;

  // Adjacent rival on one side, free land on the other: autoExpand must choose free/tribe, never nation
  const rival = sim.nations[1];
  paintCleanTerritory(sim, rival.id, px + 8, py, 2);

  const target = sim.findAutoExpandTarget(player);
  assert(target !== null, 'Bug 2: findAutoExpandTarget returns non-null frontier cell');
  if (target) {
    const tOwner = sim.ownerGrid[target[1] * sim.map.width + target[0]];
    assert(
      tOwner !== player.id && tOwner < 0,
      `Bug 2: target owner (${tOwner}) is non-player free/tribe, never a rival nation`
    );
  }

  const startPx = player.pixels;
  sim.autoExpand = true;
  sim.autoExpandTimer = 10;
  for (let i = 0; i < 60; i++) sim.step(0.05);
  assert(player.pixels > startPx, `Bug 2: autoExpand grows player land (${startPx} -> ${player.pixels})`);
  assert(
    sim.waves.every((w) => w.ownerId !== player.id || w.targetId < 0),
    'Bug 2: autoExpand never launches war waves against rival nations'
  );
}

// ---------------------------------------------------------------------------
// Bug 3: No ghost nations & no tribe double counting; single eliminateNation
// ---------------------------------------------------------------------------
function testBug3TribeDoubleCountAndGhostNation(): void {
  const sim = makeSim({ seed: 11 });
  sim.protectionRemaining = 0;
  const p = sim.getPlayer();
  const rival = sim.nations[1];
  const neighbor = sim.nations[2];
  const [cx, cy] = findDryPatch(sim, 36);

  paintCleanTerritory(sim, OWNER_FREE, cx, cy, 16);
  paintCleanTerritory(sim, p.id, cx - 5, cy, 4);
  p.troops = 50000;

  // Carve a 1-cell tribe adjacent to p and next to neighbor
  const tribeId = sim.tribes.length;
  sim.tribes.push({
    id: tribeId,
    name: 'Test Tribe',
    x: cx,
    y: cy,
    troops: 100,
    color: '#D96858',
    alive: true,
    radius: 3,
  });
  const tribeCode = tribeOwnerCode(tribeId);
  paintCleanTerritory(sim, tribeCode, cx, cy, 0); // 1 cell
  paintCleanTerritory(sim, neighbor.id, cx + 1, cy, 0); // protected adjacent nation cell
  const neighborBefore = neighbor.pixels;

  const ok = sim.launchExpansionAt(p, cx, cy, 0.3);
  assert(ok, 'Bug 3a: launched attack on adjacent tribe');
  for (const n of sim.nations) n.aiTimer = 999;
  for (let i = 0; i < 40; i++) sim.step(0.05);

  assert(
    p.pixels === countOwnerCells(sim, p.id),
    `Bug 3a: player pixels (${p.pixels}) equals exact ownerGrid count (${countOwnerCells(sim, p.id)}) after tribe death`
  );
  assert(
    neighbor.pixels === neighborBefore && sim.ownerGrid[cy * sim.map.width + (cx + 1)] === neighbor.id,
    'Bug 3a: dying tribe does not overwrite adjacent nation cell'
  );

  // Reduce rival to 1 cell adjacent to p and wipe it out
  const internal = sim as unknown as {
    setOwner: (idx: number, next: number, killerId?: number) => void;
    suppressSetOwnerDeath: boolean;
  };
  internal.suppressSetOwnerDeath = true;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === rival.id) internal.setOwner(i, OWNER_FREE);
  }
  internal.suppressSetOwnerDeath = false;
  paintCleanTerritory(sim, rival.id, cx - 1, cy - 1, 0); // 1 cell touching p
  assert(rival.pixels === 1, 'Bug 3b: setup rival with exactly 1 cell');

  // Sign treaty with nation 3 so we also verify diplomacy cleanup on elimination
  sim.diplomacy.signTreaty('defensive_alliance', rival, sim.nations[3], sim.elapsedSeconds);
  const conqueredBefore = p.countriesConquered;
  sim.launchExpansionAt(p, cx - 1, cy - 1, 0.4);
  for (let i = 0; i < 60; i++) sim.step(0.05);

  assert(!rival.alive && rival.pixels === 0, `Bug 3b: eliminated rival alive=${rival.alive}, pixels=${rival.pixels}`);
  assert(
    !sim.nations[3].allies.includes(rival.id) && rival.allies.length === 0,
    'Bug 3b: eliminateNation cleaned alliances/treaties on death'
  );
  assert(p.countriesConquered === conqueredBefore + 1, 'Bug 3b: killer credited conquest exactly once');
}

// ---------------------------------------------------------------------------
// Bug 4: Boat landing, paratrooper drop, and nuke scorch each eliminate cleanly
// ---------------------------------------------------------------------------
function testBug4AllEliminationPaths(): void {
  // Path A: Boat landing elimination
  {
    const sim = makeSim({ seed: 12 });
    sim.protectionRemaining = 0;
    const p = sim.getPlayer();
    const victim = sim.nations[1];
    const coast = findCoastPair(sim);
    assert(coast !== null, 'Bug 4a: found coastline for boat landing test');
    if (coast) {
      const internal = sim as unknown as {
        setOwner: (idx: number, next: number) => void;
        suppressSetOwnerDeath: boolean;
      };
      internal.suppressSetOwnerDeath = true;
      for (let i = 0; i < sim.ownerGrid.length; i++) {
        if (sim.ownerGrid[i] === victim.id) internal.setOwner(i, OWNER_FREE);
      }
      internal.suppressSetOwnerDeath = false;
      paintCleanTerritory(sim, victim.id, coast.landX, coast.landY, 0); // 1 cell
      sim.boats.push({
        id: 9001,
        ownerId: p.id,
        isTrade: false,
        isWarship: false,
        x: coast.waterX,
        y: coast.waterY,
        startX: coast.waterX,
        startY: coast.waterY,
        targetX: coast.landX,
        targetY: coast.landY,
        progress: 0.99,
        speed: 120,
        troops: 25000,
        goldValue: 0,
        color: p.color,
        waypoints: [
          [coast.waterX, coast.waterY],
          [coast.landX, coast.landY],
        ],
        waypointIdx: 1,
        targetOwnerId: victim.id,
        returningHome: false,
      });
      sim.step(0.1);
      assert(!victim.alive && victim.pixels === 0, 'Bug 4a: boat landing eliminating last cell marks victim dead');
    }
  }

  // Path B: Paratrooper air drop elimination
  {
    const sim = makeSim({ seed: 13 });
    sim.protectionRemaining = 0;
    const p = sim.getPlayer();
    const victim = sim.nations[1];
    const [cx, cy] = findDryPatch(sim, 20);
    const internal = sim as unknown as {
      setOwner: (idx: number, next: number) => void;
      suppressSetOwnerDeath: boolean;
    };
    internal.suppressSetOwnerDeath = true;
    for (let i = 0; i < sim.ownerGrid.length; i++) {
      if (sim.ownerGrid[i] === victim.id) internal.setOwner(i, OWNER_FREE);
    }
    internal.suppressSetOwnerDeath = false;
    paintCleanTerritory(sim, victim.id, cx, cy, 0); // 1 cell
    sim.planes.push({
      id: 9002,
      ownerId: p.id,
      x: cx,
      y: cy,
      startX: cx - 5,
      startY: cy,
      targetX: cx,
      targetY: cy,
      progress: 0.99,
      speed: 2,
      troops: 5000,
      shotDown: false,
      color: p.color,
      targetOwnerId: victim.id,
    });
    sim.step(0.05);
    assert(!victim.alive && victim.pixels === 0, 'Bug 4b: paratrooper air drop eliminating last cell marks victim dead');
  }

  // Path C: Nuke scorch eliminating player triggers Game Over
  {
    const sim = makeSim({ seed: 14 });
    sim.protectionRemaining = 0;
    const player = sim.getPlayer();
    const attacker = sim.nations[1];
    const [cx, cy] = findDryPatch(sim, 20);
    const internal = sim as unknown as {
      setOwner: (idx: number, next: number) => void;
      suppressSetOwnerDeath: boolean;
    };
    internal.suppressSetOwnerDeath = true;
    for (let i = 0; i < sim.ownerGrid.length; i++) {
      if (sim.ownerGrid[i] === player.id) internal.setOwner(i, OWNER_FREE);
    }
    internal.suppressSetOwnerDeath = false;
    paintCleanTerritory(sim, player.id, cx, cy, 0); // 1 cell
    player.x = cx;
    player.y = cy;
    sim.missiles.push({
      id: 9003,
      ownerId: attacker.id,
      kind: 'nuke',
      startX: cx - 10,
      startY: cy,
      targetX: cx,
      targetY: cy,
      progress: 0.99,
      speed: 2,
      radius: 10,
      color: '#F97316',
      targetOwnerId: player.id,
    });
    sim.step(0.05);
    assert(!player.alive && player.pixels === 0, 'Bug 4c: nuke scorching player last cell sets player dead');
    assert(sim.stage === 'GAME_OVER', `Bug 4c: player death triggers GAME_OVER (stage=${sim.stage})`);
  }
}

// ---------------------------------------------------------------------------
// Bug 5: Spawns never overwrite each other on procedural maps
// ---------------------------------------------------------------------------
function testBug5ProceduralSpawns(): void {
  for (const seed of [7, 42, 99, 123]) {
    const sim = makeSim({ mapRegion: 'procedural', worldSize: 'compact', seed });
    const zeroLand = sim.nations.filter((n) => n.pixels <= 0);
    const mismatch = sim.nations.filter((n) => n.pixels !== countOwnerCells(sim, n.id));
    assert(
      zeroLand.length === 0 && mismatch.length === 0,
      `Bug 5 (seed=${seed}): all ${sim.nations.length} nations spawned cleanly (zeroLand=${zeroLand.length}, mismatch=${mismatch.length})`
    );
  }
}

// ---------------------------------------------------------------------------
// Bug 6: cancelHostilities recalls waves, reverses boats, cancels planes & missiles
// ---------------------------------------------------------------------------
function testBug6CancelHostilities(): void {
  const sim = makeSim({ seed: 21 });
  sim.protectionRemaining = 0;
  const a = sim.nations[0];
  const b = sim.nations[1];
  const [cx, cy] = findDryPatch(sim, 30);
  paintCleanTerritory(sim, OWNER_FREE, cx, cy, 14);
  paintCleanTerritory(sim, a.id, cx - 4, cy, 3);
  paintCleanTerritory(sim, b.id, cx + 4, cy, 3);
  a.troops = 30000;
  b.troops = 30000;

  sim.waves.push({
    id: 9101,
    ownerId: a.id,
    targetId: b.id,
    troops: 6000,
    frontier: [],
    queued: null,
    speedBudget: 0,
    smoothedRate: 20,
    targetRate: 20,
    frontX: cx,
    frontY: cy,
    color: a.color,
    active: true,
  });
  sim.boats.push({
    id: 9102,
    ownerId: a.id,
    isTrade: false,
    isWarship: false,
    x: cx,
    y: cy + 8,
    startX: cx - 10,
    startY: cy + 8,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.4,
    speed: 40,
    troops: 4000,
    goldValue: 0,
    color: a.color,
    waypoints: [
      [cx - 10, cy + 8],
      [cx, cy + 8],
      [cx + 4, cy],
    ],
    waypointIdx: 2,
    targetOwnerId: b.id,
    returningHome: false,
  });
  sim.planes.push({
    id: 9103,
    ownerId: a.id,
    x: cx,
    y: cy,
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.5,
    speed: 0.4,
    troops: 3000,
    shotDown: false,
    color: a.color,
    targetOwnerId: b.id,
  });
  sim.missiles.push({
    id: 9104,
    ownerId: a.id,
    kind: 'missile',
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.4,
    speed: 0.8,
    radius: 8,
    color: '#EF4444',
    targetOwnerId: b.id,
  });

  // Sign NAP between A and B -> must trigger cancelHostilities(a.id, b.id)
  sim.diplomacy.signTreaty('nap', a, b, sim.elapsedSeconds, { durationSec: 120 });

  assert(
    !sim.waves.some((w) => w.ownerId === a.id && w.targetId === b.id),
    'Bug 6: NAP immediately recalled A->B wave'
  );
  const boat = sim.boats.find((bt) => bt.id === 9102);
  assert(Boolean(boat && boat.returningHome), 'Bug 6: NAP turned outbound boat around (returningHome=true)');
  assert(!sim.planes.some((pl) => pl.id === 9103), 'Bug 6: NAP cancelled in-flight plane targeting partner');
  assert(!sim.missiles.some((ms) => ms.id === 9104), 'Bug 6: NAP cancelled in-flight missile targeting partner');
}

// ---------------------------------------------------------------------------
// Bug 7: canHarm enforced across protection, build-mode weapons, launch & boat landing
// ---------------------------------------------------------------------------
function testBug7CanHarmEverywhere(): void {
  const sim = makeSim({ seed: 25 });
  const a = sim.getPlayer();
  const b = sim.nations[1];
  const [cx, cy] = findDryPatch(sim, 30);
  paintCleanTerritory(sim, OWNER_FREE, cx, cy, 14);
  paintCleanTerritory(sim, a.id, cx - 3, cy, 3);
  paintCleanTerritory(sim, b.id, cx + 3, cy, 3);
  a.gold = 2_000_000;
  a.troops = 50_000;

  sim.buildings.push({
    id: 9201,
    ownerId: a.id,
    type: 'launchpad',
    x: cx - 3,
    y: cy,
    level: 4,
    cooldown: 0,
  });

  assert(sim.protectionRemaining > 0, 'Bug 7: test starts during protection');
  assert(!sim.canHarm(a.id, b.id).ok, 'Bug 7: canHarm denies attack during protection');
  assert(!sim.launchExpansionAt(a, cx + 3, cy, 0.3), 'Bug 7: launchExpansionAt blocked during protection');
  assert(!sim.placeBuildingOrWeapon(a, 'missile', cx + 3, cy), 'Bug 7: missile placement blocked during protection');
  sim.activeBuildSlot = 'nuke';
  sim.clickMap(cx + 3, cy);
  assert(sim.missiles.length === 0, 'Bug 7: build-mode clickMap nuke blocked during protection');
  sim.activeBuildSlot = null;

  sim.protectionRemaining = 0;
  sim.diplomacy.signTreaty('defensive_alliance', a, b, sim.elapsedSeconds);
  assert(!sim.canHarm(a.id, b.id).ok, 'Bug 7: canHarm denies attack against ally');
  assert(!sim.placeBuildingOrWeapon(a, 'nuke', cx + 3, cy), 'Bug 7: nuke blocked against ally');
  assert(!sim.launchBoatToward(a, cx + 3, cy, 0.3), 'Bug 7: launchBoatToward blocked against ally');

  sim.boats.push({
    id: 9202,
    ownerId: a.id,
    isTrade: false,
    isWarship: false,
    x: cx + 2,
    y: cy,
    startX: cx - 3,
    startY: cy,
    targetX: cx + 3,
    targetY: cy,
    progress: 0.99,
    speed: 2,
    troops: 4000,
    goldValue: 0,
    color: a.color,
    waypoints: [
      [cx - 3, cy],
      [cx + 3, cy],
    ],
    waypointIdx: 1,
    targetOwnerId: b.id,
    returningHome: false,
  });
  const bPixelsBefore = b.pixels;
  sim.step(0.1);
  assert(
    b.pixels === bPixelsBefore && !sim.waves.some((w) => w.ownerId === a.id),
    'Bug 7: boat landing aborted & returned troops against ally'
  );
}

// ---------------------------------------------------------------------------
// Bug 8 & 9: Directional wars (aggressor != under attack) & war refresh on capture
// ---------------------------------------------------------------------------
function testBug8And9DirectionalWarsAndRefresh(): void {
  const sim = makeSim({ seed: 31 });
  sim.protectionRemaining = 0;
  const a = sim.nations[0];
  const b = sim.nations[1];
  const [cx, cy] = findDryPatch(sim, 30);
  paintCleanTerritory(sim, OWNER_FREE, cx, cy, 14);
  paintCleanTerritory(sim, a.id, cx - 5, cy, 4);
  paintCleanTerritory(sim, b.id, cx + 4, cy, 5);
  a.troops = 50000;
  b.troops = 40000;

  const launched = sim.launchExpansionAt(a, cx + 1, cy, 0.3);
  assert(launched, 'Bug 8: attacker launched land wave');
  assert(sim.isNationUnderAttack(b.id), 'Bug 8: defender B counts as under attack');
  assert(!sim.isNationUnderAttack(a.id), 'Bug 8: aggressor A does NOT count as under attack');

  const internal = sim as unknown as {
    setOwner: (idx: number, next: number, killerId?: number) => void;
    getActiveWarsWith: (nid: number) => number[];
  };
  sim.elapsedSeconds += 25;
  assert(internal.getActiveWarsWith(a.id).includes(b.id), 'Bug 9: war active at t+25s');
  internal.setOwner(cy * sim.map.width + (cx + 1), a.id, a.id);
  sim.elapsedSeconds += 10;
  assert(internal.getActiveWarsWith(a.id).includes(b.id), 'Bug 9: continuous capture keeps war alive past 28s');
}

// ---------------------------------------------------------------------------
// Bug 10: stepReturningTroops conserves pool near cap & never reduces above-cap nation
// ---------------------------------------------------------------------------
function testBug10ReturningTroopsConservation(): void {
  const sim = makeSim({ seed: 35 });
  const n = sim.nations[0];
  const m = sim.nations[1];
  const internal = sim as unknown as {
    queueReturningTroops: (nationId: number, amount: number) => void;
    stepReturningTroops: (dt: number) => void;
    returningTroops: Map<number, number>;
  };

  n.troopCap = 10000;
  n.troops = 10500;
  internal.returningTroops.clear();
  internal.queueReturningTroops(n.id, 2000);
  internal.stepReturningTroops(0.5);
  const poolRem = internal.returningTroops.get(n.id) || 0;
  const totalAfter = n.troops + poolRem;
  assert(
    Math.abs(totalAfter - 12500) < 0.01 && n.troops <= 10800.01,
    `Bug 10a: returning troops conserved at clamp (troops=${n.troops.toFixed(1)}, pool=${poolRem.toFixed(1)}, total=${totalAfter.toFixed(1)})`
  );

  m.troopCap = 10000;
  m.troops = 12500;
  internal.queueReturningTroops(m.id, 1500);
  internal.stepReturningTroops(0.5);
  assert(
    m.troops === 12500 && internal.returningTroops.get(m.id) === 1500,
    `Bug 10b: over-cap nation troops preserved (${m.troops}) and queued pool preserved`
  );
}

// ---------------------------------------------------------------------------
// Bug 11: Dead nations have in-flight units removed and cannot act later
// ---------------------------------------------------------------------------
function testBug11DeadNationUnitsRemoved(): void {
  const sim = makeSim({ seed: 41 });
  sim.protectionRemaining = 0;
  const a = sim.nations[0];
  const b = sim.nations[1];
  const [cx, cy] = findDryPatch(sim, 24);
  const internal = sim as unknown as {
    setOwner: (idx: number, next: number, killerId?: number) => void;
    suppressSetOwnerDeath: boolean;
  };
  internal.suppressSetOwnerDeath = true;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === b.id) internal.setOwner(i, OWNER_FREE);
  }
  internal.suppressSetOwnerDeath = false;
  paintCleanTerritory(sim, b.id, cx, cy, 0);
  paintCleanTerritory(sim, a.id, cx - 3, cy, 2);

  sim.boats.push({
    id: 9301,
    ownerId: b.id,
    isTrade: false,
    isWarship: false,
    x: cx,
    y: cy + 5,
    startX: cx,
    startY: cy + 6,
    targetX: cx - 3,
    targetY: cy,
    progress: 0.9,
    speed: 10,
    troops: 4000,
    goldValue: 0,
    color: b.color,
    waypoints: [
      [cx, cy + 6],
      [cx - 3, cy],
    ],
    waypointIdx: 1,
    targetOwnerId: a.id,
    returningHome: false,
  });
  sim.planes.push({
    id: 9302,
    ownerId: b.id,
    x: cx - 2,
    y: cy,
    startX: cx,
    startY: cy,
    targetX: cx - 3,
    targetY: cy,
    progress: 0.9,
    speed: 2,
    troops: 3000,
    shotDown: false,
    color: b.color,
    targetOwnerId: a.id,
  });
  sim.missiles.push({
    id: 9303,
    ownerId: b.id,
    kind: 'missile',
    startX: cx,
    startY: cy,
    targetX: cx - 3,
    targetY: cy,
    progress: 0.9,
    speed: 2,
    radius: 6,
    color: '#EF4444',
    targetOwnerId: a.id,
  });

  internal.setOwner(cy * sim.map.width + cx, a.id, a.id);
  const aPixelsBefore = a.pixels;
  for (let i = 0; i < 10; i++) sim.step(0.05);

  assert(!b.alive && b.pixels === 0, 'Bug 11: victim B is eliminated');
  assert(
    !sim.boats.some((x) => x.ownerId === b.id) &&
      !sim.planes.some((x) => x.ownerId === b.id) &&
      !sim.missiles.some((x) => x.ownerId === b.id),
    'Bug 11: all in-flight units of eliminated nation removed immediately'
  );
  assert(a.pixels === aPixelsBefore, 'Bug 11: dead nation units never land or claim land after elimination');
}

// ---------------------------------------------------------------------------
// Bug 12: SAMs skip allied planes and missiles, still intercept hostile ones
// ---------------------------------------------------------------------------
function testBug12SamSkipsAllies(): void {
  const sim = makeSim({ seed: 47 });
  sim.protectionRemaining = 0;
  const sender = sim.nations[0];
  const ally = sim.nations[1];
  const foe = sim.nations[2];
  const [cx, cy] = findDryPatch(sim, 28);
  paintCleanTerritory(sim, OWNER_FREE, cx, cy, 12);
  paintCleanTerritory(sim, ally.id, cx, cy, 2);
  sim.diplomacy.signTreaty('defensive_alliance', sender, ally, sim.elapsedSeconds);

  const allySam = {
    id: 9401,
    ownerId: ally.id,
    type: 'sam' as const,
    x: cx,
    y: cy,
    level: 1,
    cooldown: 0,
  };
  sim.buildings.push(allySam);

  sim.planes.push({
    id: 9402,
    ownerId: sender.id,
    x: cx,
    y: cy,
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.5,
    speed: 0.1,
    troops: 3000,
    shotDown: false,
    color: sender.color,
  });
  sim.missiles.push({
    id: 9403,
    ownerId: sender.id,
    kind: 'missile',
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.5,
    speed: 0.1,
    radius: 6,
    color: '#EF4444',
  });

  sim.step(0.05);
  assert(
    allySam.cooldown === 0 && sim.planes.some((p) => p.id === 9402) && sim.missiles.some((m) => m.id === 9403),
    'Bug 12: allied SAM skips allied plane and allied missile'
  );

  const foeSam = {
    id: 9404,
    ownerId: foe.id,
    type: 'sam' as const,
    x: cx,
    y: cy,
    level: 1,
    cooldown: 0,
  };
  sim.planes = [];
  sim.missiles = [];
  sim.buildings = [foeSam];
  sim.missiles.push({
    id: 9405,
    ownerId: sender.id,
    kind: 'missile',
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.5,
    speed: 0.1,
    radius: 6,
    color: '#EF4444',
  });
  sim.step(0.05);
  assert(
    foeSam.cooldown > 0 && !sim.missiles.some((m) => m.id === 9405),
    'Bug 12: hostile SAM intercepts enemy missile'
  );

  // Hostile SAM also intercepts enemy paratrooper plane when ready
  foeSam.cooldown = 0;
  sim.planes.push({
    id: 9406,
    ownerId: sender.id,
    x: cx,
    y: cy,
    startX: cx - 4,
    startY: cy,
    targetX: cx + 4,
    targetY: cy,
    progress: 0.5,
    speed: 0.1,
    troops: 3000,
    shotDown: false,
    color: sender.color,
  });
  sim.step(0.05);
  assert(
    foeSam.cooldown > 0 && !sim.planes.some((p) => p.id === 9406),
    'Bug 12: hostile SAM intercepts enemy plane'
  );
}

function testPhase2GameplayModes(): void {
  const classic = makeSim({ seed: 51 });
  const explicitClassic = makeSim({ seed: 51, gameplayMode: 'classic' });
  const advanced = makeSim({ seed: 51, gameplayMode: 'advanced' });
  const cInternal = classic as unknown as { advancedAIState: unknown };
  const aInternal = advanced as unknown as { advancedAIState: { initialized: boolean; modeTag: string } | null };

  assert(classic.gameplayMode === 'classic', 'Phase 2: omitted gameplayMode defaults to classic');
  assert(explicitClassic.gameplayMode === 'classic', 'Phase 2: explicit classic mode persists on simulation');
  assert(advanced.gameplayMode === 'advanced', 'Phase 2: explicit advanced mode persists on simulation');
  assert(cInternal.advancedAIState === null, 'Phase 2: classic mode allocates no advancedAIState');
  assert(
    Boolean(aInternal.advancedAIState && aInternal.advancedAIState.initialized && aInternal.advancedAIState.modeTag === 'advanced'),
    'Phase 2: advanced mode initializes isolated advancedAIState'
  );
  // Stepping both classic instances produces identical land/troop state (determinism)
  for (let i = 0; i < 60; i++) {
    classic.step(1 / 60);
    explicitClassic.step(1 / 60);
  }
  assert(
    classic.nations.every((n, i) => n.pixels === explicitClassic.nations[i].pixels && Math.abs(n.troops - explicitClassic.nations[i].troops) < 1e-6),
    'Phase 2: classic mode is deterministic and unaffected by parallel advanced instance'
  );
}

function main(): void {
  installHeadlessDomStubs();
  testBug1EsbuildVersion();
  testBug2AutoExpand();
  testBug3TribeDoubleCountAndGhostNation();
  testBug4AllEliminationPaths();
  testBug5ProceduralSpawns();
  testBug6CancelHostilities();
  testBug7CanHarmEverywhere();
  testBug8And9DirectionalWarsAndRefresh();
  testBug10ReturningTroopsConservation();
  testBug11DeadNationUnitsRemoved();
  testBug12SamSkipsAllies();
  testPhase2GameplayModes();

  console.log(`\nPhase 1/2 regression summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main();
