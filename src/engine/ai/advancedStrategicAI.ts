import { DOCTRINES } from '../diplomacy/doctrines';
import type { ForecastResult, Front, ThreatAssessment, WorldModel } from './worldModel';
import type { Nation } from '../../types/blitz';
import type { DoctrineId, NationDoctrineProfile } from '../../types/diplomacy';
import { createInitialPhase5Metrics, type Phase5Metrics } from './diplomacyEconomyIntel';

export type StrategicObjective =
  | 'SURVIVAL'
  | 'PEACEFUL_EXPANSION'
  | 'REGIONAL_EXPANSION'
  | 'MILITARY_BUILDUP'
  | 'DEFENSIVE_CONSOLIDATION'
  | 'OPPORTUNISTIC_CONQUEST'
  | 'SUPERPOWER_CONTAINMENT'
  | 'ELIMINATION_CAMPAIGN'
  | 'ECONOMIC_DEVELOPMENT';

export type CampaignPhase =
  | 'BUILD_UP'
  | 'SOFTEN'
  | 'STRIKE'
  | 'EXPLOIT'
  | 'CONSOLIDATE'
  | 'ABORT';

export type StrategicActionType =
  | 'expand_unclaimed'
  | 'attack_neighbor'
  | 'reinforce_invasion'
  | 'defend_attack'
  | 'counterattack_weakened'
  | 'prepare_invasion'
  | 'recover_strength'
  | 'invest_economy'
  | 'build_defense'
  | 'pursue_campaign'
  | 'diplomacy_opportunity';

export interface DoctrineModifiers {
  doctrineId: DoctrineId;
  aggression: number; // 0..1
  riskTolerance: number; // 0..1
  reserveCaution: number; // 0.75..1.4
  campaignPersistence: number; // 0.6..1.5
  opportunism: number; // 0..1
  economicFocus: number; // 0..1
  defensiveBias: number; // 0..1
  containmentDrive: number; // 0..1
  peaceDrive: number; // 0..1
  minWinProbability: number; // 0.36..0.72
  objectiveHysteresis: number; // 0.10..0.24
  minObjectiveHoldSec: number; // 6..15
}

export interface CampaignState {
  targetId: number;
  primaryFrontId: string | null;
  primaryAnchor: [number, number] | null;
  phase: CampaignPhase;
  committedTroops: number;
  desiredGainPx: number;
  startTargetPx: number;
  startSelfPx: number;
  forecastedLosses: number;
  estimatedCompletionSec: number;
  defensiveReserve: number;
  startedAt: number;
  phaseEnteredAt: number;
  lastProgressAt: number;
  lastProgressTargetPx: number;
  abortReason: string | null;
}

export interface ActionEvaluation {
  action: StrategicActionType;
  targetId: number | null;
  frontId: string | null;
  utility: number;
  riskPenalty: number;
  lookaheadScore: number;
  winProbability: number;
}

export interface AllocationOrder {
  targetId: number;
  anchor: [number, number];
  frontId: string | null;
  troops: number;
  sendPct: number;
  kind: 'defend' | 'reinforce' | 'strike' | 'secondary';
  marginalValue: number;
  winProbability: number;
}

export interface TargetOpportunity {
  foeId: number;
  front: Front;
  score: number;
  weakness: number;
  distraction: number;
  depletedReserve: number;
  exposedBorder: number;
  nearElimination: number;
  economicValue: number;
  threatValue: number;
  dangerPenalty: number;
  accessibility: number;
  forecast: ForecastResult;
  lookaheadScore: number;
}

export interface NationStrategicState {
  nationId: number;
  objective: StrategicObjective;
  objectiveScore: number;
  objectiveEnteredAt: number;
  objectiveChanges: number;
  campaign: CampaignState | null;
  lastStrategicEvalAt: number;
  lastDecision: ActionEvaluation | null;
  reserveNeeded: number;
  availableForce: number;
  topThreatId: number | null;
  topThreat: number;
  immediateThreat: number;
  longTermRisk: number;
  topFrontId: string | null;
  frontCount: number;
  topWinProb: number;
  cachedOrders: AllocationOrder[];
  cachedOpportunities: TargetOpportunity[];
  cachedUtilityActions: ActionEvaluation[];
  cachedThreats: ThreatAssessment[];
  lastThreatEvalAt: number;
  lastThreatUnderAttack: boolean;
  lastReinforceCheckAt: number;
  lastEconomyEvalAt: number;
  lastDefenseOrderAt: number;
  lastUpdatedAt: number;
}

export interface AdvancedAIMetrics {
  forecastsRun: number;
  forecastCacheHits: number;
  strategicEvals: number;
  lookaheadsRun: number;
  marginalAllocations: number;
  objectiveChanges: number;
  campaignsStarted: number;
  campaignsCompleted: number;
  campaignsAborted: number;
  campaignsFailed: number;
  campaignsDiplomaticCancel: number;
  campaignsInterrupted: number;
  defenseTriggers: number;
  reinforceOrders: number;
  strikeOrders: number;
}

export interface StrategicAIContext {
  elapsedSeconds: number;
  protectionRemaining: number;
  worldSeed: number;
  totalLandPixels: number;
  nations: Nation[];
  worldModel: WorldModel;
  activeWars: number[];
  isUnderAttack: boolean;
  hasFreeBorder: boolean;
  bestFreePx: number;
  existingWaveTroopsByTarget: Map<number, number>;
  getProfile: (nationId: number) => NationDoctrineProfile;
  getRelationStats: (fromId: number, toId: number) => { hostility: number; trust: number; betrayalCount: number };
  isSameOrAllied: (aId: number, bId: number) => boolean;
  isTruceActive: (aId: number, bId: number) => boolean;
  getOtherWarsCount: (nationId: number, excludeEnemyId: number) => number;
  getEconomyActionNeeded: (nationId: number) => boolean;
  isSuperpowerThreat: (targetId: number) => boolean;
}

