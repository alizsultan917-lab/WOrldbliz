import { BLITZ_GROWTH_CONFIG, BLITZ_SIM_CONFIG } from '../../config/blitzConfig';
import type { BuildingSlotId, Nation, PlacedBuilding } from '../../types/blitz';
import type { TreatyType } from '../../types/diplomacy';
import type { CampaignState, DoctrineModifiers, StrategicObjective } from './advancedStrategicAI';
import type { ThreatAssessment } from './worldModel';

/**
 * Phase 5 Diplomacy & Economic Intelligence for Advanced Blitz.
 *
 * Design principles:
 * - Zero hidden cheats: uses exact building costs, yields, treaty rules, and reserves.
 * - Quality over activity: explicitly rewards wise refusals (bad alliances, premature peace),
 *   saving gold reserves for defense/high-ROI upgrades, and ending unwinnable wars.
 * - Purely decoupled and deterministic (seeded via host/time without Math.random).
 */

export interface Phase5Metrics {
  // Diplomacy intelligence telemetry
  alliancesEvaluated: number;
  alliancesAccepted: number;
  alliancesRefusedWisely: number;
  peaceOffersEvaluated: number;
  peaceSought: number;
  peaceAccepted: number;
  peaceRefusedWisely: number;
  // Economic intelligence telemetry
  econEvals: number;
  econBuilds: number;
  econUpgrades: number;
  econSavedReserve: number;
  econEmergencyMobilized: number;
  econBunkersThreatDriven: number;
  econMissilesFired: number;
  avgChosenPaybackSec: number;
  econPaybackSamples: number;
}

export function createInitialPhase5Metrics(): Phase5Metrics {
  return {
    alliancesEvaluated: 0,
    alliancesAccepted: 0,
    alliancesRefusedWisely: 0,
    peaceOffersEvaluated: 0,
    peaceSought: 0,
    peaceAccepted: 0,
    peaceRefusedWisely: 0,
    econEvals: 0,
    econBuilds: 0,
    econUpgrades: 0,
    econSavedReserve: 0,
    econEmergencyMobilized: 0,
    econBunkersThreatDriven: 0,
    econMissilesFired: 0,
    avgChosenPaybackSec: 0,
    econPaybackSamples: 0,
  };
}

export interface AllianceIntelInput {
  receiverId: number;
  proposerId: number;
  kind: TreatyType;
  receiverTroops: number;
  receiverTroopCap: number;
  proposerTroops: number;
  proposerTroopCap: number;
  proposerReputation: number;
  betrayalCount: number;
  allianceAcceptPenalty: number;
  hostility: number;
  trust: number;
  receiverWars: number[];
  proposerWars: number[];
  proposerAlliedWithEnemy: boolean;
  commonEnemyCount: number;
  isUnderAttack: boolean;
  isSuperpowerThreatProposer: boolean;
  activeCampaignTargetId: number | null;
  objective: StrategicObjective | null;
  topThreatId: number | null;
  topThreatScore: number;
  mods: DoctrineModifiers;
  /** Baseline score computed by DiplomacyEngine.evaluateAllianceOffer */
  baseScore: number;
  baseAccept: boolean;
}

export interface AllianceIntelResult {
  accept: boolean;
  scoreDelta: number;
  reason: string;
}

/**
 * Evaluates strategic value & risk of accepting a proposed treaty in Advanced Blitz.
 * Encourages refusing toxic entanglements, unreliable partners, and pacts with active targets,
 * while accepting protective or anti-hegemon coalitions when genuinely advantageous.
 */
