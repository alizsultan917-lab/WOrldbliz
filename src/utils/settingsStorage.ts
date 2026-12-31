import {
  BLITZ_SIM_CONFIG,
  DEFAULT_ECONOMY_TUNING,
  DEFAULT_EXPANSION_CONTROLS,
  EXPANSION_DESIGNS,
  REFRESH_RATE_OPTIONS,
  sanitizeAdvancedAIThreshold,
  sanitizeEconomyTuning,
  type SimRefreshRateHz,
} from '../config/blitzConfig';
import { BLITZ_COUNTRIES } from '../data/blitzCountries';
import type {
  BlitzConfig,
  DifficultyId,
  EconomyTuningConfig,
  EraId,
  ExpansionControlsConfig,
  ExpansionDesignId,
  GameplayMode,
  MapRegionId,
  WorldSizeId,
} from '../types/blitz';

export const SETTINGS_STORAGE_KEY = 'world_conquest_blitz_user_settings_v1';

export interface SavedUserSettings {
  config: BlitzConfig;
  soundMuted: boolean;
  gameSpeed: number;
  autoExpand: boolean;
  sendPercent: number;
  tickRateHz: SimRefreshRateHz;
}

export const DEFAULT_SAVED_CONFIG: BlitzConfig = {
  mapRegion: 'world',
  worldSize: 'standard',
  startingEra: 'modern',
  matchDurationMinutes: 30,
  goalAreaPercent: 80,
  difficulty: 'normal',
  playerCountryName: 'United States',
  playerCountryCode: 'US',
  seed: 202612,
  diplomacyRandomnessEnabled: true,
  diplomacyRandomnessScale: 1.0,
  negotiatedAllianceExits: true,
  allianceDurationSec: 180,
  gameplayMode: 'classic',
  advancedAIActivationThreshold: BLITZ_SIM_CONFIG.defaultAdvancedAIThreshold,
  expansionDesign: 'balanced_tide',
  expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
  economyTuning: { ...DEFAULT_ECONOMY_TUNING },
};

export const DEFAULT_USER_SETTINGS: SavedUserSettings = {
  config: DEFAULT_SAVED_CONFIG,
  soundMuted: false,
  gameSpeed: 1,
  autoExpand: false,
  sendPercent: 0.1,
  tickRateHz: BLITZ_SIM_CONFIG.defaultTickRateHz,
};

function sanitizeTickRateHz(val: unknown, fallback: SimRefreshRateHz = BLITZ_SIM_CONFIG.defaultTickRateHz): SimRefreshRateHz {
  return typeof val === 'number' && (REFRESH_RATE_OPTIONS as readonly number[]).includes(val)
    ? (val as SimRefreshRateHz)
    : fallback;
}

let inMemorySettings: SavedUserSettings = {
  ...DEFAULT_USER_SETTINGS,
  config: {
    ...DEFAULT_SAVED_CONFIG,
    expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
    economyTuning: { ...DEFAULT_ECONOMY_TUNING },
  },
};

const VALID_REGIONS: MapRegionId[] = ['world', 'asia', 'europe', 'procedural'];
const VALID_SIZES: WorldSizeId[] = ['compact', 'standard', 'large', 'huge'];
const VALID_ERAS: EraId[] = ['ancient', 'industrial', 'modern'];
const VALID_DIFFICULTIES: DifficultyId[] = ['easy', 'normal', 'hard', 'expert', 'adaptive'];
const VALID_MODES: GameplayMode[] = ['classic', 'advanced'];
const VALID_DESIGNS = new Set<string>(EXPANSION_DESIGNS.map((d) => d.id));

