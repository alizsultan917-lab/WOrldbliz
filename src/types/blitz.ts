/**
 * Core types for World Conquest Blitz — Fluid Pixel-Frontier Edition
 * Matching the exact gameplay loop of the reference Blitz screenshots + 3 Ages,
 * selectable maps/sizes, duration/infinity, goal area %, and AI difficulty.
 */

export type MapRegionId = 'world' | 'asia' | 'europe' | 'procedural';
export type WorldSizeId = 'compact' | 'standard' | 'large' | 'huge';
export type EraId = 'ancient' | 'industrial' | 'modern';
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'expert' | 'adaptive';
export type GameplayMode = 'classic' | 'advanced';

export type ExpansionDesignId =
  | 'balanced_tide'
  | 'blitz_spearhead'
  | 'concentric_shockwave'
  | 'pincer_envelopment'
  | 'coastal_ribbon'
  | 'diamond_phalanx'
  | 'crossfire_axes'
  | 'spiral_vortex'
  | 'tendril_fingers'
  | 'hexagonal_lattice'
  | 'serrated_sawtooth'
  | 'starburst_surge';

export interface ExpansionControlsConfig {
  baseSpeed: number;
  defeatCollapseSurge: number;
  landmassFinishAccel: number;
  troopStrengthScale: number;
  multiDirectionBias: number;
  narrowSpaceCompression: number;
  combatPressureResponse: number;
  /** Multiplier on how long enemy combat expansion takes (higher = more time to respond). */
  combatExpansionTime: number;
}

export interface EconomyTuningConfig {
  // Growth & Landmass
  troopRateMult: number;          // 0.25..4.0 (default 1.0)
  goldRateMult: number;           // 0.25..4.0 (default 1.0)
  landTroopCapMult: number;       // 0.2..4.0 (default 1.0) — scales troop cap & growth from acquired landmass
  landGoldRateMult: number;       // 0.2..4.0 (default 1.0) — scales gold/s from acquired landmass
  baseTroopCap: number;           // 4_000..60_000 (default 12_000)
  baseGoldRate: number;           // 200..5_000 (default 900)
  // Buildings & Holdings
  cityTroopCapBonus: number;      // 4_000..80_000 (default 18_000) — Castle / Holdfast / City
  factoryGoldBonus: number;       // 500..12_000 (default 2_600) — Market / Smithy / Factory
  portGoldBonus: number;          // 300..8_000 (default 1_500) — Harbor / Port
  barracksTroopRateBonus: number; // 20..400 (default 85) — Training Yard / Barracks
  // Emergency Reinforcement (+X% Troops)
  emergencyBaseCooldownSec: number; // 5..120 (default 20)
  emergencyCooldownStepSec: number; // 0..60 (default 0) — added per use
  emergencyCostIncreasePct: number; // 0..100 (default 0) — % cost increase per use
  emergencyTroopsPct: number;       // 5..60 (default 20) — % of troopCap supplied
  emergencyBaseCost: number;        // 20_000..400_000 (default 80_000)
}

export type BuildingSlotId =
  | 'city'
  | 'port'
  | 'factory'
  | 'bunker'
  | 'barracks'
  | 'airport'
  | 'sam'
  | 'launchpad'
  | 'warship'
  | 'paratrooper'
  | 'missile'
  | 'nuke'
  | 'mirv';

export interface EraActionDef {
  id: BuildingSlotId;
  name: string;
  cost: number;
  isWeapon?: boolean;
  isUnit?: boolean;
  description: string;
  maxLevel?: number;
  bonusLabel?: string;
}

export interface BlitzEraConfig {
  id: EraId;
  name: string;
  period: string;
  oceanColor: string;
  shallowColor: string;
  accentColor: string;
  actions: EraActionDef[];
  troopLabel: string;
  goldLabel: string;
  boatSpeed: number;
  growthMult: number;
}

