/**
 * Core types for World Conquest Blitz: A Song of Ice and Fire Fantasy Mode.
 * Kept cleanly isolated from Classic Blitz types so Classic/Advanced Blitz remain untouched.
 */

import type { BlitzConfig, DifficultyId, ExpansionControlsConfig, ExpansionDesignId, FlagSpec, GameplayMode, WorldSizeId } from './blitz';

export type UniverseMode = 'classic' | 'fantasy';
export type FantasyMapId = 'westeros' | 'known_world';
export type FantasyPlayMode = 'free_play' | 'campaign';

export type FantasyCampaignId =
  | 'seven_kingdoms'
  | 'conquest_known_world'
  | 'winter_has_arrived'
  | 'age_of_dragons';

export type FantasyScenarioId =
  | 'aegons_conquest'
  | 'dance_of_dragons'
  | 'roberts_rebellion'
  | 'war_of_five_kings'
  | 'custom_sandbox'
  | 'winter_endgame';

export type FantasyFactionTier =
  | 'great_house'
  | 'lesser_house'
  | 'free_city'
  | 'empire'
  | 'nomad'
  | 'pirate'
  | 'order'
  | 'wildling'
  | 'supernatural';

export type FantasyRegionId =
  | 'beyond_the_wall'
  | 'the_north'
  | 'iron_islands'
  | 'riverlands'
  | 'the_vale'
  | 'westerlands'
  | 'crownlands'
  | 'the_reach'
  | 'stormlands'
  | 'dorne'
  | 'narrow_sea'
  | 'free_cities'
  | 'dothraki_sea'
  | 'slavers_bay'
  | 'qarth_red_waste'
  | 'yi_ti_far_east'
  | 'jogos_nhai'
  | 'summer_isles'
  | 'sothoryos'
  | 'shadow_lands'
  | 'ibben'
  | 'stepstones';

export type FantasyMapLayerId =
  | 'political'
  | 'terrain'
  | 'houses'
  | 'military'
  | 'naval'
  | 'resources'
  | 'fortifications'
  | 'trade'
  | 'supply'
  | 'diplomacy'
  | 'dragons'
  | 'winter_threat';

export type FantasyResourceId =
  | 'gold'
  | 'food'
  | 'iron'
  | 'timber'
  | 'stone'
  | 'rare_metals'
  | 'valyrian_steel'
  | 'dragonglass';

export type FantasyUnitId =
  | 'levies'
  | 'men_at_arms'
  | 'spearmen'
  | 'swordsmen'
  | 'archers'
  | 'crossbowmen'
  | 'heavy_infantry'
  | 'household_guards'
  | 'knights'
  | 'light_cavalry'
  | 'heavy_cavalry'
  | 'dothraki_screamers'
  | 'unsullied'
  | 'ironborn_reavers'
  | 'dornish_spearmen'
  | 'northern_infantry'
  | 'mountain_clansmen'
  | 'sellswords'
  | 'dragonglass_vanguard';

export type FantasyShipId =
  | 'ironborn_longship'
  | 'war_galley'
  | 'merchant_cog'
  | 'transport_vessel'
  | 'royal_fleet'
  | 'braavosi_merchantman'
  | 'volantene_warship'
  | 'swan_ship'
  | 'pirate_vessel';

export type FantasySiegeEngineId =
  | 'battering_ram'
  | 'trebuchet'
  | 'mangonel'
  | 'catapult'
  | 'siege_tower';

export interface FantasyUnitDef {
  id: FantasyUnitId;
  name: string;
  cost: number;
  attack: number;
  defense: number;
  speed: number;
  upkeep: number;
  terrainBonus: Record<number, number>;
  counters: FantasyUnitId[];
  description: string;
}

export interface FantasyShipDef {
  id: FantasyShipId;
  name: string;
  cost: number;
  speed: number;
  capacity: number;
  combat: number;
  tradeValue: number;
  durability: number;
  upkeep: number;
  raiding: number;
  description: string;
}

export interface FantasySiegeEngineDef {
  id: FantasySiegeEngineId;
  name: string;
  cost: number;
  wallDamage: number;
  garrisonDamage: number;
  speedMult: number;
  description: string;
}

