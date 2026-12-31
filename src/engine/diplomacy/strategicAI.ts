import { getEffectiveWeights } from './doctrines';
import type { DoctrineId, NationDoctrineProfile } from '../../types/diplomacy';
import type { DiplomacyNationState } from './diplomacyEngine';

/**
 * Exact army allocation ensuring:
 *   homeReserve + borderGuard + strikeForce <= Math.floor(nation.troops)
 * GUARANTEES a nation NEVER empties its capital or sends troops it does not own!
 */
export interface ArmyAllocation {
  total: number;
  homeReserve: number;   // 25–35% minimum kept at capital / core (higher for defensive doctrines)
  borderGuard: number;   // allocated to guard threatened borders & allies (never trusted blindly!)
  strikeForce: number;   // strictly safe offensive pool (0 if below reserve!)
}

/**
 * The 5 explicit checks evaluated when a neighbor attacks you and fails.
 */
export interface PursuitCheckResult {
  attackerId: number;
  attackerName: string;
  lostMuch: boolean;          // Check 1: lost >= 40% of its attacking/initial army
  canBeat: boolean;           // Check 2: strikeForce beats remaining + terrain/forts
  keepsReserve: boolean;      // Check 3: attacking keeps homeReserve intact
  otherBordersSafe: boolean;  // Check 4: no other strong front or overwhelming threat
  allyRisk: boolean;          // Check 5: attacker has strong live ally or third power intervention risk
  lossFraction: number;
  verdict:
    | 'pursue_eliminate'      // All checks pass -> push until eliminated
    | 'cripple_consolidate'   // Small risk elsewhere -> take high-value land then consolidate
    | 'ceasefire_pivot'       // Another strong threat exists -> ceasefire & pivot
    | 'hold_and_contain'      // Powerful ally protects it -> hold line, wait/diplomacy
    | 'accept_peace_early'    // Naive peacekeeper accepts peace too early
    | 'let_others_bleed';     // Opportunistic manipulator waits for others to weaken it
  summary: string;
}

export type StrategicActionType =
  | 'defend_capital'
  | 'retreat_consolidate'
  | 'call_allies'
  | 'seek_peace_multi_front'
  | 'seek_peace_survival'
  | 'pursue_eliminate'
  | 'cripple_consolidate'
  | 'ceasefire_pivot'
  | 'hold_and_contain'
  | 'stop_invasion'
  | 'coalition_resist'
  | 'help_ally'
  | 'post_conquest_garrison'
  | 'reinforce_border'
  | 'attack_opportunity'
  | 'exploit_distracted'
  | 'expand_neutral'
  | 'rebuild_army'
  | 'grow_economy';

export interface NationAIDecisionTrace {
  nationId: number;
  nationName: string;
  doctrine: DoctrineId;
  priorityLevel: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  action: StrategicActionType;
  score: number;
  reason: string;
  targetId: number | null;
  targetName: string | null;
  allocation: ArmyAllocation;
  frontCount: number;
  situation:
    | 'normal'
    | 'near_elimination'
    | 'losing_badly'
    | 'surrounded'
    | 'multi_front_3plus'
    | 'two_fronts'
    | 'dominant_power'
    | 'small_and_safe'
    | 'post_conquest';
  threatCount: number;
  pursuit?: PursuitCheckResult;
  borderWarning?: string;
  timestamp: number;
}

export interface FailedAttackerRecord {
  attackerId: number;
  peakTroops: number;
  failedAt: number;
}

export interface StrategicContext {
  nation: DiplomacyNationState;
  profile: NationDoctrineProfile;
  allNations: DiplomacyNationState[];
  activeWars: number[];
  isUnderAttack: boolean;
  neighbors: DiplomacyNationState[];
  totalLandPixels: number;
  threatList: Set<number>;
  failedAttackers: Map<number, FailedAttackerRecord>;
  coalitionTargetId: number | null;
  lastConquestTime: number;
  now: number;
  hasBunkerBonus?: (targetId: number) => boolean;
  isTruceActive: (aId: number, bId: number) => boolean;
  isAllyWith: (aId: number, bId: number) => boolean;
  prevDecision?: NationAIDecisionTrace;
  randomJitter?: number; // small -4..+4 tie-breaker (never overrides safety!)
  cachedLeader?: DiplomacyNationState | null;
}

