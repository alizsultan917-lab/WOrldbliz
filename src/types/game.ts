/**
 * Core types, enums, and configuration interfaces for World Conquest Blitz.
 */

export type GamePhase = 'SETUP' | 'PLAYING' | 'GAME_OVER';

export type MapRegionId = 'world' | 'asia' | 'europe' | 'procedural';

export type ProceduralMapStyle = 'continents' | 'pangaea' | 'archipelago';

export type WorldSizeId = 'compact' | 'standard' | 'large' | 'huge';

export type EraId = 'ancient' | 'industrial' | 'modern';

export type DifficultyId = 'easy' | 'normal' | 'hard' | 'expert' | 'adaptive';

export type VictoryConditionId = 'territorial' | 'conquest' | 'economic' | 'military';

export type AIPersonality =
  | 'expansionist'
  | 'defensive'
  | 'diplomatic'
  | 'economic'
  | 'militaristic'
  | 'opportunistic'
  | 'isolationist'
  | 'balanced';

export type BiomeType =
  | 'plains'
  | 'forest'
  | 'desert'
  | 'mountain'
  | 'tundra'
  | 'fertile'
  | 'coast';

export type LandmarkType =
  | 'none'
  | 'capital'
  | 'port'
  | 'canal'
  | 'mountain_pass'
  | 'oil_field'
  | 'gold_deposit'
  | 'industrial_hub'
  | 'historic_site';

export type MapModeId =
  | 'political'
  | 'terrain'
  | 'population'
  | 'economy'
  | 'resources'
  | 'military'
  | 'diplomacy'
  | 'conflict'
  | 'infrastructure'
  | 'stability';

export type DrawerTabId =
  | 'overview'
  | 'military'
  | 'construction'
  | 'research'
  | 'diplomacy'
  | 'chronicle'
  | 'sandbox';

export type DiplomaticStatus = 'neutral' | 'war' | 'alliance' | 'nap' | 'trade';

export type WeatherType = 'clear' | 'rain' | 'snow' | 'storm' | 'drought' | 'heatwave';

export type SeasonType = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export type GovernmentType = 'republic' | 'monarchy' | 'autocracy' | 'federation' | 'technocracy';

export type UnitBranch = 'land' | 'air' | 'naval';

export interface UnitDefinition {
  id: string;
  era: EraId;
  name: string;
  branch: UnitBranch;
  power: number;
  defense: number;
  speed: number;
  costMoney: number;
  costIron: number;
  costOil: number;
  costFood: number;
  upkeepMoney: number;
  strengthPerUnit: number;
  requiresTech?: string;
  special?: 'siege' | 'amphibious' | 'air_strike' | 'naval' | 'fast' | 'defense' | 'elite';
  shortCode: string;
  description: string;
}

export interface BuildingDefinition {
  id: string;
  era: EraId;
  name: string;
  category: 'economic' | 'civilian' | 'transport' | 'military';
  costMoney: number;
  costIron: number;
  upkeepMoney: number;
  maxLevel: number;
  requiresTech?: string;
  effects: {
    income?: number;
    food?: number;
    iron?: number;
    oil?: number;
    research?: number;
    defense?: number;
    recruitment?: number;
    loyalty?: number;
    supply?: number;
    populationGrowth?: number;
  };
  shortDesc: string;
}

export interface TechDefinition {
  id: string;
  era: EraId;
  name: string;
  category: 'military' | 'economy' | 'industry' | 'logistics' | 'science' | 'naval_air';
  cost: number;
  requires?: string[];
  effects: {
    attackBonus?: number;
    defenseBonus?: number;
    economyBonus?: number;
    foodBonus?: number;
    ironBonus?: number;
    oilBonus?: number;
    researchBonus?: number;
    supplyBonus?: number;
    speedBonus?: number;
    unlocksEra?: EraId;
  };
  description: string;
}

export interface StrategyDoctrine {
  id: string;
  era: EraId;
  name: string;
  attackMult: number;
  defenseMult: number;
  economyMult: number;
  speedMult: number;
  loyaltyDrainMult: number;
  description: string;
}

export interface EraConfig {
  id: EraId;
  name: string;
  periodLabel: string;
  startYear: number;
  tagline: string;
  accentColor: string;
  oceanTint: string;
  landTint: string;
  borderColor: string;
  units: UnitDefinition[];
  buildings: BuildingDefinition[];
  techs: TechDefinition[];
  doctrines: StrategyDoctrine[];
  specialActionLabel: string;
  specialActionCost: number;
  specialActionPower: number;
  specialActionType: 'siege_barrage' | 'artillery_salvo' | 'precision_strike';
}

export interface MatchConfig {
  mapRegion: MapRegionId;
  proceduralStyle: ProceduralMapStyle;
  worldSize: WorldSizeId;
  startingEra: EraId;
  allowEraProgression: boolean;
  matchDurationMinutes: number | null; // null = Infinity (unlimited sandbox)
  victoryCondition: VictoryConditionId;
  victoryAreaPercent: number; // 20 - 100
  difficulty: DifficultyId;
  playerCountryId: string; // 'SPECTATOR' for AI-only spectator mode
  seed: number;
  fogOfWar: boolean;
  naturalDisasters: boolean;
}

