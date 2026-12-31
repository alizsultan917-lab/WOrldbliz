import { createCanvas } from '@napi-rs/canvas';
import { BlitzSimulation } from '../src/engine/blitzSim';
import { AIDecisionScheduler, AIPriority } from '../src/engine/ai/aiScheduler';
import { sanitizeAdvancedAIThreshold } from '../src/config/blitzConfig';
import type { GameplayMode, WorldSizeId } from '../src/types/blitz';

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
        throw new Error(`Unsupported tag: ${tag}`);
      },
    };
  }
}

function makeSim(opts: {
  seed?: number;
  worldSize?: WorldSizeId;
  gameplayMode?: GameplayMode;
  threshold?: number;
}): BlitzSimulation {
  const sim = new BlitzSimulation({
    mapRegion: 'world',
    worldSize: opts.worldSize ?? 'compact',
    startingEra: 'modern',
    matchDurationMinutes: null,
    goalAreaPercent: 100,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed: opts.seed ?? 101,
    gameplayMode: opts.gameplayMode ?? 'advanced',
    advancedAIActivationThreshold: opts.threshold,
  });
  sim.getPlayer().isPlayer = false;
  sim.isSpectating = true;
  sim.startNow();
  return sim;
}

function testThresholdSanitization(): void {
  assert(sanitizeAdvancedAIThreshold(undefined) === 15, 'Default Advanced AI threshold is 15');
  assert(sanitizeAdvancedAIThreshold(2) === 7, 'Threshold clamps minimum to 7');
  assert(sanitizeAdvancedAIThreshold(25) === 15, 'Threshold clamps maximum to 15');
  assert(sanitizeAdvancedAIThreshold(10) === 10, 'Threshold preserves valid integer 10');
}

function testScenarioA_EarlyGameLightweightActive(): void {
  const sim = makeSim({ seed: 11, worldSize: 'compact', gameplayMode: 'advanced' });
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 6; i++) sim.step(dt);

  const sched = sim.getAISchedulerMetrics();
  const lw = sim.getLightweightAIMetrics();
  const adv = sim.getAdvancedAIMetrics()!;
  const wavesOrGains = sim.nations.some((n) => n.alive && n.pixels > 1800) || sim.waves.length > 0;
  assert(
    sched.survivingMajorPowers > 15 &&
      sched.activeTier2Count === 0 &&
      lw.evalCount > 0 &&
      adv.strategicEvals === 0 &&
      wavesOrGains,
    `Scenario A (Early Game): Tier 1 active (${lw.evalCount} evals), Tier 2 off (${sched.activeTier2Count}), active expansion=${wavesOrGains}`
  );
}

function testScenarioB_SimultaneousWarReaction(): void {
  const sim = makeSim({ seed: 22, worldSize: 'compact', gameplayMode: 'advanced' });
  (sim as unknown as { protectionRemaining: number }).protectionRemaining = 0;

  // Create shared border & active attacks across multiple nations
  const { width } = sim.map;
  const n1 = sim.nations[1];
  const n2 = sim.nations[2];
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -12; dx < 0; dx++) {
      const x = Math.max(1, Math.min(width - 2, Math.round(width * 0.5 + dx)));
      const y = Math.max(1, Math.min(sim.map.height - 2, Math.round(sim.map.height * 0.5 + dy)));
      if (sim.map.terrain[y * width + x] > 0) (sim as unknown as { setOwner: (i: number, o: number) => void }).setOwner(y * width + x, n1.id);
    }
    for (let dx = 0; dx <= 12; dx++) {
      const x = Math.max(1, Math.min(width - 2, Math.round(width * 0.5 + dx)));
      const y = Math.max(1, Math.min(sim.map.height - 2, Math.round(sim.map.height * 0.5 + dy)));
      if (sim.map.terrain[y * width + x] > 0) (sim as unknown as { setOwner: (i: number, o: number) => void }).setOwner(y * width + x, n2.id);
    }
  }
  n1.troops = 18000;
  n2.troops = 16000;
  const launch = (sim as unknown as { launchExpansionAt: (n: typeof n1, x: number, y: number, p: number) => boolean }).launchExpansionAt;
  const launched = launch.call(sim, n1, Math.round(width * 0.5 + 1), Math.round(sim.map.height * 0.5), 0.35);

  const prevLw = sim.getLightweightAIMetrics().evalCount;
  for (let i = 0; i < 60 * 2; i++) sim.step(1 / 60);
  const sched = sim.getAISchedulerMetrics();

  assert(
    launched && sched.urgentEventsHandled > 0 && sim.getLightweightAIMetrics().evalCount > prevLw,
    `Scenario B (Simultaneous War): Instant urgent reaction (${sched.urgentEventsHandled} urgent events handled)`
  );
}