/**
 * Compute strict home reserve ratio (25–35% base, adjusted cleanly by doctrine).
 */
export function getHomeReserveRatio(profile: NationDoctrineProfile): number {
  switch (profile.primary) {
    case 'defensive_fortress':
      return 0.35;
    case 'isolationist':
      return 0.34;
    case 'intelligent_peacekeeper':
    case 'naive_peacekeeper':
      return 0.32;
    case 'sun_tzu':
      return 0.3;
    case 'napoleon':
    case 'revolutionary_expansionist':
      return 0.25;
    case 'intelligent_aggressor':
      return 0.26;
    default:
      return 0.28;
  }
}

/**
 * Split a nation's REAL troop count into non-overlapping buckets:
 *   homeReserve + borderGuard + strikeForce <= Math.floor(troops)
 */
export function computeArmyAllocation(
  nation: DiplomacyNationState,
  profile: NationDoctrineProfile,
  threatenedNeighborStrength: number,
  activeFrontCount: number
): ArmyAllocation {
  const total = Math.max(0, Math.floor(nation.troops));
  const reserveRatio = getHomeReserveRatio(profile);
  // Capital / core reserve uses the larger of reserveRatio * troopCap (capped at total) or reserveRatio * total
  // so small battered armies still protect their capital with at least 35%+ of remaining troops!
  const baseCapReserve = Math.floor(Math.max(nation.troopCap * reserveRatio * 0.55, total * reserveRatio));
  const homeReserve = Math.min(total, Math.max(Math.min(total, 150), baseCapReserve));

  const afterReserve = Math.max(0, total - homeReserve);

  // Border guard covers threatened non-ally neighbors (and a light watch on allies — never blind trust!)
  const desiredGuard =
    activeFrontCount >= 2
      ? Math.floor(afterReserve * 0.42)
      : threatenedNeighborStrength > 0
      ? Math.floor(Math.min(afterReserve * 0.4, threatenedNeighborStrength * 0.22))
      : Math.floor(afterReserve * 0.1);
  const borderGuard = Math.min(afterReserve, Math.max(0, desiredGuard));

  const strikeForce = Math.max(0, total - homeReserve - borderGuard);
  return { total, homeReserve, borderGuard, strikeForce };
}

/**
 * Execute the 5 explicit pursuit checks when a neighbor attacks you and fails.
 */