export interface StrategicDecisionOutput {
  objective: StrategicObjective;
  action: StrategicActionType;
  reserveNeeded: number;
  availableForce: number;
  campaign: CampaignState | null;
  orders: AllocationOrder[];
  recallLowValueWavesExcept: number | null;
  preferDiplomacyPeaceWith: number | null;
  economyPriority: 'economy' | 'defense' | 'offense' | 'balanced';
  summary: NationStrategicState;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Derives continuous normalized behavioral weights directly from the 14 existing doctrines
 * (with optional secondary doctrine blending). Never grants hidden combat or resource bonuses.
 */
export function getDoctrineModifiers(profile: NationDoctrineProfile): DoctrineModifiers {
  const p = DOCTRINES[profile.primary] ?? DOCTRINES.clausewitz;
  const s = profile.secondary ? DOCTRINES[profile.secondary] : null;
  const blend = (a: number, b?: number) => (b !== undefined && s ? a * 0.75 + b * 0.25 : a);

  const aggression = clamp(blend(p.baseTraits.aggression, s?.baseTraits.aggression) / 100, 0.05, 0.98);
  const riskTolerance = clamp(blend(p.baseTraits.riskTolerance, s?.baseTraits.riskTolerance) / 100, 0.08, 0.95);
  const opportunism = clamp(blend(p.baseTraits.opportunism, s?.baseTraits.opportunism) / 100, 0.05, 0.98);
  const fearSens = clamp(blend(p.baseTraits.fearSensitivity, s?.baseTraits.fearSensitivity) / 100, 0.1, 0.95);
  const defensiveBias = clamp(blend(p.weights.defensiveBias, s?.weights.defensiveBias), 0.15, 0.98);
  const peaceDrive = clamp(blend(p.weights.peaceDrive, s?.weights.peaceDrive), 0.08, 0.98);
  const containmentDrive = clamp(blend(p.weights.coalitionDrive, s?.weights.coalitionDrive), 0.1, 0.98);
  const shortTermFocus = clamp(blend(p.weights.shortTermFocus, s?.weights.shortTermFocus), 0.05, 0.95);
  const ambition = clamp(blend(p.baseTraits.ambition, s?.baseTraits.ambition) / 100, 0.1, 0.98);

  const reserveCaution = clamp(0.76 + defensiveBias * 0.34 + fearSens * 0.22 - aggression * 0.16, 0.74, 1.38);
  const campaignPersistence = clamp(0.72 + (1 - shortTermFocus) * 0.55 + ambition * 0.22, 0.65, 1.52);
  const economicFocus = clamp(0.28 + (1 - aggression) * 0.36 + (1 - shortTermFocus) * 0.22, 0.18, 0.92);
  const minWinProbability = clamp(0.66 - aggression * 0.18 - riskTolerance * 0.10 + defensiveBias * 0.12, 0.36, 0.72);
  const objectiveHysteresis = clamp(0.11 + (1 - shortTermFocus) * 0.10, 0.10, 0.24);
  const minObjectiveHoldSec = clamp(6.0 + (1 - shortTermFocus) * 7.5, 6.0, 15.0);

  return {
    doctrineId: p.id,
    aggression,
    riskTolerance,
    reserveCaution,
    campaignPersistence,
    opportunism,
    economicFocus,
    defensiveBias,
    containmentDrive,
    peaceDrive,
    minWinProbability,
    objectiveHysteresis,
    minObjectiveHoldSec,
  };
}

/**
 * Phase 4 Advanced Strategic AI Engine.
 * Provides:
 *  - Unified utility-based action evaluation (11 actions, normalized features)
 *  - Persistent Strategic Objective selection with hysteresis & commitment bonuses
 *  - Multi-factor strategic target selection (not naive weakest-neighbor)
 *  - Persistent Campaign State Machine (BUILD_UP -> SOFTEN -> STRIKE -> EXPLOIT -> CONSOLIDATE / ABORT)
 *  - Marginal-value multi-front force allocation
 *  - Bounded short-term lookahead (enemy response + 3rd-party retaliation exposure)
 *  - Full 14-doctrine personality integration with zero resource/combat cheats
 */
export class AdvancedStrategicAI {
  private states = new Map<number, NationStrategicState>();
  private forecastCache = new Map<string, { at: number; commit: number; result: ForecastResult }>();
  private metrics: AdvancedAIMetrics = {
    forecastsRun: 0,
    forecastCacheHits: 0,
    strategicEvals: 0,
    lookaheadsRun: 0,
    marginalAllocations: 0,
    objectiveChanges: 0,
    campaignsStarted: 0,
    campaignsCompleted: 0,
    campaignsAborted: 0,
    campaignsFailed: 0,
    campaignsDiplomaticCancel: 0,
    campaignsInterrupted: 0,
    defenseTriggers: 0,
    reinforceOrders: 0,
    strikeOrders: 0,
  };
  public phase5Metrics: Phase5Metrics = createInitialPhase5Metrics();

  public getMetrics(): AdvancedAIMetrics {
    return { ...this.metrics };
  }

  public getPhase5Metrics(): Phase5Metrics {
    return { ...this.phase5Metrics };
  }

  public getCacheSize(): number {
    return this.forecastCache.size;
  }

  public getNationState(nationId: number): NationStrategicState | null {
    return this.states.get(nationId) ?? null;
  }

  public consumeOrders(nationId: number): void {
    const st = this.states.get(nationId);
    if (st) st.cachedOrders = [];
  }

  public getAllNationStates(): NationStrategicState[] {
    return Array.from(this.states.values());
  }

  public getOrCreateState(nationId: number, now: number): NationStrategicState {
    let st = this.states.get(nationId);
    if (!st) {
      st = {
        nationId,
        objective: 'PEACEFUL_EXPANSION',
        objectiveScore: 0.4,
        objectiveEnteredAt: now,
        objectiveChanges: 0,
        campaign: null,
        lastStrategicEvalAt: -999,
        lastDecision: null,
        reserveNeeded: 0,
        availableForce: 0,
        topThreatId: null,
        topThreat: 0,
        immediateThreat: 0,
        longTermRisk: 0,
        topFrontId: null,
        frontCount: 0,
        topWinProb: 0,
        cachedOrders: [],
        cachedOpportunities: [],
        cachedUtilityActions: [],
        cachedThreats: [],
        lastThreatEvalAt: -999,
        lastThreatUnderAttack: false,
        lastReinforceCheckAt: -999,
        lastEconomyEvalAt: -999,
        lastDefenseOrderAt: -999,
        lastUpdatedAt: now,
      };
      this.states.set(nationId, st);
    }
    return st;
  }

  public getCachedForecast(
    worldModel: WorldModel,
    worldSeed: number,
    elapsedSeconds: number,
    front: Front,
    commitTroops: number,
    samples = 5
  ): ForecastResult {
    const hit = this.forecastCache.get(front.id);
    if (
      hit &&
      elapsedSeconds - hit.at < 1.8 &&
      Math.abs(hit.commit - commitTroops) / Math.max(1, hit.commit) < 0.18
    ) {
      this.metrics.forecastCacheHits++;
      return hit.result;
    }
    const timeBucket = Math.floor(elapsedSeconds * 0.5);
    const seed =
      (worldSeed ^
        Math.imul(front.a + 1, 73856093) ^
        Math.imul(front.b + 1, 19349663) ^
        Math.imul(timeBucket + 1, 83492791)) >>>
      0;
    const result = worldModel.forecastMonteCarlo(front, commitTroops, { samples, seed });
    this.metrics.forecastsRun++;
    if (this.forecastCache.size > 320) this.forecastCache.clear();
    this.forecastCache.set(front.id, { at: elapsedSeconds, commit: commitTroops, result });
    return result;
  }