export interface ResourceStock {
  money: number;
  food: number;
  iron: number;
  oil: number;
  research: number;
}

export interface ResourceRates {
  money: number;
  food: number;
  iron: number;
  oil: number;
  research: number;
}

export interface Province {
  id: number;
  name: string;
  originalCountryId: string;
  ownerId: string | null; // null = neutral wasteland/unclaimed
  x: number; // logical map coordinate (0..mapWidth)
  y: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pixelCount: number;
  biome: BiomeType;
  elevation: number; // 0..1
  landmark: LandmarkType;
  isCoastal: boolean;
  neighbors: number[]; // adjacent land province IDs
  seaNeighbors: number[]; // naval crossing link province IDs
  population: number;
  troops: number; // primary abstract military personnel count
  unitComposition: Record<string, number>; // unitId -> count
  loyalty: number; // 0..100
  occupationTimer: number; // seconds remaining of occupation resistance
  fortLevel: number; // 0..4
  buildings: Record<string, number>; // buildingId -> level
  resources: {
    fertility: number; // 0..1
    iron: number; // 0..1
    oil: number; // 0..1
    gold: number; // 0..1
  };
  supply: number; // 0..100
  inBattle: boolean;
  battleTimer: number;
  captureFlash: number; // 0..1 visual pulse when captured
  weather: WeatherType;
}

export interface DiplomaticRelation {
  status: DiplomaticStatus;
  opinion: number; // -100..100
  trust: number; // 0..100
  sinceTime: number;
  hasTradePact: boolean;
  sanctioned: boolean;
  truceUntil: number;
}

export interface Nation {
  id: string;
  name: string;
  shortName: string;
  isoNumeric: string;
  color: string;
  borderColor: string;
  continent: string;
  capitalProvinceId: number;
  isPlayer: boolean;
  alive: boolean;
  personality: AIPersonality;
  government: GovernmentType;
  era: EraId;
  activeDoctrineId: string;
  resources: ResourceStock;
  rates: ResourceRates;
  taxRate: number; // 0.1..0.6
  militaryBudget: number; // 0.1..0.6
  researchBudget: number; // 0.1..0.5
  stability: number; // 0..100
  reputation: number; // 0..100
  unlockedTechs: string[];
  activeTechId: string | null;
  techProgress: number;
  relations: Record<string, DiplomaticRelation>;
  provinceCount: number;
  totalLandPixels: number;
  totalPopulation: number;
  totalTroops: number;
  militaryPower: number;
  economicScore: number;
  battlesWon: number;
  battlesLost: number;
  provincesCaptured: number;
  aiCooldown: number;
  aiTargetProvinceId: number | null;
  adaptiveSkillBoost: number; // grows dynamically when trailing player on Adaptive difficulty
  lastWarTime: number;
}

export interface MovingArmy {
  id: number;
  ownerId: string;
  fromProvinceId: number;
  toProvinceId: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  troops: number;
  units: Record<string, number>;
  progress: number; // 0..1
  speed: number; // progress per second
  isNaval: boolean;
  isAirStrike: boolean;
  branch: UnitBranch;
}

export interface BattleEffect {
  id: number;
  x: number;
  y: number;
  type: 'clash' | 'capture' | 'strike' | 'nuke' | 'splash';
  color: string;
  age: number;
  duration: number;
  label?: string;
}

export interface ChronicleEvent {
  id: number;
  timeSeconds: number;
  dateLabel: string;
  category: 'war' | 'peace' | 'capture' | 'tech' | 'era' | 'economy' | 'disaster' | 'diplomacy' | 'system';
  title: string;
  nationId?: string;
  provinceId?: number;
}

export interface CountryMetadata {
  iso: string;
  name: string;
  shortName: string;
  continent: string;
  capital: string;
  color: string;
  popMillions: number;
  gdpWeight: number;
  subregions: string[];
  isMajor?: boolean;
  inAsia?: boolean;
  inEurope?: boolean;
}

export interface WorldMapData {
  region: MapRegionId;
  size: WorldSizeId;
  width: number;
  height: number;
  totalLandPixels: number;
  idGrid: Int32Array; // width * height -> provinceId (-1 = ocean)
  terrainBuffer: Uint8ClampedArray; // RGBA base relief texture
  countryPaths: { iso: string; pathData: string }[]; // SVG path strings for crisp vector borders
  graticulePaths: string[];
  seaLanes: { fromId: number; toId: number; x1: number; y1: number; x2: number; y2: number }[];
  seed: number;
}

export interface GameSnapshot {
  version: number;
  savedAt: string;
  label: string;
  config: MatchConfig;
  elapsedSeconds: number;
  gameYear: number;
  gameMonth: number;
  season: SeasonType;
  worldWeather: WeatherType;
  nextEventId: number;
  nextArmyId: number;
  provinces: Province[];
  nations: Record<string, Nation>;
  armies: MovingArmy[];
  chronicle: ChronicleEvent[];
  playerAttackPercent: number;
  winnerId: string | null;
  winReason: string | null;
}

export interface CareerStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
  totalProvincesCaptured: number;
  totalBattlesWon: number;
  highestAreaPercent: number;
  xp: number;
  level: number;
}