export function evaluatePursuitChecks(
  defender: DiplomacyNationState,
  attacker: DiplomacyNationState,
  rec: FailedAttackerRecord,
  allocation: ArmyAllocation,
  ctx: StrategicContext
): PursuitCheckResult {
  const { profile, allNations, neighbors, activeWars } = ctx;
  const lossFraction = rec.peakTroops > 0 ? Math.max(0, 1 - attacker.troops / rec.peakTroops) : 0;

  // Check 1: Has it lost much of its army (>= 40%)?
  const lostMuch = lossFraction >= 0.4 || attacker.troops < attacker.troopCap * 0.26;

  // Check 2: Can you beat what remains, including terrain/forts?
  const fortMult = ctx.hasBunkerBonus?.(attacker.id) ? 1.55 : 1.25;
  const canBeat = allocation.strikeForce > attacker.troops * fortMult * 0.85 || attacker.troops < 350;

  // Check 3: Can you attack and still keep your home reserve?
  const minReserve = Math.floor(defender.troops * getHomeReserveRatio(profile));
  const keepsReserve = allocation.total - allocation.strikeForce >= minReserve && allocation.homeReserve >= minReserve * 0.95;

  // Check 4: Are your other borders safe enough?
  const strongOtherThreat = neighbors.some(
    (nb) =>
      nb?.alive &&
      nb.id !== attacker.id &&
      !ctx.isAllyWith(defender.id, nb.id) &&
      !ctx.isTruceActive(defender.id, nb.id) &&
      (activeWars.includes(nb.id) || nb.troops > defender.troops * 1.15)
  );
  const otherBordersSafe = !strongOtherThreat;

  // Check 5: Will its allies, or a third power, step in?
  const allyStrength = attacker.allies
    .filter((id) => id !== defender.id && allNations[id]?.alive)
    .reduce((s, id) => s + allNations[id].troops, 0);
  const allyRisk = allyStrength > Math.max(4000, defender.troops * 0.65);

  let verdict: PursuitCheckResult['verdict'];
  let summary: string;

  // Apply doctrine-specific personality rules first where distinctive!
  if (profile.primary === 'naive_peacekeeper' && lostMuch) {
    verdict = 'accept_peace_early';
    summary = `${attacker.name} weakened (${Math.round(lossFraction * 100)}% lost), but Naive Peacekeeper accepts peace early.`;
  } else if (!otherBordersSafe) {
    verdict = 'ceasefire_pivot';
    summary = `Another strong threat endangers borders; ceasefire ${attacker.name} and pivot to bigger danger.`;
  } else if (allyRisk && profile.primary !== 'napoleon' && profile.primary !== 'revolutionary_expansionist') {
    verdict = 'hold_and_contain';
    summary = `${attacker.name} has strong allies backing it; hold line and avoid wider war.`;
  } else if (
    profile.primary === 'opportunistic_manipulator' &&
    ctx.allNations.some((x) => x?.alive && x.id !== defender.id && x.id !== attacker.id && x.troops > attacker.troops * 0.8) &&
    attacker.troops > allocation.strikeForce * 0.45
  ) {
    verdict = 'let_others_bleed';
    summary = `Manipulator waits for third powers to bleed ${attacker.name} further before seizing land.`;
  } else if (lostMuch && canBeat && keepsReserve && otherBordersSafe && !allyRisk) {
    if (profile.primary === 'intelligent_peacekeeper' && attacker.troops < attacker.troopCap * 0.22) {
      verdict = 'cripple_consolidate';
      summary = `${attacker.name} crippled; Intelligent Peacekeeper removes threat capacity then prepares terms.`;
    } else if (profile.primary === 'defensive_fortress') {
      verdict = 'cripple_consolidate';
      summary = `Defensive strategist takes buffer land from ${attacker.name} and fortifies.`;
    } else if (profile.primary === 'sun_tzu' && attacker.allies.length > 0) {
      verdict = 'hold_and_contain';
      summary = `Sun Tzu seeks to isolate ${attacker.name} diplomatically before striking.`;
    } else {
      verdict = 'pursue_eliminate';
      summary = `All 5 checks pass (${Math.round(lossFraction * 100)}% lost, no allies, reserve safe): pursue ${attacker.name} until eliminated!`;
    }
  } else if (canBeat && keepsReserve && (!lostMuch || allyRisk)) {
    verdict = 'cripple_consolidate';
    summary = `Partial advantage vs ${attacker.name}; take valuable land, cripple army, then consolidate.`;
  } else if (!keepsReserve) {
    verdict = 'hold_and_contain';
    summary = `Home reserve too low to counter-attack ${attacker.name} safely.`;
  } else {
    verdict = 'hold_and_contain';
    summary = `Cannot decisively beat ${attacker.name} yet; hold defensive line.`;
  }

  return {
    attackerId: attacker.id,
    attackerName: attacker.name,
    lostMuch,
    canBeat,
    keepsReserve,
    otherBordersSafe,
    allyRisk,
    lossFraction,
    verdict,
    summary,
  };
}

/**
 * Full 8-Priority Strategic AI Decision Loop with hysteresis and special situations.
 * Every decision flows directly into BlitzSimulation & DiplomacyEngine AND populates the Debug View!
 */
