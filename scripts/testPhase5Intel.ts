import { createCanvas } from '@napi-rs/canvas';
import { BlitzSimulation } from '../src/engine/blitzSim';
import { getDoctrineModifiers } from '../src/engine/ai/advancedStrategicAI';
import {
  createInitialPhase5Metrics,
  evaluateAllianceIntelligence,
  evaluateEconomicIntelligence,
  evaluatePeaceIntelligence,
} from '../src/engine/ai/diplomacyEconomyIntel';
import { createDoctrineProfile } from '../src/engine/diplomacy/doctrines';
import { SeededRNG } from '../src/engine/rng';
import type { BlitzConfig, BuildingSlotId, Nation, PlacedBuilding } from '../src/types/blitz';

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

function makeMods(id: Parameters<typeof createDoctrineProfile>[1] = 'clausewitz') {
  return getDoctrineModifiers(createDoctrineProfile(new SeededRNG(42), id));
}

function makeNation(overrides: Partial<Nation> = {}): Nation {
  return {
    id: 0,
    name: 'TestLand',
    code: 'TL',
    color: '#3366cc',
    rgb: [51, 102, 204],
    isPlayer: false,
    alive: true,
    x: 100,
    y: 100,
    pixels: 600,
    troops: 12000,
    troopCap: 24000,
    troopRate: 120,
    gold: 200_000,
    goldRate: 10_000,
    allies: [],
    tradingWith: [],
    embargoed: [],
    advantages: [],
    pendingAdvantageChoices: 0,
    buildingCounts: {},
    growthBonus: 1,
    tradeBonus: 1,
    attackBonus: 1,
    defenseBonus: 1,
    discountMult: 1,
    aiTimer: 0,
    ...overrides,
  } as Nation;
}

function makeConfig(seed: number, gameplayMode: 'classic' | 'advanced'): BlitzConfig {
  return {
    mapRegion: 'world',
    worldSize: 'compact',
    startingEra: 'modern',
    matchDurationMinutes: null,
    goalAreaPercent: 80,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed,
    gameplayMode,
  };
}

