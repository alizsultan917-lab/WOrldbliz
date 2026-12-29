import type { CareerStats, GameSnapshot } from '../types/game';

const SAVES_KEY = 'wcb_saves_v1';
const STATS_KEY = 'wcb_career_v1';

export interface SavedGameEntry {
  id: string;
  label: string;
  savedAt: string;
  mapRegion: string;
  worldSize: string;
  era: string;
  playerName: string;
  dateLabel: string;
  snapshot: GameSnapshot;
}

export function listSaves(): SavedGameEntry[] {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGame(snapshot: GameSnapshot, customLabel?: string): SavedGameEntry {
  const saves = listSaves();
  const label = customLabel?.trim() || snapshot.label;
  const entry: SavedGameEntry = {
    id: `save_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    label,
    savedAt: new Date().toISOString(),
    mapRegion: snapshot.config.mapRegion,
    worldSize: snapshot.config.worldSize,
    era: snapshot.config.startingEra,
    playerName:
      snapshot.config.playerCountryId === 'SPECTATOR'
        ? 'Spectator'
        : snapshot.nations[snapshot.config.playerCountryId]?.name || 'Nation',
    dateLabel: `${snapshot.gameYear < 0 ? Math.abs(Math.floor(snapshot.gameYear)) + ' BCE' : Math.floor(snapshot.gameYear) + ' CE'}`,
    snapshot: { ...snapshot, label },
  };
  const updated = [entry, ...saves].slice(0, 12);
  try {
    localStorage.setItem(SAVES_KEY, JSON.stringify(updated));
  } catch {
    // If quota is tight, keep only the newest 4 saves
    localStorage.setItem(SAVES_KEY, JSON.stringify(updated.slice(0, 4)));
  }
  return entry;
}

export function deleteSave(id: string): void {
  const updated = listSaves().filter((s) => s.id !== id);
  localStorage.setItem(SAVES_KEY, JSON.stringify(updated));
}

export function renameSave(id: string, newLabel: string): void {
  const updated = listSaves().map((s) =>
    s.id === id ? { ...s, label: newLabel.trim() || s.label } : s
  );
  localStorage.setItem(SAVES_KEY, JSON.stringify(updated));
}

export function exportSaveJson(entry: SavedGameEntry): void {
  const blob = new Blob([JSON.stringify(entry.snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `world-conquest-${entry.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function getCareerStats(): CareerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    totalProvincesCaptured: 0,
    totalBattlesWon: 0,
    highestAreaPercent: 0,
    xp: 0,
    level: 1,
  };
}

export function recordMatchResult(
  won: boolean,
  provincesCaptured: number,
  battlesWon: number,
  areaPercent: number
): CareerStats {
  const prev = getCareerStats();
  const xpGain = won ? 320 : 110 + provincesCaptured * 12;
  const xp = prev.xp + xpGain;
  const next: CareerStats = {
    matchesPlayed: prev.matchesPlayed + 1,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (won ? 0 : 1),
    totalProvincesCaptured: prev.totalProvincesCaptured + provincesCaptured,
    totalBattlesWon: prev.totalBattlesWon + battlesWon,
    highestAreaPercent: Math.max(prev.highestAreaPercent, Math.round(areaPercent * 10) / 10),
    xp,
    level: 1 + Math.floor(xp / 500),
  };
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
