import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { formatShortNum } from '../data/blitzEras';
import { DOCTRINES } from '../engine/diplomacy/doctrines';
import type { BlitzSimulation } from '../engine/blitzSim';
import type { NationAIDecisionTrace } from '../engine/diplomacy/strategicAI';

interface AIDebugDrawerProps {
  sim: BlitzSimulation;
  onClose: () => void;
  onFocusNation: (x: number, y: number) => void;
  onLaunchSampleAttack?: () => void;
}

type FilterKey = 'all' | 'defense' | 'pursuit' | 'peace' | 'expand';

const ACTION_LABEL: Record<NationAIDecisionTrace['action'], string> = {
  defend_capital: 'Defend Capital',
  retreat_consolidate: 'Retreat & Hold',
  call_allies: 'Call Allies',
  seek_peace_multi_front: 'Multi-Front Peace',
  seek_peace_survival: 'Survival Peace',
  pursue_eliminate: 'Pursue to Eliminate',
  cripple_consolidate: 'Cripple & Hold',
  ceasefire_pivot: 'Ceasefire & Pivot',
  hold_and_contain: 'Hold & Contain',
  stop_invasion: 'Stop Invasion',
  coalition_resist: 'Resist Hegemon',
  help_ally: 'Help Ally',
  post_conquest_garrison: 'Garrison New Land',
  reinforce_border: 'Reinforce Border',
  attack_opportunity: 'Attack Opportunity',
  exploit_distracted: 'Exploit Weakened',
  expand_neutral: 'Expand Neutral',
  rebuild_army: 'Rebuild Army',
  grow_economy: 'Grow Economy',
};

const PRIO_COLOR: Record<number, string> = {
  1: 'bg-rose-600/90 text-white',
  2: 'bg-orange-600/90 text-white',
  3: 'bg-amber-500/90 text-[#101824]',
  4: 'bg-sky-600/90 text-white',
  5: 'bg-indigo-600/90 text-white',
  6: 'bg-emerald-600/90 text-white',
  7: 'bg-slate-600 text-slate-100',
  8: 'bg-slate-700 text-slate-200',
};

function matchesFilter(d: NationAIDecisionTrace, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'defense') {
    return (
      d.action === 'defend_capital' ||
      d.action === 'retreat_consolidate' ||
      d.action === 'stop_invasion' ||
      d.action === 'reinforce_border' ||
      d.action === 'post_conquest_garrison' ||
      d.action === 'coalition_resist'
    );
  }
  if (filter === 'pursuit') {
    return Boolean(
      d.pursuit ||
        d.action === 'pursue_eliminate' ||
        d.action === 'cripple_consolidate' ||
        d.action === 'ceasefire_pivot' ||
        d.action === 'hold_and_contain'
    );
  }
  if (filter === 'peace') {
    return (
      d.action === 'seek_peace_multi_front' ||
      d.action === 'seek_peace_survival' ||
      d.action === 'ceasefire_pivot' ||
      d.action === 'rebuild_army'
    );
  }
  return d.action === 'attack_opportunity' || d.action === 'exploit_distracted' || d.action === 'expand_neutral';
}