function testAllianceIntelligence(): void {
  const m = createInitialPhase5Metrics();
  const mods = makeMods('clausewitz');

  // 1. Refuse to ally active campaign target
  const campRefusal = evaluateAllianceIntelligence(
    {
      receiverId: 0,
      proposerId: 1,
      kind: 'defensive_alliance',
      receiverTroops: 15000,
      receiverTroopCap: 25000,
      proposerTroops: 12000,
      proposerTroopCap: 25000,
      proposerReputation: 60,
      betrayalCount: 0,
      allianceAcceptPenalty: 0,
      hostility: 20,
      trust: 55,
      receiverWars: [1],
      proposerWars: [0],
      proposerAlliedWithEnemy: false,
      commonEnemyCount: 0,
      isUnderAttack: false,
      isSuperpowerThreatProposer: false,
      activeCampaignTargetId: 1,
      objective: 'ELIMINATION_CAMPAIGN',
      topThreatId: 1,
      topThreatScore: 200,
      mods,
      baseScore: 28,
      baseAccept: true,
    },
    m
  );
  assert(!campRefusal.accept && campRefusal.scoreDelta < -20, 'Alliance intel refuses active campaign target');

  // 2. Refuse unreliable betrayer
  const betrayerRefusal = evaluateAllianceIntelligence(
    {
      receiverId: 0,
      proposerId: 2,
      kind: 'defensive_alliance',
      receiverTroops: 14000,
      receiverTroopCap: 24000,
      proposerTroops: 14000,
      proposerTroopCap: 24000,
      proposerReputation: 30,
      betrayalCount: 2,
      allianceAcceptPenalty: 40,
      hostility: 15,
      trust: 45,
      receiverWars: [],
      proposerWars: [],
      proposerAlliedWithEnemy: false,
      commonEnemyCount: 0,
      isUnderAttack: false,
      isSuperpowerThreatProposer: false,
      activeCampaignTargetId: null,
      objective: 'REGIONAL_EXPANSION',
      topThreatId: null,
      topThreatScore: 0,
      mods,
      baseScore: 30,
      baseAccept: true,
    },
    m
  );
  assert(!betrayerRefusal.accept, 'Alliance intel refuses serial betrayer');

  // 3. Refuse toxic overstretched entanglement
  const entangleRefusal = evaluateAllianceIntelligence(
    {
      receiverId: 0,
      proposerId: 3,
      kind: 'defensive_alliance',
      receiverTroops: 16000,
      receiverTroopCap: 25000,
      proposerTroops: 5000,
      proposerTroopCap: 25000,
      proposerReputation: 60,
      betrayalCount: 0,
      allianceAcceptPenalty: 0,
      hostility: 5,
      trust: 55,
      receiverWars: [],
      proposerWars: [4, 5],
      proposerAlliedWithEnemy: false,
      commonEnemyCount: 0,
      isUnderAttack: false,
      isSuperpowerThreatProposer: false,
      activeCampaignTargetId: null,
      objective: 'ECONOMIC_DEVELOPMENT',
      topThreatId: null,
      topThreatScore: 0,
      mods,
      baseScore: 26,
      baseAccept: true,
    },
    m
  );
  assert(!entangleRefusal.accept, 'Alliance intel refuses toxic multi-war entanglement');

  // 4. Accept strong protective partner sharing common enemy
  const goodAlly = evaluateAllianceIntelligence(
    {
      receiverId: 0,
      proposerId: 4,
      kind: 'defensive_alliance',
      receiverTroops: 10000,
      receiverTroopCap: 25000,
      proposerTroops: 18000,
      proposerTroopCap: 26000,
      proposerReputation: 70,
      betrayalCount: 0,
      allianceAcceptPenalty: 0,
      hostility: 0,
      trust: 62,
      receiverWars: [6],
      proposerWars: [6],
      proposerAlliedWithEnemy: false,
      commonEnemyCount: 1,
      isUnderAttack: true,
      isSuperpowerThreatProposer: false,
      activeCampaignTargetId: null,
      objective: 'DEFENSIVE_CONSOLIDATION',
      topThreatId: 6,
      topThreatScore: 900,
      mods,
      baseScore: 22,
      baseAccept: false,
    },
    m
  );
  assert(goodAlly.accept && goodAlly.scoreDelta > 15, 'Alliance intel accepts strong ally against common enemy');

  // 5. Favors quiet-flank NAP during campaign
  const quietNap = evaluateAllianceIntelligence(
    {
      receiverId: 0,
      proposerId: 7,
      kind: 'nap',
      receiverTroops: 15000,
      receiverTroopCap: 25000,
      proposerTroops: 14000,
      proposerTroopCap: 24000,
      proposerReputation: 65,
      betrayalCount: 0,
      allianceAcceptPenalty: 0,
      hostility: 10,
      trust: 50,
      receiverWars: [1],
      proposerWars: [],
      proposerAlliedWithEnemy: false,
      commonEnemyCount: 0,
      isUnderAttack: false,
      isSuperpowerThreatProposer: false,
      activeCampaignTargetId: 1,
      objective: 'ELIMINATION_CAMPAIGN',
      topThreatId: 1,
      topThreatScore: 300,
      mods,
      baseScore: 8,
      baseAccept: false,
    },
    m
  );
  assert(quietNap.accept && quietNap.scoreDelta >= 12, 'Alliance intel values quiet-flank NAP during active campaign');
  assert(m.alliancesRefusedWisely >= 3 && m.alliancesAccepted >= 2, `Metrics track refusals (${m.alliancesRefusedWisely}) and accepts (${m.alliancesAccepted})`);
}

