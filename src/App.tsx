/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Bell,
  Bug,
  Building2,
  Castle,
  Coins,
  Crosshair,
  Crown,
  Factory,
  Flame,
  Gauge,
  Handshake,
  HelpCircle,
  Layers,
  Minus,
  Pause,
  Plane,
  Play,
  Plus,
  Radar,
  RadioTower,
  Rocket,
  Save,
  ScrollText,
  Shield,
  Ship,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Star,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AIDebugDrawer } from './components/AIDebugDrawer';
import { BlitzCanvas, type BlitzCanvasHandle } from './components/BlitzCanvas';
import { BlitzMinimap } from './components/BlitzMinimap';
import { AdvantagesModal, BlitzVictoryModal, BreakAllianceModal, DiplomacyModal, HowToPlayModal } from './components/BlitzModals';
import { BlitzSetup } from './components/BlitzSetup';
import { ExpansionControlsPanel } from './components/ExpansionControlsPanel';
import { NotificationsHub } from './components/NotificationsHub';
import { FantasySetup } from './components/fantasy/FantasySetup';
import { FantasyHUDPanels, type FantasyPanelId } from './components/fantasy/FantasyHUDPanels';
import { BLITZ_ERAS, formatShortNum } from './data/blitzEras';
import { FANTASY_ERA_ACTIONS } from './data/fantasy/military';
import {
  BLITZ_SIM_CONFIG,
  DEFAULT_EXPANSION_CONTROLS,
  REFRESH_RATE_OPTIONS,
  sanitizeAdvancedAIThreshold,
  type SimRefreshRateHz,
} from './config/blitzConfig';
import { BlitzSimulation } from './engine/blitzSim';
import { loadFantasyMapData } from './engine/fantasy/fantasyMap';
import { loadFantasySettings, recordFantasyProgress, saveFantasySettings, type FantasySaveEntry } from './engine/fantasy/fantasyStorage';
import { DOCTRINES } from './engine/diplomacy/doctrines';
import { soundEngine } from './engine/sound';
import { loadSavedSettings, saveConfigPatch, saveSettings } from './utils/settingsStorage';
import type { BlitzConfig, BuildingSlotId } from './types/blitz';
import type { FantasyConfig, FantasyMapLayerId, FantasyUnlockState, UniverseMode } from './types/fantasy';

const SEND_PERCENTS = BLITZ_SIM_CONFIG.sendPercents;
const SPEEDS: readonly number[] = BLITZ_SIM_CONFIG.speeds;

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function SlotIcon({ id, className }: { id: BuildingSlotId; className?: string }) {
  switch (id) {
    case 'city':
      return <Building2 className={className} />;
    case 'port':
      return <Anchor className={className} />;
    case 'factory':
      return <Factory className={className} />;
    case 'bunker':
      return <Shield className={className} />;
    case 'barracks':
      return <Swords className={className} />;
    case 'airport':
      return <Plane className={className} />;
    case 'launchpad':
      return <RadioTower className={className} />;
    case 'sam':
      return <Radar className={className} />;
    case 'warship':
      return <Ship className={className} />;
    case 'paratrooper':
      return <Sparkles className={className} />;
    case 'missile':
      return <Rocket className={className} />;
    case 'nuke':
      return <Flame className={className} />;
    case 'mirv':
      return <Rocket className={className} />;
  }
}

