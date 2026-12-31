/**
 * Separate persistent settings, campaign unlock state, and versioned save slots
 * for Fantasy Mode. Never touches Classic Blitz settings or saves!
 */

import { DEFAULT_ECONOMY_TUNING, DEFAULT_EXPANSION_CONTROLS, sanitizeEconomyTuning } from '../../config/blitzConfig';
import type {
  FantasyConfig,
  FantasyMapLayerId,
  FantasySavedSettings,
  FantasySaveSnapshot,
  FantasyUnlockState,
} from '../../types/fantasy';

export const FANTASY_SETTINGS_KEY = 'wcb_fantasy_settings_v1';
export const FANTASY_SAVES_KEY = 'wcb_fantasy_saves_v1';

export const DEFAULT_FANTASY_LAYERS: Record<FantasyMapLayerId, boolean> = {
  political: true,
  terrain: true,
  houses: true,
  military: true,
  naval: true,
  resources: false,
  fortifications: true,
  trade: false,
  supply: false,
  diplomacy: false,
  dragons: true,
  winter_threat: true,
};

export const DEFAULT_FANTASY_CONFIG: FantasyConfig = {
  universeMode: 'fantasy',
  playMode: 'free_play',
  campaignId: null,
  mapId: 'westeros',
  scenarioId: 'war_of_five_kings',
  worldSize: 'standard',
  gameplayMode: 'classic',
  difficulty: 'normal',
  matchDurationMinutes: 60,
  goalAreaPercent: 75,
  playerFactionId: 'stark',
  seed: 300101,
  diplomacyRandomnessEnabled: true,
  diplomacyRandomnessScale: 1.0,
  negotiatedAllianceExits: true,
  expansionDesign: 'balanced_tide',
  expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
  autoExpand: false,
  sendPercent: 0.25,
  reputationEffectsEnabled: true,
  royalTaxDifficulty: 'standard',
  supplyDifficulty: 'standard',
  winterSeverity: 'harsh',
  siegeRealism: 'balanced',
  supernaturalEnabled: true,
  dragonAvailability: 'scenario_default',
  startingPrestigeMode: 'historical',
  historicalAccuracy: 'historical',
  startingDiplomacy: 'scenario',
  activeFactionLimit: 36,
  fantasyExpansionPace: 0.45,
  economyTuning: { ...DEFAULT_ECONOMY_TUNING },
};

export const DEFAULT_FANTASY_UNLOCKS: FantasyUnlockState = {
  winterUnlocked: false,
  bestWesterosPct: 0,
  bestKnownWorldPct: 0,
  completedCampaigns: [],
};

export function loadFantasySettings(): FantasySavedSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FANTASY_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FantasySavedSettings>;
        const rawPace = Number(parsed.config?.fantasyExpansionPace);
        return {
          config: {
            ...DEFAULT_FANTASY_CONFIG,
            ...(parsed.config ?? {}),
            fantasyExpansionPace: Number.isFinite(rawPace) ? Math.max(0.15, Math.min(2.0, rawPace)) : DEFAULT_FANTASY_CONFIG.fantasyExpansionPace,
            expansionControls: {
              ...DEFAULT_EXPANSION_CONTROLS,
              ...(parsed.config?.expansionControls ?? {}),
            },
            economyTuning: sanitizeEconomyTuning(parsed.config?.economyTuning),
          },
          soundMuted: typeof parsed.soundMuted === 'boolean' ? parsed.soundMuted : false,
          gameSpeed: [1, 2, 3, 4].includes(Number(parsed.gameSpeed)) ? Number(parsed.gameSpeed) : 1,
          activeLayers: { ...DEFAULT_FANTASY_LAYERS, ...(parsed.activeLayers ?? {}) },
          unlocks: { ...DEFAULT_FANTASY_UNLOCKS, ...(parsed.unlocks ?? {}) },
        };
      }
    }
  } catch (err) {
    console.warn('Failed to load fantasy settings:', err);
  }
  return {
    config: {
      ...DEFAULT_FANTASY_CONFIG,
      expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
      economyTuning: { ...DEFAULT_ECONOMY_TUNING },
    },
    soundMuted: false,
    gameSpeed: 1,
    activeLayers: { ...DEFAULT_FANTASY_LAYERS },
    unlocks: { ...DEFAULT_FANTASY_UNLOCKS },
  };
}

export function saveFantasySettings(patch: Partial<FantasySavedSettings>): FantasySavedSettings {
  const cur = loadFantasySettings();
  const next: FantasySavedSettings = {
    config: patch.config
      ? {
          ...cur.config,
          ...patch.config,
          expansionControls: {
            ...cur.config.expansionControls,
            ...(patch.config.expansionControls ?? {}),
          },
          economyTuning: sanitizeEconomyTuning({
            ...cur.config.economyTuning,
            ...(patch.config.economyTuning ?? {}),
          }),
        }
      : cur.config,
    soundMuted: typeof patch.soundMuted === 'boolean' ? patch.soundMuted : cur.soundMuted,
    gameSpeed: patch.gameSpeed !== undefined ? patch.gameSpeed : cur.gameSpeed,
    activeLayers: patch.activeLayers ? { ...cur.activeLayers, ...patch.activeLayers } : cur.activeLayers,
    unlocks: patch.unlocks ? { ...cur.unlocks, ...patch.unlocks } : cur.unlocks,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FANTASY_SETTINGS_KEY, JSON.stringify(next));
    }
  } catch (err) {
    console.warn('Failed to persist fantasy settings:', err);
  }
  return next;
}