export function evaluateAllianceIntelligence(
  inp: AllianceIntelInput,
  metrics?: Phase5Metrics
): AllianceIntelResult {
  if (metrics) metrics.alliancesEvaluated++;
  let delta = 0;
  const notes: string[] = [];

  const rRatio = inp.proposerTroops / Math.max(100, inp.receiverTroops);
  const receiverDesperate =
    inp.isUnderAttack &&
    (inp.receiverTroops < inp.receiverTroopCap * 0.28 ||
      (inp.receiverWars.length >= 2 && inp.receiverTroops < inp.receiverTroopCap * 0.45));

  // 1. Refuse to ally our active campaign target (unless desperate survival!)
  if (inp.activeCampaignTargetId === inp.proposerId && !receiverDesperate && inp.kind !== 'nap') {
    delta -= 36;
    notes.push('active campaign target');
  }

  // 2. Refuse toxic war entanglement: joining a weak nation fighting 2+ stronger foes
  const proposerOverstretched = inp.proposerWars.length >= 2 && inp.proposerTroops < inp.proposerTroopCap * 0.45;
  if (proposerOverstretched && inp.commonEnemyCount === 0 && !receiverDesperate && inp.kind !== 'nap') {
    delta -= 26;
    notes.push('avoid overstretched entanglement');
  }

  // 3. Refuse unreliable / recent betrayer unless existential survival
  if ((inp.betrayalCount > 0 || inp.allianceAcceptPenalty >= 25 || inp.proposerReputation < 42) && !receiverDesperate) {
    const pen = inp.betrayalCount * 18 + Math.max(0, 46 - inp.proposerReputation) * 0.5;
    delta -= Math.min(45, pen);
    notes.push('unreliable partner history');
  }

  // 4. Refuse to shelter an expansionist superpower rival
  if (inp.isSuperpowerThreatProposer && inp.objective === 'SUPERPOWER_CONTAINMENT' && inp.kind !== 'nap') {
    delta -= 30;
    notes.push('rival hegemon containment');
  }

  // 5. Refuse offensive alliances when consolidating/recovering/building economy
  if (
    inp.kind === 'offensive_alliance' &&
    (inp.objective === 'ECONOMIC_DEVELOPMENT' ||
      inp.objective === 'DEFENSIVE_CONSOLIDATION' ||
      inp.objective === 'MILITARY_BUILDUP')
  ) {
    delta -= 24;
    notes.push('ill-timed offensive pact');
  }

  // 6. Accept strong protective partner when facing a dangerous top threat or multi-front pressure
  if (inp.commonEnemyCount > 0) {
    delta += 16;
    notes.push('shared active enemy');
  }
  if ((inp.topThreatScore > 400 || inp.isUnderAttack) && !inp.proposerAlliedWithEnemy && rRatio >= 0.65 && inp.trust >= 38) {
    delta += Math.min(20, 8 + (rRatio >= 1.1 ? 8 : 0) + inp.mods.defensiveBias * 6);
    notes.push('valuable deterrence partner');
  }

  // 7. Peace-driven or cautious doctrines value NAPs to secure quiet flanks during a campaign
  if (
    (inp.kind === 'nap' || inp.kind === 'neutrality') &&
    inp.activeCampaignTargetId !== null &&
    inp.activeCampaignTargetId !== inp.proposerId &&
    inp.proposerId !== inp.topThreatId
  ) {
    delta += 12;
    notes.push('secures quiet flank during campaign');
  }

  // 8. Do not accept a helpless liability in peacetime when it drags down containment
  if (
    !receiverDesperate &&
    rRatio < 0.35 &&
    inp.proposerWars.length > 0 &&
    inp.commonEnemyCount === 0 &&
    inp.kind !== 'nap' &&
    inp.kind !== 'protectorate'
  ) {
    delta -= 18;
    notes.push('low strategic return');
  }

  const threshold = inp.kind === 'offensive_alliance' ? 34 : inp.kind === 'nap' || inp.kind === 'neutrality' ? 14 : 24;
  const finalScore = inp.baseScore + delta;
  const accept = receiverDesperate && !inp.proposerAlliedWithEnemy && inp.kind !== 'offensive_alliance'
    ? true
    : finalScore >= threshold;

  if (metrics) {
    if (accept) metrics.alliancesAccepted++;
    else if (notes.length > 0 || !inp.baseAccept) metrics.alliancesRefusedWisely++;
  }

  return {
    accept,
    scoreDelta: delta,
    reason: notes[0] ?? (accept ? 'net strategic benefit' : 'insufficient strategic return'),
  };
}

export interface PeaceIntelInput {
  targetId: number;
  offererId: number;
  targetTroops: number;
  targetTroopCap: number;
  offererTroops: number;
  targetPixels: number;
  offererPixels: number;
  targetActiveWars: number;
  offererActiveWars: number;
  isUnderAttack: boolean;
  objective: StrategicObjective | null;
  campaign: CampaignState | null;
  campaignWinProb: number | null;
  topThreatId: number | null;
  topThreatScore: number;
  peaceBreaks: number;
  mods: DoctrineModifiers;
}

export interface PeaceIntelResult {
  accept: boolean;
  reason: string;
}