export function evaluateStrategicDecision(ctx: StrategicContext): NationAIDecisionTrace {
  const { nation, profile, allNations, activeWars, isUnderAttack, neighbors, totalLandPixels, now } = ctx;
  const w = getEffectiveWeights(profile);
  const jitter = ctx.randomJitter ?? 0;

  // Identify strongest enemy & threatened borders
  const activeFoes = activeWars
    .map((id) => allNations[id])
    .filter((x): x is DiplomacyNationState => Boolean(x && x.alive && !ctx.isAllyWith(nation.id, x.id)))
    .sort((a, b) => b.troops - a.troops);

  const nonAllyNeighbors = neighbors.filter((nb) => nb?.alive && !ctx.isAllyWith(nation.id, nb.id));
  const threatenedStrength = nonAllyNeighbors
    .filter((nb) => !ctx.isTruceActive(nation.id, nb.id) && (activeWars.includes(nb.id) || nb.troops > nation.troops * 0.7))
    .reduce((s, nb) => s + nb.troops, 0);

  // Border buildup warning (watch for troop concentrations next to our land!)
  const buildupNeighbor = nonAllyNeighbors.find(
    (nb) => !activeWars.includes(nb.id) && !ctx.isTruceActive(nation.id, nb.id) && nb.troops > nation.troops * 1.1
  );
  const borderWarning = buildupNeighbor
    ? `${buildupNeighbor.name} (${Math.round(buildupNeighbor.troops / 1000)}K) massing on border`
    : undefined;

  const frontCount = activeFoes.length;
  const allocation = computeArmyAllocation(nation, profile, threatenedStrength, frontCount);

  const myShare = nation.pixels / Math.max(1, totalLandPixels);
  let leader: DiplomacyNationState | undefined = ctx.cachedLeader ?? undefined;
  if (leader === undefined) {
    let bestPx = -1;
    for (let i = 0; i < allNations.length; i++) {
      const x = allNations[i];
      if (x?.alive && x.pixels > bestPx) {
        bestPx = x.pixels;
        leader = x;
      }
    }
  }
  const leaderShare = leader ? leader.pixels / Math.max(1, totalLandPixels) : 0;

  const strongestFoe = activeFoes[0] || null;
  const weakestFoe = activeFoes.length > 0 ? activeFoes[activeFoes.length - 1] : null;
  const totalFoeTroops = activeFoes.reduce((s, f) => s + f.troops, 0);

  // Detect Special Situation
  let situation: NationAIDecisionTrace['situation'] = 'normal';
  if (isUnderAttack && (nation.troops < nation.troopCap * 0.16 || (strongestFoe && nation.pixels < strongestFoe.pixels * 0.2))) {
    situation = 'near_elimination';
  } else if (isUnderAttack && strongestFoe && nation.troops < totalFoeTroops * 0.52) {
    situation = 'losing_badly';
  } else if (frontCount >= 3) {
    situation = 'multi_front_3plus';
  } else if (frontCount === 2) {
    situation = 'two_fronts';
  } else if (nonAllyNeighbors.length >= 3 && nonAllyNeighbors.every((nb) => nb.troops >= nation.troops * 0.85)) {
    situation = 'surrounded';
  } else if (myShare >= 0.35) {
    situation = 'dominant_power';
  } else if (now - ctx.lastConquestTime < 9 && frontCount === 0) {
    situation = 'post_conquest';
  } else if (myShare < 0.04 && !isUnderAttack && frontCount === 0) {
    situation = 'small_and_safe';
  }

  const base = {
    nationId: nation.id,
    nationName: nation.name,
    doctrine: profile.primary,
    allocation,
    frontCount,
    situation,
    threatCount: ctx.threatList.size,
    borderWarning,
    timestamp: now,
  };

  // ── PRIORITY 1: SURVIVE (protect capital & core territory, drop commitments when doomed) ──
  if (situation === 'near_elimination' && strongestFoe) {
    return {
      ...base,
      priorityLevel: 1,
      action: 'seek_peace_survival',
      score: 1000,
      reason: `Near elimination vs ${strongestFoe.name}: protect capital (${allocation.homeReserve} reserve), pull foreign troops home, seek ceasefire/protector/allies.`,
      targetId: strongestFoe.id,
      targetName: strongestFoe.name,
    };
  }

  if (situation === 'losing_badly' && strongestFoe) {
    return {
      ...base,
      priorityLevel: 1,
      action: 'retreat_consolidate',
      score: 940,
      reason: `Losing badly (${nation.troops.toFixed(0)} vs ${totalFoeTroops.toFixed(0)}): shorten front, keep ${allocation.homeReserve} capital reserve, call allies & seek terms.`,
      targetId: strongestFoe.id,
      targetName: strongestFoe.name,
    };
  }

  // ── PRIORITY 2: STOP ACTIVE INVASIONS & MULTI-FRONT TRIAGE ──
  if (frontCount >= 3 && strongestFoe) {
    return {
      ...base,
      priorityLevel: 2,
      action: 'seek_peace_multi_front',
      score: 880,
      reason: `Fighting ${frontCount} fronts! Seek peace with ${strongestFoe.name} immediately to reduce fronts.`,
      targetId: strongestFoe.id,
      targetName: strongestFoe.name,
    };
  }

  // Check if any failed attacker qualifies for the 5-Check Pursuit Algorithm (Priority 3!)
  let bestPursuit: PursuitCheckResult | null = null;
  for (const [atkId, rec] of ctx.failedAttackers.entries()) {
    const atk = allNations[atkId];
    if (!atk || !atk.alive || ctx.isAllyWith(nation.id, atk.id)) continue;
    if (now - rec.failedAt > 140) continue; // stale
    const check = evaluatePursuitChecks(nation, atk, rec, allocation, ctx);
    if (!bestPursuit || (check.verdict === 'pursue_eliminate' && bestPursuit.verdict !== 'pursue_eliminate')) {
      bestPursuit = check;
    }
  }

  if (bestPursuit) {
    const atk = allNations[bestPursuit.attackerId];
    const prio: 2 | 3 = bestPursuit.verdict === 'ceasefire_pivot' ? 2 : 3;
    const actionMap: Record<PursuitCheckResult['verdict'], StrategicActionType> = {
      pursue_eliminate: 'pursue_eliminate',
      cripple_consolidate: 'cripple_consolidate',
      ceasefire_pivot: 'ceasefire_pivot',
      hold_and_contain: 'hold_and_contain',
      accept_peace_early: 'seek_peace_survival',
      let_others_bleed: 'hold_and_contain',
    };
    const score =
      bestPursuit.verdict === 'pursue_eliminate'
        ? 820 + jitter
        : bestPursuit.verdict === 'ceasefire_pivot'
        ? 840 + jitter
        : 760 + jitter;
    return {
      ...base,
      priorityLevel: prio,
      action: actionMap[bestPursuit.verdict],
      score,
      reason: bestPursuit.summary,
      targetId: atk?.id ?? null,
      targetName: atk?.name ?? null,
      pursuit: bestPursuit,
    };
  }

  if (isUnderAttack && strongestFoe) {
    if (frontCount === 2 && weakestFoe && weakestFoe.id !== strongestFoe.id && allocation.strikeForce > weakestFoe.troops * 1.15) {
      return {
        ...base,
        priorityLevel: 2,
        action: 'stop_invasion',
        score: 790 + jitter,
        reason: `Two fronts: hold against stronger ${strongestFoe.name}, finish weaker ${weakestFoe.name} quickly!`,
        targetId: weakestFoe.id,
        targetName: weakestFoe.name,
      };
    }
    return {
      ...base,
      priorityLevel: 2,
      action: 'stop_invasion',
      score: 780 + jitter,
      reason: `Active invasion by ${strongestFoe.name}: fighting back while holding ${allocation.homeReserve} reserve.`,
      targetId: strongestFoe.id,
      targetName: strongestFoe.name,
    };
  }

  // ── PRIORITY 3: EXISTENTIAL DOMINANT LEADER (50%+ outranks minor rivalries!) ──
  if (
    leader &&
    leader.id !== nation.id &&
    !ctx.isAllyWith(nation.id, leader.id) &&
    leaderShare >= 0.5 &&
    allocation.strikeForce > 400
  ) {
    return {
      ...base,
      priorityLevel: 3,
      action: 'coalition_resist',
      score: 735 + jitter,
      reason: `${leader.name} holds ${(leaderShare * 100).toFixed(0)}% of the world — resisting hegemon outranks rivalries!`,
      targetId: leader.id,
      targetName: leader.name,
    };
  }

  // ── PRIORITY 4: KEEP EXISTING COMMITMENTS (help struggling allies with spare troops only) ──
  const strugglingAlly = nation.allies
    .map((id) => allNations[id])
    .find((a) => a && a.alive && a.troops < a.troopCap * 0.35 && allocation.strikeForce > 900);
  if (strugglingAlly && w.troopAidDrive > 0.45 && frontCount === 0) {
    return {
      ...base,
      priorityLevel: 4,
      action: 'help_ally',
      score: 620 + jitter,
      reason: `Ally ${strugglingAlly.name} is weak; sparing surplus troops while protecting home reserve.`,
      targetId: strugglingAlly.id,
      targetName: strugglingAlly.name,
    };
  }

  // ── PRIORITY 5: SECURE BORDERS & POST-CONQUEST GARRISON ──
  if (situation === 'post_conquest' && allocation.total < nation.troopCap * 0.42) {
    return {
      ...base,
      priorityLevel: 5,
      action: 'post_conquest_garrison',
      score: 540 + jitter,
      reason: `Recently conquered territory; pausing expansion briefly to garrison & fortify borders.`,
      targetId: null,
      targetName: null,
    };
  }

  if (buildupNeighbor && allocation.strikeForce < buildupNeighbor.troops * 0.85) {
    return {
      ...base,
      priorityLevel: 5,
      action: 'reinforce_border',
      score: 515 + jitter,
      reason: `${buildupNeighbor.name} is massing troops nearby; reinforcing border guard before attack.`,
      targetId: buildupNeighbor.id,
      targetName: buildupNeighbor.name,
    };
  }

  // ── PRIORITY 6: EXPLOIT SAFE OPPORTUNITIES (advantage, weak/isolated/distracted neighbors) ──
  const hasSoftNeighbor = nonAllyNeighbors.some(
    (nb) =>
      !ctx.isTruceActive(nation.id, nb.id) &&
      nb.troops < nb.troopCap * 0.28 &&
      allocation.strikeForce >= Math.max(240, nb.troops * 0.8)
  );
  if (nation.troops < nation.troopCap * 0.30 && frontCount === 0 && !hasSoftNeighbor) {
    return {
      ...base,
      priorityLevel: 7,
      action: 'rebuild_army',
      score: 360 + jitter,
      reason: `Army rebuilding (${Math.round((nation.troops / Math.max(1, nation.troopCap)) * 100)}% of cap); avoiding new wars.`,
      targetId: null,
      targetName: null,
    };
  }

  const minTotalAdv =
    profile.primary === 'napoleon' ||
    profile.primary === 'revolutionary_expansionist' ||
    profile.primary === 'intelligent_aggressor' ||
    profile.primary === 'machiavellian'
      ? 1.16
      : profile.primary === 'defensive_fortress' || profile.primary === 'isolationist'
      ? 1.48
      : 1.24;

  let bestTarget: DiplomacyNationState | null = null;
  let bestTargetScore = -1e9;
  let bestTargetReason = '';
  let bestAction: StrategicActionType = 'attack_opportunity';

  const effectiveStrike = allocation.strikeForce + allocation.borderGuard * 0.35;
  for (const nb of nonAllyNeighbors) {
    if (ctx.isTruceActive(nation.id, nb.id)) continue;
    // Do not attack coalition partner while common threat >= 35% is active!
    if (
      ctx.coalitionTargetId !== null &&
      ctx.coalitionTargetId !== nation.id &&
      ctx.coalitionTargetId !== nb.id &&
      leaderShare >= 0.35 &&
      profile.primary !== 'opportunistic_manipulator' &&
      profile.primary !== 'machiavellian'
    ) {
      continue;
    }

    const defFactor = ctx.hasBunkerBonus?.(nb.id) ? 1.28 : 1.0;
    const strikeRatio = effectiveStrike / Math.max(80, nb.troops * defFactor);
    const totalRatio = nation.troops / Math.max(80, nb.troops * defFactor);
    const nbWeak = nb.troops < nb.troopCap * 0.30;
    const isThreat = ctx.threatList.has(nb.id);

    const reqTotal = nbWeak ? Math.max(1.02, minTotalAdv - 0.14) : isThreat ? Math.max(1.06, minTotalAdv - 0.10) : minTotalAdv;
    if (totalRatio < reqTotal && strikeRatio < 1.12) continue;
    if (allocation.strikeForce < Math.max(220, nb.troops * 0.56)) continue;

    const nbAllies = nb.allies.filter((id) => allNations[id]?.alive).length;
    let sc = 26 + (totalRatio - 1.0) * 52 + (strikeRatio - 1.0) * 24 + (isThreat ? 30 : 0) - nbAllies * 9 + jitter;

    if (nbWeak) {
      sc += 26;
    }
    if (profile.primary === 'naive_peacekeeper' && !isThreat) sc -= 80;
    if (profile.primary === 'isolationist' && totalRatio < 2.2) sc -= 55;

    if (sc > bestTargetScore && sc > 18) {
      bestTargetScore = sc;
      bestTarget = nb;
      bestAction = nbWeak ? 'exploit_distracted' : 'attack_opportunity';
      bestTargetReason = isThreat
        ? `Previous attacker ${nb.name} is exposed (${totalRatio.toFixed(1)}x power advantage); removing threat.`
        : `Safe advantage (${totalRatio.toFixed(1)}x vs ${nb.name}${nbAllies === 0 ? ', isolated' : ''}).`;
    }
  }

  if (bestTarget) {
    // Hysteresis: don't flip-flop target unless clearly better (+10)!
    const prev = ctx.prevDecision;
    const canSwitch =
      !prev ||
      prev.priorityLevel >= 7 ||
      prev.targetId === bestTarget.id ||
      bestTargetScore + 430 > prev.score + 10;
    if (canSwitch) {
      return {
        ...base,
        priorityLevel: 6,
        action: bestAction,
        score: Math.min(500, 420 + bestTargetScore),
        reason: bestTargetReason,
        targetId: bestTarget.id,
        targetName: bestTarget.name,
      };
    }
    return { ...prev, allocation, frontCount, timestamp: now };
  }

  // ── PRIORITY 7: GROW ECONOMY & ARMY (or take cheap neutral land!) ──
  if (situation === 'dominant_power') {
    return {
      ...base,
      priorityLevel: 8,
      action: 'grow_economy',
      score: 260 + jitter,
      reason: `Dominant power (${(myShare * 100).toFixed(0)}% land): avoid overreach, guard against coalitions, grow economy.`,
      targetId: null,
      targetName: null,
    };
  }

  return {
    ...base,
    priorityLevel: 7,
    action: 'grow_economy',
    score: 240 + jitter,
    reason:
      situation === 'small_and_safe'
        ? 'Small & safe: grow quietly, build economy, avoid provoking stronger neighbors.'
        : 'No safe war targets right now; growing economy & army toward optimal sweet spot.',
    targetId: null,
    targetName: null,
  };
}