function findDryPatch(sim: BlitzSimulation, minSide = 44): [number, number] {
  const { width, height, terrain } = sim.map;
  for (let y = minSide; y < height - minSide; y += 8) {
    for (let x = minSide; x < width - minSide; x += 8) {
      let ok = true;
      for (let dy = -Math.floor(minSide / 2); dy <= Math.floor(minSide / 2) && ok; dy += 4) {
        for (let dx = -Math.floor(minSide / 2); dx <= Math.floor(minSide / 2); dx += 4) {
          if (terrain[(y + dy) * width + (x + dx)] === 0) {
            ok = false;
            break;
          }
        }
      }
      if (ok) return [x, y];
    }
  }
  return [Math.floor(width / 2), Math.floor(height / 2)];
}

function testScenarioC_ExtremeWeakNeighborElimination(): void {
  const sim = makeSim({ seed: 33, worldSize: 'compact', gameplayMode: 'advanced' });
  (sim as unknown as { protectionRemaining: number }).protectionRemaining = 0;
  const a = sim.nations[1];
  const b = sim.nations[2];
  const { width } = sim.map;
  const internal = sim as unknown as {
    setOwner: (i: number, o: number) => void;
    suppressSetOwnerDeath: boolean;
    refreshBorderAdjacency: () => void;
  };
  const [cx, cy] = findDryPatch(sim, 52);
  internal.suppressSetOwnerDeath = true;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === a.id || sim.ownerGrid[i] === b.id) {
      internal.setOwner(i, -1);
    }
  }
  for (let dy = -16; dy <= 16; dy++) {
    for (let dx = -20; dx < 0; dx++) {
      internal.setOwner((cy + dy) * width + (cx + dx), a.id);
    }
    for (let dx = 0; dx <= 8; dx++) {
      internal.setOwner((cy + dy) * width + (cx + dx), b.id);
    }
  }
  internal.suppressSetOwnerDeath = false;
  a.x = cx - 10;
  a.y = cy;
  b.x = cx + 4;
  b.y = cy;
  internal.refreshBorderAdjacency();
  a.troops = 32000;
  a.troopCap = 50000;
  a.aiTimer = 0;
  b.peakPixels = Math.max(b.pixels * 3, 2500);
  b.troops = 500;
  b.troopCap = 12000;
  b.aiTimer = 999;

  for (let i = 0; i < 60 * 4; i++) {
    b.aiTimer = 999;
    sim.step(1 / 60);
  }
  const attackedWeak =
    !b.alive ||
    sim.waves.some((w) => w.ownerId === a.id && w.targetId === b.id) ||
    sim.diplomacy.getDecisionTrace(a.id)?.action === 'pursue_eliminate' ||
    sim.diplomacy.getDecisionTrace(a.id)?.targetId === b.id;
  assert(attackedWeak, 'Scenario C (Weak Neighbor): Lightweight AI targets & pushes weakened neighbor');
}

function testScenarioD_ProtectionEndStaggeredNoSpike(): void {
  const sim = makeSim({ seed: 44, worldSize: 'compact', gameplayMode: 'advanced' });
  (sim as unknown as { protectionRemaining: number }).protectionRemaining = 0.05;
  const evalsPerTick: number[] = [];
  for (let i = 0; i < 45; i++) {
    const before = sim.getLightweightAIMetrics().evalCount;
    sim.step(1 / 60);
    evalsPerTick.push(sim.getLightweightAIMetrics().evalCount - before);
  }
  const maxInSingleTick = Math.max(...evalsPerTick);
  const totalOverWindow = evalsPerTick.reduce((s, v) => s + v, 0);
  assert(
    maxInSingleTick <= 14 && totalOverWindow >= 15,
    `Scenario D (Protection End): Bounded stagger (maxInSingleTick=${maxInSingleTick}, total=${totalOverWindow})`
  );
}