export default function App() {
  const [sim, setSim] = useState<BlitzSimulation | null>(null);
  const [, setTick] = useState(0);
  const [speed, setSpeed] = useState<number>(() => loadSavedSettings().gameSpeed);
  const [tickRateHz, setTickRateHz] = useState<SimRefreshRateHz>(() => loadSavedSettings().tickRateHz);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => loadSavedSettings().soundMuted);
  const [showHelp, setShowHelp] = useState(false);
  const [showPerfSettings, setShowPerfSettings] = useState(false);
  const [showAdvantages, setShowAdvantages] = useState(false);
  const [showDiplomacy, setShowDiplomacy] = useState(false);
  const [diploTab, setDiploTab] = useState<'overview' | 'coalitions'>('overview');
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsTab, setNotificationsTab] = useState<'offers' | 'aid' | 'world'>('offers');
  const [showTradeHub, setShowTradeHub] = useState(false);
  const [showExpansionControls, setShowExpansionControls] = useState(false);
  const [showAIDebug, setShowAIDebug] = useState(false);
  const [viewport, setViewport] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const [contextNationId, setContextNationId] = useState<number | null>(null);
  const [breakAllianceTargetId, setBreakAllianceTargetId] = useState<number | null>(null);
  const [universeMode, setUniverseMode] = useState<UniverseMode>('classic');
  const [fantasyConfig, setFantasyConfig] = useState<FantasyConfig>(() => loadFantasySettings().config);
  const [fantasyUnlocks, setFantasyUnlocks] = useState<FantasyUnlockState>(() => loadFantasySettings().unlocks);
  const [fantasyLoading, setFantasyLoading] = useState(false);
  const [fantasyPanel, setFantasyPanel] = useState<FantasyPanelId>(null);
  const [fantasyHouseId, setFantasyHouseId] = useState<number | null>(null);
  const [dragonStrikeActiveId, setDragonStrikeActiveId] = useState<string | null>(null);
  const recordedVictoryRef = useRef<BlitzSimulation | null>(null);
  const notifyRafRef = useRef<number | null>(null);

  const mapRef = useRef<BlitzCanvasHandle>(null);

  const forceRefresh = useCallback(() => setTick((t) => t + 1), []);
  // Coalesce multiple simulation UI notifications occurring within the same animation frame
  const scheduleUiRefresh = useCallback(() => {
    if (notifyRafRef.current !== null) return;
    notifyRafRef.current = requestAnimationFrame(() => {
      notifyRafRef.current = null;
      setTick((t) => t + 1);
    });
  }, []);

  useEffect(() => {
    const saved = loadSavedSettings();
    soundEngine.muted = saved.soundMuted;
    return () => {
      if (notifyRafRef.current !== null) {
        cancelAnimationFrame(notifyRafRef.current);
        notifyRafRef.current = null;
      }
    };
  }, []);

  const launchGame = useCallback((config: BlitzConfig) => {
    soundEngine.playClick();
    saveConfigPatch(config);
    const saved = loadSavedSettings();
    const fullConfig: BlitzConfig = {
      ...config,
      autoExpand: saved.autoExpand,
      sendPercent: saved.sendPercent,
      tickRateHz: saved.tickRateHz,
    };
    const s = new BlitzSimulation(fullConfig, scheduleUiRefresh);
    setSim(s);
    setSpeed(saved.gameSpeed);
    setTickRateHz(saved.tickRateHz);
    setPaused(false);
    setContextNationId(null);
    setShowAdvantages(false);
    setShowPerfSettings(false);
    setTimeout(() => {
      const p = s.getPlayer();
      mapRef.current?.focusPoint(p.x, p.y, config.mapRegion === 'world' ? 1.55 : 1.25);
    }, 60);
  }, [scheduleUiRefresh]);

  const updateFantasyConfig = useCallback((patch: Partial<FantasyConfig>) => {
    setFantasyConfig((prev) => {
      const next: FantasyConfig = {
        ...prev,
        ...patch,
        expansionControls: patch.expansionControls
          ? { ...prev.expansionControls, ...patch.expansionControls }
          : prev.expansionControls,
        economyTuning: patch.economyTuning
          ? { ...prev.economyTuning, ...patch.economyTuning }
          : prev.economyTuning,
      };
      saveFantasySettings({ config: next });
      return next;
    });
  }, []);

  const launchFantasyGame = useCallback(async (overrideCfg?: FantasyConfig) => {
    const cfg = overrideCfg ?? fantasyConfig;
    soundEngine.playClick();
    setFantasyLoading(true);
    try {
      const savedF = loadFantasySettings();
      const mapData = await loadFantasyMapData(cfg.mapId, cfg.worldSize, cfg.seed);
      const blitzCfg: BlitzConfig = {
        mapRegion: 'world',
        worldSize: cfg.worldSize,
        startingEra: 'ancient',
        matchDurationMinutes: cfg.matchDurationMinutes,
        goalAreaPercent: cfg.goalAreaPercent,
        difficulty: cfg.difficulty,
        playerCountryName: cfg.playerFactionId,
        playerCountryCode: cfg.playerFactionId.slice(0, 2).toUpperCase(),
        seed: cfg.seed,
        diplomacyRandomnessEnabled: cfg.diplomacyRandomnessEnabled,
        diplomacyRandomnessScale: cfg.diplomacyRandomnessScale,
        negotiatedAllianceExits: cfg.negotiatedAllianceExits,
        gameplayMode: cfg.gameplayMode,
        advancedAIActivationThreshold: savedF.config
          ? loadSavedSettings().config.advancedAIActivationThreshold
          : BLITZ_SIM_CONFIG.defaultAdvancedAIThreshold,
        expansionDesign: cfg.expansionDesign,
        expansionControls: { ...cfg.expansionControls },
        economyTuning: { ...cfg.economyTuning },
        autoExpand: cfg.autoExpand,
        sendPercent: cfg.sendPercent,
        universeMode: 'fantasy',
        fantasyConfig: cfg,
      };
      const s = new BlitzSimulation(blitzCfg, scheduleUiRefresh, mapData);
      if (s.fantasy) {
        s.fantasy.activeLayers = { ...savedF.activeLayers };
      }
      setSim(s);
      setSpeed(savedF.gameSpeed);
      soundEngine.muted = savedF.soundMuted;
      setMuted(savedF.soundMuted);
      setPaused(false);
      setContextNationId(null);
      setFantasyPanel(null);
      setDragonStrikeActiveId(null);
      recordedVictoryRef.current = null;
      setTimeout(() => {
        const p = s.getPlayer();
        mapRef.current?.focusPoint(p.x, p.y, cfg.mapId === 'westeros' ? 2.4 : 2.6);
      }, 80);
    } catch (err) {
      console.error('Failed to load fantasy map:', err);
    } finally {
      setFantasyLoading(false);
    }
  }, [fantasyConfig, scheduleUiRefresh]);

  const loadFantasySaveEntry = useCallback(async (entry: FantasySaveEntry) => {
    setFantasyLoading(true);
    try {
      const cfg = entry.snapshot.config;
      const mapData = await loadFantasyMapData(cfg.mapId, cfg.worldSize, cfg.seed);
      const s = new BlitzSimulation(entry.snapshot.blitzConfig, scheduleUiRefresh, mapData);
      const loaded = s.loadFantasySnapshot(entry.snapshot);
      if (!loaded) {
        s.showBanner(
          'Save Incompatible',
          `This save (${entry.snapshot.gridWidth}×${entry.snapshot.gridHeight}) does not match the current map grid (${mapData.width}×${mapData.height}).`,
          'purple',
          5.0
        );
      }
      setUniverseMode('fantasy');
      setFantasyConfig(cfg);
      setSim(s);
      setPaused(false);
      setFantasyPanel(null);
      setDragonStrikeActiveId(null);
      setTimeout(() => {
        const p = s.getPlayer();
        mapRef.current?.focusPoint(p.x, p.y, cfg.mapId === 'westeros' ? 2.4 : 2.6);
      }, 80);
    } catch (err) {
      console.error('Failed to load fantasy save:', err);
    } finally {
      setFantasyLoading(false);
    }
  }, [scheduleUiRefresh]);

  // Record Fantasy progress on GAME_OVER so Campaign III unlocks naturally at >= 70%
  useEffect(() => {
    if (!sim?.fantasy || sim.stage !== 'GAME_OVER' || recordedVictoryRef.current === sim) return;
    recordedVictoryRef.current = sim;
    const p = sim.getPlayer();
    const pct = sim.getAreaPct(p.id);
    const won = sim.winnerId === p.id;
    const nextUnlocks = recordFantasyProgress(
      sim.fantasy.config.mapId,
      pct,
      won && sim.fantasy.config.campaignId ? sim.fantasy.config.campaignId : undefined
    );
    setFantasyUnlocks(nextUnlocks);
  }, [sim, sim?.stage]);

  // Fixed-timestep simulation loop with configurable Hz refresh rate & anti-spiral step cap
  useEffect(() => {
    if (!sim) return;
    let rafId = 0;
    let last = performance.now();
    let accumulator = 0;
    const fixedDt = 1 / tickRateHz;
    const maxSubSteps = Math.max(
      BLITZ_SIM_CONFIG.maxSubSteps,
      Math.min(8, Math.ceil((tickRateHz / 30) * Math.max(1, speed * 0.5)))
    );
    const loop = (now: number) => {
      const rawDt = Math.min(BLITZ_SIM_CONFIG.maxFrameDt, Math.max(0, (now - last) / 1000));
      last = now;
      if (!paused) {
        accumulator += rawDt * speed;
        let steps = 0;
        while (accumulator >= fixedDt && steps < maxSubSteps) {
          sim.step(fixedDt);
          accumulator -= fixedDt;
          steps++;
        }
        if (steps >= maxSubSteps) {
          accumulator = 0;
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [paused, sim, speed, tickRateHz]);

  const handleSelectNationCanvas = useCallback(
    (nid: number) => {
      if (sim?.fantasy) {
        setFantasyHouseId(nid);
        setFantasyPanel('house');
      } else {
        setContextNationId(nid);
      }
    },
    [sim]
  );

  const handleRightClickNationCanvas = useCallback((nid: number) => {
    setContextNationId(nid);
  }, []);

  const handleDragonStrikeTargetCanvas = useCallback(
    (dragonId: string, tx: number, ty: number, targetNid?: number) => {
      sim?.fantasy?.launchDragonStrike(dragonId, tx, ty, targetNid);
      setDragonStrikeActiveId(null);
      forceRefresh();
    },
    [forceRefresh, sim]
  );

  const handleMinimapNavigate = useCallback(
    (nx: number, ny: number) => {
      if (!sim) return;
      mapRef.current?.focusPoint(nx * sim.map.width, ny * sim.map.height);
    },
    [sim]
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!sim) return;
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement | null;
      const inInput =
        !!tgt &&
        (tgt.tagName === 'INPUT' ||
          tgt.tagName === 'TEXTAREA' ||
          tgt.tagName === 'SELECT' ||
          tgt.isContentEditable);
      if (e.code === 'Space') {
        if (inInput) return;
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'Escape') {
        sim.activeBuildSlot = null;
        setContextNationId(null);
        setBreakAllianceTargetId(null);
        setShowAdvantages(false);
        setShowDiplomacy(false);
        setShowNotifications(false);
        setShowExpansionControls(false);
        setShowPerfSettings(false);
        setShowAIDebug(false);
        setShowHelp(false);
        forceRefresh();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [forceRefresh, sim]);

  if (!sim) {
    if (universeMode === 'fantasy') {
      return (
        <FantasySetup
          config={fantasyConfig}
          unlocks={fantasyUnlocks}
          loading={fantasyLoading}
          onChangeConfig={updateFantasyConfig}
          onSwitchToClassic={() => setUniverseMode('classic')}
          onStart={launchFantasyGame}
          onLoadSave={loadFantasySaveEntry}
        />
      );
    }
    return (
      <>
        <BlitzSetup
          onLaunch={launchGame}
          onShowHelp={() => setShowHelp(true)}
          onSwitchToFantasy={() => setUniverseMode('fantasy')}
        />
        {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
      </>
    );
  }

  const player = sim.getPlayer();
  const eraCfg = BLITZ_ERAS[sim.config.startingEra];
  const playerPct = sim.getAreaPct(player.id);
  const troopRatio = Math.min(1, player.troops / Math.max(1, player.troopCap));
  const sendsTroops = Math.floor(player.troops * sim.sendPercent);
  const timeLeft = sim.getTimeRemainingSeconds();

  // Leaderboard sorted by area
  const sorted = [...sim.nations].filter((n) => n.alive).sort((a, b) => b.pixels - a.pixels);
  const playerRank = sorted.findIndex((n) => n.id === player.id) + 1;
  const topFour = sorted.slice(0, 4);
  const showPlayerRow = playerRank > 4;

  const isFantasy = !!sim.fantasy;
  const activeActions = isFantasy ? FANTASY_ERA_ACTIONS : eraCfg.actions;
  const activeSlotDef = sim.activeBuildSlot
    ? activeActions.find((a) => a.id === sim.activeBuildSlot)
    : null;

  const ctxNation =
    contextNationId !== null && sim.nations[contextNationId]?.alive
      ? sim.nations[contextNationId]
      : null;
  const incomingAttacks = sim.getIncomingPlayerAttacks();
  const attackWarnings = sim.getPendingPlayerAttackWarnings();
  const pendingProposals = sim.diplomacy.getPendingPlayerProposals(player.id);
  const onScreenProposals = sim.getOnScreenProposals();
  const totalNotifUnread = pendingProposals.length + sim.unreadWorldDiploCount;

  const triggerSampleAttack = () => {
    const res = sim.launchSampleAttack();
    if (res.launched && res.focusX !== undefined && res.focusY !== undefined) {
      mapRef.current?.focusPoint(res.focusX, res.focusY, 2.5);
    }
    forceRefresh();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#16365f] text-slate-100 select-none">
      {/* FULL-SCREEN FLUID PIXEL BLITZ MAP */}
      <BlitzCanvas
        ref={mapRef}
        sim={sim}
        onViewportChange={setViewport}
        onSelectNation={handleSelectNationCanvas}
        onRightClickNation={handleRightClickNationCanvas}
        onActionTaken={forceRefresh}
        dragonStrikeActiveId={dragonStrikeActiveId}
        onDragonStrikeTarget={handleDragonStrikeTargetCanvas}
      />

      {/* TOP-LEFT: Leaderboard + Minimap + Missions */}
      <div className="absolute top-2 left-2 w-[156px] sm:w-[188px] flex flex-col gap-1.5 z-20 pointer-events-auto">
        {/* Leaderboard */}
        <div className="bg-[#0B172A]/92 border border-slate-700/75 rounded px-2 py-1.5 text-[10px] sm:text-[11px] font-mono-num flex flex-col gap-0.5 shadow-lg">
          {topFour.map((n, i) => (
            <button
              key={n.id}
              onClick={() => {
                mapRef.current?.focusPoint(n.x, n.y);
                if (!n.isPlayer) setContextNationId(n.id);
              }}
              className={`flex items-center justify-between gap-1 text-left hover:text-white cursor-pointer ${
                n.isPlayer ? 'text-[#F3C63F] font-bold' : 'text-slate-100 font-semibold'
              }`}
            >
              <span className="flex items-center gap-1 min-w-0">
                <span className="text-slate-400 w-3">{i + 1}</span>
                <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: n.color }} />
                <span className="truncate max-w-[60px] sm:max-w-[74px] font-sans">{n.name}</span>
              </span>
              <span className="shrink-0 text-[9.5px] sm:text-[10px]">{sim.getAreaPct(n.id).toFixed(1)}%</span>
              <span className="hidden sm:inline shrink-0 text-[10px] text-slate-300">{formatShortNum(n.troops)}</span>
            </button>
          ))}
          {showPlayerRow && (
            <button
              onClick={() => mapRef.current?.focusPoint(player.x, player.y)}
              className="flex items-center justify-between gap-1 text-left text-[#F3C63F] font-bold border-t border-slate-700/70 pt-0.5 mt-0.5 cursor-pointer"
            >
              <span className="flex items-center gap-1 min-w-0">
                <span className="w-4 text-[10px]">{playerRank}</span>
                <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: player.color }} />
                <span className="truncate max-w-[54px] sm:max-w-[66px] font-sans">{player.name}</span>
              </span>
              <span className="text-[9.5px] sm:text-[10px]">{playerPct.toFixed(1)}%</span>
              <span className="hidden sm:inline text-[10px]">{formatShortNum(player.troops)}</span>
            </button>
          )}
        </div>

        {/* Interactive Minimap */}
        <div className="hidden sm:block">
          <BlitzMinimap
            sim={sim}
            viewport={viewport}
            onNavigate={handleMinimapNavigate}
          />
        </div>

        {/* Missions Card */}
        <div className="hidden md:flex bg-[#0B172A]/92 border border-slate-700/75 rounded px-2 py-1.5 shadow-lg flex-col gap-1.5">
          <div className="text-[10px] font-bold text-slate-200 uppercase tracking-wide">Missions</div>
          {sim.missions.map((m) => (
            <div key={m.id} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[10px] font-semibold">
                <span className="text-slate-100 truncate max-w-[118px]">{m.label}</span>
                <span className="font-mono-num text-[#F3C63F]">+{formatShortNum(m.rewardGold)}</span>
              </div>
              <div className="w-full h-1 bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-[#F3C63F]"
                  style={{ width: `${Math.min(100, (m.progress / Math.max(0.1, m.target)) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* TOP-CENTER: Land Goal Progress + Protection Timer + Event Banner */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20 pointer-events-none">
        <div className="bg-[#0B172A]/92 border border-slate-700/75 rounded px-2.5 sm:px-4 py-1.5 shadow-lg min-w-[210px] sm:min-w-[270px]">
          <div className="flex items-center justify-between gap-2 sm:gap-4 text-[10.5px] sm:text-xs font-mono-num font-bold">
            <span className="font-bold text-white">{playerPct.toFixed(1)}% of the land</span>
            <span className="text-[#F3C63F] font-bold">Goal {sim.config.goalAreaPercent}%</span>
            <span className={sim.protectionRemaining > 0 ? 'text-sky-300 font-semibold' : 'text-slate-300'}>
              {sim.protectionRemaining > 0
                ? `Protected ${formatClock(sim.protectionRemaining)}`
                : timeLeft === null
                ? '∞'
                : formatClock(timeLeft)}
            </span>
          </div>
          <div className="relative w-full h-2 bg-slate-800 rounded mt-1 overflow-hidden">
            <div
              className="h-full bg-[#F3C63F] transition-all duration-300"
              style={{ width: `${Math.min(100, playerPct)}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white"
              style={{ left: `${Math.min(100, sim.config.goalAreaPercent)}%` }}
            />
          </div>
        </div>
      </div>

      {/* TOP-RIGHT: Exact Reference Control Cluster */}
      <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1.5 z-20">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowPerfSettings((v) => !v)}
            className={`h-9 px-2 rounded border text-[11px] font-mono-num font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              showPerfSettings
                ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                : 'bg-[#0E192B]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="Simulation Refresh Rate (Hz) & Performance"
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{tickRateHz}Hz</span>
          </button>
          <button
            onClick={() =>
              setSpeed((s) => {
                const next = SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length];
                saveSettings({ gameSpeed: next });
                return next;
              })
            }
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] text-xs font-mono-num font-bold text-white cursor-pointer"
            title="Cycle simulation speed"
          >
            {speed}x
          </button>
          <button
            onClick={() => setPaused((p) => !p)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="Pause / Play"
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setShowHelp(true)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="How to play Blitz"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSim(null)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-rose-500 flex items-center justify-center text-white cursor-pointer"
            title="Return to setup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showPerfSettings && (
          <div className="pointer-events-auto w-[min(280px,82vw)] bg-[#0B172A]/96 border border-[#F3C63F]/75 rounded-md p-3 shadow-2xl text-left">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-[#F3C63F]" />
                <span className="text-xs font-bold text-white">Simulation Refresh Rate</span>
              </div>
              <button
                onClick={() => setShowPerfSettings(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                title="Close refresh rate settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10.5px] text-slate-300 leading-snug mb-2">
              Controls how often battle waves &amp; AI step per second while keeping expansion speed unchanged. Lower Hz reduces lag on Huge maps.
            </p>
            <div className="grid grid-cols-5 gap-1">
              {REFRESH_RATE_OPTIONS.map((hz) => {
                const active = tickRateHz === hz;
                return (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => {
                      setTickRateHz(hz);
                      saveSettings({ tickRateHz: hz });
                    }}
                    className={`py-1.5 rounded border text-[11px] font-mono-num font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                        : 'bg-[#14233B] border-slate-700 hover:border-[#F3C63F] text-slate-100'
                    }`}
                  >
                    {hz}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
              <span>Current: <strong className="text-[#F3C63F] font-mono-num">{tickRateHz} Hz</strong></span>
              <span>
                {tickRateHz <= 30
                  ? 'Low CPU / Huge Maps'
                  : tickRateHz === 45
                  ? 'Balanced Smooth'
                  : tickRateHz === 60
                  ? 'Standard (Default)'
                  : 'High-Refresh Display'}
              </span>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-700/70">
              <div className="flex items-center justify-between text-[11px] font-bold text-white mb-1">
                <span>Advanced AI Threshold</span>
                <span className="font-mono-num text-[#F3C63F]">&le; {sim.advancedAIActivationThreshold} powers</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={BLITZ_SIM_CONFIG.minAdvancedAIThreshold}
                  max={BLITZ_SIM_CONFIG.maxAdvancedAIThreshold}
                  step={1}
                  value={sim.advancedAIActivationThreshold}
                  onChange={(e) => {
                    const v = sanitizeAdvancedAIThreshold(Number(e.target.value));
                    sim.setAdvancedAIActivationThreshold(v);
                    saveConfigPatch({ advancedAIActivationThreshold: v });
                    forceRefresh();
                  }}
                  className="atlas-slider flex-1"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {[7, 10, 15].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        sim.setAdvancedAIActivationThreshold(preset);
                        saveConfigPatch({ advancedAIActivationThreshold: preset });
                        forceRefresh();
                      }}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num font-bold cursor-pointer ${
                        sim.advancedAIActivationThreshold === preset
                          ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                          : 'bg-[#14233B] border-slate-700 text-slate-300 hover:border-[#F3C63F]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
                <span>Major Powers: <strong className="text-slate-200">{sim.getSurvivingMajorPowerCount()}</strong></span>
                <span>Tier 2 Active: <strong className="text-emerald-300">{sim.getActiveTier2Count()}</strong></span>
              </div>
            </div>
          </div>
        )}

        {/* Fantasy Realm Command Strip */}
        {isFantasy && sim.fantasy && (
          <div className="flex flex-wrap justify-end gap-1 max-w-[260px]">
            {[
              { id: 'treasury' as const, label: 'Crown', icon: Crown, color: 'text-amber-300' },
              { id: 'prestige' as const, label: 'Houses', icon: Shield, color: 'text-[#E6C068]' },
              { id: 'dragons' as const, label: 'Dragons', icon: Flame, color: 'text-orange-400' },
              { id: 'sieges' as const, label: 'Sieges', icon: Castle, color: 'text-rose-300' },
              { id: 'trade' as const, label: 'Trade', icon: Anchor, color: 'text-purple-300' },
              { id: 'supply' as const, label: 'Supply', icon: Coins, color: 'text-emerald-300' },
              { id: 'winter' as const, label: 'Winter', icon: Snowflake, color: 'text-sky-300' },
              { id: 'chronicle' as const, label: 'Lore', icon: ScrollText, color: 'text-[#E6C068]' },
              { id: 'layers' as const, label: 'Layers', icon: Layers, color: 'text-[#F5E4B8]' },
              { id: 'saves' as const, label: 'Save', icon: Save, color: 'text-amber-200' },
            ].map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFantasyPanel(fantasyPanel === btn.id ? null : btn.id)}
                  title={btn.label}
                  className={`px-2 py-1 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                    fantasyPanel === btn.id
                      ? 'bg-[#8C6322] border-[#F5E4B8] text-white'
                      : 'bg-[#17130E]/92 border-[#8C6D3F]/55 hover:border-[#E6C068] text-[#F1E8D2]'
                  }`}
                >
                  <Icon className={`w-3 h-3 ${btn.color}`} />
                  <span className="hidden sm:inline">{btn.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowAdvantages(true)}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              player.pendingAdvantageChoices > 0
                ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                : 'bg-[#0E192B]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="Advantages & Landmarks"
          >
            <Star className="w-4 h-4" fill={player.pendingAdvantageChoices > 0 ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={() => {
              const nm = !muted;
              soundEngine.muted = nm;
              setMuted(nm);
              saveSettings({ soundMuted: nm });
            }}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="Toggle Audio"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => mapRef.current?.focusPoint(player.x, player.y, 2.5)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="Center on your nation"
          >
            <Crosshair className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setNotificationsTab(pendingProposals.length > 0 ? 'offers' : sim.unreadWorldDiploCount > 0 ? 'world' : 'offers');
              setShowNotifications(true);
            }}
            className={`relative w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              pendingProposals.length > 0
                ? 'bg-amber-600/95 border-amber-300 text-white'
                : totalNotifUnread > 0
                ? 'bg-[#1D2E48]/95 border-sky-400/80 text-sky-200'
                : 'bg-[#0E192B]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="Notifications, Offers, Aid & World Relations"
          >
            <Bell className="w-4 h-4" />
            {totalNotifUnread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 rounded-full bg-[#F3C63F] text-[#101824] text-[9.5px] font-bold flex items-center justify-center">
                {totalNotifUnread > 99 ? '99+' : totalNotifUnread}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setDiploTab('overview');
              setShowDiplomacy(true);
            }}
            className={`relative w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              pendingProposals.length > 0
                ? 'bg-purple-700 border-purple-300 text-white'
                : 'bg-[#0E192B]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="Diplomacy, Coalitions & Strategic Doctrines"
          >
            <Handshake className="w-4 h-4" />
            {pendingProposals.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#F3C63F] text-[#101824] text-[10px] font-bold flex items-center justify-center">
                {pendingProposals.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setShowTradeHub((v) => !v)}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              showTradeHub || player.isSuperpower
                ? showTradeHub
                  ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                  : 'bg-[#1D2E48]/95 border-[#F3C63F]/80 text-[#F3C63F]'
                : 'bg-[#0E192B]/92 border-slate-700 hover:border-[#F3C63F] text-slate-300'
            }`}
            title={player.isSuperpower ? 'Superpower Trade Routes & Chokepoints' : 'Strategic Chokepoints & Superpowers'}
          >
            <Crown className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <button
            onClick={() => mapRef.current?.zoomBy(1.3)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={() => mapRef.current?.zoomBy(1 / 1.3)}
            className="w-9 h-9 rounded bg-[#0E192B]/92 border border-slate-700 hover:border-[#F3C63F] flex items-center justify-center text-white cursor-pointer"
            title="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowExpansionControls((v) => !v)}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              showExpansionControls
                ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                : 'bg-[#0B172A]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="Expansion Designs & Territorial Expansion Controls"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowAIDebug((v) => !v)}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer transition-colors ${
              showAIDebug
                ? 'bg-[#F3C63F] border-[#FFF3C4] text-[#101824]'
                : 'bg-[#0B172A]/92 border-slate-700 hover:border-[#F3C63F] text-white'
            }`}
            title="AI Decision Trace (Debug View)"
          >
            <Bug className="w-4 h-4" />
          </button>
          <button
            onClick={triggerSampleAttack}
            className="w-9 h-9 rounded bg-[#8B1E24]/95 hover:bg-[#A62830] border border-rose-400/70 flex items-center justify-center text-white cursor-pointer transition-colors"
            title="Debug: Launch Sample Attack"
          >
            <Swords className="w-4 h-4" />
          </button>
        </div>

        {showExpansionControls && (
          <div className="pointer-events-auto w-[min(340px,86vw)] max-h-[68vh] overflow-y-auto bg-[#0B172A]/96 border border-[#F3C63F]/70 rounded-md p-3 shadow-2xl text-left">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-white">Expansion Pattern &amp; Controls</span>
              <button
                onClick={() => setShowExpansionControls(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                title="Close panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {sim.fantasy && (
              <div className="mb-3 pb-2.5 border-b border-[#C9A255]/35 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#F5E4B8]">Fantasy Expansion Pacing</span>
                  <span className="font-mono text-[#E6C068]">
                    {(sim.fantasy.config.fantasyExpansionPace ?? 0.45).toFixed(2)}× ·{' '}
                    {(sim.fantasy.config.fantasyExpansionPace ?? 0.45) <= 0.35
                      ? 'Grand Epic'
                      : (sim.fantasy.config.fantasyExpansionPace ?? 0.45) <= 0.65
                      ? 'Monumental'
                      : (sim.fantasy.config.fantasyExpansionPace ?? 0.45) <= 1.1
                      ? 'Balanced'
                      : 'Fast Blitz'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.0}
                  step={0.05}
                  value={sim.fantasy.config.fantasyExpansionPace ?? 0.45}
                  onChange={(e) => {
                    const pace = Number(e.target.value);
                    if (sim.fantasy) {
                      sim.fantasy.config.fantasyExpansionPace = pace;
                    }
                    if (sim.config.fantasyConfig) {
                      sim.config.fantasyConfig.fantasyExpansionPace = pace;
                    }
                    updateFantasyConfig({ fantasyExpansionPace: pace });
                    forceRefresh();
                  }}
                  className="w-full accent-[#E6C068]"
                />
                <div className="flex justify-between text-[9px] text-slate-400">
                  <span>0.15× Grand Epic</span>
                  <span>0.45× Default</span>
                  <span>2.0× Blitz</span>
                </div>
              </div>
            )}
            <ExpansionControlsPanel
              compact
              design={sim.expansionDesign}
              controls={sim.expansionControls}
              onChangeDesign={(id) => {
                sim.setExpansionDesign(id);
                saveConfigPatch({ expansionDesign: id });
                forceRefresh();
              }}
              onChangeControl={(key, value) => {
                sim.setExpansionControls({ [key]: value });
                saveConfigPatch({ expansionControls: { [key]: value } });
                forceRefresh();
              }}
              onResetControls={() => {
                sim.resetExpansionControls();
                saveConfigPatch({ expansionControls: { ...DEFAULT_EXPANSION_CONTROLS } });
                forceRefresh();
              }}
            />
          </div>
        )}
      </div>

      {/* CENTER START PROMPT (only shown before the match begins) */}
      {sim.stage === 'CHOOSING_START' && (
        <div className="absolute top-[22%] left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20 pointer-events-none">
          <div className="px-5 py-2 rounded bg-[#F3C63F] text-[#101824] font-bold text-base shadow-xl">
            Choose where to start
          </div>
          <button
            onClick={() => sim.startNow()}
            className="pointer-events-auto px-3.5 py-1 rounded bg-[#0E192B]/90 border border-[#F3C63F] text-[#F3C63F] text-xs font-mono-num font-bold cursor-pointer hover:bg-[#1A2D4A]"
          >
            The match starts in {Math.ceil(sim.preMatchCountdown)} s (Click to start)
          </button>
        </div>
      )}

      {/* RIGHT-SIDE NOTIFICATION & EVENT STACK (keeps the center map 100% clear!) */}
      <div className="absolute top-[118px] right-2.5 flex flex-col items-end gap-1.5 z-20 pointer-events-none w-[min(264px,48vw)]">
        {/* Special auto-dismissing Troop & Gold Aid Toasts */}
        {sim.aidToasts.map((toast) => {
          const fromN = sim.nations[toast.fromId];
          const toN = sim.nations[toast.toId];
          const received = toast.kind === 'troops_received' || toast.kind === 'gold_received';
          const isGold = toast.kind.startsWith('gold');
          const pctLeft = Math.max(0, Math.min(100, (toast.timer / 5.5) * 100));
          return (
            <div
              key={`aid-${toast.id}`}
              className={`pointer-events-auto w-full rounded shadow-xl border overflow-hidden ${
                received
                  ? 'bg-[#0D2B1D]/95 border-emerald-400/85 text-emerald-50'
                  : 'bg-[#0F243D]/95 border-sky-400/80 text-sky-50'
              }`}
            >
              <div className="px-2.5 py-1.5 flex items-center gap-2">
                {received ? (
                  <ArrowDownLeft className="w-4 h-4 text-emerald-300 shrink-0" />
                ) : (
                  <ArrowUpRight className="w-4 h-4 text-sky-300 shrink-0" />
                )}
                <div className="min-w-0 flex-1 text-left">
                  <div className="text-[10.5px] font-extrabold leading-tight truncate">
                    {received
                      ? `${fromN?.name || 'Ally'} sent ${isGold ? 'Gold' : 'Troops'}`
                      : `Sent ${isGold ? 'Gold' : 'Troops'} to ${toN?.name || 'Ally'}`}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9.5px] opacity-90 mt-0.5">
                    <span className="truncate capitalize">{toast.purpose.replace(/_/g, ' ')}</span>
                    <span className={`font-mono-num font-bold shrink-0 ${isGold ? 'text-[#F3C63F]' : received ? 'text-emerald-300' : 'text-sky-200'}`}>
                      {received ? '+' : '-'}{formatShortNum(toast.amount)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="h-0.5 w-full bg-black/35">
                <div
                  className={received ? 'h-full bg-emerald-400' : 'h-full bg-sky-400'}
                  style={{ width: `${pctLeft}%` }}
                />
              </div>
            </div>
          );
        })}

        {/* 5-second Interactive Player Offers, Coalition Invites & Troop Requests/Demands */}
        {onScreenProposals.map((p) => {
          const sender = sim.nations[p.fromId];
          const isTroopReq = p.kind === 'troop_request';
          const isDemand = p.kind === 'troop_demand';
          const isCoalition = p.kind === 'coalition_invite';
          const isRenewal = p.kind === 'alliance_renewal';
          const maxToast = isRenewal ? 8.0 : 5.0;
          const pctLeft = Math.max(0, Math.min(100, ((p.toastRemaining ?? 0) / maxToast) * 100));
          const cardTone = isDemand
            ? 'bg-[#2E1019]/96 border-rose-400/85'
            : isTroopReq
            ? 'bg-[#2B200B]/96 border-amber-400/85'
            : isCoalition
            ? 'bg-[#211438]/96 border-purple-400/85'
            : isRenewal
            ? 'bg-[#0F2A22]/96 border-emerald-400/85'
            : 'bg-[#0E2038]/96 border-sky-400/80';
          const barTone = isDemand
            ? 'bg-rose-400'
            : isTroopReq
            ? 'bg-amber-400'
            : isCoalition
            ? 'bg-purple-400'
            : isRenewal
            ? 'bg-emerald-400'
            : 'bg-sky-400';
          return (
            <div key={`prop-${p.id}`} className={`pointer-events-auto w-full rounded shadow-2xl border overflow-hidden text-left ${cardTone}`}>
              <div className="px-2.5 py-2 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                      style={{ backgroundColor: sender?.color || '#94A3B8' }}
                    />
                    <span className="text-[11px] font-extrabold text-white truncate">{sender?.name || 'Nation'}</span>
                  </div>
                  <button
                    onClick={() => {
                      sim.dismissProposalToInbox(p.id);
                      forceRefresh();
                    }}
                    className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                    title="Move to Notifications inbox"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold uppercase tracking-wide text-slate-200">
                  <span>{isDemand ? 'Troop Demand' : isTroopReq ? 'Troop Request (SOS)' : isCoalition ? 'Coalition Invite' : isRenewal ? 'Alliance Renewal' : p.kind.replace(/_/g, ' ')}</span>
                  {p.troopAmount ? (
                    <span className="font-mono-num text-[#F3C63F]">{formatShortNum(p.troopAmount)}</span>
                  ) : null}
                </div>
                <div className="text-[10px] leading-snug text-slate-200/95 line-clamp-2">{p.message}</div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    onClick={() => {
                      sim.respondToProposal(p.id, 'accept');
                      forceRefresh();
                    }}
                    className="flex-1 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                  >
                    {isTroopReq || isDemand ? 'Send Troops' : isCoalition ? 'Join' : isRenewal ? 'Renew' : 'Accept'}
                  </button>
                  <button
                    onClick={() => {
                      sim.respondToProposal(p.id, 'reject');
                      forceRefresh();
                    }}
                    className="flex-1 py-1 rounded bg-rose-700/90 hover:bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    {isTroopReq || isDemand ? 'Refuse' : 'Decline'}
                  </button>
                </div>
              </div>
              <div className="h-1 w-full bg-black/40" title="Moves to Notifications after 5s">
                <div className={`h-full transition-[width] duration-100 ${barTone}`} style={{ width: `${pctLeft}%` }} />
              </div>
            </div>
          );
        })}

        {(sim.upcomingEvent || sim.activeEvent) && (
          <div className="w-full bg-[#231538]/92 border border-purple-400/75 rounded px-2.5 py-1.5 shadow-lg">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-purple-100">
              <span className="truncate">{sim.upcomingEvent ? sim.upcomingEvent.def.name : sim.activeEvent!.def.name}</span>
              <span className="font-mono-num text-purple-300 shrink-0">
                {sim.upcomingEvent
                  ? `In ${formatClock(sim.upcomingEvent.countdown)}`
                  : formatClock(sim.activeEvent!.remaining)}
              </span>
            </div>
            <div className="text-[9.5px] leading-snug text-purple-200/90 mt-0.5">
              {sim.upcomingEvent ? sim.upcomingEvent.def.description : sim.activeEvent!.def.description}
            </div>
          </div>
        )}

        {sim.banner && (
          <div
            className={`w-full px-3 py-2 rounded shadow-xl border text-left ${
              sim.banner.tone === 'green'
                ? 'bg-[#1f5e2c]/95 border-[#86efac]/85 text-white'
                : sim.banner.tone === 'purple'
                ? 'bg-[#4c2478]/95 border-purple-300/85 text-white'
                : 'bg-[#F3C63F]/95 border-[#FFF3C4] text-[#101824]'
            }`}
          >
            <div className="text-xs font-extrabold leading-tight">{sim.banner.title}</div>
            <div className="text-[10px] font-medium mt-0.5 opacity-95 leading-snug">{sim.banner.subtitle}</div>
          </div>
        )}

        {showTradeHub && (
          <div className="pointer-events-auto w-[min(280px,82vw)] bg-[#0B172A]/96 border border-[#F3C63F]/65 rounded-md p-2.5 shadow-2xl text-left">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#F3C63F]">
                <Crown className="w-3.5 h-3.5" />
                <span>Trade Control & Canals</span>
              </div>
              <button onClick={() => setShowTradeHub(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-[10px] text-slate-300 mb-2">
              {player.isSuperpower
                ? 'Superpower unlocked: blockade rivals or reroute trade through your canals.'
                : 'Reach top-4 power rank to unlock trade blockades & rerouting.'}
            </div>
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Superpowers</div>
            <div className="flex flex-wrap gap-1 mb-2">
              {sim.getSuperpowers().map((sp) => (
                <button
                  key={sp.id}
                  onClick={() => mapRef.current?.focusPoint(sp.x, sp.y, 2.2)}
                  className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 hover:border-[#F3C63F] text-[9.5px] font-bold text-slate-100 cursor-pointer"
                >
                  {sp.name} · {sim.getAreaPct(sp.id).toFixed(1)}%
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Strategic Canals</span>
              {player.isSuperpower && player.tradeRerouteLandmarkId && (
                <button
                  onClick={() => sim.setTradeReroute(null)}
                  className="text-[9.5px] font-bold text-rose-300 hover:text-rose-200 cursor-pointer"
                >
                  Clear reroute
                </button>
              )}
            </div>
            <div className="flex flex-col gap-1 max-h-[168px] overflow-y-auto pr-0.5">
              {sim.getChokepoints().map((lm) => {
                const holder = lm.ownerId >= 0 ? sim.nations[lm.ownerId] : undefined;
                const isMine = lm.ownerId === player.id;
                const isReroute = player.tradeRerouteLandmarkId === lm.id;
                return (
                  <div
                    key={lm.id}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border text-[10px] ${
                      isReroute
                        ? 'bg-[#2B230B]/90 border-[#F3C63F]'
                        : 'bg-[#101F36]/90 border-slate-700/80'
                    }`}
                  >
                    <button
                      onClick={() => mapRef.current?.focusPoint(lm.x, lm.y, 3.0)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="font-bold text-sky-200 truncate">{lm.name}</div>
                      <div className="text-[9px] text-slate-400 font-mono-num truncate">
                        +{formatShortNum(lm.effectiveGoldPerSec || lm.goldPerSec)}/s · {holder ? holder.name : 'Unclaimed'}
                      </div>
                    </button>
                    {isMine && player.isSuperpower && (
                      <button
                        onClick={() => sim.setTradeReroute(isReroute ? null : lm.id)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer shrink-0 ${
                          isReroute
                            ? 'bg-[#F3C63F] text-[#101824]'
                            : 'bg-[#1E3A5F] hover:bg-[#2B5286] text-sky-100 border border-slate-600'
                        }`}
                      >
                        {isReroute ? 'Active' : 'Reroute'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* LIVE NEWS FEED (Lower-Left above dock) */}
      <div className="hidden md:flex absolute left-2.5 bottom-[154px] flex-col gap-1 z-20 max-w-[270px]">
        {sim.news.slice(0, 3).map((item) => (
          <button
            key={item.id}
            onClick={() => item.x !== undefined && item.y !== undefined && mapRef.current?.focusPoint(item.x, item.y, 2.8)}
            className={`px-2.5 py-1 rounded bg-[#0E192B]/90 border text-[11px] text-left truncate cursor-pointer ${
              item.tone === 'gold'
                ? 'border-[#F3C63F]/85 bg-[#261D09]/92 text-[#FEF08A] font-bold'
                : item.tone === 'purple'
                ? 'border-purple-400/70 text-purple-100'
                : item.tone === 'danger'
                ? 'border-rose-500/60 text-rose-100'
                : item.tone === 'success'
                ? 'border-emerald-500/60 text-emerald-100'
                : 'border-slate-700/70 hover:border-[#F3C63F] text-slate-100'
            }`}
          >
            {item.text}
          </button>
        ))}
      </div>

      {/* 10s ADVANCE ATTACK WARNING + UNDER-ATTACK ALERT LINE + SELECTED NATION CARD (above bottom bar) */}
      <div className="absolute bottom-[148px] sm:bottom-[152px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-30 w-[min(96vw,520px)] pointer-events-none">
        {attackWarnings.length > 0 && (
          <button
            onClick={() => mapRef.current?.focusPoint(attackWarnings[0].x, attackWarnings[0].y, 2.5)}
            className="pointer-events-auto w-full px-3 py-1.5 rounded bg-amber-900/95 hover:bg-amber-800 border border-[#F3C63F]/90 text-amber-50 text-[11px] font-bold flex items-center justify-between gap-2 shadow-xl cursor-pointer animate-pulse"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Swords className="w-3.5 h-3.5 text-[#F3C63F] shrink-0" />
              <span className="truncate">
                Incoming attack warning:{' '}
                {attackWarnings
                  .map((w) => `${w.attackerName} (${w.kind}, ${w.remainingSec}s)`)
                  .join(' · ')}
              </span>
            </span>
            <span className="text-[10px] font-mono-num text-[#F3C63F] shrink-0">Jump</span>
          </button>
        )}
        {incomingAttacks.length > 0 && (
          <button
            onClick={() => mapRef.current?.focusPoint(incomingAttacks[0].x, incomingAttacks[0].y, 2.5)}
            className="pointer-events-auto w-full px-3 py-1.5 rounded bg-[#7F1D1D]/95 hover:bg-[#991B1B] border border-rose-400/85 text-white text-[11px] font-bold flex items-center justify-between gap-2 shadow-xl cursor-pointer"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Swords className="w-3.5 h-3.5 text-rose-200 shrink-0" />
              <span className="truncate">
                Under attack by {incomingAttacks.map((a) => `${a.attackerName} (${formatShortNum(a.troops)})`).join(', ')}
              </span>
            </span>
            <span className="text-[10px] font-mono-num text-rose-200 shrink-0">Jump</span>
          </button>
        )}

        {ctxNation && (() => {
          const prof = sim.diplomacy.getProfile(ctxNation.id);
          const rel = sim.diplomacy.getRelation(ctxNation.id, player.id);
          const docDef = DOCTRINES[prof.primary];
          const isAlly = player.allies.includes(ctxNation.id);
          const isTrading = player.tradingWith.includes(ctxNation.id);
          return (
            <div className="pointer-events-auto w-full bg-[#0B172A]/95 border border-slate-600/80 rounded-md px-3 sm:px-4 py-2 shadow-2xl">
              <div className="flex items-center justify-between gap-3 mb-1">
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-white min-w-0">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: ctxNation.color }} />
                  <span className="truncate">{ctxNation.name}</span>
                  <span
                    className="hidden sm:inline text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 shrink-0"
                    style={{ color: docDef.color }}
                  >
                    {docDef.shortName}
                    {prof.secondary ? ` · ${DOCTRINES[prof.secondary].shortName}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-[11px] font-mono-num font-bold text-slate-200 shrink-0">
                  <span>{sim.getAreaPct(ctxNation.id).toFixed(1)}% · {formatShortNum(ctxNation.troops)}</span>
                  <button onClick={() => setContextNationId(null)} className="text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono-num text-slate-300 mb-2">
                <span>Status: <strong className="text-white capitalize">{rel.status}</strong></span>
                <span>Trust: <strong className="text-emerald-300">{Math.round(rel.trust)}</strong></span>
                <span>Hostility: <strong className="text-rose-300">{Math.round(rel.hostility)}</strong></span>
                <span>Fear: <strong className="text-amber-300">{Math.round(rel.fear)}</strong></span>
                <span>Rep: <strong className="text-sky-300">{Math.round(prof.reputation)}</strong></span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => {
                    if (isAlly && (sim.config.negotiatedAllianceExits ?? true)) {
                      setBreakAllianceTargetId(ctxNation.id);
                      setContextNationId(null);
                    } else {
                      sim.askAlliance(ctxNation.id, 'defensive_alliance');
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-[#2B6CB0] hover:bg-[#3A7FD1] border border-sky-400/50 text-[11px] font-bold text-white cursor-pointer"
                >
                  {isAlly ? 'Break alliance' : 'Ask for an alliance'}
                </button>
                {!isAlly && (
                  <button
                    onClick={() => sim.askAlliance(ctxNation.id, 'nap')}
                    className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[11px] font-bold text-sky-100 cursor-pointer"
                  >
                    NAP
                  </button>
                )}
                {isAlly && (
                  <button
                    onClick={() => sim.sendTroopsTo(ctxNation.id, 0.15)}
                    className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[11px] font-bold text-sky-200 cursor-pointer"
                  >
                    Send 15%
                  </button>
                )}
                {isAlly && (() => {
                  const allyRem = sim.getAllianceRemainingWith(ctxNation.id);
                  if (allyRem === null) return null;
                  const canRenew = sim.canRenewAllianceWith(ctxNation.id);
                  const ceil = Math.max(0, Math.ceil(allyRem));
                  const timeText = ceil >= 60 ? `${Math.floor(ceil / 60)}:${String(ceil % 60).padStart(2, '0')}` : `${ceil}s`;
                  return (
                    <button
                      disabled={!canRenew}
                      onClick={() => {
                        if (sim.renewAllianceWith(ctxNation.id)) forceRefresh();
                      }}
                      title={
                        canRenew
                          ? `Renew alliance for another full term (${timeText} remaining)`
                          : `Alliance expires in ${timeText} — renewable in final 50s`
                      }
                      className={`px-2.5 py-1 rounded border text-[11px] font-bold font-mono-num whitespace-nowrap ${
                        canRenew
                          ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300/75 text-white cursor-pointer'
                          : 'bg-[#0E2034] border-slate-700 text-slate-300 cursor-not-allowed'
                      }`}
                    >
                      {canRenew ? `Renew (${timeText})` : `Ally ${timeText}`}
                    </button>
                  );
                })()}
                {(() => {
                  const hasPeace = sim.hasPeaceTreatyWith(ctxNation.id);
                  const peaceRem = sim.getPeaceRemainingWith(ctxNation.id);
                  if (hasPeace) {
                    return (
                      <button
                        onClick={() => {
                          sim.withdrawPeaceWith(ctxNation.id);
                          forceRefresh();
                        }}
                        title="Immediately cancel peace treaty & truce (incurs diplomatic trust & reputation penalties)"
                        className="px-2.5 py-1 rounded bg-[#8B1E24] hover:bg-[#A62830] border border-amber-400/75 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                      >
                        <span>Withdraw Peace</span>
                        {peaceRem > 0 && (
                          <span className="font-mono-num text-[10px] text-amber-200">{Math.ceil(peaceRem)}s</span>
                        )}
                      </button>
                    );
                  }
                  return (
                    <button
                      onClick={() => {
                        sim.offerPeaceTo(ctxNation.id);
                        forceRefresh();
                      }}
                      className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[11px] font-bold text-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      Peace
                    </button>
                  );
                })()}
                <button
                  onClick={() => sim.toggleTrade(ctxNation.id)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer ${
                    isTrading
                      ? 'bg-[#7F1D1D] hover:bg-[#991B1B] border-rose-400/60 text-white'
                      : 'bg-[#1E3A5F] hover:bg-[#2B5286] border-slate-600 text-white'
                  }`}
                >
                  {isTrading ? 'Stop trading' : 'Trade'}
                </button>
                <button
                  onClick={() => sim.sendGold(ctxNation.id, 50_000)}
                  className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[11px] font-bold text-[#F3C63F] cursor-pointer"
                >
                  +50K Gold
                </button>
                {player.isSuperpower && (
                  <button
                    onClick={() => sim.toggleTradeBlockade(ctxNation.id)}
                    className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer flex items-center gap-1 ${
                      player.tradeBlockedTargets?.includes(ctxNation.id)
                        ? 'bg-[#8B1E24] hover:bg-[#A62830] border-rose-400 text-white'
                        : 'bg-[#2B1D24] hover:bg-[#472630] border-rose-500/60 text-rose-200'
                    }`}
                  >
                    <Ban className="w-3 h-3" />
                    {player.tradeBlockedTargets?.includes(ctxNation.id) ? 'Lift Blockade' : 'Blockade'}
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* BOTTOM-CENTER: SIGNATURE BLITZ COMMAND DOCK */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[min(98vw,860px)] bg-[#0E192B]/96 border border-slate-700/80 rounded-md shadow-2xl px-3 py-2 flex flex-col gap-1.5 z-20">
        {/* Placement Helper OR Default Hint + Auto-Expand */}
        {activeSlotDef ? (
          <div className="flex items-center justify-between gap-2 text-xs bg-[#182945] px-2.5 py-1 rounded border border-[#F3C63F]/60">
            <span className="text-[#F3C63F] font-semibold truncate">{activeSlotDef.description}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {!activeSlotDef.isWeapon && (
                <button
                  disabled={sim.stage !== 'PLAYING' || !player.alive}
                  onClick={() => {
                    if (sim.stage !== 'PLAYING' || !player.alive) return;
                    const spot = sim.getOptimalBuildSpot(player, activeSlotDef.id);
                    if (spot) {
                      sim.placeBuildingOrWeapon(player, activeSlotDef.id, spot[0], spot[1]);
                      if (!sim.severalBuildMode) sim.activeBuildSlot = null;
                      forceRefresh();
                    }
                  }}
                  className="px-2.5 py-0.5 rounded bg-[#2B5D9E] hover:bg-[#3A75C2] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold cursor-pointer"
                >
                  Place it for me
                </button>
              )}
              <button
                onClick={() => {
                  sim.severalBuildMode = !sim.severalBuildMode;
                  forceRefresh();
                }}
                className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                  sim.severalBuildMode ? 'bg-[#F3C63F] text-[#101824] border-[#F3C63F] font-bold' : 'border-slate-600 text-slate-200'
                }`}
              >
                Several
              </button>
              <button
                onClick={() => {
                  sim.activeBuildSlot = null;
                  forceRefresh();
                }}
                className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-[10.5px] sm:text-[11px]">
            <span className="text-slate-300 font-semibold truncate mr-2">
              Click free land to expand · Click a rival for diplomacy
            </span>
            <label className="flex items-center gap-2 text-slate-200 font-semibold cursor-pointer">
              <span>Auto-expand</span>
              <input
                type="checkbox"
                checked={sim.autoExpand}
                onChange={(e) => {
                  sim.autoExpand = e.target.checked;
                  saveSettings({ autoExpand: e.target.checked });
                  forceRefresh();
                }}
                className="accent-[#F3C63F] w-3.5 h-3.5"
              />
            </label>
          </div>
        )}

        {/* Green Troops Bar & Gold Counter */}
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <div className="flex items-center justify-between text-[11px] font-mono-num mb-0.5">
              <span className="font-bold text-white">
                {formatShortNum(player.troops)} / {formatShortNum(player.troopCap)}
              </span>
              <span className="text-emerald-400 font-semibold">+{Math.round(player.troopRate)}/s</span>
            </div>
            <div className="relative w-full h-2.5 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-[#3BB54A] transition-all duration-150" style={{ width: `${troopRatio * 100}%` }} />
              {/* Optimal troop growth peak marker (0.73 / 1.73 ≈ 42.2%) */}
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.85)] pointer-events-none"
                style={{ left: '42.2%' }}
                title="Optimal growth peak (42.2% full)"
              />
            </div>
          </div>

          <div className="min-w-[115px] text-right font-mono-num">
            <div className="text-sm font-bold text-[#F3C63F] leading-none">{formatShortNum(player.gold)}</div>
            <div className="text-[10px] text-slate-300 leading-none mt-0.5">
              Gold +{formatShortNum(player.goldRate)}/s
            </div>
          </div>
        </div>

        {/* Send % Row + +20% Troops */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono-num font-bold text-slate-200 min-w-[78px]">
            Sends {formatShortNum(sendsTroops)}
          </span>
          {SEND_PERCENTS.map((pct) => {
            const active = Math.abs(sim.sendPercent - pct) < 0.01;
            return (
              <button
                key={pct}
                onClick={() => {
                  sim.sendPercent = pct;
                  saveSettings({ sendPercent: pct });
                  forceRefresh();
                }}
                className={`flex-1 py-1 rounded text-[11px] font-mono-num font-bold border cursor-pointer ${
                  active
                    ? 'bg-[#2B6CB0] border-[#90CDF4] text-white'
                    : 'bg-[#172842] border-slate-700 text-slate-200 hover:border-slate-500'
                }`}
              >
                {Math.round(pct * 100)}%
              </button>
            );
          })}
          {(() => {
            const emerCd = sim.emergencyTroopsCooldownRemaining;
            const emerCost = sim.getEmergencyTroopsCost();
            const emerPct = Math.round(sim.economyTuning.emergencyTroopsPct);
            const emerDisabled =
              player.gold < emerCost ||
              emerCd > 0 ||
              sim.stage !== 'PLAYING' ||
              !player.alive;
            return (
              <button
                onClick={() => sim.buyEmergencyTroops()}
                disabled={emerDisabled}
                title={`Supplies +${emerPct}% troop cap. Next cooldown: ${sim.getEmergencyTroopsCooldownDuration()}s (used ${sim.emergencyTroopsUses}×)`}
                className="px-2.5 py-1 rounded bg-[#1B3354] hover:bg-[#274875] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600 text-[10px] font-bold text-center leading-tight cursor-pointer shrink-0 min-w-[74px]"
              >
                <div>+{emerPct}% Troops</div>
                <div className="text-[#F3C63F] font-mono-num">
                  {emerCd > 0 ? `${Math.ceil(emerCd)}s` : formatShortNum(emerCost)}
                </div>
              </button>
            );
          })()}
        </div>

        {/* Era-Specific Building & Weapon Icon Slots (Barracks hidden in Classic mode) */}
        <div
          className={`grid gap-1 ${
            sim.gameplayMode === 'classic'
              ? 'grid-cols-6 sm:grid-cols-[repeat(12,minmax(0,1fr))]'
              : 'grid-cols-7 sm:grid-cols-[repeat(13,minmax(0,1fr))]'
          }`}
        >
          {(sim.gameplayMode === 'classic'
            ? activeActions.filter((a) => a.id !== 'barracks')
            : activeActions
          ).map((act) => {
            const cost = sim.getActionCost(act.id, player);
            const count = player.buildingCounts[act.id] || 0;
            const affordable = player.gold >= cost;
            const selected = sim.activeBuildSlot === act.id;
            const dynamicBonusNote =
              act.id === 'city'
                ? ` (+${formatShortNum(sim.economyTuning.cityTroopCapBonus)} Cap/lv)`
                : act.id === 'factory'
                ? ` (+${formatShortNum(sim.economyTuning.factoryGoldBonus)} Gold/s)`
                : act.id === 'port'
                ? ` (+${formatShortNum(sim.economyTuning.portGoldBonus)} Gold/s)`
                : act.id === 'barracks'
                ? ` (+${sim.economyTuning.barracksTroopRateBonus} Growth/s)`
                : '';
            return (
              <button
                key={act.id}
                onClick={() => {
                  sim.activeBuildSlot = selected ? null : act.id;
                  forceRefresh();
                }}
                title={`${act.name}: ${act.description}${dynamicBonusNote}`}
                className={`relative py-1.5 px-1 rounded border flex flex-col items-center justify-between gap-0.5 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#2B5D9E] border-[#F3C63F] text-white'
                    : affordable
                    ? 'bg-[#14233B] border-slate-700 hover:border-[#F3C63F] text-slate-100'
                    : 'bg-[#0C1628] border-slate-800 text-slate-500 opacity-65'
                }`}
              >
                {count > 0 && (
                  <span className="absolute top-0.5 right-1 text-[9px] font-mono-num text-white/90 font-bold">
                    {count}
                  </span>
                )}
                <SlotIcon id={act.id} className={`w-4 h-4 ${act.isWeapon ? 'text-rose-400' : 'text-[#7AB8F5]'}`} />
                <span className="text-[9px] font-mono-num font-bold text-[#F3C63F] leading-none">
                  {formatShortNum(cost)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MODALS */}
      {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
      {showAIDebug && (
        <AIDebugDrawer
          sim={sim}
          onClose={() => setShowAIDebug(false)}
          onFocusNation={(nx, ny) => mapRef.current?.focusPoint(nx, ny, 2.8)}
          onLaunchSampleAttack={triggerSampleAttack}
        />
      )}
      {showDiplomacy && (
        <DiplomacyModal
          sim={sim}
          initialTab={diploTab}
          onClose={() => setShowDiplomacy(false)}
          onFocusNation={(nx, ny) => mapRef.current?.focusPoint(nx, ny, 2.8)}
          onAction={forceRefresh}
        />
      )}
      {showNotifications && (
        <NotificationsHub
          sim={sim}
          initialTab={notificationsTab}
          onClose={() => setShowNotifications(false)}
          onFocusNation={(nx, ny) => mapRef.current?.focusPoint(nx, ny, 2.8)}
          onOpenCoalitions={() => {
            setDiploTab('coalitions');
            setShowDiplomacy(true);
          }}
          onAction={forceRefresh}
        />
      )}
      {breakAllianceTargetId !== null && (
        <BreakAllianceModal
          sim={sim}
          targetId={breakAllianceTargetId}
          onClose={() => setBreakAllianceTargetId(null)}
          onConfirm={() => {
            setBreakAllianceTargetId(null);
            forceRefresh();
          }}
        />
      )}
      {showAdvantages && (
        <AdvantagesModal
          sim={sim}
          onClose={() => setShowAdvantages(false)}
          onPickAdvantage={(id) => {
            sim.pickAdvantage(id);
            setShowAdvantages(false);
            forceRefresh();
          }}
        />
      )}
      {sim.stage === 'GAME_OVER' && (
        <BlitzVictoryModal
          sim={sim}
          onContinue={() => {
            sim.continueAsSpectator();
            forceRefresh();
          }}
          onRestart={() => setSim(null)}
        />
      )}
      {isFantasy && (
        <FantasyHUDPanels
          sim={sim}
          openPanel={fantasyPanel}
          selectedHouseId={fantasyHouseId}
          dragonStrikeActiveId={dragonStrikeActiveId}
          onClose={() => setFantasyPanel(null)}
          onSelectDragonStrike={(id) => {
            setDragonStrikeActiveId(id);
            forceRefresh();
          }}
          onFocusPoint={(x, y, z) => mapRef.current?.focusPoint(x, y, z)}
          onLoadSave={loadFantasySaveEntry}
          onLayersChange={(layers: Record<FantasyMapLayerId, boolean>) => {
            saveFantasySettings({ activeLayers: layers });
          }}
          onNotify={forceRefresh}
        />
      )}
      {dragonStrikeActiveId && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full bg-orange-950/90 border border-orange-400/70 text-orange-100 text-xs font-semibold flex items-center gap-2 shadow-lg">
          <Flame className="w-4 h-4 text-orange-400 animate-pulse" />
          Click any target on the map for Dragon Strike
          <button
            type="button"
            onClick={() => setDragonStrikeActiveId(null)}
            className="ml-1 text-orange-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
