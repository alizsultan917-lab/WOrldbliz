import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Globe2, HelpCircle, Infinity as InfinityIcon, Search, Shield, Swords, Target } from 'lucide-react';
import { DEFAULT_EXPANSION_CONTROLS } from '../config/blitzConfig';
import { BLITZ_COUNTRIES } from '../data/blitzCountries';
import { BLITZ_ERAS, ERA_ORDER } from '../data/blitzEras';
import { loadSavedSettings, saveConfigPatch } from '../utils/settingsStorage';
import { ExpansionControlsPanel } from './ExpansionControlsPanel';
import type { BlitzConfig, DifficultyId, EraId, ExpansionControlsConfig, ExpansionDesignId, MapRegionId, WorldSizeId } from '../types/blitz';

interface BlitzSetupProps {
  onLaunch: (config: BlitzConfig) => void;
  onShowHelp: () => void;
}

export const BlitzSetup: React.FC<BlitzSetupProps> = ({ onLaunch, onShowHelp }) => {
  const [config, setConfig] = useState<BlitzConfig>(() => loadSavedSettings().config);
  const [search, setSearch] = useState('');

  useEffect(() => {
    saveConfigPatch(config);
  }, [config]);

  const availableCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return BLITZ_COUNTRIES.filter((c) => {
      if (config.mapRegion === 'asia' && !c.inAsia) return false;
      if (config.mapRegion === 'europe' && !c.inEurope) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [config.mapRegion, search]);

  const setRegion = (region: MapRegionId) => {
    const first =
      region === 'asia'
        ? BLITZ_COUNTRIES.find((c) => c.code === 'IN') || BLITZ_COUNTRIES[0]
        : region === 'europe'
        ? BLITZ_COUNTRIES.find((c) => c.code === 'FR') || BLITZ_COUNTRIES[0]
        : BLITZ_COUNTRIES.find((c) => c.code === 'US') || BLITZ_COUNTRIES[0];
    setConfig((prev) => ({
      ...prev,
      mapRegion: region,
      playerCountryCode: first.code,
      playerCountryName: first.name,
    }));
  };

  return (
    <div className="w-screen h-screen bg-[#0F2749] text-slate-100 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-5xl max-h-[94vh] bg-[#111E33] border border-slate-700/80 rounded-lg shadow-2xl overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-700/80 flex items-center justify-between bg-[#0D1829] sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <Globe2 className="w-6 h-6 text-[#F3C63F]" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">World Conquest Blitz</h1>
              <p className="text-xs text-slate-400">Real-world nations · 1.5× high-density frontier · 3 historical ages</p>
            </div>
          </div>
          <button
            onClick={onShowHelp}
            className="px-3 py-1.5 rounded border border-slate-600 text-xs text-slate-200 hover:border-[#F3C63F] flex items-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            How to play
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-5 sm:p-6">
          {/* Left settings */}
          <div className="flex flex-col gap-4">
            {/* Gameplay Mode */}
            <div>
              <div className="text-xs font-semibold text-slate-200 mb-2">Gameplay Mode</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setConfig((p) => ({ ...p, gameplayMode: 'classic' }))}
                  className={`p-2.5 rounded border text-left cursor-pointer transition-colors ${
                    (config.gameplayMode ?? 'classic') === 'classic'
                      ? 'bg-[#2B5D9E] border-[#F3C63F] text-white'
                      : 'bg-[#0C1628] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-between">
                    <span>Classic Blitz</span>
                    {(config.gameplayMode ?? 'classic') === 'classic' && (
                      <span className="text-[9px] font-mono-num uppercase text-[#F3C63F]">Selected</span>
                    )}
                  </div>
                  <p className="text-[10px] leading-snug text-slate-300/90 mt-1">
                    Original Blitz pacing, expansion, and classic AI behaviour.
                  </p>
                </button>
                <button
                  onClick={() => setConfig((p) => ({ ...p, gameplayMode: 'advanced' }))}
                  className={`p-2.5 rounded border text-left cursor-pointer transition-colors ${
                    config.gameplayMode === 'advanced'
                      ? 'bg-[#1D4E56] border-[#34D399] text-white'
                      : 'bg-[#0C1628] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-between">
                    <span>Advanced Blitz</span>
                    {config.gameplayMode === 'advanced' && (
                      <span className="text-[9px] font-mono-num uppercase text-[#34D399]">Selected</span>
                    )}
                  </div>
                  <p className="text-[10px] leading-snug text-slate-300/90 mt-1">
                    Intelligent world: nations plan wars, defend borders, and form coalitions.
                  </p>
                </button>
              </div>
            </div>

            {/* Map Region */}
            <div>
              <div className="text-xs font-semibold text-slate-200 mb-2">Map Theater</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['world', 'World'],
                    ['asia', 'Asia'],
                    ['europe', 'Europe'],
                    ['procedural', 'Custom'],
                  ] as [MapRegionId, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setRegion(id)}
                    className={`py-2 px-2 rounded border text-xs font-semibold cursor-pointer ${
                      config.mapRegion === id
                        ? 'bg-[#F3C63F] border-[#F3C63F] text-[#101824]'
                        : 'bg-[#0C1628] border-slate-700 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* World Size */}
            <div>
              <div className="text-xs font-semibold text-slate-200 mb-2">World Size</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['compact', 'Compact'],
                    ['standard', 'Standard'],
                    ['large', 'Large'],
                    ['huge', 'Huge'],
                  ] as [WorldSizeId, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setConfig((p) => ({ ...p, worldSize: id }))}
                    className={`py-2 px-2 rounded border text-xs font-semibold cursor-pointer ${
                      config.worldSize === id
                        ? 'bg-[#2B5D9E] border-[#60A5FA] text-white'
                        : 'bg-[#0C1628] border-slate-700 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3 Ages */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
                <Swords className="w-3.5 h-3.5 text-[#F3C63F]" />
                Age & Era Units
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ERA_ORDER.map((eid: EraId) => {
                  const e = BLITZ_ERAS[eid];
                  return (
                    <button
                      key={eid}
                      onClick={() => setConfig((p) => ({ ...p, startingEra: eid }))}
                      className={`p-2 rounded border text-left cursor-pointer ${
                        config.startingEra === eid
                          ? 'bg-[#2B5D9E] border-[#F3C63F] text-white'
                          : 'bg-[#0C1628] border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="text-xs font-bold">{e.name}</div>
                      <div className="text-[10px] text-slate-300/80 font-mono-num">{e.period}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Match Duration */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
                <Clock className="w-3.5 h-3.5 text-[#F3C63F]" />
                Match Duration
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {([15, 30, 60, 120, null] as (number | null)[]).map((dur) => (
                  <button
                    key={String(dur)}
                    onClick={() => setConfig((p) => ({ ...p, matchDurationMinutes: dur }))}
                    className={`py-2 rounded border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                      config.matchDurationMinutes === dur
                        ? 'bg-[#F3C63F] border-[#F3C63F] text-[#101824]'
                        : 'bg-[#0C1628] border-slate-700 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    {dur === null ? <InfinityIcon className="w-3.5 h-3.5" /> : `${dur}m`}
                  </button>
                ))}
              </div>
            </div>

            {/* Goal Area % */}
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-[#F3C63F]" />
                  Area Goal to Win
                </span>
                <span className="font-mono-num text-[#F3C63F] text-sm">{config.goalAreaPercent}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={config.goalAreaPercent}
                onChange={(e) => setConfig((p) => ({ ...p, goalAreaPercent: Number(e.target.value) }))}
                className="atlas-slider w-full"
              />
            </div>

            {/* AI Difficulty */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
                <Shield className="w-3.5 h-3.5 text-[#F3C63F]" />
                AI Difficulty (sets protection timer)
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(['easy', 'normal', 'hard', 'expert', 'adaptive'] as DifficultyId[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setConfig((p) => ({ ...p, difficulty: d }))}
                    className={`py-1.5 rounded border text-[11px] font-semibold capitalize cursor-pointer ${
                      config.difficulty === d
                        ? 'bg-[#2B5D9E] border-[#F3C63F] text-white'
                        : 'bg-[#0C1628] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            {/* Diplomatic Randomness */}
            <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-[#0C1628] border border-slate-700/80 text-xs text-slate-200 cursor-pointer">
              <span>
                <span className="font-semibold text-white">Autonomous Diplomacy Unpredictability</span>
                <span className="block text-[10px] text-slate-400">14 strategic doctrines · controlled unexpected pacts & shifts</span>
              </span>
              <input
                type="checkbox"
                checked={config.diplomacyRandomnessEnabled ?? true}
                onChange={(e) => setConfig((p) => ({ ...p, diplomacyRandomnessEnabled: e.target.checked }))}
                className="accent-[#F3C63F] w-4 h-4 shrink-0"
              />
            </label>

            {/* Negotiated Alliance Exits Toggle */}
            <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-[#0C1628] border border-slate-700/80 text-xs text-slate-200 cursor-pointer">
              <span>
                <span className="font-semibold text-white">Negotiated Alliance Exits</span>
                <span className="block text-[10px] text-slate-400">Choose from 7 exit approaches with live fallout preview</span>
              </span>
              <input
                type="checkbox"
                checked={config.negotiatedAllianceExits ?? true}
                onChange={(e) => setConfig((p) => ({ ...p, negotiatedAllianceExits: e.target.checked }))}
                className="accent-[#F3C63F] w-4 h-4 shrink-0"
              />
            </label>
          </div>

          {/* Right: Real-World Country Picker */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200">Choose Your Real-World Nation</div>
              <span className="text-xs font-bold text-[#F3C63F]">{config.playerCountryName}</span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country…"
                className="w-full pl-9 pr-3 py-2 rounded bg-[#0C1628] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#F3C63F]"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-[290px] overflow-y-auto pr-1">
              {availableCountries.map((c) => {
                const active = config.playerCountryCode === c.code;
                return (
                  <button
                    key={c.code}
                    onClick={() => setConfig((p) => ({ ...p, playerCountryCode: c.code, playerCountryName: c.name }))}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs text-left cursor-pointer ${
                      active
                        ? 'bg-[#2B5D9E] border-[#F3C63F] text-white font-semibold'
                        : 'bg-[#0C1628] border-slate-700/70 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-sm shrink-0 border border-white/25" style={{ backgroundColor: c.color }} />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => {
                saveConfigPatch(config);
                onLaunch(config);
              }}
              className="w-full py-3 mt-auto rounded bg-[#F3C63F] hover:bg-[#FAD55A] text-[#101824] font-bold text-sm cursor-pointer transition-colors"
            >
              Play Blitz ({BLITZ_ERAS[config.startingEra].name})
            </button>
          </div>
        </div>

        {/* Territorial Expansion Behavior & 7 Dials */}
        <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-slate-800/90 bg-[#0D1829]/65">
          <ExpansionControlsPanel
            design={config.expansionDesign ?? 'balanced_tide'}
            controls={config.expansionControls ?? DEFAULT_EXPANSION_CONTROLS}
            onChangeDesign={(id: ExpansionDesignId) => setConfig((p) => ({ ...p, expansionDesign: id }))}
            onChangeControl={(key: keyof ExpansionControlsConfig, val: number) =>
              setConfig((p) => ({
                ...p,
                expansionControls: { ...(p.expansionControls ?? DEFAULT_EXPANSION_CONTROLS), [key]: val },
              }))
            }
            onResetControls={() =>
              setConfig((p) => ({
                ...p,
                expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
              }))
            }
          />
        </div>
      </div>
    </div>
  );
};
