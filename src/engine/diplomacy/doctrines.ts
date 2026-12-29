import type { SeededRNG } from '../rng';
import type {
  DoctrineDecisionWeights,
  DoctrineDefinition,
  DoctrineId,
  NationDoctrineProfile,
  PersonalityTraits,
  StrategicAmbition,
} from '../../types/diplomacy';

/**
 * Full 14-doctrine strategic personality system.
 * Weights reflect a realistic geopolitical distribution:
 * Peacekeepers, Opportunistic Manipulators, Intelligent Aggressors, Sun Tzu,
 * Defensive Fortress, Machiavellian, and Expansionists form the core cast,
 * with rarer Isolationists, Naive Peacekeepers, Honour-Bound, Clausewitz,
 * Hegemonic, and Revolutionary personalities creating vivid variety.
 */
export const DOCTRINES: Record<DoctrineId, DoctrineDefinition> = {
  opportunistic_manipulator: {
    id: 'opportunistic_manipulator',
    name: 'Opportunistic Manipulator',
    shortName: 'Manipulator',
    philosophy: 'Let rivals exhaust each other, then strike the weakened survivor.',
    color: '#A855F7',
    warfareStyle: 'Patient vulture strikes on exhausted neighbors',
    diplomacyStyle: 'Dual alliances, delayed aid, balance-of-power maneuvering',
    weight: 12,
    baseTraits: {
      aggression: 52,
      ambition: 78,
      loyalty: 24,
      opportunism: 94,
      fearSensitivity: 55,
      militaryConfidence: 62,
      riskTolerance: 48,
      independencePreference: 66,
      peacePreference: 42,
    },
    weights: {
      allianceSeek: 0.72,
      allianceAccept: 0.62,
      defensiveBias: 0.55,
      offensiveBias: 0.58,
      betrayalThreshold: 0.32,
      manipulationDrive: 0.96,
      indirectPref: 0.88,
      peaceDrive: 0.45,
      trustBaseline: 36,
      naiveTrustBias: 0.0,
      reputationValue: 0.38,
      demandDrive: 0.55,
      troopAidDrive: 0.32,
      coalitionDrive: 0.65,
      neutralityDrive: 0.38,
      shortTermFocus: 0.35,
    },
    compatibleSecondaries: ['machiavellian', 'sun_tzu', 'opportunistic_survivor', 'intelligent_aggressor'],
  },

  intelligent_peacekeeper: {
    id: 'intelligent_peacekeeper',
    name: 'Intelligent Peacekeeper',
    shortName: 'Peacekeeper',
    philosophy: 'Preserve stability through deterrence, mediation, and reliable pacts.',
    color: '#34D399',
    warfareStyle: 'Strong deterrence & resolute defensive retaliation',
    diplomacyStyle: 'Non-aggression pacts, defensive alliances, conflict mediation',
    weight: 13,
    baseTraits: {
      aggression: 22,
      ambition: 36,
      loyalty: 82,
      opportunism: 24,
      fearSensitivity: 62,
      militaryConfidence: 58,
      riskTolerance: 30,
      independencePreference: 50,
      peacePreference: 88,
    },
    weights: {
      allianceSeek: 0.76,
      allianceAccept: 0.74,
      defensiveBias: 0.92,
      offensiveBias: 0.16,
      betrayalThreshold: 0.84,
      manipulationDrive: 0.12,
      indirectPref: 0.45,
      peaceDrive: 0.9,
      trustBaseline: 62,
      naiveTrustBias: 0.08,
      reputationValue: 0.86,
      demandDrive: 0.14,
      troopAidDrive: 0.74,
      coalitionDrive: 0.78,
      neutralityDrive: 0.34,
      shortTermFocus: 0.28,
    },
    compatibleSecondaries: ['defensive_fortress', 'honour_bound', 'sun_tzu', 'clausewitz'],
  },

  naive_peacekeeper: {
    id: 'naive_peacekeeper',
    name: 'Naive Peacekeeper',
    shortName: 'Naive Pacifist',
    philosophy: 'Trusts goodwill blindly and seeks peace even in grave danger.',
    color: '#86EFAC',
    warfareStyle: 'Reluctant mobilization, slow to react to threats',
    diplomacyStyle: 'Excessive trust, rapid concessions, quick reconciliation',
    weight: 5,
    baseTraits: {
      aggression: 10,
      ambition: 18,
      loyalty: 88,
      opportunism: 12,
      fearSensitivity: 26,
      militaryConfidence: 32,
      riskTolerance: 22,
      independencePreference: 32,
      peacePreference: 97,
    },
    weights: {
      allianceSeek: 0.65,
      allianceAccept: 0.9,
      defensiveBias: 0.72,
      offensiveBias: 0.05,
      betrayalThreshold: 0.94,
      manipulationDrive: 0.0,
      indirectPref: 0.1,
      peaceDrive: 0.98,
      trustBaseline: 84,
      naiveTrustBias: 0.82,
      reputationValue: 0.78,
      demandDrive: 0.04,
      troopAidDrive: 0.86,
      coalitionDrive: 0.25,
      neutralityDrive: 0.52,
      shortTermFocus: 0.75,
    },
    compatibleSecondaries: ['honour_bound', 'isolationist', 'opportunistic_survivor'],
  },

  intelligent_aggressor: {
    id: 'intelligent_aggressor',
    name: 'Intelligent Aggressor',
    shortName: 'Calc. Aggressor',
    philosophy: 'Expand ruthlessly, but only when odds, flanks, and allies align.',
    color: '#F87171',
    warfareStyle: 'Calculated campaigns against isolated, distracted rivals',
    diplomacyStyle: 'Secure borders via temporary pacts before striking',
    weight: 12,
    baseTraits: {
      aggression: 82,
      ambition: 86,
      loyalty: 42,
      opportunism: 72,
      fearSensitivity: 48,
      militaryConfidence: 76,
      riskTolerance: 56,
      independencePreference: 64,
      peacePreference: 24,
    },
    weights: {
      allianceSeek: 0.58,
      allianceAccept: 0.52,
      defensiveBias: 0.36,
      offensiveBias: 0.88,
      betrayalThreshold: 0.44,
      manipulationDrive: 0.56,
      indirectPref: 0.72,
      peaceDrive: 0.34,
      trustBaseline: 42,
      naiveTrustBias: 0.0,
      reputationValue: 0.48,
      demandDrive: 0.7,
      troopAidDrive: 0.46,
      coalitionDrive: 0.45,
      neutralityDrive: 0.2,
      shortTermFocus: 0.42,
    },
    compatibleSecondaries: ['sun_tzu', 'clausewitz', 'napoleon', 'machiavellian'],
  },

  sun_tzu: {
    id: 'sun_tzu',
    name: 'Sun Tzu Strategist',
    shortName: 'Sun Tzu',
    philosophy: 'Shape circumstances, isolate foes, and win without costly battles.',
    color: '#38BDF8',
    warfareStyle: 'Indirect strikes, flank exploitation, strategic withdrawal',
    diplomacyStyle: 'Isolate hostile rivals, divide coalitions, feign restraint',
    weight: 10,
    baseTraits: {
      aggression: 46,
      ambition: 68,
      loyalty: 56,
      opportunism: 78,
      fearSensitivity: 64,
      militaryConfidence: 68,
      riskTolerance: 38,
      independencePreference: 62,
      peacePreference: 58,
    },
    weights: {
      allianceSeek: 0.7,
      allianceAccept: 0.62,
      defensiveBias: 0.74,
      offensiveBias: 0.56,
      betrayalThreshold: 0.54,
      manipulationDrive: 0.82,
      indirectPref: 0.96,
      peaceDrive: 0.62,
      trustBaseline: 44,
      naiveTrustBias: 0.0,
      reputationValue: 0.64,
      demandDrive: 0.36,
      troopAidDrive: 0.52,
      coalitionDrive: 0.76,
      neutralityDrive: 0.36,
      shortTermFocus: 0.2,
    },
    compatibleSecondaries: ['intelligent_aggressor', 'defensive_fortress', 'machiavellian', 'intelligent_peacekeeper'],
  },

  clausewitz: {
    id: 'clausewitz',
    name: 'Clausewitz-Inspired Strategist',
    shortName: 'Clausewitz',
    philosophy: 'War serves clear political aims; concentrate power, then settle.',
    color: '#60A5FA',
    warfareStyle: 'Focused decisive force around clear strategic objectives',
    diplomacyStyle: 'Objective-driven alliances and timely peace consolidation',
    weight: 5,
    baseTraits: {
      aggression: 58,
      ambition: 64,
      loyalty: 62,
      opportunism: 46,
      fearSensitivity: 58,
      militaryConfidence: 70,
      riskTolerance: 48,
      independencePreference: 58,
      peacePreference: 50,
    },
    weights: {
      allianceSeek: 0.66,
      allianceAccept: 0.6,
      defensiveBias: 0.64,
      offensiveBias: 0.68,
      betrayalThreshold: 0.62,
      manipulationDrive: 0.34,
      indirectPref: 0.6,
      peaceDrive: 0.68,
      trustBaseline: 50,
      naiveTrustBias: 0.0,
      reputationValue: 0.68,
      demandDrive: 0.5,
      troopAidDrive: 0.58,
      coalitionDrive: 0.64,
      neutralityDrive: 0.28,
      shortTermFocus: 0.32,
    },
    compatibleSecondaries: ['hegemonic_superpower', 'intelligent_aggressor', 'defensive_fortress'],
  },

  machiavellian: {
    id: 'machiavellian',
    name: 'Machiavellian Strategist',
    shortName: 'Machiavellian',
    philosophy: 'Treat pacts as instruments of power while guarding credibility.',
    color: '#C084FC',
    warfareStyle: 'Political leverage first, opportunistic strikes second',
    diplomacyStyle: 'Realpolitik alliances, rival-splitting, calculated loyalty',
    weight: 8,
    baseTraits: {
      aggression: 56,
      ambition: 84,
      loyalty: 34,
      opportunism: 88,
      fearSensitivity: 58,
      militaryConfidence: 68,
      riskTolerance: 50,
      independencePreference: 68,
      peacePreference: 40,
    },
    weights: {
      allianceSeek: 0.78,
      allianceAccept: 0.66,
      defensiveBias: 0.52,
      offensiveBias: 0.64,
      betrayalThreshold: 0.42,
      manipulationDrive: 0.9,
      indirectPref: 0.8,
      peaceDrive: 0.44,
      trustBaseline: 38,
      naiveTrustBias: 0.0,
      reputationValue: 0.56,
      demandDrive: 0.68,
      troopAidDrive: 0.4,
      coalitionDrive: 0.72,
      neutralityDrive: 0.22,
      shortTermFocus: 0.28,
    },
    compatibleSecondaries: ['opportunistic_manipulator', 'hegemonic_superpower', 'sun_tzu', 'intelligent_aggressor'],
  },

  napoleon: {
    id: 'napoleon',
    name: 'Napoleon-Inspired Expansionist',
    shortName: 'Expansionist',
    philosophy: 'Rapid initiative, concentrated blows, and fearless momentum.',
    color: '#FB7185',
    warfareStyle: 'Swift offensive blitz campaigns defeating foes one by one',
    diplomacyStyle: 'Secure side fronts, pressure weaker states, exploit momentum',
    weight: 8,
    baseTraits: {
      aggression: 90,
      ambition: 94,
      loyalty: 48,
      opportunism: 68,
      fearSensitivity: 32,
      militaryConfidence: 88,
      riskTolerance: 78,
      independencePreference: 72,
      peacePreference: 18,
    },
    weights: {
      allianceSeek: 0.52,
      allianceAccept: 0.48,
      defensiveBias: 0.26,
      offensiveBias: 0.96,
      betrayalThreshold: 0.46,
      manipulationDrive: 0.44,
      indirectPref: 0.58,
      peaceDrive: 0.22,
      trustBaseline: 46,
      naiveTrustBias: 0.0,
      reputationValue: 0.44,
      demandDrive: 0.8,
      troopAidDrive: 0.44,
      coalitionDrive: 0.36,
      neutralityDrive: 0.14,
      shortTermFocus: 0.58,
    },
    compatibleSecondaries: ['opportunistic_survivor', 'clausewitz', 'intelligent_aggressor', 'hegemonic_superpower'],
  },

  defensive_fortress: {
    id: 'defensive_fortress',
    name: 'Defensive Fortress Strategist',
    shortName: 'Fortress',
    philosophy: 'Outlast invaders through reserves, borders, and stalwart allies.',
    color: '#94A3B8',
    warfareStyle: 'Heavy reserves, defensive depth, punishing counterattacks',
    diplomacyStyle: 'Defensive alliances, border guarantees, troop recalls if threatened',
    weight: 9,
    baseTraits: {
      aggression: 24,
      ambition: 32,
      loyalty: 72,
      opportunism: 28,
      fearSensitivity: 76,
      militaryConfidence: 54,
      riskTolerance: 24,
      independencePreference: 56,
      peacePreference: 74,
    },
    weights: {
      allianceSeek: 0.68,
      allianceAccept: 0.72,
      defensiveBias: 0.96,
      offensiveBias: 0.2,
      betrayalThreshold: 0.76,
      manipulationDrive: 0.16,
      indirectPref: 0.54,
      peaceDrive: 0.76,
      trustBaseline: 52,
      naiveTrustBias: 0.05,
      reputationValue: 0.72,
      demandDrive: 0.22,
      troopAidDrive: 0.58,
      coalitionDrive: 0.72,
      neutralityDrive: 0.44,
      shortTermFocus: 0.38,
    },
    compatibleSecondaries: ['intelligent_peacekeeper', 'isolationist', 'honour_bound', 'sun_tzu'],
  },

  hegemonic_superpower: {
    id: 'hegemonic_superpower',
    name: 'Hegemonic Superpower',
    shortName: 'Hegemon',
    philosophy: 'Dominate the region, bind vassals, and check rising rivals early.',
    color: '#FBBF24',
    warfareStyle: 'Preemptive containment of rising competitors',
    diplomacyStyle: 'Protectorates, alliance leadership, troop demands on dependents',
    weight: 4,
    baseTraits: {
      aggression: 68,
      ambition: 95,
      loyalty: 52,
      opportunism: 64,
      fearSensitivity: 42,
      militaryConfidence: 86,
      riskTolerance: 58,
      independencePreference: 76,
      peacePreference: 34,
    },
    weights: {
      allianceSeek: 0.74,
      allianceAccept: 0.46,
      defensiveBias: 0.44,
      offensiveBias: 0.78,
      betrayalThreshold: 0.5,
      manipulationDrive: 0.68,
      indirectPref: 0.58,
      peaceDrive: 0.32,
      trustBaseline: 46,
      naiveTrustBias: 0.0,
      reputationValue: 0.6,
      demandDrive: 0.92,
      troopAidDrive: 0.62,
      coalitionDrive: 0.84,
      neutralityDrive: 0.14,
      shortTermFocus: 0.3,
    },
    compatibleSecondaries: ['clausewitz', 'machiavellian', 'intelligent_aggressor'],
  },

  isolationist: {
    id: 'isolationist',
    name: 'Isolationist',
    shortName: 'Isolationist',
    philosophy: 'Guard independence and avoid foreign wars and entanglements.',
    color: '#64748B',
    warfareStyle: 'Self-defense only; avoids distant expeditions',
    diplomacyStyle: 'Neutrality, minimal alliances, refuses foreign troop requests',
    weight: 5,
    baseTraits: {
      aggression: 16,
      ambition: 22,
      loyalty: 58,
      opportunism: 18,
      fearSensitivity: 60,
      militaryConfidence: 50,
      riskTolerance: 18,
      independencePreference: 94,
      peacePreference: 82,
    },
    weights: {
      allianceSeek: 0.16,
      allianceAccept: 0.22,
      defensiveBias: 0.88,
      offensiveBias: 0.12,
      betrayalThreshold: 0.72,
      manipulationDrive: 0.08,
      indirectPref: 0.42,
      peaceDrive: 0.82,
      trustBaseline: 44,
      naiveTrustBias: 0.0,
      reputationValue: 0.62,
      demandDrive: 0.06,
      troopAidDrive: 0.14,
      coalitionDrive: 0.18,
      neutralityDrive: 0.95,
      shortTermFocus: 0.46,
    },
    compatibleSecondaries: ['defensive_fortress', 'opportunistic_survivor'],
  },

  opportunistic_survivor: {
    id: 'opportunistic_survivor',
    name: 'Opportunistic Survivor',
    shortName: 'Survivor',
    philosophy: 'Survival overrides pride; bend with the strongest wind.',
    color: '#2DD4BF',
    warfareStyle: 'Avoids overwhelming fights, preserves core territory',
    diplomacyStyle: 'Leaves losing coalitions, seeks stronger protectors',
    weight: 7,
    baseTraits: {
      aggression: 26,
      ambition: 42,
      loyalty: 26,
      opportunism: 90,
      fearSensitivity: 88,
      militaryConfidence: 36,
      riskTolerance: 28,
      independencePreference: 38,
      peacePreference: 72,
    },
    weights: {
      allianceSeek: 0.86,
      allianceAccept: 0.82,
      defensiveBias: 0.84,
      offensiveBias: 0.24,
      betrayalThreshold: 0.26,
      manipulationDrive: 0.52,
      indirectPref: 0.66,
      peaceDrive: 0.84,
      trustBaseline: 46,
      naiveTrustBias: 0.08,
      reputationValue: 0.28,
      demandDrive: 0.14,
      troopAidDrive: 0.34,
      coalitionDrive: 0.62,
      neutralityDrive: 0.5,
      shortTermFocus: 0.72,
    },
    compatibleSecondaries: ['defensive_fortress', 'opportunistic_manipulator', 'isolationist'],
  },

  honour_bound: {
    id: 'honour_bound',
    name: 'Honour-Bound Traditionalist',
    shortName: 'Traditionalist',
    philosophy: 'Keep every oath, stand by allies, and despise treachery.',
    color: '#EAB308',
    warfareStyle: 'Stalwart allied defense and principled campaigns',
    diplomacyStyle: 'Unwavering loyalty, high reputation, fierce reaction to betrayal',
    weight: 4,
    baseTraits: {
      aggression: 38,
      ambition: 44,
      loyalty: 96,
      opportunism: 14,
      fearSensitivity: 44,
      militaryConfidence: 62,
      riskTolerance: 46,
      independencePreference: 56,
      peacePreference: 60,
    },
    weights: {
      allianceSeek: 0.62,
      allianceAccept: 0.64,
      defensiveBias: 0.78,
      offensiveBias: 0.36,
      betrayalThreshold: 0.96,
      manipulationDrive: 0.05,
      indirectPref: 0.28,
      peaceDrive: 0.58,
      trustBaseline: 56,
      naiveTrustBias: 0.16,
      reputationValue: 0.98,
      demandDrive: 0.28,
      troopAidDrive: 0.92,
      coalitionDrive: 0.62,
      neutralityDrive: 0.32,
      shortTermFocus: 0.22,
    },
    compatibleSecondaries: ['intelligent_peacekeeper', 'defensive_fortress', 'clausewitz'],
  },

  revolutionary_expansionist: {
    id: 'revolutionary_expansionist',
    name: 'Revolutionary Expansionist',
    shortName: 'Revolutionary',
    philosophy: 'Rally aligned partners and overturn established regional powers.',
    color: '#F97316',
    warfareStyle: 'Bold interventions defending aligned partners & toppling hegemons',
    diplomacyStyle: 'Fierce bloc loyalty, rejects opposing powers, spreads alignment',
    weight: 3,
    baseTraits: {
      aggression: 76,
      ambition: 84,
      loyalty: 68,
      opportunism: 54,
      fearSensitivity: 38,
      militaryConfidence: 76,
      riskTolerance: 72,
      independencePreference: 62,
      peacePreference: 26,
    },
    weights: {
      allianceSeek: 0.74,
      allianceAccept: 0.56,
      defensiveBias: 0.44,
      offensiveBias: 0.82,
      betrayalThreshold: 0.66,
      manipulationDrive: 0.48,
      indirectPref: 0.46,
      peaceDrive: 0.28,
      trustBaseline: 42,
      naiveTrustBias: 0.06,
      reputationValue: 0.58,
      demandDrive: 0.64,
      troopAidDrive: 0.72,
      coalitionDrive: 0.82,
      neutralityDrive: 0.12,
      shortTermFocus: 0.5,
    },
    compatibleSecondaries: ['napoleon', 'hegemonic_superpower', 'intelligent_aggressor'],
  },
};

