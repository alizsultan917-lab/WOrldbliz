import { createCanvas } from '@napi-rs/canvas';
import { BlitzSimulation, OWNER_FREE } from '../src/engine/blitzSim';
import { AdvancedStrategicAI, getDoctrineModifiers } from '../src/engine/ai/advancedStrategicAI';
import { DOCTRINES } from '../src/engine/diplomacy/doctrines';
import type { BlitzConfig } from '../src/types/blitz';
import type { DoctrineId } from '../src/types/diplomacy';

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
    seed: 77,
    gameplayMode: 'advanced',
    ...overrides,
  });
  sim.startNow();
  sim.protectionRemaining = 0;
  return sim;
}

function findDryPatch(sim: BlitzSimulation, minSide = 88): [number, number] {
  const { width, height, terrain } = sim.map;
  for (let y = minSide; y < height - minSide; y += 10) {
    for (let x = minSide; x < width - minSide; x += 10) {
      let ok = true;
      for (let dy = -Math.floor(minSide / 2); dy <= Math.floor(minSide / 2) && ok; dy += 6) {
        for (let dx = -Math.floor(minSide / 2); dx <= Math.floor(minSide / 2); dx += 6) {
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

function paintRect(sim: BlitzSimulation, ownerId: number, x0: number, y0: number, x1: number, y1: number): number {
  const { width, height, terrain, defenseModifier } = sim.map;
  const internal = sim as unknown as { setOwner: (idx: number, next: number) => void; suppressSetOwnerDeath: boolean };
  let count = 0;
  internal.suppressSetOwnerDeath = true;
  for (let y = Math.max(1, y0); y <= Math.min(height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(width - 2, x1); x++) {
      const idx = y * width + x;
      if (terrain[idx] === 0) continue;
      defenseModifier[idx] = 1.0;
      internal.setOwner(idx, ownerId);
      count++;
    }
  }
  internal.suppressSetOwnerDeath = false;
  return count;
}

function clearNation(sim: BlitzSimulation, id: number): void {
  const internal = sim as unknown as { setOwner: (idx: number, next: number) => void; suppressSetOwnerDeath: boolean };
  internal.suppressSetOwnerDeath = true;
  for (let i = 0; i < sim.ownerGrid.length; i++) {
    if (sim.ownerGrid[i] === id) internal.setOwner(i, OWNER_FREE);
  }
  internal.suppressSetOwnerDeath = false;
}

function setupThreeWayNeighborhood(sim: BlitzSimulation) {
  const a = sim.nations[1];
  const weak = sim.nations[2];
  const strong = sim.nations[3];
  const [cx, cy] = findDryPatch(sim, 92);

  clearNation(sim, a.id);
  clearNation(sim, weak.id);
  clearNation(sim, strong.id);

  // A in center, Weak on east, Strong on west
  const aPx = paintRect(sim, a.id, cx - 18, cy - 18, cx + 18, cy + 18);
  const wPx = paintRect(sim, weak.id, cx + 19, cy - 18, cx + 44, cy + 18);
  const sPx = paintRect(sim, strong.id, cx - 44, cy - 18, cx - 19, cy + 18);

  a.alive = true; a.x = cx; a.y = cy; a.pixels = aPx; a.troops = 10000; a.troopCap = 24000; a.allies = []; a.attackBonus = 1; a.defenseBonus = 1;
  weak.alive = true; weak.x = cx + 31; weak.y = cy; weak.pixels = wPx; weak.troops = 3200; weak.troopCap = 16000; weak.allies = []; weak.attackBonus = 1; weak.defenseBonus = 1;
  strong.alive = true; strong.x = cx - 31; strong.y = cy; strong.pixels = sPx; strong.troops = 22000; strong.troopCap = 30000; strong.allies = []; strong.attackBonus = 1; strong.defenseBonus = 1;

  sim.worldModel.markAllDirty();
  sim.worldModel.rebuildFronts();
  sim.worldModel.resetThreatSmoothing();
  return { a, weak, strong };
}

function makeBaseContext(
  sim: BlitzSimulation,
  overrides: Partial<Parameters<AdvancedStrategicAI['decide']>[1]> = {}
): Parameters<AdvancedStrategicAI['decide']>[1] {
  return {
    elapsedSeconds: sim.elapsedSeconds,
    protectionRemaining: 0,
    worldSeed: sim.config.seed,
    totalLandPixels: sim.map.totalLandPixels,
    nations: sim.nations,
    worldModel: sim.worldModel,
    activeWars: [],
    isUnderAttack: false,
    hasFreeBorder: false,
    bestFreePx: 0,
    existingWaveTroopsByTarget: new Map(),
    getProfile: (nid) => sim.diplomacy.getProfile(nid),
    getRelationStats: (fromId, toId) => {
      const r = sim.diplomacy.getRelation(fromId, toId);
      return { hostility: r.hostility, trust: r.trust, betrayalCount: r.betrayalCount };
    },
    isSameOrAllied: (aId, bId) => sim.isSameOrAllied(aId, bId),
    isTruceActive: (aId, bId) => sim.diplomacy.isTruceActive(aId, bId, sim.elapsedSeconds),
    getOtherWarsCount: () => 0,
    getEconomyActionNeeded: () => false,
    isSuperpowerThreat: () => false,
    ...overrides,
  };
}

function testTargetSelectionWeakAndDistracted(): void {
  const sim = makeSim({ seed: 401 });
  const { a, weak, strong } = setupThreeWayNeighborhood(sim);
  const ai = new AdvancedStrategicAI();
  sim.elapsedSeconds = 20;
  sim.worldModel.syncElapsedSeconds(20);

  const ctx = makeBaseContext(sim, {
    getOtherWarsCount: (nid) => (nid === weak.id ? 2 : 0),
  });
  const out = ai.decide(a, ctx);
  const opps = out.summary.cachedOpportunities;
  assert(opps.length >= 2, `Evaluated multiple neighbor targets (count=${opps.length})`);
  assert(opps[0].foeId === weak.id, `Chose vulnerable/distracted neighbor over strong rival (top=${opps[0].foeId}, expected=${weak.id})`);
  assert(opps[0].weakness > opps[1].weakness, `Weakness signal distinguishes weak (${opps[0].weakness.toFixed(2)}) vs strong (${opps[1].weakness.toFixed(2)})`);
  assert(opps[0].distraction > 0.4, `Distraction signal detects neighbor fighting 2 other wars (${opps[0].distraction.toFixed(2)})`);
  assert(opps[0].depletedReserve > 0.5, `Depleted reserve signal detects low troop fill (${opps[0].depletedReserve.toFixed(2)})`);
  assert(out.reserveNeeded > 0 && out.availableForce <= a.troops - out.reserveNeeded, `Maintains reserve (${out.reserveNeeded}) and bounds availableForce (${out.availableForce})`);
  assert(out.orders.every((o) => o.targetId !== strong.id), 'Does not launch suicidal attack against vastly stronger neighbor');
}

function testNoSuicidalAttacks(): void {
  const sim = makeSim({ seed: 402 });
  const { a, weak, strong } = setupThreeWayNeighborhood(sim);
  // Make weak dead/allied so only the giant strong rival borders A
  weak.alive = false;
  a.troops = 3500;
  strong.troops = 26000;
  sim.worldModel.rebuildFronts();

  const ai = new AdvancedStrategicAI();
  sim.elapsedSeconds = 25;
  sim.worldModel.syncElapsedSeconds(25);
  const out = ai.decide(a, makeBaseContext(sim));
  assert(out.orders.length === 0, `Refuses suicidal attack against 7.4x stronger neighbor (orders=${out.orders.length})`);
}

function testCampaignReinforceAndAbort(): void {
  const sim = makeSim({ seed: 403 });
  const { a, weak } = setupThreeWayNeighborhood(sim);
  const ai = new AdvancedStrategicAI();
  sim.elapsedSeconds = 30;
  sim.worldModel.syncElapsedSeconds(30);

  // Start campaign against weak
  const r1 = ai.decide(a, makeBaseContext(sim));
  assert(r1.campaign !== null && r1.campaign.targetId === weak.id, `Started persistent campaign against weak target (phase=${r1.campaign?.phase})`);

  // Simulate successful active wave & territory gain -> EXPLOIT + reinforce order
  sim.elapsedSeconds = 33.5;
  sim.worldModel.syncElapsedSeconds(33.5);
  weak.pixels = Math.round(weak.pixels * 0.65);
  weak.troops = 1800;
  const r2 = ai.decide(
    a,
    makeBaseContext(sim, {
      activeWars: [weak.id],
      existingWaveTroopsByTarget: new Map([[weak.id, 1800]]),
    })
  );
  assert(
    r2.campaign !== null && (r2.campaign.phase === 'EXPLOIT' || r2.campaign.phase === 'STRIKE'),
    `Successful campaign advances cleanly (phase=${r2.campaign?.phase})`
  );
  assert(
    r2.orders.some((o) => o.targetId === weak.id && o.kind === 'reinforce'),
    `Active winning campaign receives reinforcement order (orders=${r2.orders.map((o) => `${o.kind}:${o.targetId}`).join(',')})`
  );

  // Simulate catastrophic reinforcement reversal -> campaign ABORTS
  sim.elapsedSeconds = 40;
  sim.worldModel.syncElapsedSeconds(40);
  weak.troops = 32000;
  weak.pixels = r1.campaign ? r1.campaign.startTargetPx + 50 : weak.pixels;
  a.pixels = Math.round((r1.campaign?.startSelfPx ?? a.pixels) * 0.72);
  a.troops = 4200;
  const r3 = ai.decide(a, makeBaseContext(sim, { activeWars: [weak.id], existingWaveTroopsByTarget: new Map() }));
  assert(r3.campaign === null, 'Failing campaign is cleanly aborted when odds collapse and territory is lost');
  assert(ai.getMetrics().campaignsAborted >= 1, `Aborted campaign metric recorded (${ai.getMetrics().campaignsAborted})`);
}

function testMultipleFrontMarginalAllocation(): void {
  const sim = makeSim({ seed: 404 });
  const a = sim.nations[1];
  const f1 = sim.nations[2];
  const f2 = sim.nations[3];
  const [cx, cy] = findDryPatch(sim, 92);
  clearNation(sim, a.id);
  clearNation(sim, f1.id);
  clearNation(sim, f2.id);

  const aPx = paintRect(sim, a.id, cx - 18, cy - 18, cx + 18, cy + 18);
  const f1Px = paintRect(sim, f1.id, cx + 19, cy - 18, cx + 44, cy + 18);
  const f2Px = paintRect(sim, f2.id, cx - 44, cy - 18, cx - 19, cy + 18);
  a.alive = true; a.x = cx; a.y = cy; a.pixels = aPx; a.troops = 20000; a.troopCap = 26000; a.allies = []; a.attackBonus = 1; a.defenseBonus = 1;
  f1.alive = true; f1.x = cx + 31; f1.y = cy; f1.pixels = f1Px; f1.troops = 4200; f1.troopCap = 16000; f1.allies = []; f1.attackBonus = 1; f1.defenseBonus = 1;
  f2.alive = true; f2.x = cx - 31; f2.y = cy; f2.pixels = f2Px; f2.troops = 4600; f2.troopCap = 16000; f2.allies = []; f2.attackBonus = 1; f2.defenseBonus = 1;
  sim.worldModel.markAllDirty();
  sim.worldModel.rebuildFronts();
  sim.worldModel.resetThreatSmoothing();

  const ai = new AdvancedStrategicAI();
  sim.elapsedSeconds = 20;
  sim.worldModel.syncElapsedSeconds(20);
  const out = ai.decide(a, makeBaseContext(sim, { activeWars: [f1.id, f2.id] }));
  const totalAlloc = out.orders.reduce((s, o) => s + o.troops, 0);
  assert(out.orders.length >= 2, `Marginal allocator coordinates across multiple active fronts (orders=${out.orders.length})`);
  assert(out.orders.every((o) => o.troops >= Math.round(a.troops * 0.12)), 'No tiny fragmented attack orders emitted');
  assert(totalAlloc <= out.availableForce + 5, `Total allocated (${totalAlloc}) stays within availableForce (${out.availableForce})`);
}

function testObjectiveHysteresisAndThreatReaction(): void {
  const sim = makeSim({ seed: 405 });
  const { a, weak, strong } = setupThreeWayNeighborhood(sim);
  const ai = new AdvancedStrategicAI();

  sim.elapsedSeconds = 10;
  sim.worldModel.syncElapsedSeconds(10);
  const r1 = ai.decide(a, makeBaseContext(sim, { hasFreeBorder: true, bestFreePx: 1200 }));
  const obj1 = r1.objective;

  // Minor fluctuation 1s later -> MUST NOT flip objective!
  sim.elapsedSeconds = 11;
  sim.worldModel.syncElapsedSeconds(11);
  const r2 = ai.decide(a, makeBaseContext(sim, { hasFreeBorder: true, bestFreePx: 850 }));
  assert(r2.objective === obj1, `Objective stays stable under minor fluctuations (${obj1} === ${r2.objective})`);

  // Severe incoming attack -> IMMEDIATE emergency switch to SURVIVAL + recall + defend order!
  sim.waves.push({
    id: 8888,
    ownerId: strong.id,
    targetId: a.id,
    troops: 14000,
    frontier: [],
    queued: null,
    speedBudget: 0,
    smoothedRate: 0,
    targetRate: 0,
    frontX: strong.x,
    frontY: strong.y,
    color: strong.color,
    active: true,
  });
  a.troops = 4800;
  sim.elapsedSeconds = 12;
  sim.worldModel.syncElapsedSeconds(12);
  const r3 = ai.decide(
    a,
    makeBaseContext(sim, {
      isUnderAttack: true,
      activeWars: [strong.id, weak.id],
      existingWaveTroopsByTarget: new Map([[weak.id, 1000]]),
    })
  );
  assert(r3.objective === 'SURVIVAL', `Severe incoming attack forces SURVIVAL objective (got ${r3.objective})`);
  assert(r3.recallLowValueWavesExcept === strong.id, `Recalls low-value foreign waves while defending against ${strong.id}`);
  assert(r3.orders.some((o) => o.kind === 'defend' && o.targetId === strong.id), 'Issues defensive counter order against attacker');
}

function testDoctrineDivergence(): void {
  const mkProfile = (id: DoctrineId) => ({
    primary: id,
    secondary: null,
    ambition: 'territorial_expansion' as const,
    traits: { ...DOCTRINES[id].baseTraits, warFatigue: 0, diplomaticInfluence: 50 },
    reputation: 60,
    warDurationSec: 0,
    totalLosses: 0,
    betrayalsCommitted: 0,
    betrayalsSuffered: 0,
    treatiesHonoured: 0,
    treatiesBroken: 0,
    assistanceSentCount: 0,
    assistanceRefusedCount: 0,
    lastReassessmentTime: 0,
    lastAllegianceSwitchTime: 0,
    lastRandomEventTime: 0,
    evolutionNotes: [],
    strategicPriorities: { targetRivalId: null, protectTargetId: null, avoidWarUntil: 0, focusDefense: false },
  });

  const agg = getDoctrineModifiers(mkProfile('intelligent_aggressor'));
  const naive = getDoctrineModifiers(mkProfile('naive_peacekeeper'));
  const fort = getDoctrineModifiers(mkProfile('defensive_fortress'));
  const manip = getDoctrineModifiers(mkProfile('opportunistic_manipulator'));

  assert(agg.aggression > naive.aggression && agg.minWinProbability < naive.minWinProbability, `Aggressor more aggressive than Naive Peacekeeper (winMin ${agg.minWinProbability.toFixed(2)} < ${naive.minWinProbability.toFixed(2)})`);
  assert(fort.reserveCaution > agg.reserveCaution, `Defensive Fortress keeps larger reserve caution (${fort.reserveCaution.toFixed(2)} > ${agg.reserveCaution.toFixed(2)})`);
  assert(manip.opportunism > naive.opportunism, `Opportunistic Manipulator prioritizes opportunism (${manip.opportunism.toFixed(2)} > ${naive.opportunism.toFixed(2)})`);
  assert(Object.keys(DOCTRINES).every((id) => Number.isFinite(getDoctrineModifiers(mkProfile(id as DoctrineId)).reserveCaution)), 'All 14 doctrines produce valid finite modifiers');
}

function testReproducibilityAndClassicIsolation(): void {
  const adv1 = makeSim({ seed: 303, gameplayMode: 'advanced' });
  const adv2 = makeSim({ seed: 303, gameplayMode: 'advanced' });
  const cls = makeSim({ seed: 303, gameplayMode: 'classic' });

  const dt = 1 / 60;
  for (let i = 0; i < 60 * 8; i++) {
    adv1.step(dt);
    adv2.step(dt);
    cls.step(dt);
  }

  // Consolidate both Advanced sims identically to 10 major powers so Tier 2 activates
  for (const sim of [adv1, adv2]) {
    sim.isSpectating = true;
    sim.protectionRemaining = 0;
    const alive = sim.nations.filter((n) => n.alive && !n.isPlayer).sort((a, b) => b.pixels - a.pixels);
    const internal = sim as unknown as { eliminateNation: (id: number, killerId: number) => void };
    for (let i = 10; i < alive.length; i++) {
      internal.eliminateNation(alive[i].id, alive[i % 10].id);
    }
  }
  for (let i = 0; i < 60 * 7; i++) {
    adv1.step(dt);
    adv2.step(dt);
  }

  const samePixels = adv1.nations.every((n, i) => n.pixels === adv2.nations[i].pixels);
  const sameTroops = adv1.nations.every((n, i) => Math.abs(n.troops - adv2.nations[i].troops) < 1e-6);
  assert(samePixels && sameTroops, 'Identical seeds produce bit-for-bit reproducible Advanced Blitz outcomes across Tier 1 & Tier 2');
  assert(cls.getAdvancedAIMetrics() === null && cls.getAdvancedNationState(1) === null, 'Classic mode has zero Advanced Strategic AI state');
  const m = adv1.getAdvancedAIMetrics();
  assert(
    adv1.getActiveTier2Count() > 0 && m !== null && m.strategicEvals > 0,
    `Advanced mode executes unified strategic evaluations for late-game Tier 2 powers (tier2=${adv1.getActiveTier2Count()}, evals=${m?.strategicEvals}, objChanges=${m?.objectiveChanges})`
  );
}

function main(): void {
  installHeadlessDomStubs();
  testTargetSelectionWeakAndDistracted();
  testNoSuicidalAttacks();
  testCampaignReinforceAndAbort();
  testMultipleFrontMarginalAllocation();
  testObjectiveHysteresisAndThreatReaction();
  testDoctrineDivergence();
  testReproducibilityAndClassicIsolation();
  console.log(`\nPhase 4 Strategic AI Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main();
