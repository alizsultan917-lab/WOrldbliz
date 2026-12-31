import type { Nation } from '../../types/blitz';
import type { DoctrineId } from '../../types/diplomacy';
import type { StrategicActionType } from '../diplomacy/strategicAI';

export interface LightweightBorderNeighbor {
  id: number;
  anchorX: number;
  anchorY: number;
}

export interface RetaliationEntry {
  attackerId: number;
  intensity: number; // accumulates from damage / incoming troops
  lastAttackedAt: number;
}

export interface LightweightPlanDecision {
  kind: 'defend' | 'eliminate' | 'retaliate' | 'attack_neighbor' | 'expand_free' | 'naval_expand' | 'hold_reserve';
  action: StrategicActionType;
  targetId: number | null;
  anchor: [number, number] | null;
  sendPct: number;
  reserveRatio: number;
  recallOtherWars: boolean;
  reason: string;
  usedCachedPlan: boolean;
}

export interface LightweightNationMemory {
  retaliators: Map<number, RetaliationEntry>;
  lastTargetId: number | null;
  lastTargetAt: number;
  lastEvalAt: number;
  lastStateSig: string;
  lastPlan: LightweightPlanDecision | null;
  lastEconAt: number;
}

export interface LightweightEvalContext {
  elapsedSeconds: number;
  protectionRemaining: number;
  totalLandPixels: number;
  nations: Nation[];
  activeWars: number[];
  isUnderAttack: boolean;
  activeDeployedTroops: number;
  borderNeighbors: LightweightBorderNeighbor[];
  hasFreeBorder: boolean;
  bestFreePx: number;
  bestFreePos: [number, number] | null;
  biggestNearbyFreePx: number;
  bestTribeId: number | null;
  bestTribePos: [number, number] | null;
  bestTribeScore: number;
  canNavalRush: boolean;
  needIslandEscape: boolean;
  doctrine: DoctrineId;
  fantasyAggressionBias?: number; // -0.15..+0.15
  fantasyNavalBias?: number;
  getIncomingFrom: (attackerId: number) => number;
  getHostility: (otherId: number) => number;
  getActiveWarsCount: (nationId: number) => number;
  isSameOrAllied: (aId: number, bId: number) => boolean;
  isTruceActive: (aId: number, bId: number) => boolean;
  getChokepointHolderBonus: (nationId: number) => boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class LightweightAIEngine {
  private readonly memory = new Map<number, LightweightNationMemory>();
  public evalCount = 0;
  public cacheHitCount = 0;

  private getOrCreate(nationId: number): LightweightNationMemory {
    let mem = this.memory.get(nationId);
    if (!mem) {
      mem = {
        retaliators: new Map(),
        lastTargetId: null,
        lastTargetAt: -999,
        lastEvalAt: -999,
        lastStateSig: '',
        lastPlan: null,
        lastEconAt: -999,
      };
      this.memory.set(nationId, mem);
    }
    return mem;
  }

  public getMemory(nationId: number): LightweightNationMemory | undefined {
    return this.memory.get(nationId);
  }

  public recordAggression(defenderId: number, attackerId: number, intensity: number, now: number): void {
    if (defenderId === attackerId || attackerId < 0 || defenderId < 0) return;
    const mem = this.getOrCreate(defenderId);
    const prev = mem.retaliators.get(attackerId);
    mem.retaliators.set(attackerId, {
      attackerId,
      intensity: Math.min(200, (prev?.intensity ?? 0) * 0.7 + intensity),
      lastAttackedAt: now,
    });
    // Aggressive event invalidates cached peaceful/previous plan immediately
    mem.lastStateSig = '';
  }

  public invalidateNation(nationId: number): void {
    const mem = this.memory.get(nationId);
    if (mem) {
      mem.lastStateSig = '';
    }
  }

  public handleEliminated(deadId: number): void {
    this.memory.delete(deadId);
    for (const mem of this.memory.values()) {
      mem.retaliators.delete(deadId);
      if (mem.lastTargetId === deadId) {
        mem.lastTargetId = null;
        mem.lastPlan = null;
        mem.lastStateSig = '';
      }
    }
  }

  /**
   * Compute dynamic local troop reserve ratio using only local borders & national archetype.
   * Zero global sorting or Monte Carlo simulation.
   */
  public computeLocalReserve(
    n: Nation,
    ctx: LightweightEvalContext,
    exposedHostileBorders: number
  ): number {
    const arch = n.balanceArchetype || 'curve_master';
    const areaPct = (n.pixels / Math.max(1, ctx.totalLandPixels)) * 100;
    const earlyPhase = ctx.protectionRemaining > 0 || ctx.elapsedSeconds < 95;
    const latePhase = ctx.elapsedSeconds >= 240 || areaPct >= 14;
    const bigFreeThreshold = Math.max(900, Math.round(ctx.totalLandPixels * 0.012));
    const bigFreeOpportunity = Math.max(ctx.bestFreePx, ctx.biggestNearbyFreePx) >= bigFreeThreshold;

    let ratio =
      arch === 'rusher'
        ? earlyPhase
          ? 0.20
          : latePhase
          ? 0.30
          : 0.36
        : arch === 'fortress'
        ? earlyPhase
          ? 0.25
          : latePhase
          ? 0.42
          : 0.50
        : arch === 'maritime'
        ? earlyPhase
          ? 0.19
          : latePhase
          ? 0.33
          : 0.38
        : earlyPhase
        ? 0.24
        : latePhase
        ? 0.32
        : 0.42;

    if (ctx.doctrine === 'defensive_fortress' || ctx.doctrine === 'isolationist') ratio += 0.05;
    if (
      ctx.doctrine === 'napoleon' ||
      ctx.doctrine === 'revolutionary_expansionist' ||
      ctx.doctrine === 'intelligent_aggressor'
    ) {
      ratio -= 0.04;
    }
    if (ctx.fantasyAggressionBias) ratio -= ctx.fantasyAggressionBias;

    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    if (bigFreeOpportunity && ctx.activeWars.length === 0 && !ctx.isUnderAttack) {
      ratio = Math.min(ratio, isAmbitious ? 0.20 : arch === 'fortress' ? 0.25 : 0.22);
    }

    if (ctx.isUnderAttack || ctx.activeWars.length > 0) {
      ratio = isAmbitious ? 0.16 : 0.21;
    } else if (exposedHostileBorders >= 2 && !bigFreeOpportunity) {
      ratio = Math.max(ratio, isAmbitious ? 0.44 : 0.48);
    }

    const phaseDrift = 0.025 * Math.sin(ctx.elapsedSeconds * 0.05 + n.id * 1.7);
    return clamp(ratio + phaseDrift, 0.14, 0.62);
  }

  /**
   * Tier 1 Lightweight Decision: local defense -> elimination -> retaliation -> weak-neighbor opportunism -> free/naval expansion.
   * Deliberately O(|borderNeighbors|) with cached reuse when local situation is unchanged.
   */
  public evaluate(n: Nation, ctx: LightweightEvalContext, forceRefresh = false): LightweightPlanDecision {
    const mem = this.getOrCreate(n.id);
    const now = ctx.elapsedSeconds;

    // Prune stale retaliation records (> 45s or dead/allied/truced)
    if (mem.retaliators.size > 0) {
      for (const [aid, entry] of mem.retaliators) {
        const attacker = ctx.nations[aid];
        if (
          !attacker ||
          !attacker.alive ||
          now - entry.lastAttackedAt > 48 ||
          ctx.isSameOrAllied(n.id, aid) ||
          ctx.isTruceActive(n.id, aid)
        ) {
          mem.retaliators.delete(aid);
        }
      }
    }

    const fillBucket = Math.floor((n.troops / Math.max(1, n.troopCap)) * 12);
    const sig = `${ctx.isUnderAttack ? 1 : 0}|${ctx.protectionRemaining > 0 ? 1 : 0}|${ctx.activeWars.join(',')}|${ctx.borderNeighbors.length}|${ctx.hasFreeBorder ? 1 : 0}|${fillBucket}`;

    // Skip redundant re-evaluation when unchanged within 0.85s and target remains valid
    if (
      !forceRefresh &&
      mem.lastPlan &&
      now - mem.lastEvalAt < 0.85 &&
      sig === mem.lastStateSig
    ) {
      const tid = mem.lastPlan.targetId;
      const targetStillValid =
        tid === null ||
        tid < 0 ||
        (!!ctx.nations[tid]?.alive && !ctx.isSameOrAllied(n.id, tid) && !ctx.isTruceActive(n.id, tid));
      if (targetStillValid) {
        this.cacheHitCount++;
        return { ...mem.lastPlan, usedCachedPlan: true };
      }
    }

    this.evalCount++;
    mem.lastEvalAt = now;
    mem.lastStateSig = sig;

    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;

    // Count exposed stronger/hostile local borders (inexpensive O(neighbors))
    let exposedHostileBorders = 0;
    let worstNeighborTroops = 0;
    let incomingTotal = 0;
    let worstIncomingFoe: LightweightBorderNeighbor | null = null;
    let worstIncomingVal = 0;

    for (let i = 0; i < ctx.borderNeighbors.length; i++) {
      const bn = ctx.borderNeighbors[i];
      const foe = ctx.nations[bn.id];
      if (!foe || !foe.alive || ctx.isSameOrAllied(n.id, foe.id)) continue;
      const inc = ctx.getIncomingFrom(foe.id);
      if (inc > 0) {
        incomingTotal += inc;
        if (inc > worstIncomingVal) {
          worstIncomingVal = inc;
          worstIncomingFoe = bn;
        }
      }
      if (!ctx.isTruceActive(n.id, foe.id)) {
        const host = ctx.getHostility(foe.id);
        if (foe.troops >= n.troops * 0.85 || host >= 38) {
          exposedHostileBorders++;
        }
        if (foe.troops > worstNeighborTroops) worstNeighborTroops = foe.troops;
      }
    }

    const reserveRatio = this.computeLocalReserve(n, ctx, exposedHostileBorders);
    const collapsing = n.troops + ctx.activeDeployedTroops < n.troopCap * 0.24;

    // A. DEFENSIVE PRIORITY: Never continue unrelated expansion while under direct attack
    if (ctx.protectionRemaining <= 0 && (ctx.isUnderAttack || incomingTotal > n.troops * 0.15)) {
      let defTarget: LightweightBorderNeighbor | null = worstIncomingFoe;
      if (!defTarget && ctx.activeWars.length > 0) {
        let bestScore = -1e9;
        for (let i = 0; i < ctx.borderNeighbors.length; i++) {
          const bn = ctx.borderNeighbors[i];
          if (!ctx.activeWars.includes(bn.id)) continue;
          const foe = ctx.nations[bn.id];
          if (!foe || !foe.alive || ctx.isSameOrAllied(n.id, foe.id) || ctx.isTruceActive(n.id, foe.id)) continue;
          const sc = (n.troops / Math.max(80, foe.troops)) * 40 + (mem.retaliators.has(foe.id) ? 25 : 0);
          if (sc > bestScore) {
            bestScore = sc;
            defTarget = bn;
          }
        }
      }
      if (defTarget && n.troops >= 180) {
        const foe = ctx.nations[defTarget.id];
        const canCounterHard = foe && n.troops >= foe.troops * 1.35;
        const pct = canCounterHard ? (fillRatio > 0.42 ? 0.48 : 0.36) : fillRatio > 0.35 ? 0.34 : 0.24;
        const out: LightweightPlanDecision = {
          kind: 'defend',
          action: collapsing ? 'defend_capital' : 'stop_invasion',
          targetId: defTarget.id,
          anchor: [defTarget.anchorX, defTarget.anchorY],
          sendPct: pct,
          reserveRatio,
          recallOtherWars: collapsing && incomingTotal > n.troops * 0.4,
          reason: `Local border defense vs ${foe?.name ?? 'aggressor'}`,
          usedCachedPlan: false,
        };
        mem.lastPlan = out;
        mem.lastTargetId = defTarget.id;
        mem.lastTargetAt = now;
        return out;
      }
      if (collapsing) {
        const out: LightweightPlanDecision = {
          kind: 'hold_reserve',
          action: 'retreat_consolidate',
          targetId: null,
          anchor: null,
          sendPct: 0,
          reserveRatio,
          recallOtherWars: true,
          reason: 'Survival recall & border consolidation',
          usedCachedPlan: false,
        };
        mem.lastPlan = out;
        return out;
      }
    }

    // D & C & B: Offensive / Opportunistic / Retaliation / Elimination checks post-protection
    if (ctx.protectionRemaining <= 0 && ctx.borderNeighbors.length > 0 && n.troops >= 220) {
      // D. Elimination of severely weakened / collapsed bordering foe
      let elimTarget: LightweightBorderNeighbor | null = null;
      let elimScore = -1e9;
      for (let i = 0; i < ctx.borderNeighbors.length; i++) {
        const bn = ctx.borderNeighbors[i];
        const foe = ctx.nations[bn.id];
        if (!foe || !foe.alive || ctx.isSameOrAllied(n.id, foe.id) || ctx.isTruceActive(n.id, foe.id)) continue;
        const peak = Math.max(foe.peakPixels || 0, foe.pixels, 1);
        const lostFrac = 1 - foe.pixels / peak;
        const tinyRelative = foe.pixels <= n.pixels * 0.32;
        const foeWars = ctx.getActiveWarsCount(foe.id);
        const depleted = foe.troops < foe.troopCap * 0.34;
        const veryWeak = lostFrac >= 0.42 || tinyRelative || (depleted && foeWars > 0);
        if (!veryWeak) continue;

        const neededRatio = foeWars > 0 ? 0.92 : 1.15;
        if (n.troops < foe.troops * neededRatio) continue;
        // Guard: don't overextend if a massive untouched third neighbor threatens imminent ruin
        if (worstNeighborTroops > n.troops * 1.85 && !ctx.activeWars.includes(foe.id) && fillRatio < 0.55) continue;

        const ratio = n.troops / Math.max(60, foe.troops);
        const sc =
          lostFrac * 80 +
          clamp(ratio, 0.5, 4.0) * 32 +
          (foeWars > 0 ? 28 : 0) +
          (depleted ? 24 : 0) +
          (bn.id === mem.lastTargetId ? 20 : 0);
        if (sc > elimScore) {
          elimScore = sc;
          elimTarget = bn;
        }
      }

      if (elimTarget && (fillRatio >= 0.28 || ctx.activeWars.includes(elimTarget.id))) {
        const foe = ctx.nations[elimTarget.id];
        const ratio = n.troops / Math.max(60, foe?.troops ?? 100);
        const pct = ratio >= 2.2 ? 0.46 : 0.36;
        const out: LightweightPlanDecision = {
          kind: 'eliminate',
          action: 'pursue_eliminate',
          targetId: elimTarget.id,
          anchor: [elimTarget.anchorX, elimTarget.anchorY],
          sendPct: pct,
          reserveRatio,
          recallOtherWars: false,
          reason: `Finish weakened neighbor ${foe?.name ?? ''}`,
          usedCachedPlan: false,
        };
        mem.lastPlan = out;
        mem.lastTargetId = elimTarget.id;
        mem.lastTargetAt = now;
        return out;
      }

      // C. Intelligent Retaliation against remembered aggressor (if militarily sensible!)
      let retTarget: LightweightBorderNeighbor | null = null;
      let retScore = -1e9;
      if (mem.retaliators.size > 0 && ctx.activeWars.length < 2) {
        for (let i = 0; i < ctx.borderNeighbors.length; i++) {
          const bn = ctx.borderNeighbors[i];
          const entry = mem.retaliators.get(bn.id);
          if (!entry) continue;
          const foe = ctx.nations[bn.id];
          if (!foe || !foe.alive || ctx.isSameOrAllied(n.id, foe.id) || ctx.isTruceActive(n.id, foe.id)) continue;
          const foeWars = ctx.getActiveWarsCount(foe.id);
          const ratio = n.troops / Math.max(80, foe.troops);
          const minRetRatio = foeWars > 0 ? 0.94 : 1.08;
          // Anti-irrational guard: refuse futile retaliation against overwhelming power
          if (ratio < minRetRatio) continue;
          const sc = entry.intensity * 1.4 + (ratio - 1.0) * 45 + (foeWars > 0 ? 22 : 0);
          if (sc > retScore) {
            retScore = sc;
            retTarget = bn;
          }
        }
      }
      if (retTarget && fillRatio >= 0.32) {
        const foe = ctx.nations[retTarget.id];
        const out: LightweightPlanDecision = {
          kind: 'retaliate',
          action: 'attack_opportunity',
          targetId: retTarget.id,
          anchor: [retTarget.anchorX, retTarget.anchorY],
          sendPct: fillRatio > 0.5 ? 0.42 : 0.32,
          reserveRatio,
          recallOtherWars: false,
          reason: `Retaliating against aggressor ${foe?.name ?? ''}`,
          usedCachedPlan: false,
        };
        mem.lastPlan = out;
        mem.lastTargetId = retTarget.id;
        mem.lastTargetAt = now;
        return out;
      }

      // B. Opportunistic border war on weak / distracted / high-value neighbor
      const minBorderRatio =
        ctx.doctrine === 'naive_peacekeeper'
          ? 1.72
          : ctx.doctrine === 'isolationist' || ctx.doctrine === 'defensive_fortress'
          ? 1.45
          : isAmbitious
          ? 1.08
          : 1.18;

      if (ctx.activeWars.length < 2 && fillRatio >= (isAmbitious ? 0.36 : 0.43)) {
        let bestFoe: LightweightBorderNeighbor | null = null;
        let bestScore = 0;

        for (let i = 0; i < ctx.borderNeighbors.length; i++) {
          const bn = ctx.borderNeighbors[i];
          const foe = ctx.nations[bn.id];
          if (!foe || !foe.alive || ctx.isSameOrAllied(n.id, foe.id) || ctx.isTruceActive(n.id, foe.id)) continue;

          const ratio = n.troops / Math.max(80, foe.troops);
          const foeWeak = foe.troops < foe.troopCap * 0.32;
          const foeDistracted = ctx.getActiveWarsCount(foe.id) > 0;
          const hostility = ctx.getHostility(foe.id);
          const nearCapStrike = fillRatio >= 0.62 && ratio >= 0.96 && ctx.doctrine !== 'naive_peacekeeper';
          const hostileBonus = hostility >= 42 ? 0.12 : 0;
          const distractedBonus = foeDistracted ? 0.14 : 0;

          if (ratio + hostileBonus + distractedBonus >= minBorderRatio || (foeWeak && ratio >= 0.95) || nearCapStrike) {
            let sc =
              (ratio - 1.0) * 52 +
              (foeWeak ? 30 : 0) +
              (foeDistracted ? 26 : 0) +
              hostility * 0.35 +
              (ctx.getChokepointHolderBonus(foe.id) ? 24 : 0);
            if (!ctx.hasFreeBorder) sc += 25;
            if (bn.id === mem.lastTargetId && now - mem.lastTargetAt < 18) sc += 18; // target hysteresis
            if (ctx.hasFreeBorder && ctx.bestFreePx > 900 && ratio < 1.55) sc -= 35;

            if (sc > bestScore) {
              bestScore = sc;
              bestFoe = bn;
            }
          }
        }

        if (bestFoe && bestScore >= 14) {
          const foe = ctx.nations[bestFoe.id];
          const pct = clamp(fillRatio >= 0.56 ? 0.42 : 0.32, 0.22, 0.52);
          const out: LightweightPlanDecision = {
            kind: 'attack_neighbor',
            action: ctx.getActiveWarsCount(bestFoe.id) > 0 ? 'exploit_distracted' : 'attack_opportunity',
            targetId: bestFoe.id,
            anchor: [bestFoe.anchorX, bestFoe.anchorY],
            sendPct: pct,
            reserveRatio,
            recallOtherWars: false,
            reason: `Opportunistic strike on ${foe?.name ?? 'weak neighbor'}`,
            usedCachedPlan: false,
          };
          mem.lastPlan = out;
          mem.lastTargetId = bestFoe.id;
          mem.lastTargetAt = now;
          return out;
        }
      }
    }

    // E. Naval Rush onto big empty landmass or island escape (lightweight rule)
    if (!ctx.isUnderAttack && ctx.activeWars.length === 0 && (ctx.canNavalRush || (ctx.needIslandEscape && fillRatio >= 0.26))) {
      const pct = clamp(fillRatio >= 0.5 ? 0.32 : 0.24, 0.20, 0.34);
      const out: LightweightPlanDecision = {
        kind: 'naval_expand',
        action: 'expand_neutral',
        targetId: -1,
        anchor: null,
        sendPct: pct,
        reserveRatio,
        recallOtherWars: false,
        reason: 'Amphibious expansion onto reachable land',
        usedCachedPlan: false,
      };
      mem.lastPlan = out;
      return out;
    }

    // Reserve check for peacetime neutral / tribe expansion
    if (!ctx.isUnderAttack && ctx.activeWars.length === 0 && fillRatio < reserveRatio) {
      const out: LightweightPlanDecision = {
        kind: 'hold_reserve',
        action: 'rebuild_army',
        targetId: null,
        anchor: null,
        sendPct: 0,
        reserveRatio,
        recallOtherWars: false,
        reason: `Consolidating army (${Math.round(fillRatio * 100)}% < ${Math.round(reserveRatio * 100)}% reserve)`,
        usedCachedPlan: false,
      };
      mem.lastPlan = out;
      return out;
    }

    // Free land or bordering tribe expansion
    const surplus = Math.max(0, fillRatio - reserveRatio);
    let landSendPct = fillRatio >= 0.56 ? 0.42 : fillRatio >= 0.42 ? 0.32 : 0.24;
    if (surplus > 0.14) landSendPct = Math.max(landSendPct, Math.min(0.48, surplus * 1.25));

    if (ctx.bestFreePos && (!ctx.bestTribePos || ctx.bestFreePx >= 80 || ctx.bestTribeScore < 52)) {
      const out: LightweightPlanDecision = {
        kind: 'expand_free',
        action: 'expand_neutral',
        targetId: -1,
        anchor: ctx.bestFreePos,
        sendPct: clamp(landSendPct, 0.18, 0.52),
        reserveRatio,
        recallOtherWars: false,
        reason: 'Expanding across adjacent unclaimed territory',
        usedCachedPlan: false,
      };
      mem.lastPlan = out;
      return out;
    }

    if (ctx.bestTribePos && ctx.bestTribeId !== null) {
      const out: LightweightPlanDecision = {
        kind: 'expand_free',
        action: 'attack_opportunity',
        targetId: ctx.bestTribeId,
        anchor: ctx.bestTribePos,
        sendPct: clamp(landSendPct, 0.18, 0.45),
        reserveRatio,
        recallOtherWars: false,
        reason: 'Absorbing weak neighboring tribe',
        usedCachedPlan: false,
      };
      mem.lastPlan = out;
      return out;
    }

    const idleOut: LightweightPlanDecision = {
      kind: 'hold_reserve',
      action: 'grow_economy',
      targetId: null,
      anchor: null,
      sendPct: 0,
      reserveRatio,
      recallOtherWars: false,
      reason: 'Maintaining frontier readiness',
      usedCachedPlan: false,
    };
    mem.lastPlan = idleOut;
    return idleOut;
  }
}