export function AIDebugDrawer({ sim, onClose, onFocusNation, onLaunchSampleAttack }: AIDebugDrawerProps) {
  const [filter, setFilter] = useState<FilterKey>('all');

  const traces = useMemo(() => {
    const aliveIds = new Set(sim.nations.filter((n) => n.alive && !n.isPlayer).map((n) => n.id));
    return sim.diplomacy
      .getAllDecisionTraces()
      .filter((d) => aliveIds.has(d.nationId) && matchesFilter(d, filter));
  }, [filter, sim, sim.elapsedSeconds]);

  const tabs: { key: FilterKey; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'defense', label: 'Defense' },
    { key: 'pursuit', label: 'Pursuit' },
    { key: 'peace', label: 'Peace' },
    { key: 'expand', label: 'Attack' },
  ];

  return (
    <div className="fixed top-2.5 right-[162px] bottom-[156px] w-[360px] max-w-[92vw] bg-[#0B1525]/96 border border-slate-700/90 rounded-md shadow-2xl z-30 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-[#0F1E34]">
        <div>
          <div className="flex items-center gap-2">
            <div className="text-xs font-bold text-[#F3C63F] tracking-wide uppercase">AI Decision Trace</div>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase ${
                sim.gameplayMode === 'advanced'
                  ? 'bg-emerald-900/80 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-300 border border-slate-600/50'
              }`}
            >
              {sim.gameplayMode}
            </span>
          </div>
          <div className="text-[10px] text-slate-400">
            Click any nation to inspect &amp; jump on the map ({traces.length} shown)
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close AI debug view"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Hierarchical AI & Scheduler Summary */}
      {(() => {
        const sched = sim.getAISchedulerMetrics();
        const lw = sim.getLightweightAIMetrics();
        const aliveAi = sim.nations.filter((n) => n.alive && !n.isPlayer).length;
        const tier1Count = Math.max(0, aliveAi - sched.activeTier2Count);
        return (
          <div className="px-2.5 py-1.5 border-b border-slate-800 bg-[#0A1424] flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9.5px] font-mono-num text-slate-300">
            <span>
              T1: <strong className="text-sky-300">{tier1Count}</strong> ({lw.evalCount})
            </span>
            <span>
              T2: <strong className="text-emerald-300">{sched.activeTier2Count}</strong>/{sched.survivingMajorPowers} (Thr {sched.threshold})
            </span>
            <span>
              Q: <strong className="text-amber-300">{sched.queuedJobsCount}</strong> (P1 {sched.urgentEventsHandled})
            </span>
          </div>
        );
      })()}

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-1 px-2.5 py-1.5 border-b border-slate-800 bg-[#0D1A2E]">
        <div className="flex items-center gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setFilter(t.key)}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                filter === t.key
                  ? 'bg-[#F3C63F] text-[#101824]'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {onLaunchSampleAttack && (
          <button
            onClick={onLaunchSampleAttack}
            className="px-2 py-0.5 rounded bg-[#8B1E24] hover:bg-[#A62830] border border-rose-400/60 text-[10px] font-bold text-white cursor-pointer shrink-0"
          >
            Sample Attack
          </button>
        )}
      </div>

      {/* Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
        {traces.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">
            No nations currently match this filter. Unpause briefly to let AI reassess.
          </div>
        ) : (
          traces.map((d) => {
            const nation = sim.nations[d.nationId];
            if (!nation) return null;
            const doc = DOCTRINES[d.doctrine];
            return (
              <button
                key={d.nationId}
                onClick={() => onFocusNation(nation.x, nation.y)}
                className="w-full text-left px-2.5 py-2 hover:bg-[#132540]/85 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`px-1 py-0.2 rounded text-[9px] font-mono-num font-bold ${PRIO_COLOR[d.priorityLevel]}`}>
                      P{d.priorityLevel}
                    </span>
                    <span
                      className={`px-1 py-0.2 rounded text-[8.5px] font-mono-num font-bold ${
                        sim.isNationTier2(d.nationId)
                          ? 'bg-emerald-900/90 text-emerald-200 border border-emerald-500/40'
                          : 'bg-sky-900/80 text-sky-200 border border-sky-500/35'
                      }`}
                    >
                      {sim.isNationTier2(d.nationId) ? 'T2' : 'T1'}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: nation.color }} />
                    <span className="text-xs font-bold text-white truncate">{d.nationName}</span>
                    <span className="text-[9px] font-semibold truncate" style={{ color: doc.color }}>
                      {doc.shortName}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono-num font-bold text-sky-300 shrink-0">
                    {ACTION_LABEL[d.action]}
                  </span>
                </div>

                <div className="text-[10.5px] text-slate-200/95 mt-1 leading-snug">{d.reason}</div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[9.5px] font-mono-num text-slate-400">
                  <span>
                    Res <strong className="text-emerald-300">{formatShortNum(d.allocation.homeReserve)}</strong>
                  </span>
                  <span>
                    Grd <strong className="text-sky-300">{formatShortNum(d.allocation.borderGuard)}</strong>
                  </span>
                  <span>
                    Str <strong className="text-[#F3C63F]">{formatShortNum(d.allocation.strikeForce)}</strong>
                  </span>
                  <span>Fronts {d.frontCount}</span>
                  {d.situation !== 'normal' && (
                    <span className="text-amber-300 uppercase">{d.situation.replace(/_/g, ' ')}</span>
                  )}
                </div>

                {d.borderWarning && (
                  <div className="text-[9.5px] text-amber-300 mt-0.5">Warning: {d.borderWarning}</div>
                )}

                {d.pursuit && (
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    {[
                      { label: 'Lost≥40%', ok: d.pursuit.lostMuch },
                      { label: 'CanBeat', ok: d.pursuit.canBeat },
                      { label: 'ReserveOK', ok: d.pursuit.keepsReserve },
                      { label: 'BordersSafe', ok: d.pursuit.otherBordersSafe },
                      { label: 'NoAllyRisk', ok: !d.pursuit.allyRisk },
                    ].map((c) => (
                      <span
                        key={c.label}
                        className={`px-1 py-0.2 rounded text-[8.5px] font-mono-num font-semibold ${
                          c.ok ? 'bg-emerald-900/70 text-emerald-200' : 'bg-rose-900/70 text-rose-200'
                        }`}
                      >
                        {c.ok ? '✓' : '✗'} {c.label}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