/**
 * Evaluates whether `target` should accept a peace offer from `offerer` using strategic
 * forecast, campaign state, multi-front exposure, and threat priorities.
 * - Accepts peace to end unwinnable/stalled wars or pivot against a larger third-party threat.
 * - Wisely refuses premature ceasefires when winning cleanly or eliminating a weakened foe.
 */
export function evaluatePeaceIntelligence(
  inp: PeaceIntelInput,
  metrics?: Phase5Metrics
): PeaceIntelResult {
  if (metrics) metrics.peaceOffersEvaluated++;

  // Never trust a serial truce-breaker unless near collapse
  const desperate =
    inp.targetTroops < inp.targetTroopCap * 0.22 ||
    (inp.isUnderAttack && inp.targetTroops < inp.offererTroops * 0.42);
  if (inp.peaceBreaks >= 2 && !desperate) {
    if (metrics) metrics.peaceRefusedWisely++;
    return { accept: false, reason: 'serial truce-breaker refused' };
  }

  const ratio = inp.targetTroops / Math.max(80, inp.offererTroops);
  const pxRatio = inp.targetPixels / Math.max(20, inp.offererPixels);
  const multiFront = inp.targetActiveWars >= 2;
  const biggerThirdThreat = inp.topThreatId !== null && inp.topThreatId !== inp.offererId && inp.topThreatScore > inp.targetTroops * 0.9;
  const winProb = inp.campaign && inp.campaign.targetId === inp.offererId ? inp.campaignWinProb : null;

  // Wisely accept peace: unwinnable war, losing badly, or pivoting away from a bigger threat / multi-front
  if (desperate) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'ending losing war for survival' };
  }
  if (multiFront && (ratio < 1.15 || (winProb !== null && winProb < 0.55))) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'closing secondary front' };
  }
  if (biggerThirdThreat && ratio < 1.55) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'pivoting toward bigger threat' };
  }
  if (winProb !== null && winProb < 0.34 && ratio < 1.1) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'forecasted unwinnable campaign' };
  }
  if (inp.objective === 'SURVIVAL' && inp.offererTroops >= inp.targetTroops * 0.85) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'survival consolidation' };
  }

  // Wisely refuse premature peace: winning cleanly against a weakened/smaller foe
  if (!multiFront && ((winProb !== null && winProb >= 0.62) || (ratio >= 1.55 && pxRatio >= 0.9))) {
    if (metrics) metrics.peaceRefusedWisely++;
    return { accept: false, reason: 'decisive advantage — refusing premature ceasefire' };
  }

  // Neutral/doctrine-modulated close decision
  const wantsPeace =
    inp.mods.peaceDrive >= 0.72 && ratio < 1.35 ||
    (inp.objective === 'ECONOMIC_DEVELOPMENT' && ratio < 1.25 && pxRatio < 1.2);

  if (wantsPeace) {
    if (metrics) metrics.peaceAccepted++;
    return { accept: true, reason: 'doctrine favors stable recovery' };
  }

  if (metrics) metrics.peaceRefusedWisely++;
  return { accept: false, reason: 'terms lack strategic value' };
}

export interface EconIntelAction {
  kind: 'emergency_troops' | 'missile' | 'upgrade' | 'build' | 'save_reserve';
  slot?: BuildingSlotId;
  buildingId?: number;
  targetX?: number;
  targetY?: number;
  score: number;
  paybackSec: number;
  reason: string;
}

export interface EconIntelContext {
  nation: Nation;
  objective: StrategicObjective;
  economyPriority: 'economy' | 'defense' | 'offense' | 'balanced';
  isUnderAttack: boolean;
  activeWarsCount: number;
  protectionRemaining: number;
  threats: ThreatAssessment[];
  mods: DoctrineModifiers;
  ownBuildings: PlacedBuilding[];
  maxBuildings: number;
  canAffordEmergency: boolean;
  lastReinforceAgo: number;
  lastMissileAgo: number;
  getActionCost: (slot: BuildingSlotId) => number;
  getUpgradeCost: (b: PlacedBuilding) => number;
  getBuildingMaxLevel: (slot: BuildingSlotId) => number;
  goldCoalitionMult: number;
}

/**
 * Unified ROI-driven economic planner for Advanced Blitz.
 * Evaluates actual payback seconds (factories/ports), growth-curve headroom value (cities),
 * recruitment recovery (barracks), real threat-weighted defense (bunkers/SAM), and deliberate
 * reserve retention (`save_reserve`) when spending offers low marginal return.
 */
