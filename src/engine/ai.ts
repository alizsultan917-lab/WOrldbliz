import { ERAS, getEraIndex } from '../data/eras';
import type { DifficultyId, Nation, Province } from '../types/game';
import { SeededRNG } from './rng';

export interface AIActions {
  dispatchArmy: (fromId: number, toId: number, percent: number, isAirStrike?: boolean) => boolean;
  recruitUnit: (nationId: string, provinceId: number, unitId: string, count: number) => boolean;
  buildBuilding: (nationId: string, provinceId: number, buildingId: string) => boolean;
  declareWar: (attackerId: string, targetId: string) => void;
  proposePeace: (fromId: string, targetId: string) => void;
  setActiveTech: (nationId: string, techId: string) => void;
  formPact: (fromId: string, targetId: string, type: 'alliance' | 'trade' | 'nap') => void;
  fortifyProvince: (nationId: string, provinceId: number) => boolean;
}

export interface DifficultyProfile {
  decisionInterval: number;
  resourceMult: number;
  combatIntelligence: number;
  aggressionMult: number;
  attackThreshold: number;
  buildEfficiency: number;
}

export function getDifficultyProfile(diff: DifficultyId, adaptiveBoost = 0): DifficultyProfile {
  switch (diff) {
    case 'easy':
      return {
        decisionInterval: 4.8,
        resourceMult: 0.78,
        combatIntelligence: 0.72,
        aggressionMult: 0.65,
        attackThreshold: 1.55,
        buildEfficiency: 0.55,
      };
    case 'normal':
      return {
        decisionInterval: 3.1,
        resourceMult: 1.0,
        combatIntelligence: 0.95,
        aggressionMult: 1.0,
        attackThreshold: 1.25,
        buildEfficiency: 0.78,
      };
    case 'hard':
      return {
        decisionInterval: 2.0,
        resourceMult: 1.2,
        combatIntelligence: 1.18,
        aggressionMult: 1.28,
        attackThreshold: 1.08,
        buildEfficiency: 0.92,
      };
    case 'expert':
      return {
        decisionInterval: 1.35,
        resourceMult: 1.42,
        combatIntelligence: 1.38,
        aggressionMult: 1.5,
        attackThreshold: 0.96,
        buildEfficiency: 1.0,
      };
    case 'adaptive':
      return {
        decisionInterval: Math.max(1.25, 3.0 - adaptiveBoost * 1.4),
        resourceMult: 0.98 + adaptiveBoost * 0.45,
        combatIntelligence: 0.96 + adaptiveBoost * 0.42,
        aggressionMult: 0.95 + adaptiveBoost * 0.55,
        attackThreshold: Math.max(0.95, 1.25 - adaptiveBoost * 0.25),
        buildEfficiency: Math.min(1.0, 0.78 + adaptiveBoost * 0.25),
      };
  }
}