export interface FantasyDoctrineProfile {
  factionId: string;
  title: string;
  summary: string;
  aggression: number;          // 0..1
  expansionPriority: number;   // 0..1
  defensivePreference: number; // 0..1
  navalPreference: number;     // 0..1
  cavalryPreference: number;   // 0..1
  infantryPreference: number;  // 0..1
  siegePreference: number;     // 0..1
  economicPreference: number;  // 0..1
  diplomacyPreference: number; // 0..1
  allianceWillingness: number; // 0..1
  betrayalRisk: number;        // 0..1
  riskTolerance: number;       // 0..1
  fortificationPriority: number; // 0..1
  landmarkPriority: number;    // 0..1
  supplyLinePreference: number; // 0..1
  preferredUnits: FantasyUnitId[];
  preferredShip: FantasyShipId;
  weakBehavior: 'defensive_turtle' | 'seek_allies' | 'hire_mercs' | 'raid_coasts' | 'retreat_inland';
  superpowerBehavior: 'hegemonic_empire' | 'diplomatic_pax' | 'trade_monopoly' | 'crusade_expansion';
  threatReaction: 'counterattack' | 'fortify' | 'coalition' | 'guerilla' | 'bribe';
  winterResistance: number;    // 0..1
  desertResistance: number;    // 0..1
}

export interface FantasyFactionDef {
  id: string;
  code: string;
  name: string;
  shortName: string;
  color: string;
  accentColor: string;
  sigilGlyph: string; // Crisp geometric/symbolic emblem identifier rendered in UI & canvas
  words: string;
  tier: FantasyFactionTier;
  region: FantasyRegionId;
  capitalName: string;
  /** Normalized coordinates [0..1] on the Westeros reference map (if present on Westeros map) */
  westerosPos?: [number, number];
  /** Normalized coordinates [0..1] on the Entire Known World reference map */
  knownWorldPos: [number, number];
  flag: FlagSpec;
  difficultyLabel: 'Accessible' | 'Balanced' | 'Challenging' | 'Hard' | 'Mythic';
  militaryNote: string;
  economyNote: string;
  bonusAttack: number;
  bonusDefense: number;
  bonusGrowth: number;
  bonusTrade: number;
  bonusDiscount: number;
  navalSpeedMult: number;
  startingTroopsMult: number;
  startingGoldMult: number;
  startingPrestige: number;
  defaultLiegeId?: string;
  isMajor?: boolean;
  playable?: boolean;
}

export interface FantasyHoldingDef {
  id: string;
  name: string;
  kind: 'capital' | 'castle' | 'city' | 'port' | 'fortress' | 'ruin' | 'wall_gate' | 'dragonseat';
  tier: 1 | 2 | 3 | 4 | 5;
  region: FantasyRegionId;
  defaultFactionId?: string;
  westerosPos?: [number, number];
  knownWorldPos?: [number, number];
  goldYield: number;
  foodYield: number;
  defenseMult: number;
  isStrategic?: boolean;
  isPort?: boolean;
  isWallGate?: boolean;
  isDragonseat?: boolean;
  lore?: string;
}

export interface FantasyPassDef {
  id: string;
  name: string;
  alternateName?: string;
  kind: 'mountain_pass' | 'causeway' | 'river_crossing' | 'wall_gate' | 'desert_road' | 'trade_road' | 'valyrian_road';
  maps: FantasyMapId[];
  /** Normalized [0..1] coordinates per map */
  westerosPos?: [number, number];
  knownWorldPos?: [number, number];
  connectsRegions: [FantasyRegionId, FantasyRegionId];
  controllingHoldingId?: string;
  defenseBonus: number;
  widthRadiusNorm: number; // traversable corridor radius
  movementCostMult: number;
  strategicValue: number;
  description: string;
}

export interface FantasySeaChokepointDef {
  id: string;
  name: string;
  maps: FantasyMapId[];
  westerosPos?: [number, number];
  knownWorldPos?: [number, number];
  tradeBonusGold: number;
  piracyRisk: number;
  description: string;
}

export interface FantasyScenarioDef {
  id: FantasyScenarioId;
  name: string;
  eraLabel: string;
  yearLabel: string;
  description: string;
  supportedMaps: FantasyMapId[];
  recommendedFactionId: string;
  ironThroneHolderId: string | null;
  activeFactionIds?: string[]; // if omitted, uses map's eligible factions
  extinctFactionIds?: string[];
  vassalOverrides?: Record<string, string | null>; // factionId -> liegeId
  initialAlliances?: Array<[string, string]>;
  initialHostilities?: Array<[string, string]>;
  startingDragons?: Array<{
    id: string;
    name: string;
    ownerId: string;
    riderName: string;
    age: number;
    size: number;
    temperament: DragonUnit['temperament'];
    color: string;
  }>;
  dragonEggHolders?: string[];
  winterEnabledByDefault: boolean;
  winterPhaseStart?: number;
  playerDominancePreset?: boolean;
  fixedSettingsNote?: string;
}