export function evaluateEconomicIntelligence(
  ctx: EconIntelContext,
  metrics?: Phase5Metrics
): EconIntelAction {
  if (metrics) metrics.econEvals++;
  const { nation: n, objective, isUnderAttack, activeWarsCount, threats, mods } = ctx;
  const fillRatio = n.troops / Math.max(1, n.troopCap);
  const topThreat = threats[0] ?? null;
  const immediateThreat = topThreat?.immediateThreat ?? 0;

  // 1. Emergency mobilization only when genuinely threatened & depleted
  const reinfCost = BLITZ_SIM_CONFIG.emergencyTroopsCost;
  if (
    ctx.canAffordEmergency &&
    isUnderAttack &&
    n.troops < n.troopCap * 0.24 &&
    n.gold >= reinfCost * 1.1 &&
    ctx.lastReinforceAgo >= 42
  ) {
    return {
      kind: 'emergency_troops',
      score: 120,
      paybackSec: 0,
      reason: 'critical invasion reserve mobilization',
    };
  }

  // 2. Dynamic emergency cash reserve: protect cash during war/high threat instead of burning it on low-ROI clutter
  const highThreat = isUnderAttack || immediateThreat > n.troops * 0.45 || objective === 'SURVIVAL';
  const reserveGold = highThreat
    ? Math.max(35_000, reinfCost * (isUnderAttack ? 1.05 : 0.7))
    : ctx.protectionRemaining > 0
    ? 10_000
    : 22_000;
  const spendable = n.gold - reserveGold;

  if (spendable < 12_000) {
    return {
      kind: 'save_reserve',
      score: 10,
      paybackSec: Infinity,
      reason: 'preserving emergency cash reserve',
    };
  }

  const econMult = n.tradeBonus * ctx.goldCoalitionMult;
  const isPeaceEcon =
    objective === 'ECONOMIC_DEVELOPMENT' ||
    objective === 'PEACEFUL_EXPANSION' ||
    ctx.economyPriority === 'economy' ||
    ctx.protectionRemaining > 0;
  const needsDefense =
    highThreat ||
    objective === 'DEFENSIVE_CONSOLIDATION' ||
    ctx.economyPriority === 'defense';
  const needsOffense =
    objective === 'ELIMINATION_CAMPAIGN' ||
    objective === 'REGIONAL_EXPANSION' ||
    objective === 'OPPORTUNISTIC_CONQUEST' ||
    ctx.economyPriority === 'offense';

  const cities = n.buildingCounts['city'] || 0;
  const factories = n.buildingCounts['factory'] || 0;
  const ports = n.buildingCounts['port'] || 0;
  const barracks = n.buildingCounts['barracks'] || 0;
  const bunkers = n.buildingCounts['bunker'] || 0;
  const sams = n.buildingCounts['sam'] || 0;
  const launchpads = n.buildingCounts['launchpad'] || 0;

  let best: EconIntelAction = {
    kind: 'save_reserve',
    score: 18, // minimum hurdle: don't build low-value clutter!
    paybackSec: Infinity,
    reason: 'no high-ROI investment beats holding reserve',
  };

  const consider = (cand: EconIntelAction) => {
    if (cand.score > best.score) best = cand;
  };

  // Compute exact marginal strategic utility per 100k gold for both NEW builds and UPGRADES
  const scoreEconomicBuilding = (slot: BuildingSlotId, cost: number, isUpgrade: boolean, bId?: number) => {
    if (cost <= 0 || cost > spendable) return;
    const cost100k = cost / 100_000;
    let score = 0;
    let paybackSec = Infinity;
    let reason = '';

    if (slot === 'factory') {
      const deltaGold = 2600 * econMult;
      paybackSec = cost / Math.max(1, deltaGold);
      const paybackUtility = Math.max(0, 120 - paybackSec) * 0.55;
      score =
        paybackUtility +
        (isPeaceEcon ? 24 : 8) +
        mods.economicFocus * 18 +
        (n.goldRate < 18_000 ? 16 : 0) -
        (isUnderAttack ? 28 : 0);
      reason = `factory payback ${Math.round(paybackSec)}s`;
    } else if (slot === 'port') {
      const deltaGold = 1500 * econMult;
      paybackSec = cost / Math.max(1, deltaGold);
      const paybackUtility = Math.max(0, 140 - paybackSec) * 0.42;
      score =
        paybackUtility +
        (ports === 0 ? 18 : 0) +
        (isPeaceEcon ? 18 : 4) +
        mods.economicFocus * 12 -
        (isUnderAttack ? 24 : 0);
      reason = `port payback ${Math.round(paybackSec)}s`;
    } else if (slot === 'city') {
      // Exact cap headroom value: cities unlock higher peak growth (42.2%) and larger troop pool
      const capGain = BLITZ_SIM_CONFIG.cityTroopCapBonus;
      const capRatio = Math.min(1.0, capGain / Math.max(12_000, n.troopCap));
      const headroomPressure = fillRatio > 0.62 ? 28 : fillRatio > 0.48 ? 14 : 2;
      score =
        24 +
        capRatio * 42 +
        headroomPressure +
        (cities < 3 ? 10 : 0) +
        (needsOffense ? 8 : 0) -
        (isUnderAttack ? 22 : 0) -
        cost100k * 4;
      paybackSec = 0;
      reason = `city cap +${Math.round(capGain / 1000)}K (fill ${Math.round(fillRatio * 100)}%)`;
    } else if (slot === 'barracks') {
      const headroom = Math.max(0.15, 1 - fillRatio);
      const rateGain = BLITZ_GROWTH_CONFIG.barracksBonusPerLevel * headroom * n.growthBonus;
      const recoveryNeed = fillRatio < 0.40 ? 28 : fillRatio < 0.55 ? 14 : 0;
      score =
        18 +
        (rateGain / 60) * 18 +
        recoveryNeed +
        (activeWarsCount > 0 || needsDefense ? 12 : 0) +
        (barracks < 2 ? 8 : -4) -
        cost100k * 5;
      reason = `barracks +${Math.round(rateGain)}/s recovery`;
    } else if (slot === 'bunker') {
      // Strictly threat-driven: avoid wasting gold on bunkers in safe peacetime!
      if (!needsDefense && immediateThreat < 180) return;
      const threatNorm = Math.min(1, immediateThreat / Math.max(1000, n.troops));
      score =
        20 +
        (isUnderAttack ? 38 : 0) +
        threatNorm * 30 +
        mods.defensiveBias * 14 -
        bunkers * 5 -
        cost100k * 4;
      reason = `threat-driven bunker (threat=${Math.round(threatNorm * 100)}%)`;
    } else if (slot === 'sam') {
      const highValueAssets = cities + factories + ports;
      if (highValueAssets < 3 || sams >= (n.isSuperpower ? 3 : 2)) return;
      if (n.gold < cost + Math.max(250_000, reserveGold * 2)) return;
      score = 32 + highValueAssets * 3.5 + (isUnderAttack ? 18 : 0) - sams * 14;
      reason = `SAM protecting ${highValueAssets} assets`;
    } else if (slot === 'launchpad') {
      if (launchpads >= (n.isSuperpower ? 2 : 1)) return;
      if (n.gold < cost + 320_000) return;
      score = 30 + (activeWarsCount > 0 ? 18 : 0) + (n.isSuperpower ? 18 : 0) + mods.aggression * 14;
      reason = `deterrence launchpad`;
    } else {
      return;
    }

    // Slight upgrade efficiency bonus (avoids cluttering map with Lv1 spam)
    if (isUpgrade) score += 9;

    // Slight penalty for spending when treasury is barely above emergency floor
    if (n.gold - cost < reserveGold + 18_000 && !isUnderAttack && slot !== 'bunker') {
      score -= 10;
    }

    consider({
      kind: isUpgrade ? 'upgrade' : 'build',
      slot,
      buildingId: bId,
      score,
      paybackSec,
      reason: isUpgrade ? `upgrade ${reason}` : `build ${reason}`,
    });
  };

  // 3. Evaluate upgrades of existing buildings
  for (let i = 0; i < ctx.ownBuildings.length; i++) {
    const b = ctx.ownBuildings[i];
    if (b.level >= ctx.getBuildingMaxLevel(b.type)) continue;
    if (b.type === 'launchpad' && b.level === 3 && !n.isSuperpower) continue;
    scoreEconomicBuilding(b.type, ctx.getUpgradeCost(b), true, b.id);
  }

  // 4. Evaluate new constructions if under building limit
  if (ctx.ownBuildings.length < ctx.maxBuildings) {
    const slots: BuildingSlotId[] = ['factory', 'city', 'port', 'barracks', 'bunker', 'sam', 'launchpad'];
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      scoreEconomicBuilding(slot, ctx.getActionCost(slot), false);
    }
  }

  return best;
}