export function recordFantasyProgress(mapId: 'westeros' | 'known_world', pct: number, completedCampaign?: FantasyConfig['campaignId']): FantasyUnlockState {
  const cur = loadFantasySettings().unlocks;
  const bestWesterosPct = mapId === 'westeros' ? Math.max(cur.bestWesterosPct, pct) : cur.bestWesterosPct;
  const bestKnownWorldPct = mapId === 'known_world' ? Math.max(cur.bestKnownWorldPct, pct) : cur.bestKnownWorldPct;
  const winterUnlocked = cur.winterUnlocked || bestWesterosPct >= 70 || bestKnownWorldPct >= 70;
  const completedCampaigns =
    completedCampaign && !cur.completedCampaigns.includes(completedCampaign)
      ? [...cur.completedCampaigns, completedCampaign]
      : cur.completedCampaigns;
  return saveFantasySettings({
    unlocks: { winterUnlocked, bestWesterosPct, bestKnownWorldPct, completedCampaigns },
  }).unlocks;
}

// ═══ COMPACT RLE ENCODING FOR INT16 OWNER GRID ═══
export function encodeOwnerGridRle(grid: Int16Array): string {
  if (grid.length === 0) return '';
  const parts: string[] = [];
  let prev = grid[0];
  let count = 1;
  for (let i = 1; i < grid.length; i++) {
    const v = grid[i];
    if (v === prev) {
      count++;
    } else {
      parts.push(count === 1 ? `${prev}` : `${prev}:${count}`);
      prev = v;
      count = 1;
    }
  }
  parts.push(count === 1 ? `${prev}` : `${prev}:${count}`);
  return parts.join(',');
}

export function decodeOwnerGridRle(rle: string, expectedLen: number): Int16Array {
  const out = new Int16Array(expectedLen);
  if (!rle) return out;
  let pos = 0;
  const parts = rle.split(',');
  for (let i = 0; i < parts.length && pos < expectedLen; i++) {
    const token = parts[i];
    const sep = token.indexOf(':');
    if (sep < 0) {
      out[pos++] = Number(token);
    } else {
      const val = Number(token.slice(0, sep));
      const cnt = Number(token.slice(sep + 1));
      const end = Math.min(expectedLen, pos + cnt);
      for (let k = pos; k < end; k++) out[k] = val;
      pos = end;
    }
  }
  return out;
}

export interface FantasySaveEntry {
  id: string;
  label: string;
  savedAt: string;
  mapId: string;
  scenarioId: string;
  playerFactionId: string;
  winterPhase: number;
  snapshot: FantasySaveSnapshot;
}

export function listFantasySaves(): FantasySaveEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(FANTASY_SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFantasyGameWithStatus(snapshot: FantasySaveSnapshot): {
  entry: FantasySaveEntry | null;
  warning?: string;
} {
  const entry: FantasySaveEntry = {
    id: `fsave_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    label: snapshot.label,
    savedAt: snapshot.savedAt,
    mapId: snapshot.config.mapId,
    scenarioId: snapshot.config.scenarioId,
    playerFactionId: snapshot.config.playerFactionId,
    winterPhase: snapshot.winterThreat.phase,
    snapshot,
  };
  const updated = [entry, ...listFantasySaves()].slice(0, 8);
  try {
    window.localStorage.setItem(FANTASY_SAVES_KEY, JSON.stringify(updated));
    return { entry };
  } catch {
    try {
      window.localStorage.setItem(FANTASY_SAVES_KEY, JSON.stringify(updated.slice(0, 2)));
      return {
        entry,
        warning: 'Browser storage was nearly full, so older Fantasy saves were trimmed to keep this high-res save.',
      };
    } catch {
      return {
        entry: null,
        warning: 'Browser storage quota exceeded for this map resolution. Delete older saves or use Compact/Standard size.',
      };
    }
  }
}

export function saveFantasyGame(snapshot: FantasySaveSnapshot): FantasySaveEntry {
  const { entry } = saveFantasyGameWithStatus(snapshot);
  return (
    entry ?? {
      id: `fsave_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      label: snapshot.label,
      savedAt: snapshot.savedAt,
      mapId: snapshot.config.mapId,
      scenarioId: snapshot.config.scenarioId,
      playerFactionId: snapshot.config.playerFactionId,
      winterPhase: snapshot.winterThreat.phase,
      snapshot,
    }
  );
}

export function deleteFantasySave(id: string): void {
  const updated = listFantasySaves().filter((s) => s.id !== id);
  try {
    window.localStorage.setItem(FANTASY_SAVES_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}