function testScenarioE_F_StaggeredTier2PromotionAndRemnantExclusion(): void {
  for (const thr of [7, 10, 15]) {
    const sim = makeSim({ seed: 55 + thr, worldSize: 'compact', gameplayMode: 'advanced', threshold: thr });
    (sim as unknown as { protectionRemaining: number }).protectionRemaining = 0;
    const alive = sim.nations.filter((n) => n.alive && !n.isPlayer).sort((a, b) => b.pixels - a.pixels);
    const elim = (sim as unknown as { eliminateNation: (id: number, k: number) => void }).eliminateNation.bind(sim);

    // Keep thr major powers + 2 tiny collapsed 1-pixel-strip remnants (total alive = thr + 2, major powers = thr)
    const keepTotal = Math.min(alive.length, thr + 2);
    for (let i = keepTotal; i < alive.length; i++) {
      elim(alive[i].id, alive[0].id);
    }
    // Shrink last 2 kept nations into tiny remnants so they fail major-power share
    const tinyA = alive[keepTotal - 1];
    const tinyB = alive[keepTotal - 2];
    const setOwner = (sim as unknown as { setOwner: (i: number, o: number) => void }).setOwner.bind(sim);
    for (const tiny of [tinyA, tinyB]) {
      let kept = 0;
      for (let i = 0; i < sim.ownerGrid.length; i++) {
        if (sim.ownerGrid[i] === tiny.id) {
          if (kept < 12) kept++;
          else setOwner(i, alive[0].id);
        }
      }
      tiny.troops = 200;
      tiny.isSuperpower = false;
    }

    // Step 1 frame -> only 1 Tier 2 should promote initially (staggered!)
    sim.step(1 / 60);
    const afterOneStep = sim.getActiveTier2Count();
    assert(afterOneStep <= 1, `Threshold ${thr}: First step promotes at most 1 Tier 2 nation (got ${afterOneStep})`);

    // Step 6s -> all eligible major powers promote while tiny remnants remain Tier 1!
    for (let i = 0; i < 60 * 6; i++) sim.step(1 / 60);
    const tinyAIsT2 = tinyA.alive ? sim.isNationTier2(tinyA.id) : false;
    const tinyBIsT2 = tinyB.alive ? sim.isNationTier2(tinyB.id) : false;
    assert(
      sim.getActiveTier2Count() >= Math.min(thr, 5) && !tinyAIsT2 && !tinyBIsT2,
      `Threshold ${thr}: Major powers promoted to Tier 2 (${sim.getActiveTier2Count()}), tiny remnants stayed Tier 1`
    );
  }
}

function testScenarioG_ClassicAndAdvancedCompliance(): void {
  const cls = makeSim({ seed: 77, worldSize: 'compact', gameplayMode: 'classic', threshold: 15 });
  const alive = cls.nations.filter((n) => n.alive && !n.isPlayer);
  const elim = (cls as unknown as { eliminateNation: (id: number, k: number) => void }).eliminateNation.bind(cls);
  for (let i = 10; i < alive.length; i++) elim(alive[i].id, alive[0].id);
  for (let i = 0; i < 60 * 5; i++) cls.step(1 / 60);

  const sched = cls.getAISchedulerMetrics();
  assert(
    cls.getAdvancedAIMetrics() === null && sched.classicTier2Evals > 0 && sched.advancedEvals === 0,
    `Scenario G (Classic Compliance): Tier 2 runs Classic AI (${sched.classicTier2Evals} evals) & keeps Advanced state null`
  );
}

function testSchedulerAgingZeroStarvation(): void {
  const sched = new AIDecisionScheduler();
  for (let id = 1; id <= 20; id++) {
    sched.enqueue(id, AIPriority.ORDINARY, 'safety_refresh', 0, 0);
  }
  const out: ReturnType<typeof sched.drainDueJobs> = [];
  // Drain at t=0.1 (budget 4 -> 16 remain)
  sched.drainDueJobs(0.1, () => false, () => true, 4, 1, out);
  assert(out.length === 4 && sched.metrics.queuedJobsCount === 16, 'Scheduler respects budget & preserves queued jobs');

  // Drain at t=3.0 -> remaining jobs age cleanly to P1 with zero starvation
  let totalProcessed = out.length;
  for (let t = 3.0; t < 3.2; t += 0.05) {
    sched.drainDueJobs(t, () => false, () => true, 6, 1, out);
    totalProcessed += out.length;
  }
  assert(
    totalProcessed === 20 && sched.metrics.agedPromotions > 0 && sched.metrics.queuedJobsCount === 0,
    `Scheduler aged jobs (${sched.metrics.agedPromotions}) & processed all 20 without drops`
  );
}

installHeadlessDomStubs();
testThresholdSanitization();
testScenarioA_EarlyGameLightweightActive();
testScenarioB_SimultaneousWarReaction();
testScenarioC_ExtremeWeakNeighborElimination();
testScenarioD_ProtectionEndStaggeredNoSpike();
testScenarioE_F_StaggeredTier2PromotionAndRemnantExclusion();
testScenarioG_ClassicAndAdvancedCompliance();
testSchedulerAgingZeroStarvation();

console.log(`\nHierarchical AI Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