export interface FantasyCampaignDef {
  id: FantasyCampaignId;
  name: string;
  subtitle: string;
  description: string;
  mapId: FantasyMapId;
  defaultScenarioId: FantasyScenarioId;
  recommendedFactionId: string;
  objectives: string[];
  unlockRequirement?: string;
  unlockAreaThreshold?: number; // e.g., 70%
}

export type SeasonId = 'summer' | 'autumn' | 'winter' | 'long_night';

export interface FantasyHouseState {
  factionId: string;
  nationId: number;
  prestige: number;
  prestigeTier: 'Obscure' | 'Notable' | 'Respected' | 'Illustrious' | 'Legendary' | 'Immortal';
  achievements: string[];
  majorVictories: number;
  majorDefeats: number;
  betrayalsCommitted: number;
  liegeId: number | null; // nationId
  vassalIds: number[];
  loyalty: number; // 0..100 toward liege
  autonomy: number; // 0..100
  isIronThroneHolder: boolean;
  hasIronThroneClaim: boolean;
  regionalClaims: FantasyRegionId[];
  isExtinct: boolean;
  extinctAtSec?: number;
  extinctByName?: string;
  dynastyHeirName: string;
  primaryUnit: FantasyUnitId;
  secondaryUnit: FantasyUnitId;
  unitCounts: Partial<Record<FantasyUnitId, number>>;
  siegeEngines: Partial<Record<FantasySiegeEngineId, number>>;
  shipCounts: Partial<Record<FantasyShipId, number>>;
  resources: Record<FantasyResourceId, number>;
  supplyEfficiency: number; // 0.35..1.0
  unsuppliedPenalty: number; // 0..0.45
  winterPrep: number; // 0..1
  dragonEggCount: number;
  dragonEggProgress: number; // 0..100 toward hatching
  dragonglassArmed: boolean;
  marriages: number[]; // nationIds linked by marriage
}

export interface MarriagePact {
  id: number;
  houseA: number;
  houseB: number;
  label: string;
  createdAtSec: number;
  active: boolean;
  prestigeBonus: number;
}

export interface RoyalTreasuryState {
  rulerNationId: number | null;
  treasuryGold: number;
  taxRate: number; // 0.00..0.35
  lastTributeIncome: number;
  lastUpkeepSpend: number;
  vassalDiscontent: number; // 0..100
  crownLoans: number;
  wallFundedLevel: number;
  royalFleetLevel: number;
  royalRoadsLevel: number;
}

export interface DragonUnit {
  id: string;
  name: string;
  ownerId: number;
  isIceWyrm?: boolean;
  riderName: string;
  age: number;        // years
  size: number;       // 0.25 (hatchling) .. 3.0 (Balerion-scale)
  strength: number;   // combat power
  health: number;     // 0..100
  maxHealth: number;
  xp: number;
  temperament: 'fierce' | 'proud' | 'cunning' | 'wild' | 'spectral';
  loyalty: number;    // 0..100
  fatigue: number;    // 0..100
  alive: boolean;
  color: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  targetX: number;
  targetY: number;
  mission: 'idle' | 'strike_army' | 'burn_castle' | 'raid_fleet' | 'patrol' | 'returning';
  targetNationId?: number;
  cooldownSec: number;
  battlesWon: number;
  kills: number;
}

export interface FantasyHoldingState {
  defId: string;
  name: string;
  kind: FantasyHoldingDef['kind'];
  tier: 1 | 2 | 3 | 4 | 5;
  region: FantasyRegionId;
  x: number;
  y: number;
  ownerId: number;
  garrison: number;
  maxGarrison: number;
  wallIntegrity: number; // 0..100
  foodReserves: number;  // 0..100
  defenseMult: number;
  isPort: boolean;
  isWallGate: boolean;
  isDragonseat: boolean;
  goldYield: number;
  foodYield: number;
  underSiege: boolean;
}

export interface FantasySiegeState {
  holdingDefId: string;
  holdingName: string;
  tier: number;
  defenderId: number;
  attackerId: number;
  x: number;
  y: number;
  wallIntegrity: number;
  garrison: number;
  foodReserves: number;
  breachProgress: number; // 0..100
  attackerTroops: number;
  siegeEngineBonus: number;
  durationSec: number;
  relievedByArmy: boolean;
}

export interface TradeRouteState {
  id: string;
  fromHoldingId: string;
  toHoldingId: string;
  fromOwnerId: number;
  toOwnerId: number;
  goldPerSec: number;
  blockaded: boolean;
  blockadedByNationId: number | null;
  safety: number; // 0..1
}