function sanitizeConfig(raw: Partial<BlitzConfig> | null | undefined): BlitzConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SAVED_CONFIG,
      expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
      economyTuning: { ...DEFAULT_ECONOMY_TUNING },
    };
  }

  const mapRegion: MapRegionId =
    raw.mapRegion && VALID_REGIONS.includes(raw.mapRegion) ? raw.mapRegion : DEFAULT_SAVED_CONFIG.mapRegion;

  const worldSize: WorldSizeId =
    raw.worldSize && VALID_SIZES.includes(raw.worldSize) ? raw.worldSize : DEFAULT_SAVED_CONFIG.worldSize;

  const startingEra: EraId =
    raw.startingEra && VALID_ERAS.includes(raw.startingEra) ? raw.startingEra : DEFAULT_SAVED_CONFIG.startingEra;

  let matchDurationMinutes: number | null = DEFAULT_SAVED_CONFIG.matchDurationMinutes;
  if (raw.matchDurationMinutes === null) {
    matchDurationMinutes = null;
  } else if (typeof raw.matchDurationMinutes === 'number' && [15, 30, 60, 120].includes(raw.matchDurationMinutes)) {
    matchDurationMinutes = raw.matchDurationMinutes;
  }

  const goalAreaPercent =
    typeof raw.goalAreaPercent === 'number' && Number.isFinite(raw.goalAreaPercent)
      ? Math.max(20, Math.min(100, Math.round(raw.goalAreaPercent)))
      : DEFAULT_SAVED_CONFIG.goalAreaPercent;

  const difficulty: DifficultyId =
    raw.difficulty && VALID_DIFFICULTIES.includes(raw.difficulty) ? raw.difficulty : DEFAULT_SAVED_CONFIG.difficulty;

  let playerCountryCode = typeof raw.playerCountryCode === 'string' ? raw.playerCountryCode.trim() : '';
  let playerCountryName = typeof raw.playerCountryName === 'string' ? raw.playerCountryName.trim() : '';

  const matchedCountry = BLITZ_COUNTRIES.find((c) => c.code === playerCountryCode);
  if (matchedCountry) {
    playerCountryName = matchedCountry.name;
  } else {
    playerCountryCode = DEFAULT_SAVED_CONFIG.playerCountryCode;
    playerCountryName = DEFAULT_SAVED_CONFIG.playerCountryName;
  }

  const seed =
    typeof raw.seed === 'number' && Number.isFinite(raw.seed)
      ? Math.floor(raw.seed)
      : DEFAULT_SAVED_CONFIG.seed;

  const diplomacyRandomnessEnabled =
    typeof raw.diplomacyRandomnessEnabled === 'boolean'
      ? raw.diplomacyRandomnessEnabled
      : DEFAULT_SAVED_CONFIG.diplomacyRandomnessEnabled;

  const diplomacyRandomnessScale =
    typeof raw.diplomacyRandomnessScale === 'number' && Number.isFinite(raw.diplomacyRandomnessScale)
      ? Math.max(0.1, Math.min(2.0, raw.diplomacyRandomnessScale))
      : DEFAULT_SAVED_CONFIG.diplomacyRandomnessScale;

  const negotiatedAllianceExits =
    typeof raw.negotiatedAllianceExits === 'boolean'
      ? raw.negotiatedAllianceExits
      : DEFAULT_SAVED_CONFIG.negotiatedAllianceExits;

  const allianceDurationSec =
    typeof raw.allianceDurationSec === 'number' && Number.isFinite(raw.allianceDurationSec)
      ? Math.max(60, Math.min(900, Math.round(raw.allianceDurationSec)))
      : (DEFAULT_SAVED_CONFIG.allianceDurationSec ?? 180);

  const gameplayMode: GameplayMode =
    raw.gameplayMode && VALID_MODES.includes(raw.gameplayMode)
      ? raw.gameplayMode
      : DEFAULT_SAVED_CONFIG.gameplayMode ?? 'classic';

  const advancedAIActivationThreshold = sanitizeAdvancedAIThreshold(
    raw.advancedAIActivationThreshold,
    DEFAULT_SAVED_CONFIG.advancedAIActivationThreshold
  );

  const expansionDesign: ExpansionDesignId =
    raw.expansionDesign && VALID_DESIGNS.has(raw.expansionDesign)
      ? (raw.expansionDesign as ExpansionDesignId)
      : (DEFAULT_SAVED_CONFIG.expansionDesign ?? 'balanced_tide');

  const rawControls: Partial<ExpansionControlsConfig> = raw.expansionControls || {};
  const expansionControls: ExpansionControlsConfig = {
    baseSpeed:
      typeof rawControls.baseSpeed === 'number' && Number.isFinite(rawControls.baseSpeed)
        ? Math.max(0.4, Math.min(3.0, rawControls.baseSpeed))
        : DEFAULT_EXPANSION_CONTROLS.baseSpeed,
    defeatCollapseSurge:
      typeof rawControls.defeatCollapseSurge === 'number' && Number.isFinite(rawControls.defeatCollapseSurge)
        ? Math.max(1.0, Math.min(3.5, rawControls.defeatCollapseSurge))
        : DEFAULT_EXPANSION_CONTROLS.defeatCollapseSurge,
    landmassFinishAccel:
      typeof rawControls.landmassFinishAccel === 'number' && Number.isFinite(rawControls.landmassFinishAccel)
        ? Math.max(1.0, Math.min(3.0, rawControls.landmassFinishAccel))
        : DEFAULT_EXPANSION_CONTROLS.landmassFinishAccel,
    troopStrengthScale:
      typeof rawControls.troopStrengthScale === 'number' && Number.isFinite(rawControls.troopStrengthScale)
        ? Math.max(0.0, Math.min(2.0, rawControls.troopStrengthScale))
        : DEFAULT_EXPANSION_CONTROLS.troopStrengthScale,
    multiDirectionBias:
      typeof rawControls.multiDirectionBias === 'number' && Number.isFinite(rawControls.multiDirectionBias)
        ? Math.max(0.0, Math.min(2.0, rawControls.multiDirectionBias))
        : DEFAULT_EXPANSION_CONTROLS.multiDirectionBias,
    narrowSpaceCompression:
      typeof rawControls.narrowSpaceCompression === 'number' && Number.isFinite(rawControls.narrowSpaceCompression)
        ? Math.max(0.5, Math.min(2.5, rawControls.narrowSpaceCompression))
        : DEFAULT_EXPANSION_CONTROLS.narrowSpaceCompression,
    combatPressureResponse:
      typeof rawControls.combatPressureResponse === 'number' && Number.isFinite(rawControls.combatPressureResponse)
        ? Math.max(0.5, Math.min(2.0, rawControls.combatPressureResponse))
        : DEFAULT_EXPANSION_CONTROLS.combatPressureResponse,
    combatExpansionTime:
      typeof rawControls.combatExpansionTime === 'number' && Number.isFinite(rawControls.combatExpansionTime)
        ? Math.max(0.5, Math.min(20.0, rawControls.combatExpansionTime))
        : DEFAULT_EXPANSION_CONTROLS.combatExpansionTime,
  };

  return {
    mapRegion,
    worldSize,
    startingEra,
    matchDurationMinutes,
    goalAreaPercent,
    difficulty,
    playerCountryName,
    playerCountryCode,
    seed,
    diplomacyRandomnessEnabled,
    diplomacyRandomnessScale,
    negotiatedAllianceExits,
    allianceDurationSec,
    gameplayMode,
    advancedAIActivationThreshold,
    expansionDesign,
    expansionControls,
    economyTuning: sanitizeEconomyTuning(raw.economyTuning),
  };
}

