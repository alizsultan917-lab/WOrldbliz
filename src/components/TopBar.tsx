import React from 'react';
import {
  Infinity as InfinityIcon,
  Menu,
  Save,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ERAS } from '../data/eras';
import type { GameSimulation } from '../engine/simulation';

interface TopBarProps {
  sim: GameSimulation;
  muted: boolean;
  onToggleMute: () => void;
  onOpenSave: () => void;
  onBackToMenu: () => void;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const TopBar: React.FC<TopBarProps> = ({
  sim,
  muted,
  onToggleMute,
  onOpenSave,
  onBackToMenu,
}) => {
  const player = sim.getPlayerNation();
  const remaining = sim.getTimeRemainingSeconds();
  const eraCfg = ERAS[player ? player.era : sim.config.startingEra];
  const areaPct = player ? sim.getNationAreaPercent(player.id) : 0;
  const targetPct = sim.config.victoryAreaPercent;

  return (
    <header className="h-12 px-4 bg-[#0B1520]/96 border-b border-slate-800/90 flex items-center justify-between gap-4 shrink-0 z-20">
      {/* Left: Nation & Era */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        {player ? (
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm shrink-0 border border-white/25" style={{ backgroundColor: player.color }} />
            <span className="font-display text-sm font-bold text-slate-100 whitespace-nowrap truncate max-w-[150px]">
              {player.name}
            </span>
          </div>
        ) : (
          <span className="font-display text-sm font-bold text-amber-300 whitespace-nowrap">
            Spectator Mode
          </span>
        )}
        <span className="text-slate-700">·</span>
        <span className="text-xs font-medium text-slate-300 whitespace-nowrap">{eraCfg.name}</span>
      </div>

      {/* Center: Live Resources & Area Goal */}
      {player && (
        <div className="hidden lg:flex items-center gap-4 text-xs font-mono-num">
          <div className="flex items-baseline gap-1.5" title="Treasury & income/sec">
            <span className="text-slate-400">Gold</span>
            <span className="text-[#F6DFA8] font-semibold">{Math.floor(player.resources.money)}</span>
            <span className={`text-[10px] ${player.rates.money >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {player.rates.money >= 0 ? '+' : ''}{player.rates.money.toFixed(1)}
            </span>
          </div>
          <span className="text-slate-800">|</span>
          <div className="flex items-baseline gap-1.5" title="Food reserves">
            <span className="text-slate-400">Food</span>
            <span className="text-emerald-300">{Math.floor(player.resources.food)}</span>
          </div>
          <div className="flex items-baseline gap-1.5" title="Iron & Steel">
            <span className="text-slate-400">Iron</span>
            <span className="text-slate-200">{Math.floor(player.resources.iron)}</span>
          </div>
          {player.era !== 'ancient' && (
            <div className="flex items-baseline gap-1.5" title="Fuel & Oil">
              <span className="text-slate-400">Oil</span>
              <span className="text-amber-300">{Math.floor(player.resources.oil)}</span>
            </div>
          )}
          <div className="flex items-baseline gap-1.5" title="Total active troops">
            <span className="text-slate-400">Troops</span>
            <span className="text-sky-300 font-semibold">{Math.floor(player.totalTroops)}</span>
          </div>
          <span className="text-slate-800">|</span>
          <div className="flex items-center gap-2" title={`Control ${targetPct}% of land to win`}>
            <span className="text-slate-400">Area</span>
            <div className="w-20 h-2 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#D9A441] transition-all duration-300"
                style={{ width: `${Math.min(100, (areaPct / Math.max(1, targetPct)) * 100)}%` }}
              />
            </div>
            <span className="text-slate-100 font-semibold">
              {areaPct.toFixed(1)}%/{targetPct}%
            </span>
          </div>
        </div>
      )}

      {/* Right: Date, Match Timer, Controls */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right font-mono-num">
          <div className="text-xs text-slate-100 leading-none">{sim.getDateLabel()}</div>
          <div className="text-[10px] text-slate-400 leading-none mt-1 flex items-center justify-end gap-1">
            {remaining === null ? (
              <>
                <InfinityIcon className="w-3 h-3 text-[#D9A441]" />
                <span>Sandbox</span>
              </>
            ) : (
              <span>{formatTimer(remaining)} left</span>
            )}
          </div>
        </div>
        <button
          onClick={onToggleMute}
          title={muted ? 'Unmute audio' : 'Mute audio'}
          className="p-2 rounded border border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white cursor-pointer"
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={onOpenSave}
          title="Save / Load campaigns"
          className="p-2 rounded border border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onBackToMenu}
          title="Return to setup menu"
          className="p-2 rounded border border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white cursor-pointer"
        >
          <Menu className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