export const ALL_DOCTRINE_IDS = Object.keys(DOCTRINES) as DoctrineId[];

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

function pickWeightedDoctrine(rng: SeededRNG): DoctrineId {
  const total = ALL_DOCTRINE_IDS.reduce((s, id) => s + DOCTRINES[id].weight, 0);
  let r = rng.next() * total;
  for (const id of ALL_DOCTRINE_IDS) {
    r -= DOCTRINES[id].weight;
    if (r <= 0) return id;
  }
  return 'intelligent_peacekeeper';
}

function ambitionForDoctrine(id: DoctrineId, rng: SeededRNG): StrategicAmbition {
  switch (id) {
    case 'hegemonic_superpower':
      return 'regional_hegemony';
    case 'napoleon':
    case 'intelligent_aggressor':
    case 'revolutionary_expansionist':
      return rng.next() < 0.75 ? 'territorial_expansion' : 'regional_hegemony';
    case 'defensive_fortress':
    case 'isolationist':
      return 'border_security';
    case 'opportunistic_survivor':
      return 'survival';
    case 'intelligent_peacekeeper':
    case 'naive_peacekeeper':
      return 'regional_stability';
    case 'opportunistic_manipulator':
    case 'machiavellian':
      return rng.next() < 0.55 ? 'balance_of_power' : 'diplomatic_influence';
    case 'sun_tzu':
      return rng.next() < 0.5 ? 'balance_of_power' : 'territorial_expansion';
    case 'clausewitz':
      return 'border_security';
    case 'honour_bound':
      return 'diplomatic_influence';
  }
}

