import React, { useMemo, useState } from 'react';
import {
  Castle,
  Crown,
  Flame,
  Globe2,
  Lock,
  Play,
  RotateCcw,
  ScrollText,
  Search,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import { EconomyTuningPanel } from '../EconomyTuningPanel';
import { ExpansionControlsPanel } from '../ExpansionControlsPanel';
import { DEFAULT_ECONOMY_TUNING, DEFAULT_EXPANSION_CONTROLS } from '../../config/blitzConfig';
import { getPlayableFantasyFactions } from '../../data/fantasy/factions';
import { FANTASY_MAPS } from '../../data/fantasy/maps';
import { FANTASY_CAMPAIGNS, FANTASY_SCENARIOS, FANTASY_SCENARIO_BY_ID } from '../../data/fantasy/scenarios';
import { deleteFantasySave, listFantasySaves, type FantasySaveEntry } from '../../engine/fantasy/fantasyStorage';
import type { DifficultyId, EconomyTuningConfig, ExpansionControlsConfig, WorldSizeId } from '../../types/blitz';
import type { FantasyConfig, FantasyMapId, FantasyUnlockState } from '../../types/fantasy';

interface FantasySetupProps {
  config: FantasyConfig;
  unlocks: FantasyUnlockState;
  loading?: boolean;
  onChangeConfig: (patch: Partial<FantasyConfig>) => void;
  onSwitchToClassic: () => void;
  onStart: (overrideConfig?: FantasyConfig) => void;
  onLoadSave: (entry: FantasySaveEntry) => void;
}

const DURATIONS: Array<{ value: number | null; label: string }> = [
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 60, label: '60m' },
  { value: 120, label: '120m' },
  { value: null, label: 'Unlimited' },
];

const DIFFICULTIES: Array<{ id: DifficultyId; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
  { id: 'adaptive', label: 'Adaptive' },
];

const SIZES: Array<{ id: WorldSizeId; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'standard', label: 'Standard' },
  { id: 'large', label: 'Large' },
  { id: 'huge', label: 'Huge' },
];

const SEND_PRESETS = [0.1, 0.25, 0.35, 0.5, 0.75, 1.0];

