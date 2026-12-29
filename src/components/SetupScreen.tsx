import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Crown,
  FolderOpen,
  Globe2,
  Infinity as InfinityIcon,
  Map,
  RefreshCw,
  Search,
  Shield,
  Swords,
  Target,
} from 'lucide-react';
import { ERAS, ERA_ORDER } from '../data/eras';
import { generateWorld, type GeneratedWorld } from '../engine/mapGenerator';
import { getCareerStats, listSaves, type SavedGameEntry } from '../engine/storage';
import type {
  DifficultyId,
  EraId,
  MapRegionId,
  MatchConfig,
  ProceduralMapStyle,
  VictoryConditionId,
  WorldSizeId,
} from '../types/game';

interface SetupScreenProps {
  onStart: (config: MatchConfig) => void;
  onLoadSave: (entry: SavedGameEntry) => void;
}

const REGION_OPTIONS: { id: MapRegionId; label: string; desc: string }[] = [
  { id: 'world', label: 'Whole World', desc: 'All continents & real nations' },
  { id: 'asia', label: 'Asia', desc: 'East, South, Central & Middle East' },
  { id: 'europe', label: 'Europe', desc: 'High-detail continental theater' },
  { id: 'procedural', label: 'Procedural', desc: 'Seeded custom landmass' },
];

const SIZE_OPTIONS: { id: WorldSizeId; label: string; note: string }[] = [
  { id: 'compact', label: 'Compact', note: '960×520' },
  { id: 'standard', label: 'Standard', note: '1200×650' },
  { id: 'large', label: 'Large', note: '1480×800' },
  { id: 'huge', label: 'Huge', note: '1760×950' },
];

const DURATION_OPTIONS: { value: number | null; label: string }[] = [
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 60, label: '60m' },
  { value: 120, label: '120m' },
  { value: null, label: 'Infinity' },
];

const DIFFICULTY_OPTIONS: { id: DifficultyId; label: string; note: string }[] = [
  { id: 'easy', label: 'Easy', note: 'Relaxed AI' },
  { id: 'normal', label: 'Normal', note: 'Balanced' },
  { id: 'hard', label: 'Hard', note: 'Aggressive' },
  { id: 'expert', label: 'Expert', note: 'Ruthless' },
  { id: 'adaptive', label: 'Adaptive', note: 'Scales to you' },
];

const VICTORY_OPTIONS: { id: VictoryConditionId; label: string }[] = [
  { id: 'territorial', label: 'Area Control' },
  { id: 'conquest', label: 'Total Conquest' },
  { id: 'economic', label: 'Economic Score' },
  { id: 'military', label: 'Military Power' },
];