export function createDoctrineProfile(
  rng: SeededRNG,
  forcedPrimary?: DoctrineId,
  forcedSecondary?: DoctrineId | null
): NationDoctrineProfile {
  const primary = forcedPrimary ?? pickWeightedDoctrine(rng);
  const def = DOCTRINES[primary];

  // ~45% of nations receive a coherent secondary doctrine that enriches behavior
  let secondary: DoctrineId | null = null;
  if (forcedSecondary !== undefined) {
    secondary = forcedSecondary;
  } else if (rng.next() < 0.45 && def.compatibleSecondaries.length > 0) {
    secondary = rng.pick(def.compatibleSecondaries);
  }

  const secBase = secondary ? DOCTRINES[secondary].baseTraits : null;
  const jitter = () => rng.range(-9, 9);
  const blend = (a: number, b: number | undefined) => (b !== undefined ? a * 0.72 + b * 0.28 : a);

  const traits: PersonalityTraits = {
    aggression: clamp(blend(def.baseTraits.aggression, secBase?.aggression) + jitter()),
    ambition: clamp(blend(def.baseTraits.ambition, secBase?.ambition) + jitter()),
    loyalty: clamp(blend(def.baseTraits.loyalty, secBase?.loyalty) + jitter()),
    opportunism: clamp(blend(def.baseTraits.opportunism, secBase?.opportunism) + jitter()),
    fearSensitivity: clamp(blend(def.baseTraits.fearSensitivity, secBase?.fearSensitivity) + jitter()),
    militaryConfidence: clamp(blend(def.baseTraits.militaryConfidence, secBase?.militaryConfidence) + jitter()),
    riskTolerance: clamp(blend(def.baseTraits.riskTolerance, secBase?.riskTolerance) + jitter()),
    warFatigue: rng.range(0, 8),
    diplomaticInfluence: clamp(def.baseTraits.ambition * 0.4 + 28 + jitter()),
    independencePreference: clamp(blend(def.baseTraits.independencePreference, secBase?.independencePreference) + jitter()),
    peacePreference: clamp(blend(def.baseTraits.peacePreference, secBase?.peacePreference) + jitter()),
  };

  return {
    primary,
    secondary,
    ambition: ambitionForDoctrine(primary, rng),
    traits,
    reputation: clamp(def.weights.reputationValue * 60 + 25 + rng.range(-6, 6), 25, 92),
    warDurationSec: 0,
    totalLosses: 0,
    betrayalsCommitted: 0,
    betrayalsSuffered: 0,
    treatiesHonoured: 0,
    treatiesBroken: 0,
    assistanceSentCount: 0,
    assistanceRefusedCount: 0,
    lastReassessmentTime: -10,
    lastAllegianceSwitchTime: -120,
    lastRandomEventTime: -60,
    evolutionNotes: [],
    strategicPriorities: {
      targetRivalId: null,
      protectTargetId: null,
      avoidWarUntil: 0,
      focusDefense: def.weights.defensiveBias > 0.72,
    },
  };
}