function testPeaceIntelligence(): void {
  const m = createInitialPhase5Metrics();
  const mods = makeMods('clausewitz');

  // 1. Refuse premature ceasefire when decisively winning
  const refuseEarly = evaluatePeaceIntelligence(
    {
      targetId: 0,
      offererId: 1,
      targetTroops: 22000,
      targetTroopCap: 28000,
      offererTroops: 9000,
      targetPixels: 800,
      offererPixels: 400,
      targetActiveWars: 1,
      offererActiveWars: 1,
      isUnderAttack: false,
      objective: 'ELIMINATION_CAMPAIGN',
      campaign: { targetId: 1, primaryFrontId: null, primaryAnchor: null, phase: 'EXPLOIT', committedTroops: 5000, desiredGainPx: 200, startTargetPx: 500, startSelfPx: 700, forecastedLosses: 2000, estimatedCompletionSec: 12, defensiveReserve: 5000, startedAt: 10, phaseEnteredAt: 15, lastProgressAt: 18, lastProgressTargetPx: 400, abortReason: null },
      campaignWinProb: 0.78,
      topThreatId: 1,
      topThreatScore: 100,
      peaceBreaks: 0,
      mods,
    },
    m
  );
  assert(!refuseEarly.accept, 'Peace intel refuses premature ceasefire when winning decisively');

  // 2. Accept peace to close secondary front / pivot toward larger third threat
  const pivotPeace = evaluatePeaceIntelligence(
    {
      targetId: 0,
      offererId: 1,
      targetTroops: 12000,
      targetTroopCap: 25000,
      offererTroops: 13000,
      targetPixels: 600,
      offererPixels: 600,
      targetActiveWars: 2,
      offererActiveWars: 1,
      isUnderAttack: true,
      objective: 'DEFENSIVE_CONSOLIDATION',
      campaign: null,
      campaignWinProb: null,
      topThreatId: 2,
      topThreatScore: 15000,
      peaceBreaks: 0,
      mods,
    },
    m
  );
  assert(pivotPeace.accept, 'Peace intel accepts ceasefire to close secondary front / pivot');

  // 3. Accept peace when forecasted war is unwinnable
  const unwinnable = evaluatePeaceIntelligence(
    {
      targetId: 0,
      offererId: 1,
      targetTroops: 8000,
      targetTroopCap: 25000,
      offererTroops: 15000,
      targetPixels: 500,
      offererPixels: 700,
      targetActiveWars: 1,
      offererActiveWars: 1,
      isUnderAttack: true,
      objective: 'REGIONAL_EXPANSION',
      campaign: { targetId: 1, primaryFrontId: null, primaryAnchor: null, phase: 'STRIKE', committedTroops: 2000, desiredGainPx: 200, startTargetPx: 700, startSelfPx: 520, forecastedLosses: 5000, estimatedCompletionSec: 25, defensiveReserve: 4000, startedAt: 10, phaseEnteredAt: 10, lastProgressAt: 10, lastProgressTargetPx: 700, abortReason: null },
      campaignWinProb: 0.22,
      topThreatId: 1,
      topThreatScore: 1000,
      peaceBreaks: 0,
      mods,
    },
    m
  );
  assert(unwinnable.accept, 'Peace intel ends unwinnable forecasted war');

  // 4. Refuse serial truce-breaker when not desperate
  const refuseBreaker = evaluatePeaceIntelligence(
    {
      targetId: 0,
      offererId: 5,
      targetTroops: 15000,
      targetTroopCap: 25000,
      offererTroops: 15000,
      targetPixels: 600,
      offererPixels: 600,
      targetActiveWars: 1,
      offererActiveWars: 1,
      isUnderAttack: false,
      objective: 'DEFENSIVE_CONSOLIDATION',
      campaign: null,
      campaignWinProb: null,
      topThreatId: 5,
      topThreatScore: 200,
      peaceBreaks: 2,
      mods,
    },
    m
  );
  assert(!refuseBreaker.accept, 'Peace intel refuses serial truce-breaker when not desperate');
}