export function stepAINation(
  nation: Nation,
  allNations: Record<string, Nation>,
  provinces: Province[],
  difficulty: DifficultyId,
  elapsedSeconds: number,
  allowEraProgression: boolean,
  rng: SeededRNG,
  actions: AIActions
): void {
  if (!nation.alive || nation.isPlayer) return;

  const profile = getDifficultyProfile(difficulty, nation.adaptiveSkillBoost);
  nation.aiCooldown -= 0.5;
  if (nation.aiCooldown > 0) return;
  nation.aiCooldown = profile.decisionInterval * rng.range(0.75, 1.25);

  const owned = provinces.filter((p) => p.ownerId === nation.id);
  if (owned.length === 0) return;

  // 1. Tech Selection
  if (!nation.activeTechId) {
    const eraCfg = ERAS[nation.era];
    const available = eraCfg.techs.filter((t) => {
      if (nation.unlockedTechs.includes(t.id)) return false;
      if (t.effects.unlocksEra && !allowEraProgression) return false;
      if (t.requires && !t.requires.every((r) => nation.unlockedTechs.includes(r))) return false;
      return true;
    });
    if (available.length > 0) {
      let chosen = available[0];
      if (nation.personality === 'economic' || nation.personality === 'balanced') {
        chosen = available.find((t) => t.category === 'economy' || t.category === 'logistics') || available[0];
      } else if (nation.personality === 'militaristic' || nation.personality === 'expansionist') {
        chosen = available.find((t) => t.category === 'military' || t.category === 'naval_air') || available[0];
      } else {
        chosen = rng.pick(available);
      }
      actions.setActiveTech(nation.id, chosen.id);
    }
  }

  // 2. Strategic Border Analysis
  const borderProvs = owned.filter((p) => {
    const allAdj = [...p.neighbors, ...p.seaNeighbors];
    return allAdj.some((id) => provinces[id] && provinces[id].ownerId !== nation.id);
  });

  // 3. Economic Development & Buildings
  if (nation.resources.money > 110 && rng.next() < profile.buildEfficiency) {
    const eraCfg = ERAS[nation.era];
    const targetProv = rng.pick(owned);
    const buildCandidates = eraCfg.buildings.filter((b) => {
      if (b.requiresTech && !nation.unlockedTechs.includes(b.requiresTech)) return false;
      const lvl = targetProv.buildings[b.id] || 0;
      if (lvl >= b.maxLevel) return false;
      return nation.resources.money >= b.costMoney * 1.15 && nation.resources.iron >= b.costIron;
    });
    if (buildCandidates.length > 0) {
      let chosen = rng.pick(buildCandidates);
      if (nation.personality === 'defensive' && borderProvs.includes(targetProv)) {
        chosen = buildCandidates.find((b) => b.category === 'military') || chosen;
      } else if (nation.personality === 'economic') {
        chosen = buildCandidates.find((b) => b.category === 'economic') || chosen;
      }
      actions.buildBuilding(nation.id, targetProv.id, chosen.id);
    }
  }

  // 4. Recruitment on Border Provinces
  if (nation.resources.money > 55 && borderProvs.length > 0) {
    const eraCfg = ERAS[nation.era];
    const affordable = eraCfg.units.filter((u) => {
      if (u.requiresTech && !nation.unlockedTechs.includes(u.requiresTech)) return false;
      return (
        nation.resources.money >= u.costMoney &&
        nation.resources.iron >= u.costIron &&
        nation.resources.oil >= u.costOil &&
        nation.resources.food >= u.costFood
      );
    });
    if (affordable.length > 0) {
      const sorted = [...affordable].sort((a, b) => (b.power + b.defense) - (a.power + a.defense));
      const unitChoice = rng.next() < 0.65 ? sorted[0] : rng.pick(affordable);
      // Prioritize weakest border province facing strongest threat
      const recruitProv = borderProvs.sort((a, b) => a.troops - b.troops)[0];
      actions.recruitUnit(nation.id, recruitProv.id, unitChoice.id, 1);
    }
  }

  // 5. Fortify vital capital or contested borders
  if (nation.personality === 'defensive' && nation.resources.money > 150 && borderProvs.length > 0) {
    const unfortified = borderProvs.find((p) => p.fortLevel < 2);
    if (unfortified) actions.fortifyProvince(nation.id, unfortified.id);
  }

  // 6. Reinforce frontline from interior provinces
  const interior = owned.filter((p) => !borderProvs.includes(p) && p.troops >= 45);
  if (interior.length > 0 && borderProvs.length > 0) {
    const src = interior.sort((a, b) => b.troops - a.troops)[0];
    const nearestBorder = borderProvs
      .map((bp) => ({ bp, d: (bp.x - src.x) ** 2 + (bp.y - src.y) ** 2 }))
      .sort((a, b) => a.d - b.d)[0];
    if (nearestBorder && src.neighbors.includes(nearestBorder.bp.id)) {
      actions.dispatchArmy(src.id, nearestBorder.bp.id, 0.55);
    } else if (src.neighbors.length > 0) {
      const friendlyStep = src.neighbors
        .map((id) => provinces[id])
        .filter((p) => p && p.ownerId === nation.id)
        .sort(
          (a, b) =>
            (a.x - nearestBorder.bp.x) ** 2 +
            (a.y - nearestBorder.bp.y) ** 2 -
            ((b.x - nearestBorder.bp.x) ** 2 + (b.y - nearestBorder.bp.y) ** 2)
        )[0];
      if (friendlyStep) actions.dispatchArmy(src.id, friendlyStep.id, 0.5);
    }
  }

  // 7. Diplomacy & War Decisions
  const personalityAggression =
    nation.personality === 'expansionist'
      ? 1.45
      : nation.personality === 'militaristic'
      ? 1.35
      : nation.personality === 'opportunistic'
      ? 1.2
      : nation.personality === 'defensive' || nation.personality === 'isolationist'
      ? 0.48
      : nation.personality === 'diplomatic'
      ? 0.55
      : 0.9;

  const activeWars = Object.entries(nation.relations).filter(
    ([otherId, rel]) => rel.status === 'war' && allNations[otherId]?.alive
  );

  // Consider peace if badly losing a war
  for (const [enemyId, rel] of activeWars) {
    const enemy = allNations[enemyId];
    if (enemy && nation.totalTroops < enemy.totalTroops * 0.42 && elapsedSeconds - rel.sinceTime > 25) {
      if (rng.next() < 0.35) actions.proposePeace(nation.id, enemyId);
    }
  }

  // Diplomatic nations seek trade or alliances with strong neighbors
  if (
    (nation.personality === 'diplomatic' || nation.personality === 'economic') &&
    rng.next() < 0.14
  ) {
    const neighborIds = new Set<string>();
    for (const bp of borderProvs) {
      for (const adjId of bp.neighbors) {
        const oid = provinces[adjId]?.ownerId;
        if (oid && oid !== nation.id && allNations[oid]?.alive) neighborIds.add(oid);
      }
    }
    for (const nid of neighborIds) {
      const rel = nation.relations[nid];
      if (rel && rel.status === 'neutral' && rel.opinion > 10) {
        actions.formPact(nation.id, nid, rng.next() < 0.65 ? 'trade' : 'nap');
        break;
      }
    }
  }

  // Consider launching attacks on active wars OR declaring a smart war
  let bestTarget: { from: Province; to: Province; score: number; isAir: boolean } | null = null;
  for (const from of borderProvs) {
    if (from.troops < 32) continue;
    const adjIds = [...from.neighbors, ...from.seaNeighbors];
    for (const toId of adjIds) {
      const to = provinces[toId];
      if (!to || to.ownerId === nation.id) continue;
      const targetNation = to.ownerId ? allNations[to.ownerId] : null;
      const rel = to.ownerId ? nation.relations[to.ownerId] : null;

      // Skip allies, NAPs, and active truces
      if (rel && (rel.status === 'alliance' || rel.status === 'nap' || rel.truceUntil > elapsedSeconds)) {
        continue;
      }

      const defenseFactor =
        (to.biome === 'mountain' ? 1.38 : to.biome === 'forest' ? 1.15 : 1.0) *
        (1 + to.fortLevel * 0.25);
      const ratio = (from.troops * 0.72) / Math.max(8, to.troops * defenseFactor);

      // Neutral territory is always attractive
      if (!targetNation) {
        const score = ratio * 1.6;
        if (!bestTarget || score > bestTarget.score) {
          bestTarget = { from, to, score, isAir: false };
        }
        continue;
      }

      // Existing war
      if (rel?.status === 'war') {
        const threshold = profile.attackThreshold * 0.82;
        if (ratio >= threshold) {
          const score = ratio * (to.landmark === 'capital' ? 1.35 : 1.0) * (getEraIndex(nation.era) >= getEraIndex(targetNation.era) ? 1.1 : 0.9);
          if (!bestTarget || score > bestTarget.score) {
            bestTarget = { from, to, score, isAir: false };
          }
        }
      } else if (
        activeWars.length < (nation.personality === 'expansionist' ? 2 : 1) &&
        elapsedSeconds > 16 &&
        elapsedSeconds - nation.lastWarTime > 20
      ) {
        // Opportunistic war declaration check
        const powerRatio = nation.militaryPower / Math.max(30, targetNation.militaryPower);
        if (
          ratio >= profile.attackThreshold * 1.08 &&
          powerRatio >= (1.05 / (profile.aggressionMult * personalityAggression))
        ) {
          const score = ratio * powerRatio * 0.72 * personalityAggression;
          if ((!bestTarget || score > bestTarget.score) && rng.next() < 0.28 * profile.aggressionMult * personalityAggression) {
            bestTarget = { from, to, score, isAir: false };
          }
        }
      }
    }
  }

  if (bestTarget) {
    const targetOwner = bestTarget.to.ownerId;
    if (targetOwner && nation.relations[targetOwner]?.status !== 'war') {
      actions.declareWar(nation.id, targetOwner);
    }
    const sendPct =
      bestTarget.from.troops > bestTarget.to.troops * 2.2
        ? 0.58
        : rng.range(0.6, 0.78);
    actions.dispatchArmy(bestTarget.from.id, bestTarget.to.id, sendPct, bestTarget.isAir);
  }
}