/**
 * Blend primary (72%) and secondary (28%) decision weight matrices
 * so hybrid personalities act coherently without contradicting themselves.
 */
export function getEffectiveWeights(profile: NationDoctrineProfile): DoctrineDecisionWeights {
  const p = DOCTRINES[profile.primary].weights;
  if (!profile.secondary) return { ...p };
  const s = DOCTRINES[profile.secondary].weights;
  const b = (k: keyof DoctrineDecisionWeights) => p[k] * 0.72 + s[k] * 0.28;
  return {
    allianceSeek: b('allianceSeek'),
    allianceAccept: b('allianceAccept'),
    defensiveBias: b('defensiveBias'),
    offensiveBias: b('offensiveBias'),
    betrayalThreshold: b('betrayalThreshold'),
    manipulationDrive: b('manipulationDrive'),
    indirectPref: b('indirectPref'),
    peaceDrive: b('peaceDrive'),
    trustBaseline: b('trustBaseline'),
    naiveTrustBias: b('naiveTrustBias'),
    reputationValue: b('reputationValue'),
    demandDrive: b('demandDrive'),
    troopAidDrive: b('troopAidDrive'),
    coalitionDrive: b('coalitionDrive'),
    neutralityDrive: b('neutralityDrive'),
    shortTermFocus: b('shortTermFocus'),
  };
}