export interface SmugglingRouteState {
  id: string;
  originHoldingId: string;
  targetHoldingId: string;
  ownerId: number;
  estimatedGoldPerSec: number;
  interceptionRisk: number; // 0..1
  active: boolean;
  timesIntercepted: number;
  enemyControllerName: string;
  label: string;
}

export interface WinterThreatState {
  enabled: boolean;
  triggered: boolean;
  phase: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  phaseLabel: string;
  phaseElapsedSec: number;
  wallIntegrity: {
    castle_black: number;
    eastwatch: number;
    shadow_tower: number;
    nightfort: number;
  };
  whiteWalkerNationId: number | null;
  nightKingHp: number;
  nightKingAlive: boolean;
  winterFrontYNorm: number; // creeps southward 0.25 -> 0.90
  deadArmyStrength: number;
  wildlingsJoined: boolean;
  housesUnited: number[];
  commandersRemaining: number;
  aftermathWon: boolean;
  aftermathLost: boolean;
  warningsSent: number;
}

export interface FantasyChronicleEntry {
  id: number;
  yearLabel: string;
  elapsedSec: number;
  category: 'war' | 'politics' | 'dragon' | 'siege' | 'trade' | 'winter' | 'dynasty' | 'extinction';
  tone: 'gold' | 'info' | 'danger' | 'success' | 'purple' | 'ice';
  title: string;
  body: string;
  x?: number;
  y?: number;
}

export interface FantasyConfig {
  universeMode: 'fantasy';
  playMode: FantasyPlayMode;
  campaignId: FantasyCampaignId | null;
  mapId: FantasyMapId;
  scenarioId: FantasyScenarioId;
  worldSize: WorldSizeId;
  gameplayMode: GameplayMode;
  difficulty: DifficultyId;
  matchDurationMinutes: number | null;
  goalAreaPercent: number;
  playerFactionId: string;
  seed: number;
  diplomacyRandomnessEnabled: boolean;
  diplomacyRandomnessScale: number;
  negotiatedAllianceExits: boolean;
  expansionDesign: ExpansionDesignId;
  expansionControls: ExpansionControlsConfig;
  autoExpand: boolean;
  sendPercent: number;
  // Fantasy-specific controls
  reputationEffectsEnabled: boolean;
  royalTaxDifficulty: 'lenient' | 'standard' | 'harsh';
  supplyDifficulty: 'forgiving' | 'standard' | 'brutal';
  winterSeverity: 'mild' | 'harsh' | 'long_night';
  siegeRealism: 'blitz' | 'balanced' | 'realistic';
  supernaturalEnabled: boolean;
  dragonAvailability: 'none' | 'supreme_power' | 'scenario_default' | 'abundant';
  startingPrestigeMode: 'historical' | 'equal';
  historicalAccuracy: 'historical' | 'sandbox';
  startingDiplomacy: 'scenario' | 'peaceful' | 'total_war';
  activeFactionLimit: number; // 12..65
  fantasyExpansionPace: number; // 0.15..2.0 (default 0.45 grand-strategy epic pace)
  economyTuning: import('./blitz').EconomyTuningConfig;
}

export interface FantasyUnlockState {
  winterUnlocked: boolean;
  bestWesterosPct: number;
  bestKnownWorldPct: number;
  completedCampaigns: FantasyCampaignId[];
}

export interface FantasySavedSettings {
  config: FantasyConfig;
  soundMuted: boolean;
  gameSpeed: number;
  activeLayers: Record<FantasyMapLayerId, boolean>;
  unlocks: FantasyUnlockState;
}

export interface FantasySaveSnapshot {
  version: number;
  savedAt: string;
  label: string;
  config: FantasyConfig;
  blitzConfig: BlitzConfig;
  elapsedSeconds: number;
  protectionRemaining: number;
  stage: string;
  playerId: number;
  winnerId: number | null;
  winReason: string | null;
  ownerGridRle: string; // compact RLE-encoded Int16 owner grid
  gridWidth: number;
  gridHeight: number;
  nations: unknown[];
  buildings: unknown[];
  landmarks: unknown[];
  houses: Array<[number, FantasyHouseState]>;
  holdings: FantasyHoldingState[];
  sieges: FantasySiegeState[];
  dragons: DragonUnit[];
  treasury: RoyalTreasuryState;
  marriages: MarriagePact[];
  smugglingRoutes: SmugglingRouteState[];
  season: SeasonId;
  seasonProgress: number;
  winterThreat: WinterThreatState;
  chronicle: FantasyChronicleEntry[];
  campaignObjectivesDone: string[];
}