export interface BlitzConfig {
  mapRegion: MapRegionId;
  worldSize: WorldSizeId;
  startingEra: EraId;
  matchDurationMinutes: number | null; // null = Infinity
  goalAreaPercent: number; // 20 - 100 (default 80)
  difficulty: DifficultyId;
  playerCountryName: string;
  playerCountryCode: string;
  seed: number;
  diplomacyRandomnessEnabled?: boolean;
  diplomacyRandomnessScale?: number;
  negotiatedAllianceExits?: boolean;
  /** Duration (seconds) of alliances in Classic Mode; renewable in the final 50s. */
  allianceDurationSec?: number;
  gameplayMode?: GameplayMode;
  expansionDesign?: ExpansionDesignId;
  expansionControls?: ExpansionControlsConfig;
  economyTuning?: EconomyTuningConfig;
  autoExpand?: boolean;
  sendPercent?: number;
  tickRateHz?: 20 | 30 | 45 | 60 | 120;
  /** Surviving major-power count (7..15) at or below which eligible major powers promote to Tier 2 Advanced AI. */
  advancedAIActivationThreshold?: number;
  universeMode?: 'classic' | 'fantasy';
  fantasyConfig?: import('./fantasy').FantasyConfig;
}

export interface FlagSpec {
  type: 'hstripes' | 'vstripes' | 'cross' | 'circle' | 'canton' | 'tricolor_dot';
  colors: string[];
  accent?: string;
}

export interface BlitzCountryDef {
  code: string;
  name: string;
  color: string;
  flag: FlagSpec;
  lon: number;
  lat: number;
  inAsia?: boolean;
  inEurope?: boolean;
  region?: 'americas' | 'europe' | 'asia' | 'africa' | 'oceania';
  majorPower?: boolean;
  iso?: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  lon: number;
  lat: number;
  goldPerSec: number;
  kind: 'oil' | 'gold' | 'mines' | 'canal' | 'wonder' | 'space';
  trafficWeight?: number;
  isChokepoint?: boolean;
}

export interface Landmark {
  id: string;
  name: string;
  x: number;
  y: number;
  goldPerSec: number;
  effectiveGoldPerSec?: number;
  trafficWeight?: number;
  trafficCount?: number;
  isChokepoint?: boolean;
  kind: LandmarkDef['kind'];
  ownerId: number; // -1 = unclaimed
}

export interface Tribe {
  id: number;
  name: string;
  color: string;
  x: number;
  y: number;
  troops: number;
  alive: boolean;
  radius: number;
}

export interface PlacedBuilding {
  id: number;
  type: BuildingSlotId;
  ownerId: number;
  x: number;
  y: number;
  level: number; // 1..3
  cooldown: number;
}

export interface Nation {
  id: number;
  code: string;
  name: string;
  color: string;
  flag: FlagSpec;
  isPlayer: boolean;
  alive: boolean;
  x: number; // centroid X
  y: number; // centroid Y
  sumX: number;
  sumY: number;
  pixels: number;
  peakPixels?: number;
  largestComponentPixels?: number;
  troops: number;
  troopCap: number;
  gold: number;
  goldRate: number;
  troopRate: number;
  allies: number[];
  tradingWith: number[];
  embargoed: number[];
  buildingCounts: Record<string, number>;
  advantages: string[];
  pendingAdvantageChoices: number;
  attackBonus: number;
  growthBonus: number;
  tradeBonus: number;
  defenseBonus: number;
  discountMult: number;
  tribesConquered: number;
  countriesConquered: number;
  aiTimer: number;
  personality: 'aggressive' | 'builder' | 'trader' | 'balanced';
  nextMilestonePct: number;
  hasPlacedStart: boolean;
  lastExpansionTime: number;
  colorRgb: [number, number, number];
  ambitionTier?: 'normal' | 'major' | 'rising';
  isSuperpower?: boolean;
  powerScore?: number;
  risingSurgeRemaining?: number;
  tradeBlockedTargets?: number[];
  tradeRerouteLandmarkId?: string | null;
  balanceArchetype?: 'rusher' | 'curve_master' | 'fortress' | 'maritime';
  targetReserveRatio?: number;
}