/**
 * Gradual doctrine & personality adaptation after major geopolitical shocks.
 * Never regenerates a nation's identity — only shifts traits and secondary focus.
 */
export function evolveProfileOnEvent(
  profile: NationDoctrineProfile,
  event:
    | 'repeated_invasion'
    | 'catastrophic_defeat'
    | 'successful_opportunism'
    | 'betrayed_by_ally'
    | 'won_via_alliance'
    | 'became_hegemon'
    | 'severe_war_fatigue'
): string | null {
  const t = profile.traits;
  switch (event) {
    case 'repeated_invasion':
      t.fearSensitivity = clamp(t.fearSensitivity + 8);
      t.aggression = clamp(t.aggression + 4);
      profile.strategicPriorities.focusDefense = true;
      if (profile.primary === 'naive_peacekeeper' && profile.secondary !== 'defensive_fortress') {
        profile.secondary = 'defensive_fortress';
        const note = 'Hardened by invasions: adopted Defensive Fortress outlook.';
        profile.evolutionNotes.push(note);
        return note;
      }
      return null;
    case 'catastrophic_defeat':
      t.militaryConfidence = clamp(t.militaryConfidence - 14);
      t.riskTolerance = clamp(t.riskTolerance - 10);
      t.peacePreference = clamp(t.peacePreference + 10);
      t.warFatigue = clamp(t.warFatigue + 18);
      if (profile.primary === 'napoleon' && profile.secondary === null) {
        profile.secondary = 'defensive_fortress';
        const note = 'Sobered by defeat: growing more cautious.';
        profile.evolutionNotes.push(note);
        return note;
      }
      return null;
    case 'successful_opportunism':
      t.ambition = clamp(t.ambition + 6);
      t.opportunism = clamp(t.opportunism + 5);
      t.militaryConfidence = clamp(t.militaryConfidence + 6);
      return null;
    case 'betrayed_by_ally':
      profile.betrayalsSuffered++;
      t.loyalty = clamp(t.loyalty - (profile.primary === 'honour_bound' ? 2 : 7));
      t.fearSensitivity = clamp(t.fearSensitivity + 7);
      t.independencePreference = clamp(t.independencePreference + 6);
      if (profile.betrayalsSuffered >= 2 && profile.evolutionNotes.length < 4) {
        const note = 'Scarred by betrayals: deeply distrustful of foreign pacts.';
        profile.evolutionNotes.push(note);
        return note;
      }
      return null;
    case 'won_via_alliance':
      t.loyalty = clamp(t.loyalty + 6);
      t.peacePreference = clamp(t.peacePreference + 4);
      return null;
    case 'became_hegemon':
      t.ambition = clamp(t.ambition + 8);
      t.militaryConfidence = clamp(t.militaryConfidence + 10);
      t.diplomaticInfluence = clamp(t.diplomaticInfluence + 14);
      if (profile.ambition !== 'regional_hegemony') {
        profile.ambition = 'regional_hegemony';
        const note = 'Ascended to regional dominance: pursuing Hegemonic policy.';
        profile.evolutionNotes.push(note);
        return note;
      }
      return null;
    case 'severe_war_fatigue':
      t.peacePreference = clamp(t.peacePreference + 9);
      t.aggression = clamp(t.aggression - 6);
      return null;
  }
}

export function getDoctrineSummary(profile: NationDoctrineProfile): string {
  const p = DOCTRINES[profile.primary].shortName;
  if (!profile.secondary) return p;
  return `${p} · ${DOCTRINES[profile.secondary].shortName}`;
}