export const FantasySetup: React.FC<FantasySetupProps> = ({
  config,
  unlocks,
  loading = false,
  onChangeConfig,
  onSwitchToClassic,
  onStart,
  onLoadSave,
}) => {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [saves, setSaves] = useState<FantasySaveEntry[]>(() => listFantasySaves());
  const [showExpansion, setShowExpansion] = useState(false);

  const playableFactions = useMemo(() => getPlayableFantasyFactions(config.mapId), [config.mapId]);
  const selectedScenario = FANTASY_SCENARIO_BY_ID[config.scenarioId] ?? FANTASY_SCENARIOS[0];
  const isWinterScenario = config.scenarioId === 'winter_endgame';

  const filteredFactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return playableFactions.filter((f) => {
      if (tierFilter !== 'all' && f.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.region.toLowerCase().includes(q) ||
        f.capitalName.toLowerCase().includes(q) ||
        f.words.toLowerCase().includes(q)
      );
    });
  }, [playableFactions, search, tierFilter]);

  const selectedFaction =
    playableFactions.find((f) => f.id === config.playerFactionId) ?? playableFactions[0];

  const handleMapSelect = (mapId: FantasyMapId) => {
    const nextPool = getPlayableFantasyFactions(mapId);
    const stillValid = nextPool.some((f) => f.id === config.playerFactionId);
    onChangeConfig({
      mapId,
      playerFactionId: stillValid ? config.playerFactionId : nextPool[0]?.id ?? 'stark',
      activeFactionLimit: Math.min(config.activeFactionLimit, nextPool.length),
    });
  };

  const handleLaunchWinterQuick = () => {
    const nextCfg: FantasyConfig = {
      ...config,
      playMode: 'campaign',
      campaignId: 'winter_has_arrived',
      mapId: 'westeros',
      scenarioId: 'winter_endgame',
      playerFactionId: 'stark',
      supernaturalEnabled: true,
      winterSeverity: 'long_night',
    };
    onChangeConfig(nextCfg);
    onStart(nextCfg);
  };

  const handleDeleteSave = (id: string) => {
    deleteFantasySave(id);
    setSaves(listFantasySaves());
  };

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-y-auto overflow-x-hidden bg-[#0C0B0F] text-[#F1E8D2]">
      {/* Subtle medieval stone & golden glow backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 10%, rgba(180, 130, 50, 0.16), transparent 45%), radial-gradient(circle at 80% 90%, rgba(56, 120, 180, 0.12), transparent 48%)',
        }}
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-5">
        {/* Top Header + Universe Switcher */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8C6D3F]/35 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg border border-[#C9A255]/60 bg-[#1B1610] flex items-center justify-center shadow-lg">
              <Crown className="w-6 h-6 text-[#E6C068]" />
            </div>
            <div>
              <h1
                className="text-2xl sm:text-3xl font-bold tracking-wide text-[#F5E4B8]"
                style={{ fontFamily: '"Cinzel", serif' }}
              >
                World Conquest Blitz
              </h1>
              <p className="text-xs sm:text-sm text-[#B8A889]">
                Realm of Ice &amp; Fire · Fantasy Grand Strategy Edition
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-[#141216] border border-[#8C6D3F]/40 rounded-lg p-1">
            <button
              type="button"
              onClick={onSwitchToClassic}
              className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-[#C8BEA8] hover:text-white hover:bg-white/5 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Globe2 className="w-3.5 h-3.5" />
              Classic World
            </button>
            <button
              type="button"
              className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#8C6322] text-[#FFF4D6] shadow border border-[#E6C068]/40 flex items-center gap-1.5"
            >
              <Flame className="w-3.5 h-3.5" />
              Fantasy Mode
            </button>
          </div>
        </header>

        {/* Free Play vs Campaigns + AI Behaviour Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 bg-[#151318] border border-[#6C583B]/40 rounded-lg p-1">
            <button
              type="button"
              onClick={() => onChangeConfig({ playMode: 'free_play', campaignId: null })}
              className={`px-4 py-1.5 rounded text-xs font-semibold transition cursor-pointer ${
                config.playMode === 'free_play'
                  ? 'bg-[#2C2418] text-[#F5E4B8] border border-[#C9A255]/50'
                  : 'text-[#A89E8B] hover:text-[#F1E8D2]'
              }`}
            >
              Free Play
            </button>
            <button
              type="button"
              onClick={() => onChangeConfig({ playMode: 'campaign', campaignId: config.campaignId ?? 'seven_kingdoms' })}
              className={`px-4 py-1.5 rounded text-xs font-semibold transition cursor-pointer ${
                config.playMode === 'campaign'
                  ? 'bg-[#2C2418] text-[#F5E4B8] border border-[#C9A255]/50'
                  : 'text-[#A89E8B] hover:text-[#F1E8D2]'
              }`}
            >
              Campaigns (4)
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="text-[#B8A889]">AI Doctrine Engine:</span>
            <div className="flex items-center bg-[#151318] border border-[#6C583B]/40 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => onChangeConfig({ gameplayMode: 'classic' })}
                className={`px-3 py-1 rounded font-semibold transition cursor-pointer ${
                  config.gameplayMode === 'classic'
                    ? 'bg-[#7A5620] text-[#FFF4D6]'
                    : 'text-[#A89E8B] hover:text-white'
                }`}
              >
                Classic AI
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ gameplayMode: 'advanced' })}
                className={`px-3 py-1 rounded font-semibold transition cursor-pointer ${
                  config.gameplayMode === 'advanced'
                    ? 'bg-[#5B2C6F] text-[#F5E4FF]'
                    : 'text-[#A89E8B] hover:text-white'
                }`}
              >
                Advanced AI
              </button>
            </div>
          </div>
        </div>

        {/* Campaigns Grid (when Campaigns tab is selected) */}
        {config.playMode === 'campaign' && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {FANTASY_CAMPAIGNS.map((camp) => {
              const isWinter = camp.id === 'winter_has_arrived';
              const unlocked = !isWinter || unlocks.winterUnlocked;
              const selected = config.campaignId === camp.id;
              return (
                <div
                  key={camp.id}
                  onClick={() => {
                    onChangeConfig({
                      campaignId: camp.id,
                      mapId: camp.mapId,
                      scenarioId: camp.defaultScenarioId,
                      playerFactionId: camp.recommendedFactionId,
                      supernaturalEnabled: isWinter ? true : config.supernaturalEnabled,
                    });
                  }}
                  className={`rounded-xl border p-3.5 transition cursor-pointer flex flex-col justify-between gap-2.5 ${
                    selected
                      ? 'bg-[#221C14] border-[#E6C068]/75 shadow-[0_0_20px_rgba(201,162,85,0.18)]'
                      : 'bg-[#141216]/90 border-[#5B4B34]/45 hover:border-[#C9A255]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#F5E4B8]" style={{ fontFamily: '"Cinzel", serif' }}>
                        {camp.name}
                      </h3>
                      {isWinter ? (
                        unlocked ? (
                          <Snowflake className="w-4 h-4 text-sky-300 shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-sky-400/70 shrink-0" />
                        )
                      ) : camp.id === 'age_of_dragons' ? (
                        <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Castle className="w-4 h-4 text-[#E6C068] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#D4B97B] mt-0.5">{camp.subtitle}</p>
                    <p className="text-[11px] text-[#B8A889] mt-1.5 leading-relaxed">{camp.description}</p>
                  </div>

                  <div className="space-y-1.5 border-t border-[#6C583B]/30 pt-2">
                    <ul className="text-[10px] text-[#C8BEA8] space-y-0.5 list-disc pl-3.5">
                      {camp.objectives.map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                    {isWinter && !unlocked && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLaunchWinterQuick();
                        }}
                        className="mt-1.5 w-full py-1.5 rounded bg-sky-900/60 hover:bg-sky-800/80 border border-sky-400/50 text-[11px] font-semibold text-sky-100 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Snowflake className="w-3.5 h-3.5" />
                        Launch Late-Game Preset Now
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Main 3-Column Setup Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: Map Selection & Scenario (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">Select Realm Map</h2>
              <div className="grid grid-cols-2 gap-3">
                {(['westeros', 'known_world'] as FantasyMapId[]).map((mid) => {
                  const meta = FANTASY_MAPS[mid];
                  const active = config.mapId === mid;
                  return (
                    <button
                      key={mid}
                      type="button"
                      onClick={() => handleMapSelect(mid)}
                      className={`rounded-lg border p-2 text-left transition cursor-pointer flex flex-col gap-1.5 ${
                        active
                          ? 'bg-[#261F15] border-[#E6C068] shadow-[0_0_16px_rgba(230,192,104,0.2)]'
                          : 'bg-[#100E12] border-[#5B4B34]/40 hover:border-[#C9A255]/55'
                      }`}
                    >
                      <div className="w-full h-32 rounded overflow-hidden bg-[#0D1A2B] flex items-center justify-center border border-slate-700/60">
                        <img
                          src={meta.previewAssetUrl}
                          alt={meta.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="text-xs font-bold text-[#F5E4B8]">{meta.name}</div>
                      <div className="text-[10px] text-[#9E937E] leading-tight font-mono">
                        {mid === 'westeros' ? 'Portrait' : 'Wide'} {meta.dimsBySize[config.worldSize].width}×
                        {meta.dimsBySize[config.worldSize].height}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-[#8E826D] italic">
                Geography adapted from Adam Whitehead (Atlas of Ice and Fire, 2019). Clean terrain masks rendered live in-engine.
              </p>
            </section>

            {/* Scenario Selector */}
            <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">Historical Era / Scenario</h2>
                <span className="text-[10px] font-mono text-[#E6C068]">{selectedScenario.yearLabel}</span>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {FANTASY_SCENARIOS.map((sc) => {
                  const active = config.scenarioId === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() =>
                        onChangeConfig({
                          scenarioId: sc.id,
                          supernaturalEnabled: sc.winterEnabledByDefault ? true : config.supernaturalEnabled,
                          winterSeverity: sc.id === 'winter_endgame' ? 'long_night' : config.winterSeverity,
                        })
                      }
                      className={`w-full text-left rounded-lg border px-3 py-2 transition cursor-pointer ${
                        active
                          ? 'bg-[#261F15] border-[#E6C068]/75'
                          : 'bg-[#100E12] border-[#5B4B34]/35 hover:border-[#C9A255]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F5E4B8]">{sc.name}</span>
                        <span className="text-[10px] text-[#C9A255] font-mono">{sc.yearLabel}</span>
                      </div>
                      <p className="text-[10px] text-[#9E937E] mt-0.5 leading-snug">{sc.description}</p>
                    </button>
                  );
                })}
              </div>
              {selectedScenario.fixedSettingsNote && (
                <div className="text-[10px] text-sky-200 bg-sky-950/50 border border-sky-500/35 rounded px-2.5 py-1.5">
                  {selectedScenario.fixedSettingsNote}
                </div>
              )}
            </section>

            {/* Saved Fantasy Campaigns */}
            {saves.length > 0 && (
              <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">Saved Fantasy Realms</h2>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {saves.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 bg-[#100E12] border border-[#5B4B34]/40 rounded px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#F5E4B8] truncate">{s.label}</div>
                        <div className="text-[9px] text-[#8E826D] uppercase">
                          {s.mapId} · {s.playerFactionId} · Phase {s.winterPhase}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLoadSave(s)}
                          className="px-2 py-1 rounded bg-[#7A5620] hover:bg-[#936829] text-[10px] font-semibold text-[#FFF4D6] cursor-pointer"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSave(s.id)}
                          className="p-1 rounded text-[#9E937E] hover:text-red-400 cursor-pointer"
                          title="Delete save"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* CENTER: Searchable House / Faction Picker (4 cols) */}
          <div className="lg:col-span-4 flex flex-col bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">
                Choose House or Realm ({filteredFactions.length})
              </h2>
              <span className="text-[10px] text-[#9E937E]">{playableFactions.length} playable</span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E826D] absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search house, capital, words..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0D0B0F] border border-[#5B4B34]/50 text-xs text-[#F5E4B8] placeholder-[#6E6454] focus:outline-none focus:border-[#E6C068]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                ['all', 'All'],
                ['great_house', 'Great'],
                ['lesser_house', 'Lesser'],
                ['free_city', 'Free Cities'],
                ['empire', 'Empires'],
                ['order', 'Orders'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTierFilter(id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    tierFilter === id
                      ? 'bg-[#8C6322] text-[#FFF4D6]'
                      : 'bg-[#1D1916] text-[#A89E8B] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[360px] pr-1">
              {filteredFactions.map((f) => {
                const active = f.id === config.playerFactionId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChangeConfig({ playerFactionId: f.id })}
                    className={`w-full text-left rounded-lg border p-2 transition cursor-pointer flex items-center gap-2.5 ${
                      active
                        ? 'bg-[#282016] border-[#E6C068]'
                        : 'bg-[#0F0D11] border-[#4A3E2C]/35 hover:border-[#C9A255]/55'
                    }`}
                  >
                    <div
                      className="w-8 h-9 rounded-b-lg border border-white/25 flex items-center justify-center text-[10px] font-bold shrink-0"
                      style={{ backgroundColor: f.color, color: '#fff', fontFamily: '"Cinzel", serif' }}
                    >
                      {f.code.slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F5E4B8] truncate">{f.name}</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/40 text-[#D4B97B] border border-[#6C583B]/30 shrink-0">
                          {f.difficultyLabel}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#9E937E] truncate">
                        {f.capitalName} · <span className="italic">{f.words}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedFaction && (
              <div className="bg-[#1A1510] border border-[#C9A255]/45 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#F5E4B8]" style={{ fontFamily: '"Cinzel", serif' }}>
                    {selectedFaction.name}
                  </span>
                  <span className="text-[10px] font-mono text-[#E6C068]">Prestige {selectedFaction.startingPrestige}</span>
                </div>
                <p className="text-[11px] italic text-[#D4B97B]">“{selectedFaction.words}”</p>
                <div className="text-[10px] text-[#C8BEA8]">
                  <Swords className="w-3 h-3 inline mr-1 text-amber-400" />
                  {selectedFaction.militaryNote}
                </div>
                <div className="text-[10px] text-[#C8BEA8]">
                  <Shield className="w-3 h-3 inline mr-1 text-emerald-400" />
                  {selectedFaction.economyNote}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Match Rules + Fantasy Options + Start (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">Rules &amp; Victory Settings</h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-[#A89E8B] mb-1">Map Detail</label>
                  <select
                    value={config.worldSize}
                    onChange={(e) => onChangeConfig({ worldSize: e.target.value as WorldSizeId })}
                    className="w-full rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1.5 text-xs text-[#F5E4B8]"
                  >
                    {SIZES.map((s) => {
                      const d = FANTASY_MAPS[config.mapId].dimsBySize[s.id];
                      return (
                        <option key={s.id} value={s.id}>
                          {s.label} ({d.width}×{d.height})
                        </option>
                      );
                    })}
                  </select>
                  {(config.worldSize === 'large' || config.worldSize === 'huge') && (
                    <div className="text-[9px] text-amber-300/80 mt-0.5 leading-tight">
                      High-density continental grid (~110–170 MB RAM).
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] text-[#A89E8B] mb-1">AI Difficulty</label>
                  <select
                    value={config.difficulty}
                    onChange={(e) => onChangeConfig({ difficulty: e.target.value as DifficultyId })}
                    className="w-full rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1.5 text-xs text-[#F5E4B8]"
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-[#A89E8B] mb-1">
                  <span>Fantasy Expansion Pacing</span>
                  <span className="font-mono text-[#E6C068]">
                    {(config.fantasyExpansionPace ?? 0.45).toFixed(2)}× ·{' '}
                    {(config.fantasyExpansionPace ?? 0.45) <= 0.35
                      ? 'Grand Epic'
                      : (config.fantasyExpansionPace ?? 0.45) <= 0.65
                      ? 'Monumental'
                      : (config.fantasyExpansionPace ?? 0.45) <= 1.1
                      ? 'Balanced'
                      : 'Fast Blitz'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.0}
                  step={0.05}
                  value={config.fantasyExpansionPace ?? 0.45}
                  onChange={(e) => onChangeConfig({ fantasyExpansionPace: Number(e.target.value) })}
                  className="w-full accent-[#E6C068]"
                />
                <div className="flex justify-between text-[9px] text-[#8E826D] mt-0.5">
                  <span>0.15× Grand Epic</span>
                  <span>0.45× Default</span>
                  <span>2.0× Blitz</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-[#A89E8B] mb-1">
                  <span>Duration</span>
                  <span>{config.matchDurationMinutes ? `${config.matchDurationMinutes} min` : 'Unlimited'}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {DURATIONS.map((d) => (
                    <button
                      key={String(d.value)}
                      type="button"
                      onClick={() => onChangeConfig({ matchDurationMinutes: d.value })}
                      className={`py-1 rounded text-[10px] font-semibold cursor-pointer ${
                        config.matchDurationMinutes === d.value
                          ? 'bg-[#8C6322] text-[#FFF4D6]'
                          : 'bg-[#0D0B0F] text-[#A89E8B] border border-[#4A3E2C]/35'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-[#A89E8B] mb-1">
                  <span>Victory Area Goal</span>
                  <span className="font-mono text-[#E6C068]">{config.goalAreaPercent}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={config.goalAreaPercent}
                  onChange={(e) => onChangeConfig({ goalAreaPercent: Number(e.target.value) })}
                  className="w-full accent-[#E6C068]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-[#A89E8B] mb-1">
                  <span>Active Factions</span>
                  <span className="font-mono text-[#E6C068]">{config.activeFactionLimit}</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={Math.max(12, playableFactions.length)}
                  step={1}
                  value={Math.min(config.activeFactionLimit, playableFactions.length)}
                  onChange={(e) => onChangeConfig({ activeFactionLimit: Number(e.target.value) })}
                  className="w-full accent-[#E6C068]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] text-[#A89E8B] mb-1">
                  <span>Default Troop Send %</span>
                  <span className="font-mono text-[#E6C068]">{Math.round(config.sendPercent * 100)}%</span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {SEND_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onChangeConfig({ sendPercent: p })}
                      className={`py-1 rounded text-[10px] font-mono cursor-pointer ${
                        Math.abs(config.sendPercent - p) < 0.01
                          ? 'bg-[#8C6322] text-[#FFF4D6]'
                          : 'bg-[#0D0B0F] text-[#A89E8B] border border-[#4A3E2C]/35'
                      }`}
                    >
                      {Math.round(p * 100)}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center gap-2 cursor-pointer text-[#C8BEA8]">
                  <input
                    type="checkbox"
                    checked={config.autoExpand}
                    onChange={(e) => onChangeConfig({ autoExpand: e.target.checked })}
                    className="accent-[#E6C068]"
                  />
                  Auto-Expand
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#C8BEA8]">
                  <input
                    type="checkbox"
                    checked={config.negotiatedAllianceExits}
                    onChange={(e) => onChangeConfig({ negotiatedAllianceExits: e.target.checked })}
                    className="accent-[#E6C068]"
                  />
                  Negotiated Exits
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#C8BEA8]">
                  <input
                    type="checkbox"
                    checked={config.diplomacyRandomnessEnabled}
                    onChange={(e) => onChangeConfig({ diplomacyRandomnessEnabled: e.target.checked })}
                    className="accent-[#E6C068]"
                  />
                  Diplo Unpredictability
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#C8BEA8]">
                  <input
                    type="checkbox"
                    checked={config.reputationEffectsEnabled}
                    onChange={(e) => onChangeConfig({ reputationEffectsEnabled: e.target.checked })}
                    className="accent-[#E6C068]"
                  />
                  House Prestige Effects
                </label>
              </div>
            </section>

            {/* Fantasy-Specific Systems */}
            <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#D4B97B]">Realm Simulation Systems</h2>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Royal Taxes</label>
                  <select
                    value={config.royalTaxDifficulty}
                    onChange={(e) => onChangeConfig({ royalTaxDifficulty: e.target.value as FantasyConfig['royalTaxDifficulty'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8]"
                  >
                    <option value="lenient">Lenient</option>
                    <option value="standard">Standard</option>
                    <option value="harsh">Harsh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Supply Logistics</label>
                  <select
                    value={config.supplyDifficulty}
                    onChange={(e) => onChangeConfig({ supplyDifficulty: e.target.value as FantasyConfig['supplyDifficulty'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8]"
                  >
                    <option value="forgiving">Forgiving</option>
                    <option value="standard">Standard</option>
                    <option value="brutal">Brutal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Winter Severity</label>
                  <select
                    value={config.winterSeverity}
                    disabled={isWinterScenario}
                    onChange={(e) => onChangeConfig({ winterSeverity: e.target.value as FantasyConfig['winterSeverity'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8] disabled:opacity-50"
                  >
                    <option value="mild">Mild</option>
                    <option value="harsh">Harsh</option>
                    <option value="long_night">Long Night</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Siege Realism</label>
                  <select
                    value={config.siegeRealism}
                    onChange={(e) => onChangeConfig({ siegeRealism: e.target.value as FantasyConfig['siegeRealism'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8]"
                  >
                    <option value="blitz">Fast Blitz</option>
                    <option value="balanced">Balanced</option>
                    <option value="realistic">Realistic</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Dragons</label>
                  <select
                    value={config.dragonAvailability}
                    onChange={(e) => onChangeConfig({ dragonAvailability: e.target.value as FantasyConfig['dragonAvailability'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8]"
                  >
                    <option value="none">Disabled</option>
                    <option value="scenario_default">Scenario Default</option>
                    <option value="supreme_power">Late-Era Only</option>
                    <option value="abundant">Abundant Eggs</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9E937E]">Starting Diplomacy</label>
                  <select
                    value={config.startingDiplomacy}
                    onChange={(e) => onChangeConfig({ startingDiplomacy: e.target.value as FantasyConfig['startingDiplomacy'] })}
                    className="w-full mt-0.5 rounded bg-[#0D0B0F] border border-[#5B4B34]/50 px-2 py-1 text-[11px] text-[#F5E4B8]"
                  >
                    <option value="scenario">Historical</option>
                    <option value="peaceful">Peaceful</option>
                    <option value="total_war">Total War</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#C8BEA8] pt-1">
                <input
                  type="checkbox"
                  checked={isWinterScenario ? true : config.supernaturalEnabled}
                  disabled={isWinterScenario}
                  onChange={(e) => onChangeConfig({ supernaturalEnabled: e.target.checked })}
                  className="accent-sky-400"
                />
                <Snowflake className="w-3.5 h-3.5 text-sky-300" />
                Enable White Walkers &amp; Winter Endgame
              </label>
            </section>

            {/* Launch Button */}
            <button
              type="button"
              disabled={loading}
              onClick={() => onStart()}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#8C6322] via-[#B88936] to-[#8C6322] hover:brightness-110 text-[#120D05] font-bold text-sm tracking-wider uppercase shadow-[0_6px_28px_rgba(201,162,85,0.3)] border border-[#F5E4B8]/50 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              style={{ fontFamily: '"Cinzel", serif' }}
            >
              <Play className="w-4 h-4 fill-current" />
              {loading ? 'Preparing Realm Map...' : `Begin Reign as ${selectedFaction?.shortName ?? 'House'}`}
            </button>
          </div>
        </div>

        {/* Dedicated Pre-Game Economy, Growth & Reinforcement Sliders Section */}
        <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl p-4">
          <EconomyTuningPanel
            theme="fantasy"
            tuning={config.economyTuning ?? DEFAULT_ECONOMY_TUNING}
            onChange={(key: keyof EconomyTuningConfig, val: number) =>
              onChangeConfig({
                economyTuning: { ...(config.economyTuning ?? DEFAULT_ECONOMY_TUNING), [key]: val },
              })
            }
            onReset={() => onChangeConfig({ economyTuning: { ...DEFAULT_ECONOMY_TUNING } })}
          />
        </section>

        {/* Full Preserved 12 Expansion Designs & 7 Expansion Controls Sliders */}
        <section className="bg-[#141216]/95 border border-[#6C583B]/45 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowExpansion((v) => !v)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-[#D4B97B] hover:bg-white/5 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5" />
              Expansion Designs (12) &amp; Live Wave Controls (7 Sliders)
            </span>
            <span className="text-[10px] font-mono text-[#A89E8B]">{showExpansion ? 'Hide' : 'Expand'}</span>
          </button>
          {showExpansion && (
            <div className="p-4 border-t border-[#6C583B]/30">
              <ExpansionControlsPanel
                design={config.expansionDesign}
                controls={config.expansionControls}
                onChangeDesign={(id) => onChangeConfig({ expansionDesign: id })}
                onChangeControl={(key: keyof ExpansionControlsConfig, val: number) =>
                  onChangeConfig({ expansionControls: { ...config.expansionControls, [key]: val } })
                }
                onResetControls={() => onChangeConfig({ expansionControls: { ...DEFAULT_EXPANSION_CONTROLS } })}
              />
            </div>
          )}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#7E7463] pb-3">
          <span className="flex items-center gap-1.5">
            <ScrollText className="w-3 h-3" />
            Maps adapted from Adam Whitehead&apos;s 2019 <em>Atlas of Ice and Fire</em> · Clean terrain masks extracted locally.
          </span>
          <span className="flex items-center gap-2">
            Best Westeros: {unlocks.bestWesterosPct.toFixed(0)}% · Known World: {unlocks.bestKnownWorldPct.toFixed(0)}%
            {unlocks.winterUnlocked && <span className="text-sky-300 font-semibold">· Winter Unlocked</span>}
          </span>
        </footer>
      </div>
    </div>
  );
};