  /**
   * Bounded short-term lookahead (12-18s horizon): evaluates candidate offensive action
   * considering predicted territorial gain, casualties, enemy counterattack, AND
   * third-party opportunistic retaliation risk given post-attack remaining strength.
   */
  public evaluateLookahead(
    n: Nation,
    foe: Nation,
    forecast: ForecastResult,
    threats: ThreatAssessment[],
    mods: DoctrineModifiers,
    ctx: StrategicAIContext
  ): number {
    this.metrics.lookaheadsRun++;
    const postSelfTroops = Math.max(1, forecast.attackerRemainingTroops);
    const gainFrac = clamp(forecast.cellsTaken / Math.max(80, foe.pixels), 0, 1.0);
    const selfGainFrac = clamp(forecast.cellsTaken / Math.max(120, n.pixels), 0, 1.5);
    const lossFrac = clamp(forecast.troopsLost / Math.max(250, n.troops), 0, 1.0);
    const enemyLossFrac = clamp(forecast.defenderTroopsLost / Math.max(250, foe.troops), 0, 1.0);

    // Check likely enemy counter-response
    const enemySurvRatio = clamp(
      Math.max(0, foe.troops + forecast.enemyReinforcement - forecast.defenderTroopsLost) /
        Math.max(150, postSelfTroops),
      0,
      2.5
    );
    const counterPenalty = forecast.counterattackRisk * 0.28 + Math.max(0, enemySurvRatio - 0.7) * 0.22;

    // Check strongest unallied third-party threat exploiting our reduced army!
    let thirdPartyExposure = 0;
    for (let i = 0; i < Math.min(3, threats.length); i++) {
      const t = threats[i];
      if (t.attackerId === foe.id || ctx.isSameOrAllied(n.id, t.attackerId)) continue;
      if (ctx.isTruceActive(n.id, t.attackerId)) continue;
      const ratio = t.threat / Math.max(250, postSelfTroops);
      const localExp = clamp((ratio - 0.45) * 0.35, 0, 0.55);
      if (localExp > thirdPartyExposure) thirdPartyExposure = localExp;
    }

    // Bonus if the operation eliminates or cripples the defender cleanly
    const elimBonus = gainFrac >= 0.65 ? 0.30 : gainFrac >= 0.30 ? 0.14 : 0;
    const riskScale = clamp(1.3 - mods.riskTolerance * 0.65, 0.62, 1.25);

    const netValue =
      (selfGainFrac * 0.58 + enemyLossFrac * 0.26 + elimBonus) * forecast.winProbability -
      (lossFrac * 0.44 + counterPenalty + thirdPartyExposure * 0.75) * riskScale;

    return clamp(netValue, -1.0, 1.2);
  }