function testEconomicIntelligence(): void {
  const m = createInitialPhase5Metrics();
  const mods = makeMods('intelligent_peacekeeper');
  const costs: Partial<Record<BuildingSlotId, number>> = {
    city: 60_000,
    factory: 75_000,
    port: 70_000,
    barracks: 55_000,
    bunker: 45_000,
    sam: 260_000,
    launchpad: 320_000,
    airport: 180_000,
    missile: 120_000,
    nuke: 400_000,
  };

  const baseCtx = {
    economyPriority: 'economy' as const,
    activeWarsCount: 0,
    protectionRemaining: 60,
    threats: [],
    mods,
    ownBuildings: [] as PlacedBuilding[],
    maxBuildings: 12,
    canAffordEmergency: true,
    lastReinforceAgo: 99,
    lastMissileAgo: 99,
    getActionCost: (slot: BuildingSlotId) => costs[slot] ?? 100_000,
    getUpgradeCost: (b: PlacedBuilding) => (costs[b.type] ?? 100_000) * 1.15,
    getBuildingMaxLevel: () => 3,
    goldCoalitionMult: 1,
  };

  // 1. Save emergency cash reserve during active threat when low on gold
  const saved = evaluateEconomicIntelligence(
    {
      ...baseCtx,
      nation: makeNation({ gold: 85_000, troops: 9_000, troopCap: 24_000 }),
      objective: 'SURVIVAL',
      economyPriority: 'defense',
      isUnderAttack: true,
      activeWarsCount: 1,
      protectionRemaining: 0,
      threats: [{
        attackerId: 1,
        targetId: 0,
        etaSeconds: 3,
        militaryPower: 12000,
        intent: 1,
        availability: 1,
        enemyConcentrationNearBorder: 0.8,
        immediateThreat: 12000,
        longTermRisk: 8000,
        rawThreat: 12000,
        threat: 12000,
      }],
    },
    m
  );
  assert(saved.kind === 'save_reserve', `Econ intel preserves emergency reserve under threat (got ${saved.kind}: ${saved.reason})`);

  // 2. Trigger emergency troops mobilization when critically depleted under attack
  const emerg = evaluateEconomicIntelligence(
    {
      ...baseCtx,
      nation: makeNation({ gold: 120_000, troops: 4_000, troopCap: 24_000 }),
      objective: 'SURVIVAL',
      economyPriority: 'defense',
      isUnderAttack: true,
      activeWarsCount: 1,
      protectionRemaining: 0,
    },
    m
  );
  assert(emerg.kind === 'emergency_troops', `Econ intel mobilizes emergency troops when critical (got ${emerg.kind})`);

  // 3. Peacetime ROI selects factory with finite payback time & never wastes gold on bunker
  const peacePick = evaluateEconomicIntelligence(
    {
      ...baseCtx,
      nation: makeNation({ gold: 150_000, troops: 10_000, troopCap: 24_000, goldRate: 10_000 }),
      objective: 'ECONOMIC_DEVELOPMENT',
      isUnderAttack: false,
    },
    m
  );
  assert(
    peacePick.kind === 'build' && peacePick.slot === 'factory' && Number.isFinite(peacePick.paybackSec),
    `Econ intel picks high-ROI factory in peacetime (got ${peacePick.kind} ${peacePick.slot}, payback=${peacePick.paybackSec.toFixed(1)}s)`
  );

  // 4. Threatened nation picks bunker when under attack with spendable surplus
  const threatPick = evaluateEconomicIntelligence(
    {
      ...baseCtx,
      nation: makeNation({ gold: 240_000, troops: 12_000, troopCap: 24_000, buildingCounts: { factory: 2, city: 2, port: 1 } }),
      objective: 'DEFENSIVE_CONSOLIDATION',
      economyPriority: 'defense',
      isUnderAttack: true,
      activeWarsCount: 1,
      protectionRemaining: 0,
      threats: [{
        attackerId: 1,
        targetId: 0,
        etaSeconds: 2,
        militaryPower: 18000,
        intent: 1,
        availability: 1,
        enemyConcentrationNearBorder: 0.9,
        immediateThreat: 16000,
        longTermRisk: 10000,
        rawThreat: 18000,
        threat: 18000,
      }],
    },
    m
  );
  assert(
    threatPick.slot === 'bunker' || threatPick.slot === 'barracks',
    `Econ intel prioritizes defense/recovery under active siege (got ${threatPick.kind} ${threatPick.slot})`
  );

  // 5. Prefers upgrading existing Lv1 factory over cluttering with redundant Lv1 factory
  const upgPick = evaluateEconomicIntelligence(
    {
      ...baseCtx,
      nation: makeNation({ gold: 220_000, troops: 10_000, troopCap: 24_000, goldRate: 11_000, buildingCounts: { factory: 1 } }),
      objective: 'ECONOMIC_DEVELOPMENT',
      isUnderAttack: false,
      ownBuildings: [{ id: 1, type: 'factory', ownerId: 0, x: 100, y: 100, level: 1 } as PlacedBuilding],
    },
    m
  );
  assert(upgPick.kind === 'upgrade' && upgPick.slot === 'factory', `Econ intel prefers upgrading factory (got ${upgPick.kind} ${upgPick.slot})`);
}

