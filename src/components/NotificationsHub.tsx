import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Handshake,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { formatShortNum } from '../data/blitzEras';
import type { BlitzSimulation } from '../engine/blitzSim';

type HubTab = 'offers' | 'aid' | 'world';

function formatAgo(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ${s % 60}s ago`;
}

export const NotificationsHub: React.FC<{
  sim: BlitzSimulation;
  initialTab?: HubTab;
  onClose: () => void;
  onFocusNation: (x: number, y: number) => void;
  onOpenCoalitions: () => void;
  onAction: () => void;
}> = ({ sim, initialTab = 'offers', onClose, onFocusNation, onOpenCoalitions, onAction }) => {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const player = sim.getPlayer();
  const pending = sim.diplomacy.getPendingPlayerProposals(player.id);
  const activeTreaties = sim.diplomacy.treaties.filter((t) => t.active);
  const activeCoalitions = sim.diplomacy.coalitions.filter((c) => c.active);
  const warningEvents = sim.diplomacy.events.filter(
    (e) =>
      e.type === 'warning_issued' ||
      e.type === 'ultimatum_issued' ||
      e.type === 'alliance_violated' ||
      e.type === 'treaty_violated' ||
      e.type === 'troop_request_refused'
  );
  const alliances = activeTreaties.filter(
    (t) => t.type === 'defensive_alliance' || t.type === 'offensive_alliance' || t.type === 'protectorate'
  );
  const pacts = activeTreaties.filter(
    (t) => t.type === 'nap' || t.type === 'neutrality' || t.type === 'military_access' || t.type === 'temp_cooperation'
  );

  // Build radial SVG treaty & coalition sketch nodes (top 14 active nations connected in treaties/coalitions + player)
  const sketch = useMemo(() => {
    const involvedIds = new Set<number>([player.id]);
    for (const t of activeTreaties) {
      if (sim.nations[t.nationA]?.alive) involvedIds.add(t.nationA);
      if (sim.nations[t.nationB]?.alive) involvedIds.add(t.nationB);
    }
    for (const c of activeCoalitions) {
      for (const mid of c.memberIds) {
        if (sim.nations[mid]?.alive) involvedIds.add(mid);
      }
      if (c.targetId >= 0 && sim.nations[c.targetId]?.alive) involvedIds.add(c.targetId);
    }
    const list = Array.from(involvedIds)
      .slice(0, 14)
      .map((id) => sim.nations[id])
      .filter(Boolean);
    const cx = 180;
    const cy = 104;
    const rx = 140;
    const ry = 76;
    const pos = new Map<number, { x: number; y: number }>();
    list.forEach((n, i) => {
      const ang = (i / Math.max(1, list.length)) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, { x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry });
    });
    return { list, pos, cx, cy };
  }, [activeCoalitions, activeTreaties, player.id, sim.nations]);

  const offersCount = pending.length;
  const aidCount = sim.aidLog.length;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[90vh] bg-[#0F1B2E] border border-slate-600/80 rounded-md shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-700/80 bg-[#0A1424] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#F3C63F]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white leading-tight">Notifications & World Relations</h2>
              <div className="text-[10px] text-slate-400">
                Offers, troop aid, and treaties between other nations — organized in one place
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onClose();
                onOpenCoalitions();
              }}
              className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-sky-400/50 text-[10.5px] font-bold text-sky-100 flex items-center gap-1 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Coalitions
            </button>
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean 3-tab bar */}
        <div className="px-4 pt-2.5 pb-2 border-b border-slate-800 bg-[#0C1728] flex items-center gap-1.5">
          {[
            { id: 'offers' as const, label: 'Offers & Requests', count: offersCount },
            { id: 'aid' as const, label: 'Aid & Transfers', count: aidCount },
            { id: 'world' as const, label: 'World Treaties & Sketch', count: alliances.length + activeCoalitions.length + pacts.length },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'world') sim.clearUnreadWorldDiplo();
                }}
                className={`px-3 py-1.5 rounded text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#2B5D9E] text-white border border-sky-300/60'
                    : 'bg-[#122038] text-slate-300 border border-slate-700/80 hover:border-slate-500'
                }`}
              >
                <span>{t.label}</span>
                {t.count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono-num text-[9.5px] ${
                      active ? 'bg-[#F3C63F] text-[#101824]' : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 flex flex-col gap-3 text-xs">
          {/* TAB 1: OFFERS & REQUESTS */}
          {tab === 'offers' && (
            <>
              {pending.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  No pending offers, troop requests, or coalition invitations right now.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {pending.map((p) => {
                    const sender = sim.nations[p.fromId];
                    const isTroopReq = p.kind === 'troop_request';
                    const isDemand = p.kind === 'troop_demand';
                    const isCoalition = p.kind === 'coalition_invite';
                    const isRenewal = p.kind === 'alliance_renewal';
                    const borderTone = isDemand
                      ? 'border-rose-500/75 bg-[#261117]'
                      : isTroopReq
                      ? 'border-amber-400/75 bg-[#241C0C]'
                      : isCoalition
                      ? 'border-purple-400/75 bg-[#1D1330]'
                      : isRenewal
                      ? 'border-emerald-400/75 bg-[#0D231C]'
                      : 'border-sky-400/65 bg-[#102038]';
                    return (
                      <div key={p.id} className={`p-3 rounded border flex flex-col gap-2 ${borderTone}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: sender?.color || '#94A3B8' }}
                            />
                            <span className="font-bold text-white truncate">{sender?.name || 'Nation'}</span>
                            <span className="text-[9.5px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded bg-black/35 text-slate-200">
                              {p.kind.replace(/_/g, ' ')}
                            </span>
                          </div>
                          {p.troopAmount && (
                            <span className="font-mono-num text-[10.5px] font-bold text-[#F3C63F] shrink-0">
                              {formatShortNum(p.troopAmount)} troops
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-200 leading-snug">{p.message}</p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              sim.respondToProposal(p.id, 'accept');
                              onAction();
                            }}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            {isTroopReq || isDemand ? 'Send Troops' : isCoalition ? 'Join Coalition' : isRenewal ? 'Renew Alliance' : 'Accept'}
                          </button>
                          <button
                            onClick={() => {
                              sim.respondToProposal(p.id, 'reject');
                              onAction();
                            }}
                            className="px-3 py-1 rounded bg-rose-700/85 hover:bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                          >
                            {isTroopReq || isDemand ? 'Refuse' : 'Decline'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 2: AID & TRANSFERS */}
          {tab === 'aid' && (
            <>
              {sim.aidLog.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  No troop or gold transfers recorded yet.
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {sim.aidLog.map((item) => {
                    const fromN = sim.nations[item.fromId];
                    const toN = sim.nations[item.toId];
                    const received = item.kind === 'troops_received' || item.kind === 'gold_received';
                    const isGold = item.kind.startsWith('gold');
                    return (
                      <div
                        key={item.id}
                        className={`px-3 py-2 rounded border flex items-center justify-between gap-2 ${
                          received
                            ? 'bg-[#0F241A] border-emerald-500/50'
                            : 'bg-[#101F35] border-slate-700/80'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {received ? (
                            <ArrowDownLeft className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4 text-sky-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {received
                                ? `${fromN?.name || 'Ally'} sent ${isGold ? 'gold' : 'troops'} to you`
                                : `You sent ${isGold ? 'gold' : 'troops'} to ${toN?.name || 'Ally'}`}
                            </div>
                            <div className="text-[10px] text-slate-400 capitalize">
                              {item.purpose.replace(/_/g, ' ')} · {formatAgo(sim.elapsedSeconds - item.timestamp)}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`font-mono-num font-bold text-xs shrink-0 ${
                            isGold ? 'text-[#F3C63F]' : received ? 'text-emerald-300' : 'text-sky-300'
                          }`}
                        >
                          {received ? '+' : '-'}{formatShortNum(item.amount)} {isGold ? 'Gold' : 'troops'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 3: WORLD TREATIES & RELATIONSHIP SKETCH */}
          {tab === 'world' && (
            <div className="flex flex-col gap-3">
              {/* Interactive SVG Diplomacy Network Sketch */}
              <div className="rounded border border-slate-700/80 bg-[#0A1424] p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    Diplomatic Network Sketch
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5 text-[9.5px] text-slate-300">
                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-emerald-400 inline-block" />Defense Ally</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-rose-400 inline-block" />Offensive Ally</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 border-t border-dashed border-sky-400 inline-block" />NAP/Pact</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-purple-400 inline-block" />Coalition</span>
                  </div>
                </div>
                {sketch.list.length <= 1 ? (
                  <div className="h-[140px] flex items-center justify-center text-slate-500 text-[11px]">
                    No foreign treaties or coalitions formed yet. Check back as nations align!
                  </div>
                ) : (
                  <svg viewBox="0 0 360 208" className="w-full h-[190px] block select-none">
                    {/* Coalition target arcs */}
                    {activeCoalitions.map((c) => {
                      const targetPos = c.targetId >= 0 ? sketch.pos.get(c.targetId) : null;
                      return c.memberIds.map((mid, idx) => {
                        const a = sketch.pos.get(mid);
                        if (!a) return null;
                        const nextId = c.memberIds[(idx + 1) % c.memberIds.length];
                        const b = sketch.pos.get(nextId);
                        return (
                          <g key={`c-${c.id}-${mid}`}>
                            {b && nextId !== mid && (
                              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#A855F7" strokeOpacity={0.7} strokeWidth={2.1} />
                            )}
                            {targetPos && (
                              <line
                                x1={a.x}
                                y1={a.y}
                                x2={targetPos.x}
                                y2={targetPos.y}
                                stroke="#F43F5E"
                                strokeOpacity={0.45}
                                strokeDasharray="3 4"
                                strokeWidth={1.2}
                              />
                            )}
                          </g>
                        );
                      });
                    })}
                    {/* Bilateral Treaties */}
                    {activeTreaties.map((t) => {
                      const a = sketch.pos.get(t.nationA);
                      const b = sketch.pos.get(t.nationB);
                      if (!a || !b) return null;
                      const isOff = t.type === 'offensive_alliance';
                      const isDef = t.type === 'defensive_alliance' || t.type === 'protectorate';
                      return (
                        <line
                          key={`t-${t.id}`}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={isOff ? '#FB7185' : isDef ? '#34D399' : '#38BDF8'}
                          strokeWidth={isDef || isOff ? 1.8 : 1.15}
                          strokeDasharray={isDef || isOff ? undefined : '4 4'}
                          strokeOpacity={0.85}
                        />
                      );
                    })}
                    {/* Nation Nodes */}
                    {sketch.list.map((n) => {
                      const p = sketch.pos.get(n.id)!;
                      return (
                        <g
                          key={n.id}
                          className="cursor-pointer"
                          onClick={() => {
                            onFocusNation(n.x, n.y);
                            onClose();
                          }}
                        >
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={n.isPlayer ? 8.5 : 6.5}
                            fill={n.color}
                            stroke={n.isPlayer ? '#F3C63F' : '#0B172A'}
                            strokeWidth={n.isPlayer ? 2.4 : 1.6}
                          />
                          <text
                            x={p.x}
                            y={p.y + (p.y < sketch.cy ? -11 : 14)}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight={n.isPlayer ? 800 : 700}
                            fill={n.isPlayer ? '#FDE68A' : '#E2E8F0'}
                          >
                            {n.code || n.name.slice(0, 4)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>

              {/* Organized 4-section directory */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Alliances */}
                <div className="p-2.5 rounded bg-[#0C1628] border border-emerald-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    <Handshake className="w-3.5 h-3.5" />
                    Alliances ({alliances.length})
                  </div>
                  {alliances.length === 0 ? (
                    <div className="text-[10.5px] text-slate-500">No active alliances yet.</div>
                  ) : (
                    alliances.slice(0, 8).map((t) => (
                      <div key={t.id} className="text-[10.5px] text-slate-200 flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong>{sim.nations[t.nationA]?.name}</strong> &amp; <strong>{sim.nations[t.nationB]?.name}</strong>
                        </span>
                        <span className="text-[9px] text-emerald-300 capitalize shrink-0">{t.type.replace(/_/g, ' ')}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Coalitions */}
                <div className="p-2.5 rounded bg-[#0C1628] border border-purple-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    <Users className="w-3.5 h-3.5" />
                    Coalitions ({activeCoalitions.length})
                  </div>
                  {activeCoalitions.length === 0 ? (
                    <div className="text-[10.5px] text-slate-500">No active coalitions yet.</div>
                  ) : (
                    activeCoalitions.slice(0, 6).map((c) => (
                      <div key={c.id} className="text-[10.5px] text-slate-200 flex flex-col gap-0.5 border-b border-slate-800 pb-1 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-1">
                          <strong className="text-amber-300 truncate">{c.name}</strong>
                          <span className="text-[9px] text-purple-200 capitalize shrink-0">
                            {c.purpose.replace('_', ' ')} · {c.posture} · {c.contributionRule}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-slate-400 truncate">
                          {c.memberIds.map((id) => sim.nations[id]?.name).filter(Boolean).join(', ')}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Treaties & NAPs */}
                <div className="p-2.5 rounded bg-[#0C1628] border border-sky-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    <Shield className="w-3.5 h-3.5" />
                    Treaties &amp; NAPs ({pacts.length})
                  </div>
                  {pacts.length === 0 ? (
                    <div className="text-[10.5px] text-slate-500">No non-aggression pacts active.</div>
                  ) : (
                    pacts.slice(0, 8).map((t) => (
                      <div key={t.id} className="text-[10.5px] text-slate-200 flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong>{sim.nations[t.nationA]?.name}</strong> &amp; <strong>{sim.nations[t.nationB]?.name}</strong>
                        </span>
                        <span className="text-[9px] text-sky-300 uppercase shrink-0">{t.type.replace(/_/g, ' ')}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Warnings, Threats & Betrayals */}
                <div className="p-2.5 rounded bg-[#0C1628] border border-rose-500/35 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Warnings &amp; Threats ({warningEvents.length})
                  </div>
                  {warningEvents.length === 0 ? (
                    <div className="text-[10.5px] text-slate-500">No active warnings or betrayals.</div>
                  ) : (
                    warningEvents.slice(0, 8).map((e) => (
                      <div key={e.id} className="text-[10.5px] text-rose-100 leading-snug flex items-start gap-1.5">
                        <Swords className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                        <span>{e.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