export function loadSavedSettings(): SavedUserSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const config = sanitizeConfig(parsed.config);
        const soundMuted = typeof parsed.soundMuted === 'boolean' ? parsed.soundMuted : false;
        const gameSpeed = [1, 2, 3, 4].includes(parsed.gameSpeed) ? parsed.gameSpeed : 1;
        const autoExpand = typeof parsed.autoExpand === 'boolean' ? parsed.autoExpand : false;
        const sendPercent =
          typeof parsed.sendPercent === 'number' && Number.isFinite(parsed.sendPercent)
            ? Math.max(0.05, Math.min(1.0, parsed.sendPercent))
            : 0.1;
        const tickRateHz = sanitizeTickRateHz(parsed.tickRateHz);

        inMemorySettings = {
          config,
          soundMuted,
          gameSpeed,
          autoExpand,
          sendPercent,
          tickRateHz,
        };
        return inMemorySettings;
      }
    }
  } catch (err) {
    console.warn('Failed to load settings from localStorage, using memory/defaults:', err);
  }
  return inMemorySettings;
}

export function saveSettings(patch: Partial<SavedUserSettings>): SavedUserSettings {
  const current = loadSavedSettings();
  const nextConfig = patch.config ? sanitizeConfig({ ...current.config, ...patch.config }) : current.config;

  const next: SavedUserSettings = {
    config: nextConfig,
    soundMuted: typeof patch.soundMuted === 'boolean' ? patch.soundMuted : current.soundMuted,
    gameSpeed: patch.gameSpeed !== undefined && [1, 2, 3, 4].includes(patch.gameSpeed) ? patch.gameSpeed : current.gameSpeed,
    autoExpand: typeof patch.autoExpand === 'boolean' ? patch.autoExpand : current.autoExpand,
    sendPercent:
      typeof patch.sendPercent === 'number' && Number.isFinite(patch.sendPercent)
        ? Math.max(0.05, Math.min(1.0, patch.sendPercent))
        : current.sendPercent,
    tickRateHz: patch.tickRateHz !== undefined ? sanitizeTickRateHz(patch.tickRateHz, current.tickRateHz) : current.tickRateHz,
  };

  inMemorySettings = next;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch (err) {
    console.warn('Failed to save settings to localStorage:', err);
  }

  return next;
}

export function saveConfigPatch(
  patch: Partial<Omit<BlitzConfig, 'expansionControls' | 'economyTuning'>> & {
    expansionControls?: Partial<ExpansionControlsConfig>;
    economyTuning?: Partial<EconomyTuningConfig>;
  }
): BlitzConfig {
  const current = loadSavedSettings();
  const updated = saveSettings({
    config: {
      ...current.config,
      ...patch,
      expansionControls: patch.expansionControls
        ? { ...(current.config.expansionControls ?? DEFAULT_EXPANSION_CONTROLS), ...patch.expansionControls }
        : current.config.expansionControls,
      economyTuning: patch.economyTuning
        ? sanitizeEconomyTuning({ ...(current.config.economyTuning ?? DEFAULT_ECONOMY_TUNING), ...patch.economyTuning })
        : current.config.economyTuning,
    },
  });
  return updated.config;
}
