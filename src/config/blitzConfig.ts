/**
 * Single centralized config for colors, speeds, costs, map styling, and combat tuning.
 */

export const BLITZ_STYLE = {
  oceanHex: '#16365f',
  borderHex: '#d9d28a',
  attackBadgeFill: '#8b1e24',
  attackBadgeBorder: '#fca5a5',
  playerAttackBadgeFill: '#1e4e8c',
  playerAttackBadgeBorder: '#93c5fd',
  attackBadgeText: '#ffffff',
  panelBg: 'rgba(11, 23, 42, 0.92)',
  panelBorder: 'rgba(100, 116, 139, 0.55)',
  accentGold: '#f3c63f',
  accentBlue: '#2b6cb0',
  accentBlueHover: '#3a7fd1',
  accentGreen: '#3bb54a',
  alertBg: 'rgba(127, 29, 29, 0.94)',
  alertBorder: 'rgba(248, 113, 113, 0.85)',
  coastGlowCells: 4,
} as const;

export const BLITZ_SIM_CONFIG = {
  fixedDt: 1 / 60,
  maxFrameDt: 0.1,
  maxSubSteps: 8,
  economyTickSec: 0.5,
  autoExpandIntervalSec: 1.15,
  emergencyTroopsCost: 80_000,
  emergencyTroopsCooldownSec: 20,
  emergencyTroopsFraction: 0.2,
  cityTroopCapBonus: 18_000,
  sendPercents: [0.1, 0.25, 0.35, 0.5, 0.75, 1.0] as const,
  speeds: [1, 2, 3, 4] as const,
} as const;

import type { ExpansionControlsConfig, ExpansionDesignId } from '../types/blitz';

