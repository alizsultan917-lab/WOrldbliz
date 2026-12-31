import { createCanvas } from '@napi-rs/canvas';
import { BlitzSimulation, OWNER_FREE } from '../src/engine/blitzSim';
import { movementStepCost } from '../src/engine/ai/worldModel';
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
    gameplayMode: 'advanced',
    ...overrides,
  });
  sim.startNow();
  return sim;
}

function findDryPatch(sim: BlitzSimulation, minSide = 48): [number, number] {
  const { width, height, terrain } = sim.map;
  for (let y = minSide; y < height - minSide; y += 8) {
    for (let x = minSide; x < width - minSide; x += 8) {
      let allLand = true;
      for (let dy = -Math.floor(minSide / 2); dy <= Math.floor(minSide / 2) && allLand; dy += 4) {
        for (let dx = -Math.floor(minSide / 2); dx <= Math.floor(minSide / 2); dx += 4) {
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

function paintRect(
  sim: BlitzSimulation,
  ownerId: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  defenseMod?: number
): number {
  const { width, height, terrain, defenseModifier } = sim.map;
  const internal = sim as unknown as {
    setOwner: (idx: number, next: number) => void;
    suppressSetOwnerDeath: boolean;
  };
  let count = 0;
  internal.suppressSetOwnerDeath = true;
  for (let y = Math.max(1, y0); y <= Math.min(height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(width - 2, x1); x++) {
      const idx = y * width + x;
      if (terrain[idx] === 0) continue;
      if (defenseMod !== undefined) defenseModifier[idx] = defenseMod;
      internal.setOwner(idx, ownerId);
      count++;
    }
  }
  internal.suppressSetOwnerDeath = false;
  return count;
}

function clearNationTerritory(sim: BlitzSimulation, nationId: number): void {
  const internal = sim as unknown as {
    setOwner: (idx: number, next: number) => void;
    suppressSetOwnerDeath: boolean;
  };
  internal.suppressSetOwnerDeath = true;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === nationId) internal.setOwner(i, OWNER_FREE);
  }
  internal.suppressSetOwnerDeath = false;
}

function setupTwoBorderingNations(sim: BlitzSimulation, defenseMod = 1.0) {
  const a = sim.nations[1];
  const b = sim.nations[2];
  const [cx, cy] = findDryPatch(sim, 68);
  clearNationTerritory(sim, a.id);
  clearNationTerritory(sim, b.id);
  const aPx = paintRect(sim, a.id, cx - 32, cy - 20, cx - 1, cy + 20, defenseMod);
  const bPx = paintRect(sim, b.id, cx, cy - 20, cx + 32, cy + 20, defenseMod);
  a.alive = true;
  b.alive = true;
  a.x = cx - 16;
  a.y = cy;
  b.x = cx + 16;
  b.y = cy;
  a.pixels = aPx;
  b.pixels = bPx;
  a.troops = 8000;
  a.troopCap = 20000;
  a.attackBonus = 1.0;
  a.defenseBonus = 1.0;
  b.troops = 5000;
  b.troopCap = 20000;
  b.attackBonus = 1.0;
  b.defenseBonus = 1.0;
  a.allies = [];
  b.allies = [];
  sim.worldModel.markAllDirty();
  sim.worldModel.rebuildFronts();
  return { a, b, cx, cy };
}

function testFrontDetectionAndDisconnectedBorders(): void {
  const sim = makeSim({ seed: 101 });
  const a = sim.nations[1];
  const b = sim.nations[2];
  const [cx, cy] = findDryPatch(sim, 76);

  clearNationTerritory(sim, a.id);
  clearNationTerritory(sim, b.id);

  // Two clearly separated border strips between A and B (gap > connectDist ~ 13px)
  paintRect(sim, a.id, cx - 36, cy - 30, cx - 1, cy - 16, 1.0);
  paintRect(sim, b.id, cx, cy - 30, cx + 18, cy - 16, 1.0);
  paintRect(sim, a.id, cx - 36, cy + 16, cx - 1, cy + 30, 1.0);
  paintRect(sim, b.id, cx, cy + 16, cx + 18, cy + 30, 1.0);
  // Ensure gap is free land
  paintRect(sim, OWNER_FREE, cx - 36, cy - 15, cx + 18, cy + 15, 1.0);

  a.alive = true;
  b.alive = true;
  a.troops = 9000;
  b.troops = 6000;
  sim.worldModel.rebuildFronts();

  const frontsAB = sim.worldModel.getFrontsBetween(a.id, b.id);
  const allA = sim.worldModel.getFrontsForNation(a.id);

  assert(frontsAB.length >= 2, `Disconnected borders produce >=2 Front objects (got ${frontsAB.length})`);
  assert(
    new Set(frontsAB.map((f) => f.id)).size === frontsAB.length,
    'Disconnected Front IDs are unique'
  );
  if (frontsAB.length >= 2) {
    const dy = Math.abs(frontsAB[0].anchor[1] - frontsAB[1].anchor[1]);
    assert(dy >= 24, `Disconnected Front anchors are spatially separated (dy=${dy})`);
  }
  assert(allA.some((f) => f.b === b.id), 'getFrontsForNation includes neighbor front');
  assert(
    frontsAB.every((f) => f.strategicValue > 0 && f.enemyConcentration >= 0 && f.accessType === 'land'),
    'Front metadata includes positive strategicValue, enemyConcentration, and accessType=land'
  );
}

function testTerrainAwareAccessibility(): void {
  const plainsCost = movementStepCost({
    nextIsLand: true,
    nextIsWater: false,
    curIsWater: false,
    isOwnLand: false,
    isAlliedLand: false,
    isFreeLand: false,
    terrainCost: 1.0,
    landBaseSecPerCell: 0.6,
    seaSecPerCell: 0.25,
  });
  const mountainCost = movementStepCost({
    nextIsLand: true,
    nextIsWater: false,
    curIsWater: false,
    isOwnLand: false,
    isAlliedLand: false,
    isFreeLand: false,
    terrainCost: 1.9,
    landBaseSecPerCell: 0.6,
    seaSecPerCell: 0.25,
  });
  const ownLandCost = movementStepCost({
    nextIsLand: true,
    nextIsWater: false,
    curIsWater: false,
    isOwnLand: true,
    isAlliedLand: false,
    isFreeLand: false,
    terrainCost: 1.9,
    landBaseSecPerCell: 0.6,
    seaSecPerCell: 0.25,
  });
  assert(mountainCost > plainsCost * 1.5, `Mountains cost more than plains (${mountainCost.toFixed(2)} > ${plainsCost.toFixed(2)})`);
  assert(ownLandCost < plainsCost, `Own territory moves faster than hostile land (${ownLandCost.toFixed(2)} < ${plainsCost.toFixed(2)})`);

  const sim = makeSim({ seed: 102 });
  const { a, b } = setupTwoBorderingNations(sim, 1.0);
  const accLand = sim.worldModel.getAccessibility(a.id, b.id);
  assert(
    accLand.reachable && accLand.mode === 'land' && accLand.frontCount >= 1 && Number.isFinite(accLand.etaSeconds),
    `Bordering nations report land accessibility (mode=${accLand.mode}, fronts=${accLand.frontCount}, eta=${accLand.etaSeconds.toFixed(2)})`
  );

  const accInvalid = sim.worldModel.getAccessibility(a.id, 9999);
  assert(!accInvalid.reachable && accInvalid.mode === 'none', 'Non-existent target reports unreachable/none');
}

function testThreatSmoothingAndRiskDistinction(): void {
  const sim = makeSim({ seed: 103 });
  const { a, b, cx, cy } = setupTwoBorderingNations(sim, 1.0);
  const c = sim.nations[3];
  clearNationTerritory(sim, c.id);
  // Place c adjacent to a's WEST side so it does NOT overwrite a's territory
  const cPx = paintRect(sim, c.id, cx - 64, cy - 20, cx - 33, cy + 20, 1.0);
  c.alive = true;
  c.x = cx - 48;
  c.y = cy;
  c.pixels = cPx;
  c.troops = 14000;
  c.troopCap = 25000;
  c.allies = [];
  sim.worldModel.markAllDirty();
  sim.worldModel.rebuildFronts();
  sim.worldModel.resetThreatSmoothing();

  // Make b hostile and smaller; c peaceful high-trust and larger
  const relBC = sim.diplomacy.getRelation(b.id, a.id);
  relBC.hostility = 85;
  relBC.trust = 5;
  const relCA = sim.diplomacy.getRelation(c.id, a.id);
  relCA.hostility = 5;
  relCA.trust = 90;

  sim.elapsedSeconds = 10;
  sim.worldModel.syncElapsedSeconds(10);
  const t0 = sim.worldModel.assessThreat(b.id, a.id);
  assert(t0.threat > 0 && t0.longTermRisk > 0, `Initial threat computed (threat=${t0.threat.toFixed(0)})`);

  // Step-change: spawn incoming hostile wave b -> a
  sim.waves.push({
    id: 9999,
    ownerId: b.id,
    targetId: a.id,
    troops: 6000,
    frontier: [],
    queued: null,
    speedBudget: 0,
    smoothedRate: 0,
    targetRate: 0,
    frontX: b.x,
    frontY: b.y,
    color: b.color,
    active: true,
  });

  // Advance only 0.25s -> EMA should rise smoothly, NOT jump all the way to rawThreat
  sim.elapsedSeconds = 10.25;
  sim.worldModel.syncElapsedSeconds(10.25);
  const t1 = sim.worldModel.assessThreat(b.id, a.id);
  assert(
    t1.threat > t0.threat && t1.threat < t1.rawThreat,
    `Threat EMA ramps smoothly on spike (${t0.threat.toFixed(0)} < ${t1.threat.toFixed(0)} < raw ${t1.rawThreat.toFixed(0)})`
  );
  assert(
    t1.immediateThreat > t0.immediateThreat,
    `Immediate threat rises on active incoming wave (${t0.immediateThreat.toFixed(0)} -> ${t1.immediateThreat.toFixed(0)})`
  );

  // Advance 6s -> smoothed threat converges much closer to rawThreat
  sim.elapsedSeconds = 16.25;
  sim.worldModel.syncElapsedSeconds(16.25);
  const t2 = sim.worldModel.assessThreat(b.id, a.id);
  assert(
    t2.threat > t1.threat,
    `Smoothed threat keeps converging over time (${t1.threat.toFixed(0)} -> ${t2.threat.toFixed(0)})`
  );

  // Compare hostile active attacker vs peaceful high-trust neighbor
  const tPeaceful = sim.worldModel.assessThreat(c.id, a.id);
  assert(
    t2.threat > tPeaceful.threat && t2.immediateThreat > tPeaceful.immediateThreat,
    `Hostile attacker (${t2.threat.toFixed(0)}) outranks peaceful high-trust neighbor (${tPeaceful.threat.toFixed(0)})`
  );
}

function testForecastReproducibilityZeroMutationAndSensitivity(): void {
  const sim = makeSim({ seed: 104 });
  const { a, b, cx, cy } = setupTwoBorderingNations(sim, 1.0);
  const front = sim.worldModel.getFrontsBetween(a.id, b.id)[0];
  assert(Boolean(front), 'Setup created valid front for forecast tests');
  if (!front) return;

  // Snapshot full mutable state before forecasting
  const snap = {
    aTroops: a.troops,
    aPixels: a.pixels,
    aGold: a.gold,
    bTroops: b.troops,
    bPixels: b.pixels,
    bGold: b.gold,
    waveCount: sim.waves.length,
    bldgCount: sim.buildings.length,
    elapsed: sim.elapsedSeconds,
    ownerSample: Array.from(sim.ownerGrid.slice(cy * sim.map.width + cx - 10, cy * sim.map.width + cx + 10)),
  };

  const f1 = sim.worldModel.forecastMonteCarlo(front, 4000, { samples: 8, seed: 777 });
  const f2 = sim.worldModel.forecastMonteCarlo(front, 4000, { samples: 8, seed: 777 });
  assert(
    f1.winProbability === f2.winProbability &&
      f1.cellsTaken === f2.cellsTaken &&
      f1.troopsLost === f2.troopsLost &&
      f1.defenderTroopsLost === f2.defenderTroopsLost,
    `forecastMonteCarlo is reproducible with same seed (p=${f1.winProbability.toFixed(3)}, cells=${f1.cellsTaken.toFixed(1)})`
  );
  assert(f1.samplesRun === 8, `forecastMonteCarlo ran requested samples (${f1.samplesRun})`);

  // Zero mutation check
  const ownerAfter = Array.from(sim.ownerGrid.slice(cy * sim.map.width + cx - 10, cy * sim.map.width + cx + 10));
  assert(
    a.troops === snap.aTroops &&
      a.pixels === snap.aPixels &&
      a.gold === snap.aGold &&
      b.troops === snap.bTroops &&
      b.pixels === snap.bPixels &&
      b.gold === snap.bGold &&
      sim.waves.length === snap.waveCount &&
      sim.buildings.length === snap.bldgCount &&
      sim.elapsedSeconds === snap.elapsed &&
      ownerAfter.every((v, i) => v === snap.ownerSample[i]),
    'Forecasting does not mutate simulation state'
  );

  // Troop strength sensitivity
  const weak = sim.worldModel.forecastMonteCarlo(front, 1200, { samples: 8, seed: 888 });
  const strong = sim.worldModel.forecastMonteCarlo(front, 6800, { samples: 8, seed: 888 });
  assert(
    strong.winProbability > weak.winProbability && strong.cellsTaken > weak.cellsTaken,
    `Stronger attack beats weaker attack (p: ${weak.winProbability.toFixed(3)} -> ${strong.winProbability.toFixed(3)}, cells: ${weak.cellsTaken.toFixed(0)} -> ${strong.cellsTaken.toFixed(0)})`
  );

  // Defensive structure (bunkers) sensitivity
  const unfort = sim.worldModel.forecastMonteCarlo(front, 4000, { samples: 8, seed: 999 });
  sim.buildings.push(
    { id: 9001, type: 'bunker', ownerId: b.id, x: front.anchor[0], y: front.anchor[1], level: 2, cooldown: 0 },
    { id: 9002, type: 'bunker', ownerId: b.id, x: front.anchor[0] + 2, y: front.anchor[1] + 6, level: 2, cooldown: 0 },
    { id: 9003, type: 'bunker', ownerId: b.id, x: front.anchor[0] + 2, y: front.anchor[1] - 6, level: 2, cooldown: 0 }
  );
  sim.worldModel.rebuildFronts();
  const bunkFront = sim.worldModel.getFrontsBetween(a.id, b.id)[0];
  const fort = sim.worldModel.forecastMonteCarlo(bunkFront, 4000, { samples: 8, seed: 999 });
  assert(
    bunkFront.bunkerCoverage > 0 &&
      fort.winProbability < unfort.winProbability &&
      fort.cellsTaken <= unfort.cellsTaken,
    `Bunkers reduce winProbability & gains (cov=${bunkFront.bunkerCoverage.toFixed(2)}, p: ${unfort.winProbability.toFixed(3)} -> ${fort.winProbability.toFixed(3)}, cells: ${unfort.cellsTaken.toFixed(0)} -> ${fort.cellsTaken.toFixed(0)})`
  );

  // Clear bunkers & test enemy reinforcement scenario (strong ally added to defender)
  sim.buildings = sim.buildings.filter((bd) => bd.id < 9000);
  sim.worldModel.rebuildFronts();
  const baseFront = sim.worldModel.getFrontsBetween(a.id, b.id)[0];
  const noAlly = sim.worldModel.forecastMonteCarlo(baseFront, 4000, { samples: 8, seed: 1111 });

  const ally = sim.nations[4];
  ally.alive = true;
  ally.troops = 18000;
  b.allies = [ally.id];
  const withAlly = sim.worldModel.forecastMonteCarlo(baseFront, 4000, { samples: 8, seed: 1111 });
  assert(
    withAlly.enemyReinforcement > noAlly.enemyReinforcement && withAlly.winProbability <= noAlly.winProbability,
    `Enemy ally reinforcement raises enemyReinforcement & lowers winProbability (reinf: ${noAlly.enemyReinforcement.toFixed(0)} -> ${withAlly.enemyReinforcement.toFixed(0)}, p: ${noAlly.winProbability.toFixed(3)} -> ${withAlly.winProbability.toFixed(3)})`
  );
}

function testForecastAccuracyAgainstRealBattle(): void {
  const sim = makeSim({ seed: 105 });
  const { a, b, cx, cy } = setupTwoBorderingNations(sim, 1.0);
  const { width } = sim.map;
  // Isolate both nations with a thin ocean ring so battle measures pure A->B front combat (no free-land spillover)
  const internalMap = sim as unknown as {
    setOwner: (idx: number, next: number) => void;
    suppressSetOwnerDeath: boolean;
    launchExpansionAt: (n: typeof a, tx: number, ty: number, pct: number) => boolean;
    inInstantReact: boolean;
  };
  internalMap.suppressSetOwnerDeath = true;
  for (let y = cy - 22; y <= cy + 22; y++) {
    for (let x = cx - 34; x <= cx + 34; x++) {
      const onBorder = y <= cy - 21 || y >= cy + 21 || x <= cx - 33 || x >= cx + 33;
      if (onBorder) {
        const idx = y * width + x;
        sim.map.terrain[idx] = 0;
        internalMap.setOwner(idx, -2); // OWNER_OCEAN
      }
    }
  }
  internalMap.suppressSetOwnerDeath = false;

  // Record defender's exact initial territory indices
  const bInitialCells: number[] = [];
  for (let y = cy - 20; y <= cy + 20; y++) {
    for (let x = cx; x <= cx + 32; x++) {
      const idx = y * width + x;
      if (sim.ownerGrid[idx] === b.id) bInitialCells.push(idx);
    }
  }

  // Keep all AI nations and diplomacy frozen for a clean 1v1 combat-physics accuracy measurement
  for (const n of sim.nations) n.aiTimer = 9999;
  (sim as unknown as { diploTickTimer: number }).diploTickTimer = -9999;
  sim.protectionRemaining = 0;
  sim.worldModel.markAllDirty();
  sim.worldModel.rebuildFronts();

  a.troops = 9000;
  b.troops = 4000;
  const front = sim.worldModel.getFrontsBetween(a.id, b.id)[0];
  const commitTroops = 4500;
  const pred = sim.worldModel.forecastMonteCarlo(front, commitTroops, {
    samples: 12,
    seed: 2026,
    horizonSec: 8,
  });

  const startBTroops = b.troops;
  internalMap.inInstantReact = true;
  const launched = internalMap.launchExpansionAt(a, front.anchor[0], front.anchor[1], commitTroops / a.troops);
  assert(launched, 'Real battle wave launched cleanly');

  const dt = 1 / 60;
  for (let i = 0; i < 60 * 8; i++) {
    sim.step(dt);
  }
  internalMap.inInstantReact = false;

  let realCellsTaken = 0;
  for (let i = 0; i < bInitialCells.length; i++) {
    if (sim.ownerGrid[bInitialCells[i]] === a.id) realCellsTaken++;
  }
  const realWave = sim.waves.find((w) => w.ownerId === a.id && w.targetId === b.id);
  const realAtkLost = Math.max(0, commitTroops - (realWave?.troops ?? 0));
  const realDefNetDrop = Math.max(0, startBTroops - b.troops);

  const cellErrRatio =
    realCellsTaken > 0 ? Math.abs(pred.cellsTaken - realCellsTaken) / Math.max(100, realCellsTaken) : 1;
  console.log(
    `ACCURACY: cells pred=${pred.cellsTaken.toFixed(0)} vs real=${realCellsTaken} (err=${(cellErrRatio * 100).toFixed(1)}%), ` +
      `atkLost pred=${pred.troopsLost.toFixed(0)} vs real=${realAtkLost.toFixed(0)}, ` +
      `defLost pred=${pred.defenderTroopsLost.toFixed(0)} vs realNetDrop=${realDefNetDrop.toFixed(0)}, ` +
      `winProb=${pred.winProbability.toFixed(3)}`
  );

  assert(realCellsTaken > 0 && pred.cellsTaken > 0, 'Both real battle and forecast capture positive territory');
  assert(pred.winProbability > 0.5, `Forecast correctly favors stronger attacker (p=${pred.winProbability.toFixed(3)})`);
  assert(cellErrRatio < 0.85, `Forecast cellsTaken is within broad directional bound of real battle (err=${(cellErrRatio * 100).toFixed(1)}%)`);
}

function testClassicAdvancedIsolation(): void {
  const classic = makeSim({ seed: 202, gameplayMode: 'classic' });
  const adv = makeSim({ seed: 202, gameplayMode: 'advanced' });
  classic.protectionRemaining = 0;
  adv.protectionRemaining = 0;

  // Give nations 1 and 2 an active shared border in the Advanced instance
  const { a, b } = setupTwoBorderingNations(adv, 1.0);
  a.isPlayer = false;
  b.isPlayer = false;
  a.aiTimer = 0;
  b.aiTimer = 0;
  a.troops = 12000;
  b.troops = 6000;

  const dt = 1 / 60;
  for (let i = 0; i < 60 * 5; i++) {
    classic.step(dt);
    adv.step(dt);
  }

  assert(
    classic.getAdvancedAIStats() === null && classic.getAdvancedAISummary(1) === null,
    'Classic mode never initializes or writes Advanced AI state'
  );
  // Early game (> 15 major powers) runs Tier 1 Lightweight AI cleanly
  assert(
    adv.getActiveTier2Count() === 0 && adv.getLightweightAIMetrics().evalCount > 0,
    `Early game uses Tier 1 Lightweight AI before threshold (lwEvals=${adv.getLightweightAIMetrics().evalCount})`
  );

  // Simulate late-game consolidation to 10 major powers (<= threshold 15), keeping a & b alive
  adv.isSpectating = true;
  const internalAdv = adv as unknown as { eliminateNation: (id: number, killerId: number) => void };
  const sorted = adv.nations
    .filter((n) => n.alive && n.id !== a.id && n.id !== b.id && !n.isPlayer)
    .sort((x, y) => y.pixels - x.pixels);
  for (let i = 7; i < sorted.length; i++) {
    internalAdv.eliminateNation(sorted[i].id, a.id);
  }
  a.troops = Math.max(a.troops, 14000);
  b.troops = Math.max(b.troops, 7000);

  for (let i = 0; i < 60 * 6; i++) {
    adv.step(dt);
  }

  const advStats = adv.getAdvancedAIStats();
  assert(
    adv.getActiveTier2Count() > 0 &&
      advStats !== null &&
      advStats.forecastsRun > 0 &&
      adv.getAdvancedAISummary(a.id) !== null,
    `Late-game major powers activate Tier 2 & execute forecasts (tier2=${adv.getActiveTier2Count()}, forecastsRun=${advStats?.forecastsRun}, hits=${advStats?.forecastCacheHits})`
  );

  // Verify Classic determinism regardless of running an Advanced sim alongside
  const classicRef = makeSim({ seed: 202, gameplayMode: 'classic' });
  classicRef.protectionRemaining = 0;
  for (let i = 0; i < 60 * 5; i++) {
    classicRef.step(dt);
  }
  const samePixels = classic.nations.every((n, idx) => n.pixels === classicRef.nations[idx].pixels);
  const sameTroops = classic.nations.every((n, idx) => Math.abs(n.troops - classicRef.nations[idx].troops) < 1e-6);
  assert(samePixels && sameTroops, 'Classic Blitz outcomes remain deterministic and isolated from Advanced Blitz');
}

function main(): void {
  installHeadlessDomStubs();
  testFrontDetectionAndDisconnectedBorders();
  testTerrainAwareAccessibility();
  testThreatSmoothingAndRiskDistinction();
  testForecastReproducibilityZeroMutationAndSensitivity();
  testForecastAccuracyAgainstRealBattle();
  testClassicAdvancedIsolation();
  console.log(`\nPhase 3 WorldModel Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main();