function testIntegrationAndIsolation(): void {
  const classic = new BlitzSimulation(makeConfig(42, 'classic'));
  const adv1 = new BlitzSimulation(makeConfig(42, 'advanced'));
  const adv2 = new BlitzSimulation(makeConfig(42, 'advanced'));

  classic.getPlayer().isPlayer = false;
  adv1.getPlayer().isPlayer = false;
  adv2.getPlayer().isPlayer = false;
  classic.isSpectating = true;
  adv1.isSpectating = true;
  adv2.isSpectating = true;
  classic.startNow();
  adv1.startNow();
  adv2.startNow();

  (classic as unknown as { protectionRemaining: number }).protectionRemaining = 0;
  (adv1 as unknown as { protectionRemaining: number }).protectionRemaining = 0;
  (adv2 as unknown as { protectionRemaining: number }).protectionRemaining = 0;

  for (let i = 0; i < 60 * 10; i++) {
    classic.step(1 / 60);
    adv1.step(1 / 60);
    adv2.step(1 / 60);
  }

  // Consolidate identically to 10 major powers so Tier 2 & Phase 5 economic intelligence engage
  for (const sim of [classic, adv1, adv2]) {
    const alive = sim.nations.filter((n) => n.alive).sort((a, b) => b.pixels - a.pixels);
    const internal = sim as unknown as { eliminateNation: (id: number, killerId: number) => void };
    for (let i = 10; i < alive.length; i++) {
      internal.eliminateNation(alive[i].id, alive[i % 10].id);
    }
  }

  for (let i = 0; i < 60 * 15; i++) {
    classic.step(1 / 60);
    adv1.step(1 / 60);
    adv2.step(1 / 60);
  }

  assert(classic.getPhase5Metrics() === null, 'Classic mode has null Phase 5 metrics');
  assert(classic.getAdvancedAIMetrics() === null, 'Classic mode has null Advanced AI metrics');

  const p5 = adv1.getPhase5Metrics()!;
  const m = adv1.getAdvancedAIMetrics()!;
  assert(p5 !== null && p5.econEvals > 0, `Advanced mode runs Phase 5 economic evaluations for Tier 2 powers (econEvals=${p5?.econEvals})`);
  assert(p5.econBuilds + p5.econUpgrades + p5.econSavedReserve > 0, 'Advanced mode records build/upgrade/save decisions');
  assert(
    m.campaignsAborted === m.campaignsFailed + m.campaignsDiplomaticCancel + m.campaignsInterrupted,
    `Campaign abort telemetry sums cleanly (abort=${m.campaignsAborted}, fail=${m.campaignsFailed}, diplo=${m.campaignsDiplomaticCancel}, inter=${m.campaignsInterrupted})`
  );

  // Bit-for-bit determinism check for identical seeds across Tier 1 & Tier 2
  const px1 = adv1.nations.map((n) => `${n.id}:${n.pixels}:${Math.round(n.troops)}:${Math.round(n.gold)}`).join('|');
  const px2 = adv2.nations.map((n) => `${n.id}:${n.pixels}:${Math.round(n.troops)}:${Math.round(n.gold)}`).join('|');
  assert(px1 === px2, 'Identical seeds produce bit-for-bit reproducible Phase 5 Advanced Blitz outcomes');
}

function main(): void {
  installHeadlessDomStubs();
  testAllianceIntelligence();
  testPeaceIntelligence();
  testEconomicIntelligence();
  testIntegrationAndIsolation();
  console.log(`\nPhase 5 Intel Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main();