export const BLITZ_COMBAT_CONFIG = {
  /** Base front-depth speed formula (kept for compatibility/telemetry) */
  frontDepthMult: 6,
  frontDepthMin: 2,
  frontDepthMax: 24,
  /** Proportional OpenFront/Blitz troop burn rates per second (smooth, responsive expansion scaled strongly by troop count) */
  freeLandBurnFrac: 0.92,
  freeLandFloorTroopsPerSec: 180,
  warBurnFrac: 0.62,
  warFloorTroopsPerSec: 140,
  freeTileBaseCost: 18,
  warTileBaseCost: 28,
  /** Soft caps (pixels/sec) normalized for 1.5x per axis (2.25x area) higher-resolution grids */
  freeMaxRateBySize: {
    compact: 1755,
    standard: 2835,
    large: 4050,
    huge: 5510,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  warMaxRateBySize: {
    compact: 1260,
    standard: 2070,
    large: 2970,
    huge: 4005,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Progressive 1-for-1 opposing-wave clash rate (both blue & red badges visibly grind down!) */
  opposingClashFracPerSec: 1.45,
  opposingClashFloorPerSec: 520,
  /** OpenFront clamped troop ratio bounds (defTroops / atkTroops) */
  minTroopRatio: 0.6,
  maxTroopRatio: 2.0,
  /** Time constant (seconds) for easing front speed changes smoothly */
  frontDepthEaseSec: 0.12,
  /** Defender density baseline scale by world size (normalized for 1.5x high-res grids) */
  resScaleBySize: {
    compact: 0.073,
    standard: 0.049,
    large: 0.038,
    huge: 0.031,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Front width factor converting cells/sec depth speed into pixel budget/sec */
  frontWidthFactorBySize: {
    compact: 23.6,
    standard: 38.2,
    large: 49.5,
    huge: 64.1,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Base max pixel captures executed per wave per fixed tick (dynamically scaled by expansion dials) */
  maxOpsPerWaveTick: 160,
  /** Multiplier applied when a bunker/SAM protects a cell (reference tooltip: "at least three times the troops") */
  bunkerDefenseMult: 3.0,
  /** Minimum troops kept in an active wave before ending and returning home */
  minActiveWaveTroops: 8,
  /** Terrain defense modifiers indexed by terrain id (0..6) */
  terrainDefense: [0, 1.0, 1.15, 1.05, 1.45, 2.1, 1.2] as const,
  /** War fever event speed multiplier */
  warFeverSpeedMult: 1.3,
  /** Minimum pool required for AI/player to initiate an attack */
  minLaunchTroops: 100,
  /** Fraction of defender's troop density added to cell capture cost */
  defenderDensityWeight: 0.45,
  /** Minimum wave troop count to display the front badge */
  minBadgeTroops: 40,
} as const;

/**
 * OpenFront / Blitz troop growth curve:
 *   rate = (base + coeff * troops^exponent) * (1 - troops / cap)
 * Peak occurs analytically at r_opt = exponent / (1 + exponent) = 0.73 / 1.73 ≈ 42.2%.
 * Verified against reference screenshots:
 *   14.2K / 25.9K (54.8%) -> ~+333/s
 *   20.4K / 25.9K (78.8%) -> ~+213/s
 */
export const BLITZ_GROWTH_CONFIG = {
  base: 18,
  coeff: 0.69,
  exponent: 0.73,
  optimalRatio: 0.73 / 1.73, // 0.42196... (42.2%)
  minRateWhileBelowCap: 1,
  barracksBonusPerLevel: 85,
  baseTroopCap: 12_000,
  capPerPxBySize: {
    compact: 4.98,
    standard: 3.11,
    large: 2.11,
    huge: 1.53,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  goldPerPxBySize: {
    compact: 1.11,
    standard: 0.76,
    large: 0.53,
    huge: 0.4,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  startRadiusBySize: {
    compact: 23,
    standard: 29,
    large: 35,
    huge: 41,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  tribeRadiusBySize: {
    compact: 23,
    standard: 30,
    large: 36,
    huge: 44,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  tribeSpacingBySize: {
    compact: 57,
    standard: 69,
    large: 81,
    huge: 93,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** AI nation border multiplier (0.65 = 35% darker than fill color) */
  enemyBorderShade: 0.65,
} as const;

export const BLITZ_PROTECTION_BY_DIFFICULTY: Record<string, number> = {
  easy: 300,
  normal: 180,
  hard: 120,
  expert: 90,
  adaptive: 120,
};

export interface ExpansionDesignMeta {
  id: ExpansionDesignId;
  name: string;
  shortName: string;
  description: string;
  accentHex: string;
}

export const EXPANSION_DESIGNS: ExpansionDesignMeta[] = [
  {
    id: 'balanced_tide',
    name: 'Balanced Tide',
    shortName: 'Balanced',
    description: 'Smooth organic concentric advance with steady perimeter cohesion.',
    accentHex: '#38BDF8',
  },
  {
    id: 'blitz_spearhead',
    name: 'Blitz Spearhead',
    shortName: 'Spearhead',
    description: 'Armored corridor punch focused tightly along your strike axis.',
    accentHex: '#F3C63F',
  },
  {
    id: 'concentric_shockwave',
    name: 'Concentric Shockwave',
    shortName: 'Shockwave',
    description: 'Crisp circular radial ripples radiating smoothly from the click origin.',
    accentHex: '#60A5FA',
  },
  {
    id: 'pincer_envelopment',
    name: 'Pincer Envelopment',
    shortName: 'Pincer',
    description: 'Twin flanking prongs sweep around pockets to encircle targets.',
    accentHex: '#FB7185',
  },
  {
    id: 'coastal_ribbon',
    name: 'Coastal Ribbon',
    shortName: 'Coastal',
    description: 'Hugs shorelines first to race down coastlines and lock ports.',
    accentHex: '#2DD4BF',
  },
  {
    id: 'diamond_phalanx',
    name: 'Diamond Phalanx',
    shortName: 'Diamond',
    description: 'Sharp 45-degree geometric wedge advance using Manhattan fronts.',
    accentHex: '#A78BFA',
  },
  {
    id: 'crossfire_axes',
    name: 'Crossfire Axes',
    shortName: 'Crossfire',
    description: 'Locks cardinal axes into a tactical four-way cross thrust.',
    accentHex: '#F87171',
  },
  {
    id: 'spiral_vortex',
    name: 'Spiral Vortex',
    shortName: 'Spiral',
    description: 'Rotational sweeping arc that coils inward around contested ground.',
    accentHex: '#C084FC',
  },
  {
    id: 'tendril_fingers',
    name: 'Tendril Fingers',
    shortName: 'Tendrils',
    description: 'Multi-ray branching feelers probing rapidly between defenses.',
    accentHex: '#34D399',
  },
  {
    id: 'hexagonal_lattice',
    name: 'Hexagonal Lattice',
    shortName: 'Hex Grid',
    description: 'Six-sector honeycomb tessellation across continental terrain.',
    accentHex: '#FBBF24',
  },
  {
    id: 'serrated_sawtooth',
    name: 'Serrated Sawtooth',
    shortName: 'Sawtooth',
    description: 'Oscillating chevron teeth biting forward along staggered ridges.',
    accentHex: '#F97316',
  },
  {
    id: 'starburst_surge',
    name: 'Starburst Surge',
    shortName: 'Starburst',
    description: 'Eight-point radial star flare shooting outward in crisp rays.',
    accentHex: '#FACC15',
  },
];

export const DEFAULT_EXPANSION_CONTROLS: ExpansionControlsConfig = {
  baseSpeed: 1.0,
  defeatCollapseSurge: 1.6,
  landmassFinishAccel: 1.4,
  troopStrengthScale: 1.0,
  multiDirectionBias: 1.0,
  narrowSpaceCompression: 1.0,
  combatPressureResponse: 1.0,
};

export interface ExpansionDialSpec {
  key: keyof ExpansionControlsConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
  description: string;
}

export const EXPANSION_DIAL_SPECS: ExpansionDialSpec[] = [
  {
    key: 'baseSpeed',
    label: 'Base Expansion Speed',
    min: 0.4,
    max: 3.0,
    step: 0.1,
    suffix: '×',
    description: 'Global territorial capture pace for all active land fronts.',
  },
  {
    key: 'defeatCollapseSurge',
    label: 'Defeat Collapse Surge',
    min: 1.0,
    max: 3.5,
    step: 0.1,
    suffix: '×',
    description: 'Speed surge when sweeping a collapsing or depleted rival.',
  },
  {
    key: 'landmassFinishAccel',
    label: 'Landmass Finish Acceleration',
    min: 1.0,
    max: 3.0,
    step: 0.1,
    suffix: '×',
    description: 'Boosts capture rate during the final stretch of securing a landmass.',
  },
  {
    key: 'troopStrengthScale',
    label: 'Troop Strength Scaling',
    min: 0.0,
    max: 2.0,
    step: 0.1,
    suffix: '×',
    description: 'How strongly committed army size accelerates frontline advance.',
  },
  {
    key: 'multiDirectionBias',
    label: 'Multi-Direction Spread Bias',
    min: 0.0,
    max: 2.0,
    step: 0.1,
    suffix: '×',
    description: 'Low focuses narrow thrusts; high fans evenly across borders.',
  },
  {
    key: 'narrowSpaceCompression',
    label: 'Narrow Space Compression',
    min: 0.5,
    max: 2.5,
    step: 0.1,
    suffix: '×',
    description: 'Speed boost when pushing through tight pockets and bottlenecks.',
  },
  {
    key: 'combatPressureResponse',
    label: 'Combat Pressure Response',
    min: 0.5,
    max: 2.0,
    step: 0.1,
    suffix: '×',
    description: 'Sensitizes advance speed to war intensity and clash momentum.',
  },
];