export interface ExpansionWave {
  id: number;
  ownerId: number;
  targetId: number; // -1 = free land, >=0 = nation, <=-10 = tribe
  troops: number;
  frontier: number[]; // flat pixel indices
  queued: Uint8Array | null;
  speedBudget: number;
  smoothedRate: number; // eased cells/sec front depth rate
  targetRate: number; // unclamped/clamped formula target rate
  frontX: number; // rolling front center X for red troop badge
  frontY: number; // rolling front center Y for red troop badge
  originX?: number;
  originY?: number;
  targetX?: number;
  targetY?: number;
  color: string;
  active: boolean;
}

export interface BoatUnit {
  id: number;
  ownerId: number;
  isTrade: boolean;
  isWarship: boolean;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  progress: number;
  speed: number;
  troops: number;
  goldValue: number;
  color: string;
  waypoints?: [number, number][];
  waypointIdx?: number;
  heading?: number;
  passedChokepoints?: string[];
  reroutedBy?: number;
  blockedBy?: number;
  destinationOwnerId?: number;
  targetOwnerId?: number;
  returningHome?: boolean;
}

export interface AirPlaneUnit {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  troops: number;
  shotDown: boolean;
  color: string;
  targetOwnerId?: number;
}

export interface MissileProjectile {
  id: number;
  ownerId: number;
  kind: 'missile' | 'nuke' | 'mirv';
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  radius: number;
  color: string;
  targetOwnerId?: number;
}

export interface ExplosionFx {
  id: number;
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
  color: string;
  text?: string;
}

export interface SupplyDrop {
  id: number;
  x: number;
  y: number;
  timer: number; // counts down to landing
  rewardType: 'gold' | 'troops';
  amount: number;
  landed: boolean;
}

export interface Mission {
  id: string;
  kind: 'conquer_tribes' | 'build_city' | 'build_port' | 'build_factory' | 'build_bunker' | 'reach_pct' | 'hold_landmark';
  label: string;
  target: number;
  progress: number;
  rewardGold: number;
  completed: boolean;
}

export interface AdvantageDef {
  id: string;
  name: string;
  description: string;
  icon: 'sword' | 'coin' | 'shield' | 'anchor' | 'growth' | 'discount';
}

export interface WorldEventDef {
  id: 'gold_rush' | 'storm' | 'war_fever' | 'harvest';
  name: string;
  description: string;
  duration: number;
}

export interface NewsItem {
  id: number;
  text: string;
  x?: number;
  y?: number;
  tone: 'info' | 'gold' | 'danger' | 'success' | 'purple';
  age: number;
  category?: 'player' | 'world' | 'combat' | 'economy';
}

export interface LandmassMeta {
  id: number;
  totalPixels: number;
  cx: number;
  cy: number;
  radius: number;
  isSignificant: boolean;
  coastSamples: Array<[number, number]>;
}

export interface CaptureTrailDot {
  x: number;
  y: number;
  color: string;
  age: number;
  duration: number;
  designId: ExpansionDesignId;
}

export interface TacticalShockwaveFx {
  id: number;
  kind: 'nation_defeat' | 'landmass_conquest';
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
  color: string;
  accentColor: string;
  title: string;
  subtitle?: string;
  borderSamples?: Array<[number, number]>;
}

export type GameStage = 'SETUP' | 'CHOOSING_START' | 'PLAYING' | 'GAME_OVER';

export interface BlitzMapData {
  region: MapRegionId;
  size: WorldSizeId;
  width: number;
  height: number;
  terrain: Uint8Array; // 0 ocean, 1 coast/plains, 2 forest/grass, 3 desert, 4 hills, 5 mountains, 6 tundra
  coastDist: Uint8Array; // 0 = land, 1..6 = pixel distance from nearest land for smooth ocean shelf glow
  defenseModifier: Float32Array; // terrain-based cell defense multiplier
  landmassIdGrid: Int32Array; // -1 for ocean, 0..N-1 connected landmass id
  landmasses: LandmassMeta[];
  totalLandPixels: number;
  seed: number;
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
}