export const SetupScreen: React.FC<SetupScreenProps> = ({ onStart, onLoadSave }) => {
  const [config, setConfig] = useState<MatchConfig>({
    mapRegion: 'world',
    proceduralStyle: 'continents',
    worldSize: 'standard',
    startingEra: 'modern',
    allowEraProgression: true,
    matchDurationMinutes: 30,
    victoryCondition: 'territorial',
    victoryAreaPercent: 60,
    difficulty: 'normal',
    playerCountryId: '840',
    seed: 202604,
    fogOfWar: false,
    naturalDisasters: true,
  });

  const [countrySearch, setCountrySearch] = useState('');
  const [showSaves, setShowSaves] = useState(false);
  const [previewWorld, setPreviewWorld] = useState<GeneratedWorld | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const saves = useMemo(() => listSaves(), [showSaves]);
  const career = useMemo(() => getCareerStats(), []);

  // Generate live preview map whenever region, size, procedural style, era, or seed changes
  useEffect(() => {
    setIsGenerating(true);
    const timer = setTimeout(() => {
      const world = generateWorld({
        ...config,
        // Use compact resolution for instant snappy preview; real selected worldSize builds on match launch
        worldSize: config.worldSize === 'huge' ? 'compact' : 'compact',
      });
      setPreviewWorld(world);
      setIsGenerating(false);

      // Ensure playerCountryId exists on the selected map
      if (config.playerCountryId !== 'SPECTATOR' && !world.nations[config.playerCountryId]) {
        const preferred =
          config.mapRegion === 'europe'
            ? world.nations['250'] ? '250' : world.nations['276'] ? '276' : world.availableCountries[0]?.id
            : config.mapRegion === 'asia'
            ? world.nations['356'] ? '356' : world.nations['156'] ? '156' : world.availableCountries[0]?.id
            : world.nations['840'] ? '840' : world.availableCountries[0]?.id;
        if (preferred) {
          setConfig((prev) => ({ ...prev, playerCountryId: preferred }));
        }
      }
    }, 30);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mapRegion, config.proceduralStyle, config.startingEra, config.seed]);

  // Draw preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewWorld) return;
    const { width, height, idGrid, terrainBuffer, countryPaths } = previewWorld.mapData;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    const data = img.data;
    const selectedId = config.playerCountryId;

    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      const pid = idGrid[i];
      if (pid < 0) {
        data[o] = terrainBuffer[o];
        data[o + 1] = terrainBuffer[o + 1];
        data[o + 2] = terrainBuffer[o + 2];
        data[o + 3] = 255;
        continue;
      }
      const ownerId = previewWorld.provinces[pid]?.ownerId;
      const nation = ownerId ? previewWorld.nations[ownerId] : null;
      if (!nation) {
        data[o] = terrainBuffer[o];
        data[o + 1] = terrainBuffer[o + 1];
        data[o + 2] = terrainBuffer[o + 2];
        data[o + 3] = 255;
        continue;
      }
      const hex = nation.color.replace('#', '');
      const cr = parseInt(hex.slice(0, 2), 16) || 100;
      const cg = parseInt(hex.slice(2, 4), 16) || 120;
      const cb = parseInt(hex.slice(4, 6), 16) || 140;
      const isSelected = ownerId === selectedId;
      const alpha = isSelected ? 0.86 : 0.56;
      data[o] = terrainBuffer[o] * (1 - alpha) + (isSelected ? Math.min(255, cr + 38) : cr) * alpha;
      data[o + 1] = terrainBuffer[o + 1] * (1 - alpha) + (isSelected ? Math.min(255, cg + 38) : cg) * alpha;
      data[o + 2] = terrainBuffer[o + 2] * (1 - alpha) + (isSelected ? Math.min(255, cb + 24) : cb) * alpha;
      data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // Draw crisp borders on preview
    ctx.strokeStyle = 'rgba(240, 232, 210, 0.32)';
    ctx.lineWidth = 0.8;
    for (const cp of countryPaths) {
      ctx.stroke(new Path2D(cp.pathData));
    }

    // Highlight selected country with brass ring
    if (selectedId !== 'SPECTATOR' && previewWorld.nations[selectedId]) {
      const cap = previewWorld.provinces[previewWorld.nations[selectedId].capitalProvinceId];
      if (cap) {
        ctx.strokeStyle = '#F6DFA8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cap.x, cap.y, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#F6DFA8';
        ctx.beginPath();
        ctx.arc(cap.x, cap.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [config.playerCountryId, previewWorld]);

  const handlePreviewClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!previewWorld || !previewCanvasRef.current) return;
    const rect = previewCanvasRef.current.getBoundingClientRect();
    const mx = Math.floor(((e.clientX - rect.left) / rect.width) * previewWorld.mapData.width);
    const my = Math.floor(((e.clientY - rect.top) / rect.height) * previewWorld.mapData.height);
    if (mx < 0 || my < 0 || mx >= previewWorld.mapData.width || my >= previewWorld.mapData.height) return;
    const pid = previewWorld.mapData.idGrid[my * previewWorld.mapData.width + mx];
    if (pid >= 0) {
      const oid = previewWorld.provinces[pid]?.ownerId;
      if (oid) setConfig((prev) => ({ ...prev, playerCountryId: oid }));
    }
  };

  const filteredCountries = useMemo(() => {
    if (!previewWorld) return [];
    const q = countrySearch.trim().toLowerCase();
    return previewWorld.availableCountries.filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [countrySearch, previewWorld]);

  const selectedEra = ERAS[config.startingEra];
  const selectedNationName =
    config.playerCountryId === 'SPECTATOR'
      ? 'Spectator Mode (AI vs AI)'
      : previewWorld?.nations[config.playerCountryId]?.name || 'Select a nation';

  return (
    <div className="w-screen h-screen bg-[#08121D] text-slate-100 flex flex-col overflow-hidden">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-slate-800/90 bg-[#0B1520]/95 shrink-0">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <Globe2 className="w-5 h-5 text-[#D9A441]" />
          <span className="font-display text-lg font-bold tracking-wide text-slate-100">
            World Conquest Blitz
          </span>
        </div>

        <div className="hidden md:flex items-center gap-4 text-xs text-slate-400 font-mono-num">
          <span>Level {career.level}</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>{career.wins}W / {career.losses}L</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>Best {career.highestAreaPercent}% Area</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setShowSaves((v) => !v)}
            className="px-3.5 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-md hover:border-[#D9A441]/60 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Load Save ({saves.length})
          </button>
          <button
            onClick={() => onStart(config)}
            className="px-5 py-2 text-xs font-semibold text-[#0B1520] bg-[#D9A441] rounded-md hover:bg-[#E7B758] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Campaign
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left: Live Interactive Map Preview + Nation Selector */}
        <div className="lg:col-span-7 flex flex-col min-h-0 p-5 gap-4 border-b lg:border-b-0 lg:border-r border-slate-800/80 overflow-hidden">
          <div className="flex items-center justify-between gap-4 shrink-0">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-50 leading-tight">
                {selectedEra.name} Theater
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedEra.periodLabel} · Click any country on the map to command it
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-400">Selected Nation</div>
              <div className="text-sm font-semibold text-[#F6DFA8] truncate max-w-[200px]">
                {selectedNationName}
              </div>
            </div>
          </div>

          {/* Preview Map Canvas */}
          <div className="relative flex-1 min-h-[260px] rounded-md overflow-hidden border border-slate-800 bg-[#0A1624]">
            <canvas
              ref={previewCanvasRef}
              onClick={handlePreviewClick}
              className="w-full h-full object-contain cursor-crosshair block"
            />
            {isGenerating && (
              <div className="absolute inset-0 bg-[#08121D]/65 flex items-center justify-center text-xs text-slate-200 font-medium">
                Generating theater geometry…
              </div>
            )}
            <div className="absolute bottom-3 left-3 px-3 py-1.5 bg-[#09131E]/90 border border-slate-700/70 rounded text-[11px] text-slate-300 font-mono-num">
              {config.mapRegion.toUpperCase()} · {config.worldSize.toUpperCase()} ·{' '}
              {previewWorld ? `${Object.keys(previewWorld.nations).length} real nations` : '…'}
            </div>
          </div>

          {/* Nation Picker Strip */}
          <div className="flex flex-col gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search real-world countries…"
                  className="w-full pl-9 pr-3 py-2 bg-[#0F1B29] border border-slate-800 rounded-md text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D9A441]"
                />
              </div>
              <button
                onClick={() => setConfig((prev) => ({ ...prev, playerCountryId: 'SPECTATOR' }))}
                className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  config.playerCountryId === 'SPECTATOR'
                    ? 'bg-[#D9A441]/20 border-[#D9A441] text-[#F6DFA8]'
                    : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                Spectate
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-1.5 max-h-[118px] overflow-y-auto pr-1">
              {filteredCountries.slice(0, 60).map((c) => {
                const active = config.playerCountryId === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setConfig((prev) => ({ ...prev, playerCountryId: c.id }))}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-xs border transition-colors cursor-pointer truncate ${
                      active
                        ? 'bg-[#D9A441]/18 border-[#D9A441] text-[#F6DFA8]'
                        : 'bg-[#0F1B29]/80 border-slate-800/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: c.color }} />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Campaign Configuration Panel */}
        <div className="lg:col-span-5 overflow-y-auto p-5 flex flex-col gap-5 bg-[#0A141F]/60">
          {showSaves ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-100">Saved Campaigns</h2>
                <button
                  onClick={() => setShowSaves(false)}
                  className="text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  Back to Setup
                </button>
              </div>
              {saves.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-slate-800 rounded-md">
                  No saved campaigns yet. Start a match and click Save anytime.
                </div>
              ) : (
                saves.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onLoadSave(s)}
                    className="p-3.5 text-left border border-slate-800 rounded-md bg-[#0F1B29] hover:border-[#D9A441]/70 transition-colors cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-slate-100">{s.label}</div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                      {s.mapRegion.toUpperCase()} · {s.worldSize.toUpperCase()} · {s.era.toUpperCase()} · {s.dateLabel}
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              {/* 1. Map Region */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Map className="w-3.5 h-3.5 text-[#D9A441]" />
                  <span>Map Theater</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {REGION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setConfig((prev) => ({ ...prev, mapRegion: opt.id }))}
                      className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                        config.mapRegion === opt.id
                          ? 'bg-[#D9A441]/15 border-[#D9A441] text-slate-50'
                          : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
                {config.mapRegion === 'procedural' && (
                  <div className="flex items-center gap-2 mt-1">
                    {(['continents', 'pangaea', 'archipelago'] as ProceduralMapStyle[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => setConfig((prev) => ({ ...prev, proceduralStyle: st }))}
                        className={`flex-1 py-1.5 text-xs capitalize rounded border transition-colors cursor-pointer ${
                          config.proceduralStyle === st
                            ? 'bg-slate-700/70 border-[#D9A441] text-[#F6DFA8]'
                            : 'bg-[#0F1B29] border-slate-800 text-slate-400'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    <button
                      onClick={() => setConfig((prev) => ({ ...prev, seed: Math.floor(Math.random() * 999999) }))}
                      title="Randomize seed"
                      className="p-1.5 rounded border border-slate-800 bg-[#0F1B29] text-slate-300 hover:border-[#D9A441] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>

              {/* 2. World Size */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Globe2 className="w-3.5 h-3.5 text-[#D9A441]" />
                  <span>World Size & Province Density</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setConfig((prev) => ({ ...prev, worldSize: opt.id }))}
                      className={`py-2 px-1.5 rounded-md border text-center transition-colors cursor-pointer ${
                        config.worldSize === opt.id
                          ? 'bg-[#D9A441]/15 border-[#D9A441] text-[#F6DFA8]'
                          : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[10px] text-slate-400">{opt.note}</div>
                    </button>
                  ))}
                </div>
              </section>

              {/* 3. Historical Era (3 Ages) */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Swords className="w-3.5 h-3.5 text-[#D9A441]" />
                    <span>Starting Age</span>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.allowEraProgression}
                      onChange={(e) => setConfig((prev) => ({ ...prev, allowEraProgression: e.target.checked }))}
                      className="accent-[#D9A441]"
                    />
                    Advance Ages via Tech
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {ERA_ORDER.map((eraId: EraId) => {
                    const e = ERAS[eraId];
                    const active = config.startingEra === eraId;
                    return (
                      <button
                        key={eraId}
                        onClick={() => setConfig((prev) => ({ ...prev, startingEra: eraId }))}
                        className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D9A441]/15 border-[#D9A441] text-slate-50'
                            : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-semibold">{e.name}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono-num">{e.periodLabel}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  {selectedEra.tagline}
                </div>
              </section>

              {/* 4. Match Duration */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Clock className="w-3.5 h-3.5 text-[#D9A441]" />
                  <span>Match Duration</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = config.matchDurationMinutes === opt.value;
                    return (
                      <button
                        key={opt.label}
                        onClick={() => setConfig((prev) => ({ ...prev, matchDurationMinutes: opt.value }))}
                        className={`py-2 px-1 rounded-md border text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D9A441]/15 border-[#D9A441] text-[#F6DFA8]'
                            : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {opt.value === null && <InfinityIcon className="w-3.5 h-3.5" />}
                        <span>{opt.value === null ? '∞' : opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 5. Victory Area Control & Condition */}
              <section className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Target className="w-3.5 h-3.5 text-[#D9A441]" />
                    <span>Area Needed to Win</span>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-[#F6DFA8]">
                    {config.victoryAreaPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={config.victoryAreaPercent}
                  onChange={(e) => setConfig((prev) => ({ ...prev, victoryAreaPercent: Number(e.target.value) }))}
                  className="atlas-slider w-full"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {VICTORY_OPTIONS.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => setConfig((prev) => ({ ...prev, victoryCondition: v.id }))}
                      className={`py-1.5 px-1.5 text-[11px] rounded border transition-colors cursor-pointer ${
                        config.victoryCondition === v.id
                          ? 'bg-slate-700/70 border-[#D9A441] text-[#F6DFA8]'
                          : 'bg-[#0F1B29] border-slate-800 text-slate-400'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </section>

              {/* 6. AI Difficulty */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Shield className="w-3.5 h-3.5 text-[#D9A441]" />
                  <span>AI Difficulty</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {DIFFICULTY_OPTIONS.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setConfig((prev) => ({ ...prev, difficulty: d.id }))}
                      className={`py-2 px-1 rounded-md border text-center transition-colors cursor-pointer ${
                        config.difficulty === d.id
                          ? 'bg-[#D9A441]/15 border-[#D9A441] text-[#F6DFA8]'
                          : 'bg-[#0F1B29] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{d.label}</div>
                      <div className="text-[9px] text-slate-400">{d.note}</div>
                    </button>
                  ))}
                </div>
              </section>

              {/* 7. Optional Rules */}
              <section className="flex items-center justify-between pt-1 border-t border-slate-800/70 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.fogOfWar}
                    onChange={(e) => setConfig((prev) => ({ ...prev, fogOfWar: e.target.checked }))}
                    className="accent-[#D9A441]"
                  />
                  Fog of War
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.naturalDisasters}
                    onChange={(e) => setConfig((prev) => ({ ...prev, naturalDisasters: e.target.checked }))}
                    className="accent-[#D9A441]"
                  />
                  World Events & Disasters
                </label>
              </section>

              {/* Primary Launch Button */}
              <button
                onClick={() => onStart(config)}
                className="w-full py-3 mt-auto rounded-md bg-[#D9A441] hover:bg-[#E7B758] text-[#0B1520] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                Launch Campaign ({config.worldSize.toUpperCase()} · {selectedEra.name})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
