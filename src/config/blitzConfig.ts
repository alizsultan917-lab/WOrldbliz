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
  maxSubSteps: 6,
  economyTickSec: 0.5,
  autoExpandIntervalSec: 1.15,
  emergencyTroopsCost: 80_000,
  emergencyTroopsFraction: 0.2,
  cityTroopCapBonus: 18_000,
  sendPercents: [0.1, 0.25, 0.35, 0.5, 0.75, 1.0] as const,
  speeds: [1, 2, 3, 4] as const,
} as const;

export const BLITZ_COMBAT_CONFIG = {
  /** Base front-depth speed formula (kept for compatibility/telemetry) */
  frontDepthMult: 6,
  frontDepthMin: 2,
  frontDepthMax: 24,
  /** Proportional OpenFront/Blitz troop burn rates per second (4x crisp rapid conquest pacing) */
  freeLandBurnFrac: 0.96,
  freeLandFloorTroopsPerSec: 720,
  warBurnFrac: 0.64,
  warFloorTroopsPerSec: 560,
  freeTileBaseCost: 18,
  warTileBaseCost: 28,
  /** Soft caps (pixels/sec) scaled 4x for responsive rapid expansion */
  freeMaxRateBySize: {
    compact: 840,
    standard: 1360,
    large: 1920,
    huge: 2600,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  warMaxRateBySize: {
    compact: 600,
    standard: 980,
    large: 1380,
    huge: 1860,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Progressive 1-for-1 opposing-wave clash rate (both blue & red badges visibly grind down!) */
  opposingClashFracPerSec: 1.45,
  opposingClashFloorPerSec: 520,
  /** OpenFront clamped troop ratio bounds (defTroops / atkTroops) */
  minTroopRatio: 0.6,
  maxTroopRatio: 2.0,
  /** Time constant (seconds) for easing front speed changes */
  frontDepthEaseSec: 0.14,
  /** Defender density baseline scale by world size (normalized for finer high-res grids) */
  resScaleBySize: {
    compact: 0.165,
    standard: 0.11,
    large: 0.085,
    huge: 0.07,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Front width factor converting cells/sec depth speed into pixel budget/sec */
  frontWidthFactorBySize: {
    compact: 10.5,
    standard: 17.0,
    large: 22.0,
    huge: 28.5,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  /** Max pixel captures executed per wave per fixed tick (4x throughput for smooth fast sweeps) */
  maxOpsPerWaveTick: 68,
  /** Multiplier applied when a bunker/SAM protects a cell */
  bunkerDefenseMult: 2.4,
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
  minRateWhileBelowCap: 14,
  barracksBonusPerLevel: 85,
  baseTroopCap: 12_000,
  capPerPxBySize: {
    compact: 11.2,
    standard: 7.0,
    large: 4.75,
    huge: 3.45,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  goldPerPxBySize: {
    compact: 2.5,
    standard: 1.7,
    large: 1.2,
    huge: 0.9,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  startRadiusBySize: {
    compact: 15,
    standard: 19,
    large: 23,
    huge: 27,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  tribeRadiusBySize: {
    compact: 15,
    standard: 20,
    large: 24,
    huge: 29,
  } as Record<'compact' | 'standard' | 'large' | 'huge', number>,
  tribeSpacingBySize: {
    compact: 38,
    standard: 46,
    large: 54,
    huge: 62,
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