  /**
   * Evaluates neighboring targets using WorldModel fronts, accessibility, threats,
   * forecasts, and bounded lookahead. Recognizes weak, distracted, depleted, exposed,
   * near-elimination, valuable, and dangerous rivals.
   */
  public evaluateTargets(
    n: Nation,
    allFronts: Front[],
    threats: ThreatAssessment[],
    availableForce: number,
    mods: DoctrineModifiers,
    ctx: StrategicAIContext
  ): TargetOpportunity[] {
    if (allFronts.length === 0 || n.troops < 220) return [];

    // Group best front per bordering alive non-allied non-truce enemy
    const bestFrontByFoe = new Map<number, Front>();
    for (let i = 0; i < allFronts.length; i++) {
      const f = allFronts[i];
      if (ctx.isSameOrAllied(n.id, f.b) || ctx.isTruceActive(n.id, f.b)) continue;
      const foe = ctx.nations[f.b];
      if (!foe || !foe.alive) continue;
      const cur = bestFrontByFoe.get(f.b);
      if (!cur) {
        bestFrontByFoe.set(f.b, f);
      } else {
        const fScore = f.strategicValue / (1 + f.enemyConcentration / Math.max(500, n.troops));
        const cScore = cur.strategicValue / (1 + cur.enemyConcentration / Math.max(500, n.troops));
        if (fScore > cScore) bestFrontByFoe.set(f.b, f);
      }
    }

    const preRanked: Array<{ foe: Nation; front: Front; preScore: number; weakness: number; distraction: number; depletedReserve: number; exposedBorder: number; nearElim: number; econVal: number; threatVal: number; accVal: number }> = [];
    for (const [foeId, front] of bestFrontByFoe.entries()) {
      const foe = ctx.nations[foeId];
      if (!foe || !foe.alive) continue;

      const ratio = n.troops / Math.max(100, foe.troops);
      const otherWars = ctx.getOtherWarsCount(foeId, n.id);
      const avail = ctx.worldModel.getAvailability(foeId, n.id);
      const foeFill = foe.troops / Math.max(1, foe.troopCap);
      const rel = ctx.getRelationStats(n.id, foeId);
      const acc = ctx.worldModel.getAccessibility(n.id, foeId);

      const weakness = clamp((ratio - 0.65) / 1.4, 0, 1.0);
      const distraction = clamp((1 - avail) * 0.75 + Math.min(2, otherWars) * 0.28, 0, 1.0);
      const depletedReserve = clamp(1 - foeFill * 1.15, 0, 1.0);
      const exposedBorder = clamp((front.length / 180) * (1 - front.bunkerCoverage * 0.55) / Math.max(0.8, front.avgTerrainCost), 0, 1.0);
      const nearElim = foe.pixels <= 140 ? 1.0 : foe.pixels <= 320 ? 0.55 : foe.pixels < n.pixels * 0.22 ? 0.35 : 0;
      const econVal = clamp((front.strategicValue / 140) + (foe.goldRate / 8000) * 0.25, 0, 1.0);
      const threatRow = threats.find((t) => t.attackerId === foeId);
      const threatVal = clamp((threatRow ? threatRow.threat / Math.max(400, n.troops) : 0) + (ctx.isSuperpowerThreat(foeId) ? 0.45 : 0), 0, 1.0);
      const accVal = acc.reachable ? clamp(1 - acc.etaSeconds / 45, 0.2, 1.0) / Math.max(0.85, acc.avgTerrainCost * 0.75) : 0.1;

      const preScore =
        weakness * 0.28 +
        distraction * (0.20 + mods.opportunism * 0.12) +
        depletedReserve * 0.16 +
        exposedBorder * 0.14 +
        nearElim * 0.20 +
        econVal * (0.14 + mods.economicFocus * 0.10) +
        threatVal * (0.10 + mods.containmentDrive * 0.14) +
        (rel.hostility / 100) * 0.12 +
        (rel.betrayalCount > 0 ? 0.10 : 0) +
        accVal * 0.12;

      preRanked.push({
        foe,
        front,
        preScore,
        weakness,
        distraction,
        depletedReserve,
        exposedBorder,
        nearElim,
        econVal,
        threatVal,
        accVal,
      });
    }

    preRanked.sort((a, b) => b.preScore - a.preScore);

    // Run cached Monte Carlo forecasts + bounded lookahead ONLY on top 4 contenders
    const results: TargetOpportunity[] = [];
    const evalCommit = Math.max(220, Math.round(Math.min(n.troops * 0.52, Math.max(availableForce * 0.85, n.troops * 0.26))));
    for (const c of preRanked.slice(0, 4)) {
      const fc = this.getCachedForecast(
        ctx.worldModel,
        ctx.worldSeed,
        ctx.elapsedSeconds,
        c.front,
        evalCommit,
        5
      );
      const lookahead = this.evaluateLookahead(n, c.foe, fc, threats, mods, ctx);
      const dangerPenalty = clamp(
        (1 - fc.winProbability) * 0.65 + fc.counterattackRisk * 0.35 + Math.max(0, c.foe.allies.length) * 0.08,
        0,
        1.15
      );
      const score =
        c.preScore * 0.52 +
        fc.winProbability * 0.34 +
        lookahead * 0.32 -
        dangerPenalty * clamp(0.68 - mods.riskTolerance * 0.30, 0.30, 0.65);

      results.push({
        foeId: c.foe.id,
        front: c.front,
        score,
        weakness: c.weakness,
        distraction: c.distraction,
        depletedReserve: c.depletedReserve,
        exposedBorder: c.exposedBorder,
        nearElimination: c.nearElim,
        economicValue: c.econVal,
        threatValue: c.threatVal,
        dangerPenalty,
        accessibility: c.accVal,
        forecast: fc,
        lookaheadScore: lookahead,
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  /**
   * Computes the nation's persistent strategic objective using normalized scores,
   * doctrine weights, hysteresis, and commitment bonuses.
   */
  private selectObjective(
    n: Nation,
    st: NationStrategicState,
    threats: ThreatAssessment[],
    opportunities: TargetOpportunity[],
    mods: DoctrineModifiers,
    ctx: StrategicAIContext,
    isFirstEval = false
  ): StrategicObjective {
    const fill = n.troops / Math.max(1, n.troopCap);
    const topThreat = threats[0] ?? null;
    const topOpp = opportunities[0] ?? null;
    const areaShare = n.pixels / Math.max(1, ctx.totalLandPixels);
    const immRatio = topThreat ? topThreat.immediateThreat / Math.max(200, n.troops) : 0;
    const ltRatio = topThreat ? topThreat.longTermRisk / Math.max(300, n.troops) : 0;
    const underHeavyAtk = ctx.isUnderAttack && (fill < 0.38 || immRatio > 0.55);

    const scores: Record<StrategicObjective, number> = {
      SURVIVAL:
        (underHeavyAtk ? 0.92 : 0) +
        (fill < 0.22 && ctx.activeWars.length > 0 ? 0.62 : 0) +
        (immRatio > 0.85 ? 0.45 : 0),
      PEACEFUL_EXPANSION:
        (ctx.hasFreeBorder ? 0.58 : 0.05) +
        (ctx.bestFreePx > 900 ? 0.24 : 0) +
        (ctx.activeWars.length === 0 ? 0.14 : -0.35) +
        mods.peaceDrive * 0.16,
      REGIONAL_EXPANSION:
        (topOpp ? clamp(topOpp.score * 0.58, 0, 0.62) : 0) +
        mods.aggression * 0.26 +
        (fill > 0.48 ? 0.16 : -0.14) -
        (ctx.hasFreeBorder && ctx.bestFreePx > 1400 ? 0.22 : 0),
      MILITARY_BUILDUP:
        (fill < 0.42 ? (0.48 - fill) * 1.15 : 0.06) +
        (ctx.activeWars.length === 0 && topThreat && ltRatio > 0.65 ? 0.22 : 0) +
        (topOpp && topOpp.forecast.winProbability < mods.minWinProbability ? 0.14 : 0),
      DEFENSIVE_CONSOLIDATION:
        (ctx.activeWars.length > 0 && fill < 0.5 ? 0.36 : 0) +
        (ltRatio > 0.72 ? 0.28 : 0) +
        mods.defensiveBias * 0.20,
      OPPORTUNISTIC_CONQUEST:
        topOpp
          ? clamp((topOpp.distraction * 0.42 + topOpp.depletedReserve * 0.34 + topOpp.weakness * 0.24) * (0.7 + mods.opportunism * 0.55), 0, 0.92)
          : 0,
      SUPERPOWER_CONTAINMENT:
        topOpp && ctx.isSuperpowerThreat(topOpp.foeId) && areaShare < 0.25
          ? clamp(0.45 + mods.containmentDrive * 0.38 + topOpp.distraction * 0.20, 0, 0.90)
          : 0,
      ELIMINATION_CAMPAIGN:
        topOpp && topOpp.nearElimination >= 0.55 && topOpp.forecast.winProbability >= 0.52
          ? clamp(0.55 + topOpp.nearElimination * 0.28 + mods.aggression * 0.18, 0, 0.98)
          : 0,
      ECONOMIC_DEVELOPMENT:
        (ctx.activeWars.length === 0 && !ctx.isUnderAttack && fill > 0.36 && fill < 0.62 ? 0.30 : 0.05) +
        mods.economicFocus * 0.28 +
        (ctx.getEconomyActionNeeded(n.id) ? 0.18 : 0) -
        (ctx.hasFreeBorder && ctx.bestFreePx > 1200 ? 0.15 : 0),
    };

    // Hysteresis + commitment bonus to stop flickering between close objectives
    const timeInObj = ctx.elapsedSeconds - st.objectiveEnteredAt;
    const canSwitchNormally = isFirstEval || timeInObj >= mods.minObjectiveHoldSec;
    const currentScore = scores[st.objective] ?? 0;

    // Emergency override for immediate existential survival
    if (scores.SURVIVAL >= 0.85 && st.objective !== 'SURVIVAL') {
      st.objective = 'SURVIVAL';
      st.objectiveScore = scores.SURVIVAL;
      st.objectiveEnteredAt = ctx.elapsedSeconds;
      if (!isFirstEval) {
        st.objectiveChanges++;
        this.metrics.objectiveChanges++;
      }
      return st.objective;
    }

    let bestObj: StrategicObjective = st.objective;
    let bestScore = isFirstEval ? -1 : currentScore + mods.objectiveHysteresis;
    if (canSwitchNormally || (st.objective === 'SURVIVAL' && scores.SURVIVAL < 0.35)) {
      for (const obj of Object.keys(scores) as StrategicObjective[]) {
        const sc = scores[obj];
        if (sc > bestScore) {
          bestScore = sc;
          bestObj = obj;
        }
      }
    }

    if (isFirstEval) {
      st.objective = bestObj;
      st.objectiveScore = scores[bestObj];
      st.objectiveEnteredAt = ctx.elapsedSeconds;
      return st.objective;
    }

    if (bestObj !== st.objective) {
      st.objective = bestObj;
      st.objectiveScore = scores[bestObj];
      st.objectiveEnteredAt = ctx.elapsedSeconds;
      st.objectiveChanges++;
      this.metrics.objectiveChanges++;
    } else {
      st.objectiveScore = currentScore;
    }
    return st.objective;
  }

  /**
   * Persistent Campaign State Machine:
   *   BUILD_UP -> SOFTEN -> STRIKE -> EXPLOIT -> CONSOLIDATE / ABORT
   */
  private updateCampaign(
    n: Nation,
    st: NationStrategicState,
    opportunities: TargetOpportunity[],
    objective: StrategicObjective,
    reserveNeeded: number,
    availableForce: number,
    mods: DoctrineModifiers,
    ctx: StrategicAIContext
  ): CampaignState | null {
    const camp = st.campaign;
    const now = ctx.elapsedSeconds;

    if (camp) {
      const target = ctx.nations[camp.targetId];
      const existingWave = ctx.existingWaveTroopsByTarget.get(camp.targetId) ?? 0;
      const elapsed = now - camp.startedAt;

      // Invalidate cleanly if target died, allied, or signed truce
      if (!target || !target.alive || ctx.isSameOrAllied(n.id, camp.targetId) || ctx.isTruceActive(n.id, camp.targetId)) {
        if (!target || !target.alive) {
          camp.phase = 'CONSOLIDATE';
          this.metrics.campaignsCompleted++;
        } else {
          camp.phase = 'ABORT';
          camp.abortReason = 'diplomatic_or_ineligible';
          this.metrics.campaignsAborted++;
          this.metrics.campaignsDiplomaticCancel++;
        }
        st.campaign = null;
        return null;
      }

      // Update primary front if disconnected front shifted
      const opp = opportunities.find((o) => o.foeId === camp.targetId) ?? null;
      if (opp) {
        camp.primaryFrontId = opp.front.id;
        camp.primaryAnchor = opp.front.anchor;
        camp.forecastedLosses = opp.forecast.troopsLost;
        camp.estimatedCompletionSec = opp.forecast.secondsTaken;
      }
      camp.defensiveReserve = reserveNeeded;
      camp.committedTroops = existingWave;

      // Track territorial progress
      const pxDelta = camp.lastProgressTargetPx - target.pixels;
      if (pxDelta >= 6) {
        camp.lastProgressAt = now;
        camp.lastProgressTargetPx = target.pixels;
      }
      const totalGain = camp.startTargetPx - target.pixels;
      const stallSec = now - camp.lastProgressAt;

      // Abort conditions: survival emergency, prolonged stall without winning forecast, or collapsed odds
      const winProb = opp ? opp.forecast.winProbability : 0.45;
      const survivalEmergency = objective === 'SURVIVAL' && camp.targetId !== st.topThreatId && ctx.isUnderAttack;
      const badOdds = winProb < Math.max(0.20, mods.minWinProbability - 0.25) && existingWave < target.troops * 0.55;
      const stalledTooLong = stallSec > 16 * mods.campaignPersistence && existingWave <= 0;
      const bleedingBadly = n.pixels < camp.startSelfPx * 0.78 && target.pixels >= camp.startTargetPx * 0.96;

      if (survivalEmergency || (elapsed > 8 && (badOdds || stalledTooLong || bleedingBadly))) {
        camp.phase = 'ABORT';
        camp.abortReason = survivalEmergency
          ? 'survival_emergency'
          : bleedingBadly
          ? 'losing_territory'
          : badOdds
          ? 'collapsed_odds'
          : 'stalled';
        this.metrics.campaignsAborted++;
        if (survivalEmergency) this.metrics.campaignsInterrupted++;
        else this.metrics.campaignsFailed++;
        st.campaign = null;
        return null;
      }

      // Goal reached -> CONSOLIDATE!
      if (totalGain >= camp.desiredGainPx && existingWave < 300) {
        camp.phase = 'CONSOLIDATE';
        this.metrics.campaignsCompleted++;
        st.campaign = null;
        return null;
      }

      // Phase transitions
      if (camp.phase === 'BUILD_UP') {
        const strongEnough = availableForce >= Math.max(300, target.troops * 0.45) && winProb >= mods.minWinProbability;
        if (strongEnough) {
          camp.phase = opp && opp.front.bunkerCoverage >= 0.45 && n.gold >= 60_000 ? 'SOFTEN' : 'STRIKE';
          camp.phaseEnteredAt = now;
        } else if (now - camp.phaseEnteredAt > 14 * mods.campaignPersistence && !opp) {
          camp.phase = 'ABORT';
          camp.abortReason = 'unreachable';
          this.metrics.campaignsAborted++;
          this.metrics.campaignsFailed++;
          st.campaign = null;
          return null;
        }
      } else if (camp.phase === 'SOFTEN') {
        if (now - camp.phaseEnteredAt >= 3.5 || existingWave > 0) {
          camp.phase = 'STRIKE';
          camp.phaseEnteredAt = now;
        }
      } else if (camp.phase === 'STRIKE') {
        if (totalGain >= Math.max(12, camp.desiredGainPx * 0.25) || (existingWave > 0 && winProb >= 0.56)) {
          camp.phase = 'EXPLOIT';
          camp.phaseEnteredAt = now;
        }
      } else if (camp.phase === 'EXPLOIT') {
        if (totalGain >= camp.desiredGainPx * 0.92 && winProb < 0.62) {
          camp.phase = 'CONSOLIDATE';
          this.metrics.campaignsCompleted++;
          st.campaign = null;
          return null;
        }
      }

      // Only switch away from a healthy active campaign for a MUCH better strategic opportunity
      if (
        opp &&
        opportunities[0] &&
        opportunities[0].foeId !== camp.targetId &&
        camp.phase === 'BUILD_UP' &&
        opportunities[0].score > opp.score + 0.24 * mods.campaignPersistence
      ) {
        const next = opportunities[0];
        const nextTarget = ctx.nations[next.foeId];
        if (nextTarget) {
          st.campaign = this.createCampaign(n, nextTarget, next, reserveNeeded, now);
          this.metrics.campaignsStarted++;
          return st.campaign;
        }
      }

      return camp;
    }

    // Start a new persistent campaign only when protection is over and an opportunity is worthwhile
    if (
      ctx.protectionRemaining <= 0 &&
      objective !== 'SURVIVAL' &&
      objective !== 'PEACEFUL_EXPANSION' &&
      opportunities.length > 0
    ) {
      const top = opportunities[0];
      const target = ctx.nations[top.foeId];
      const goodEnough =
        top.forecast.winProbability >= mods.minWinProbability - 0.08 &&
        top.lookaheadScore > -0.10 &&
        top.score >= 0.34;
      if (target && target.alive && goodEnough) {
        st.campaign = this.createCampaign(n, target, top, reserveNeeded, now);
        this.metrics.campaignsStarted++;
        return st.campaign;
      }
    }

    return null;
  }

  private createCampaign(
    n: Nation,
    target: Nation,
    opp: TargetOpportunity,
    reserveNeeded: number,
    now: number
  ): CampaignState {
    const desiredGainPx = Math.max(40, Math.round(Math.min(target.pixels, Math.max(80, target.pixels * 0.45))));
    return {
      targetId: target.id,
      primaryFrontId: opp.front.id,
      primaryAnchor: opp.front.anchor,
      phase: opp.forecast.winProbability >= 0.56 ? 'STRIKE' : 'BUILD_UP',
      committedTroops: 0,
      desiredGainPx,
      startTargetPx: target.pixels,
      startSelfPx: n.pixels,
      forecastedLosses: opp.forecast.troopsLost,
      estimatedCompletionSec: opp.forecast.secondsTaken,
      defensiveReserve: reserveNeeded,
      startedAt: now,
      phaseEnteredAt: now,
      lastProgressAt: now,
      lastProgressTargetPx: target.pixels,
      abortReason: null,
    };
  }

  /**
   * Marginal-Value Force Allocator:
   * Splits `availableForce` into chunks and greedily allocates each chunk to the active front
   * yielding the highest marginal strategic gain (breakthrough bonus, reinforcement value,
   * defense urgency, diminishing returns, anti-fragmentation floor).
   */
  public allocateForcesMarginal(
    n: Nation,
    availableForce: number,
    reserveNeeded: number,
    camp: CampaignState | null,
    opportunities: TargetOpportunity[],
    threats: ThreatAssessment[],
    mods: DoctrineModifiers,
    ctx: StrategicAIContext
  ): AllocationOrder[] {
    this.metrics.marginalAllocations++;
    const minOrderTroops = Math.max(180, Math.round(n.troops * 0.12));
    if (availableForce < minOrderTroops) return [];

    // Build candidate buckets (defense, campaign reinforce/strike, opportunistic secondary front)
    interface Bucket {
      targetId: number;
      front: Front;
      kind: AllocationOrder['kind'];
      currentWave: number;
      allocated: number;
      basePriority: number;
      lastWinProb: number;
    }

    const buckets: Bucket[] = [];
    const seenTargets = new Set<number>();

    // Active wars & defense fronts always get evaluated first
    for (const foeId of ctx.activeWars) {
      if (ctx.isSameOrAllied(n.id, foeId) || ctx.isTruceActive(n.id, foeId)) continue;
      const fronts = ctx.worldModel.getFrontsBetween(n.id, foeId);
      if (fronts.length === 0) continue;
      const opp = opportunities.find((o) => o.foeId === foeId);
      const front = opp?.front ?? fronts[0];
      const waveTroops = ctx.existingWaveTroopsByTarget.get(foeId) ?? 0;
      const threat = threats.find((t) => t.attackerId === foeId);
      const isUrgentDef = ctx.isUnderAttack && (threat?.immediateThreat ?? 0) > 100;
      buckets.push({
        targetId: foeId,
        front,
        kind: isUrgentDef ? 'defend' : waveTroops > 0 ? 'reinforce' : 'strike',
        currentWave: waveTroops,
        allocated: 0,
        basePriority: (isUrgentDef ? 0.55 : 0.25) + (camp?.targetId === foeId ? 0.22 : 0) + (opp?.score ?? 0.2) * 0.4,
        lastWinProb: opp?.forecast.winProbability ?? 0.45,
      });
      seenTargets.add(foeId);
    }

    // Add campaign primary target + top opportunistic secondary front (max 2 simultaneous invasions unless very strong)
    const maxBuckets = n.troops >= 14_000 ? 3 : 2;
    if (camp && (camp.phase === 'STRIKE' || camp.phase === 'EXPLOIT') && !seenTargets.has(camp.targetId)) {
      const opp = opportunities.find((o) => o.foeId === camp.targetId);
      if (opp) {
        const waveTroops = ctx.existingWaveTroopsByTarget.get(camp.targetId) ?? 0;
        buckets.push({
          targetId: camp.targetId,
          front: opp.front,
          kind: waveTroops > 0 ? 'reinforce' : 'strike',
          currentWave: waveTroops,
          allocated: 0,
          basePriority: 0.45 + opp.score * 0.55,
          lastWinProb: opp.forecast.winProbability,
        });
        seenTargets.add(camp.targetId);
      }
    }

    for (const opp of opportunities) {
      if (buckets.length >= maxBuckets) break;
      if (seenTargets.has(opp.foeId)) continue;
      if (opp.forecast.winProbability < mods.minWinProbability && !ctx.isUnderAttack) continue;
      buckets.push({
        targetId: opp.foeId,
        front: opp.front,
        kind: buckets.length === 0 ? 'strike' : 'secondary',
        currentWave: ctx.existingWaveTroopsByTarget.get(opp.foeId) ?? 0,
        allocated: 0,
        basePriority: 0.16 + opp.score * 0.50,
        lastWinProb: opp.forecast.winProbability,
      });
      seenTargets.add(opp.foeId);
    }

    if (buckets.length === 0) return [];

    // Cap offensive allocation when defending reserves are high; cap simultaneous chunks to 5 for speed
    const maxChunks = 5;
    const chunkSize = Math.max(minOrderTroops, Math.floor(availableForce / maxChunks));
    let remaining = Math.min(availableForce, Math.max(0, n.troops - reserveNeeded));

    const evalWin = (b: Bucket, totalCommit: number) => {
      const fc = this.getCachedForecast(ctx.worldModel, ctx.worldSeed, ctx.elapsedSeconds, b.front, totalCommit, 4);
      return fc.winProbability;
    };

    for (let step = 0; step < maxChunks && remaining >= minOrderTroops; step++) {
      const send = Math.min(remaining, step === maxChunks - 1 ? remaining : chunkSize);
      let bestIdx = -1;
      let bestMU = -1e9;
      let bestNewProb = 0;

      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i];
        const curCommit = b.currentWave + b.allocated;
        const curP = curCommit > 80 ? evalWin(b, curCommit) : 0.05;
        const nextP = evalWin(b, curCommit + send);
        const deltaP = Math.max(0, nextP - curP);

        // Breakthrough bonus when crossing decisive ~0.52 threshold; diminish above ~0.82
        const breakthrough = curP < 0.52 && nextP >= 0.52 ? 0.30 : 0;
        const saturationPenalty = curP >= 0.84 ? 0.45 : curP >= 0.72 ? 0.20 : 0;
        // Slight penalty to opening a second front if the first front isn't winning yet
        const splitPenalty = b.kind === 'secondary' && buckets[0].lastWinProb < 0.58 ? 0.24 : 0;
        const reinforceBonus = b.kind === 'reinforce' && curP >= 0.42 && curP <= 0.78 ? 0.16 : 0;

        const mu = b.basePriority * 0.45 + deltaP * 1.45 + breakthrough + reinforceBonus - saturationPenalty - splitPenalty;
        if (mu > bestMU) {
          bestMU = mu;
          bestIdx = i;
          bestNewProb = nextP;
        }
      }

      if (bestIdx < 0 || bestMU < 0.08) break;
      const chosen = buckets[bestIdx];
      chosen.allocated += send;
      chosen.lastWinProb = bestNewProb;
      remaining -= send;
    }

    // Filter out tiny fragmented allocations; merge order percentages cleanly
    const orders: AllocationOrder[] = [];
    for (const b of buckets) {
      if (b.allocated < minOrderTroops) continue;
      orders.push({
        targetId: b.targetId,
        anchor: b.front.anchor,
        frontId: b.front.id,
        troops: Math.round(b.allocated),
        sendPct: clamp(b.allocated / Math.max(1, n.troops), 0.12, 0.62),
        kind: b.kind,
        marginalValue: b.basePriority,
        winProbability: b.lastWinProb,
      });
    }

    orders.sort((a, b) => {
      const rank = (k: AllocationOrder['kind']) => (k === 'defend' ? 0 : k === 'reinforce' ? 1 : k === 'strike' ? 2 : 3);
      return rank(a.kind) - rank(b.kind) || b.troops - a.troops;
    });
    return orders;
  }

  /**
   * Main entry point called by BlitzSimulation.reactSingleAIAdvanced().
   * Separates slower strategic reassessment (~2.2s staggered) from crisp tactical responses.
   */
  public decide(n: Nation, ctx: StrategicAIContext): StrategicDecisionOutput {
    const now = ctx.elapsedSeconds;
    const st = this.getOrCreateState(n.id, now);
    const profile = ctx.getProfile(n.id);
    const mods = getDoctrineModifiers(profile);

    // 1. Cached threat assessment & defensive reserve (0.75s TTL, bypassed when newly under attack)
    const threatStale =
      now - st.lastThreatEvalAt >= 0.75 ||
      st.lastThreatEvalAt < 0 ||
      (ctx.isUnderAttack && !st.lastThreatUnderAttack);
    const threats = threatStale ? ctx.worldModel.getAllThreatsAgainst(n.id) : st.cachedThreats;
    if (threatStale) {
      st.cachedThreats = threats;
      st.lastThreatEvalAt = now;
      st.lastThreatUnderAttack = ctx.isUnderAttack;
    }
    const topThreat = threats[0] ?? null;
    const minReserveRatio = n.ambitionTier === 'major' || n.ambitionTier === 'rising' ? 0.18 : 0.24;
    const reserveNeeded = ctx.worldModel.computeReserveNeeded(n.id, minReserveRatio, mods.reserveCaution, threats);
    const availableForce = Math.max(0, n.troops - reserveNeeded);
    const allFronts = ctx.worldModel.getFrontsForNation(n.id);

    st.reserveNeeded = reserveNeeded;
    st.availableForce = availableForce;
    st.topThreatId = topThreat ? topThreat.attackerId : null;
    st.topThreat = topThreat ? topThreat.threat : 0;
    st.immediateThreat = topThreat ? topThreat.immediateThreat : 0;
    st.longTermRisk = topThreat ? topThreat.longTermRisk : 0;
    st.frontCount = allFronts.length;
    st.lastUpdatedAt = now;

    // 2. Staggered strategic layer (~2.8s cadence per nation; urgent defense override runs immediately below)
    const staggerOffset = (n.id * 0.19) % 1.0;
    const evalDue =
      now - st.lastStrategicEvalAt >= 2.6 + staggerOffset * 0.7 ||
      st.lastStrategicEvalAt < 0 ||
      (ctx.isUnderAttack && now - st.lastStrategicEvalAt >= 0.85);

    if (evalDue) {
      const isFirstEval = st.lastStrategicEvalAt < 0;
      this.metrics.strategicEvals++;
      st.lastStrategicEvalAt = now;
      const opps = this.evaluateTargets(n, allFronts, threats, availableForce, mods, ctx);
      st.cachedOpportunities = opps;
      const objective = this.selectObjective(n, st, threats, opps, mods, ctx, isFirstEval);
      const camp = this.updateCampaign(n, st, opps, objective, reserveNeeded, availableForce, mods, ctx);
      const utilityActions = this.evaluateUtilityActions(n, objective, camp, opps, threats, availableForce, mods, ctx);
      st.cachedUtilityActions = utilityActions;
      st.lastDecision = utilityActions[0] ?? null;
      st.topFrontId = camp?.primaryFrontId ?? opps[0]?.front.id ?? null;
      st.topWinProb = opps[0]?.forecast.winProbability ?? 0;

      // Compute marginal-value multi-front orders when protection has ended
      if (ctx.protectionRemaining <= 0) {
        st.cachedOrders = this.allocateForcesMarginal(
          n,
          ctx.isUnderAttack ? Math.max(availableForce, Math.round(n.troops * 0.58)) : availableForce,
          ctx.isUnderAttack ? Math.round(n.troops * 0.35) : reserveNeeded,
          camp,
          opps,
          threats,
          mods,
          ctx
        );
      } else {
        st.cachedOrders = [];
      }
    }

    // 3. Tactical response layer (fast check every AI tick using cached strategic plan)
    let orders = st.cachedOrders.filter((o) => {
      const target = ctx.nations[o.targetId];
      return target && target.alive && !ctx.isSameOrAllied(n.id, o.targetId) && !ctx.isTruceActive(n.id, o.targetId);
    });

    // If under direct attack and no defensive order is cached, produce a throttled counter-defense order
    if (
      ctx.isUnderAttack &&
      orders.length === 0 &&
      ctx.activeWars.length > 0 &&
      ctx.protectionRemaining <= 0 &&
      now - st.lastDefenseOrderAt >= 0.9
    ) {
      for (const foeId of ctx.activeWars) {
        if (ctx.isSameOrAllied(n.id, foeId) || ctx.isTruceActive(n.id, foeId)) continue;
        const fronts = ctx.worldModel.getFrontsBetween(n.id, foeId);
        if (fronts.length > 0 && n.troops >= 260) {
          const pct = clamp(0.42, 0.25, 0.58);
          orders = [
            {
              targetId: foeId,
              anchor: fronts[0].anchor,
              frontId: fronts[0].id,
              troops: Math.round(n.troops * pct),
              sendPct: pct,
              kind: 'defend',
              marginalValue: 1.0,
              winProbability: 0.5,
            },
          ];
          break;
        }
      }
    }

    // Tactical active-campaign reinforcement check:
    // If an invasion wave is actively fighting and we have safe surplus troops, check via
    // cached MC forecast whether reinforcing materially improves winProbability (without overcommitting).
    if (
      orders.length === 0 &&
      ctx.protectionRemaining <= 0 &&
      st.campaign &&
      (st.campaign.phase === 'STRIKE' || st.campaign.phase === 'EXPLOIT') &&
      now - st.lastReinforceCheckAt >= 1.2
    ) {
      const targetId = st.campaign.targetId;
      const target = ctx.nations[targetId];
      const existingWave = ctx.existingWaveTroopsByTarget.get(targetId) ?? 0;
      const minReinf = Math.max(200, Math.round(n.troops * 0.14));
      if (
        existingWave > 0 &&
        availableForce >= minReinf &&
        target &&
        target.alive &&
        !ctx.isSameOrAllied(n.id, targetId) &&
        !ctx.isTruceActive(n.id, targetId)
      ) {
        st.lastReinforceCheckAt = now;
        const fronts = ctx.worldModel.getFrontsBetween(n.id, targetId);
        if (fronts.length > 0) {
          const front = fronts[0];
          const send = Math.round(Math.min(availableForce, n.troops * 0.34));
          const curFc = this.getCachedForecast(ctx.worldModel, ctx.worldSeed, now, front, existingWave, 4);
          const nextFc = this.getCachedForecast(ctx.worldModel, ctx.worldSeed, now, front, existingWave + send, 4);
          if (curFc.winProbability < 0.80 && nextFc.winProbability >= 0.50 && nextFc.winProbability - curFc.winProbability >= 0.08) {
            orders = [
              {
                targetId,
                anchor: front.anchor,
                frontId: front.id,
                troops: send,
                sendPct: clamp(send / Math.max(1, n.troops), 0.12, 0.42),
                kind: 'reinforce',
                marginalValue: nextFc.winProbability - curFc.winProbability,
                winProbability: nextFc.winProbability,
              },
            ];
          }
        }
      }
    }

    if (orders.some((o) => o.kind === 'defend')) {
      st.lastDefenseOrderAt = now;
      this.metrics.defenseTriggers++;
    }
    if (orders.some((o) => o.kind === 'reinforce')) this.metrics.reinforceOrders++;
    if (orders.some((o) => o.kind === 'strike' || o.kind === 'secondary')) this.metrics.strikeOrders++;

    const econPriority: StrategicDecisionOutput['economyPriority'] =
      st.objective === 'SURVIVAL' || st.objective === 'DEFENSIVE_CONSOLIDATION'
        ? 'defense'
        : st.objective === 'ECONOMIC_DEVELOPMENT' || st.objective === 'PEACEFUL_EXPANSION'
        ? 'economy'
        : st.objective === 'MILITARY_BUILDUP' || st.objective === 'ELIMINATION_CAMPAIGN' || st.objective === 'REGIONAL_EXPANSION'
        ? 'offense'
        : 'balanced';

    const recallExcept =
      st.objective === 'SURVIVAL' && ctx.isUnderAttack && topThreat ? topThreat.attackerId : null;
    const peaceTarget =
      st.objective === 'SURVIVAL' && ctx.activeWars.length > 0
        ? ctx.activeWars.find((id) => ctx.nations[id]?.alive && ctx.nations[id].troops > n.troops * 1.25) ?? null
        : null;

    return {
      objective: st.objective,
      action: st.lastDecision?.action ?? 'expand_unclaimed',
      reserveNeeded,
      availableForce,
      campaign: st.campaign,
      orders,
      recallLowValueWavesExcept: recallExcept,
      preferDiplomacyPeaceWith: peaceTarget,
      economyPriority: econPriority,
      summary: st,
    };
  }

  /**
   * Unified utility function across all 11 strategic actions with normalized [0..1] features.
   *   Utility(a) = Σ(w_i * feature_i(a)) - RiskPenalty(a)
   */
  private evaluateUtilityActions(
    n: Nation,
    objective: StrategicObjective,
    camp: CampaignState | null,
    opps: TargetOpportunity[],
    threats: ThreatAssessment[],
    availableForce: number,
    mods: DoctrineModifiers,
    ctx: StrategicAIContext
  ): ActionEvaluation[] {
    const fill = n.troops / Math.max(1, n.troopCap);
    const topOpp = opps[0] ?? null;
    const topThreat = threats[0] ?? null;
    const out: ActionEvaluation[] = [];

    const push = (
      action: StrategicActionType,
      targetId: number | null,
      frontId: string | null,
      utility: number,
      riskPenalty: number,
      lookaheadScore: number,
      winProb: number
    ) => {
      out.push({
        action,
        targetId,
        frontId,
        utility: utility - riskPenalty,
        riskPenalty,
        lookaheadScore,
        winProbability: winProb,
      });
    };

    // 1. Expand unclaimed land
    push(
      'expand_unclaimed',
      null,
      null,
      (ctx.hasFreeBorder ? 0.62 : 0) + (ctx.bestFreePx > 900 ? 0.25 : 0) + (objective === 'PEACEFUL_EXPANSION' ? 0.18 : 0),
      0.02,
      0.25,
      0.95
    );

    // 2. Defend incoming attack
    push(
      'defend_attack',
      topThreat?.attackerId ?? null,
      null,
      (ctx.isUnderAttack ? 0.92 : 0) + (objective === 'SURVIVAL' ? 0.24 : 0),
      ctx.isUnderAttack ? 0.08 : 0.0,
      0.0,
      0.65
    );

    // 3. Recover military strength
    push(
      'recover_strength',
      null,
      null,
      clamp((0.46 - fill) * 1.6, 0, 0.78) + (objective === 'MILITARY_BUILDUP' ? 0.18 : 0),
      0.04,
      0.0,
      1.0
    );

    // 4. Invest economy
    push(
      'invest_economy',
      null,
      null,
      mods.economicFocus * 0.42 + (ctx.getEconomyActionNeeded(n.id) ? 0.28 : 0) + (objective === 'ECONOMIC_DEVELOPMENT' ? 0.22 : 0),
      0.05,
      0.15,
      1.0
    );

    // 5. Build defense
    push(
      'build_defense',
      null,
      null,
      mods.defensiveBias * 0.36 + (topThreat ? clamp(topThreat.longTermRisk / Math.max(400, n.troops), 0, 0.45) : 0) + (objective === 'DEFENSIVE_CONSOLIDATION' ? 0.22 : 0),
      0.03,
      0.1,
      1.0
    );

    // 6. Diplomacy opportunity (peace when desperate / alliance when threatened)
    push(
      'diplomacy_opportunity',
      topThreat?.attackerId ?? null,
      null,
      (objective === 'SURVIVAL' && ctx.activeWars.length > 0 ? 0.76 : 0.12) + mods.peaceDrive * 0.24,
      0.05,
      0.1,
      0.7
    );

    // 7-11. Offensive / campaign actions from evaluated opportunities
    if (topOpp && ctx.protectionRemaining <= 0) {
      const atkBase =
        topOpp.score * 0.65 +
        topOpp.forecast.winProbability * 0.28 +
        mods.aggression * 0.16 +
        (fill > 0.55 ? 0.12 : 0);
      const risk = topOpp.dangerPenalty * clamp(0.65 - mods.riskTolerance * 0.28, 0.28, 0.62);

      push('attack_neighbor', topOpp.foeId, topOpp.front.id, atkBase, risk, topOpp.lookaheadScore, topOpp.forecast.winProbability);

      const hasWeak = topOpp.weakness >= 0.45 || topOpp.distraction >= 0.42 || topOpp.depletedReserve >= 0.55;
      if (hasWeak) {
        push(
          'counterattack_weakened',
          topOpp.foeId,
          topOpp.front.id,
          atkBase + 0.14 + mods.opportunism * 0.16,
          risk * 0.85,
          topOpp.lookaheadScore,
          topOpp.forecast.winProbability
        );
      }

      if (availableForce < topOpp.front.enemyConcentration * 0.5) {
        push(
          'prepare_invasion',
          topOpp.foeId,
          topOpp.front.id,
          0.42 + topOpp.score * 0.35,
          0.08,
          topOpp.lookaheadScore,
          topOpp.forecast.winProbability
        );
      }
    }

    if (camp && ctx.protectionRemaining <= 0) {
      const waveTroops = ctx.existingWaveTroopsByTarget.get(camp.targetId) ?? 0;
      const campOpp = opps.find((o) => o.foeId === camp.targetId);
      const p = campOpp?.forecast.winProbability ?? 0.5;
      if (waveTroops > 0 && camp.phase === 'EXPLOIT') {
        push('reinforce_invasion', camp.targetId, camp.primaryFrontId, 0.68 + p * 0.26, (1 - p) * 0.25, campOpp?.lookaheadScore ?? 0.1, p);
      }
      push(
        'pursue_campaign',
        camp.targetId,
        camp.primaryFrontId,
        0.58 + (camp.phase === 'STRIKE' || camp.phase === 'EXPLOIT' ? 0.24 : 0.05) + mods.campaignPersistence * 0.10,
        (1 - p) * 0.32,
        campOpp?.lookaheadScore ?? 0,
        p
      );
    }

    out.sort((a, b) => b.utility - a.utility);
    return out;
  }
}
