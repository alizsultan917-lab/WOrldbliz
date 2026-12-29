import React, { useMemo, useState } from 'react';
import {
  FlaskConical,
  Hammer,
  Handshake,
  LayoutDashboard,
  ScrollText,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { ERAS, ERA_ORDER } from '../data/eras';
import type { GameSimulation } from '../engine/simulation';
import type { DrawerTabId, EraId, GovernmentType } from '../types/game';

interface SideDrawerProps {
  sim: GameSimulation;
  activeTab: DrawerTabId | null;
  onSelectTab: (tab: DrawerTabId | null) => void;
  selectedProvinceId: number | null;
  onJumpToProvince: (id: number) => void;
  onForceRefresh: () => void;
}

const RAIL_TABS: { id: DrawerTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'military', label: 'Military', icon: Swords },
  { id: 'construction', label: 'Build', icon: Hammer },
  { id: 'research', label: 'Research', icon: FlaskConical },
  { id: 'diplomacy', label: 'Diplomacy', icon: Handshake },
  { id: 'chronicle', label: 'Chronicle', icon: ScrollText },
  { id: 'sandbox', label: 'Sandbox', icon: Sparkles },
];

export const SideDrawer: React.FC<SideDrawerProps> = ({
  sim,
  activeTab,
  onSelectTab,
  selectedProvinceId,
  onJumpToProvince,
  onForceRefresh,
}) => {
  const [diploFilter, setDiploFilter] = useState<'all' | 'war' | 'ally'>('all');
  const [diploSearch, setDiploSearch] = useState('');

  const player = sim.getPlayerNation();
  const eraCfg = ERAS[player ? player.era : sim.config.startingEra];

  const topNations = useMemo(() => {
    return Object.values(sim.nations)
      .filter((n) => n.alive)
      .sort((a, b) => b.totalLandPixels - a.totalLandPixels)
      .slice(0, 12);
  }, [sim.elapsedSeconds, sim.nations]);

  const rivalList = useMemo(() => {
    if (!player) return [];
    const q = diploSearch.trim().toLowerCase();
    return Object.values(sim.nations)
      .filter((n) => n.alive && n.id !== player.id)
      .filter((n) => !q || n.name.toLowerCase().includes(q))
      .filter((n) => {
        const st = player.relations[n.id]?.status;
        if (diploFilter === 'war') return st === 'war';
        if (diploFilter === 'ally') return st === 'alliance' || st === 'nap';
        return true;
      })
      .sort((a, b) => b.totalLandPixels - a.totalLandPixels)
      .slice(0, 35);
  }, [diploFilter, diploSearch, player, sim.elapsedSeconds, sim.nations]);

  const selectedProv = selectedProvinceId !== null ? sim.provinces[selectedProvinceId] : null;
  const targetOwnedProv =
    selectedProv && player && selectedProv.ownerId === player.id
      ? selectedProv
      : player
      ? sim.provinces[player.capitalProvinceId]
      : null;

  return (
    <>
      {/* Compact Vertical Left Rail */}
      <nav className="w-16 bg-[#0B1520]/96 border-r border-slate-800/90 flex flex-col items-center py-2.5 gap-1 shrink-0 z-20">
        {RAIL_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectTab(active ? null : t.id)}
              title={t.label}
              className={`w-12 py-2 rounded-md flex flex-col items-center gap-1 text-[10px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#D9A441]/18 text-[#F6DFA8] border border-[#D9A441]/60'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Slide-Over Strategy Drawer */}
      {activeTab && (
        <aside className="absolute left-16 top-0 bottom-0 w-[332px] bg-[#0B1520]/96 border-r border-slate-700/80 shadow-2xl flex flex-col overflow-hidden z-20">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between shrink-0">
            <h2 className="font-display text-sm font-bold text-slate-100 capitalize">
              {activeTab === 'sandbox' ? 'Sandbox / God Mode' : activeTab}
            </h2>
            <button
              onClick={() => onSelectTab(null)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5 text-xs">
            {/* OVERVIEW */}
            {activeTab === 'overview' && (
              <>
                {player && (
                  <div className="flex flex-col gap-3">
                    <div className="p-3 rounded bg-[#101E2E] border border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-100">{player.name}</span>
                        <span className="font-mono-num text-[#F6DFA8]">{sim.getNationAreaPercent(player.id).toFixed(1)}% Area</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 mt-2.5 text-[11px] font-mono-num">
                        <div>
                          <div className="text-slate-400 text-[10px]">Provinces</div>
                          <div className="text-slate-100">{player.provinceCount}</div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">Stability</div>
                          <div className="text-emerald-300">{Math.round(player.stability)}%</div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">Reputation</div>
                          <div className="text-sky-300">{Math.round(player.reputation)}</div>
                        </div>
                      </div>
                    </div>

                    {/* Government & Policy Sliders */}
                    <div className="p-3 rounded bg-[#101E2E] border border-slate-800 flex flex-col gap-2.5">
                      <div className="font-semibold text-slate-200">Government System</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['republic', 'monarchy', 'autocracy', 'federation', 'technocracy'] as GovernmentType[]).map((g) => (
                          <button
                            key={g}
                            onClick={() => {
                              sim.setGovernment(player.id, g);
                              onForceRefresh();
                            }}
                            className={`py-1.5 text-[10px] capitalize rounded border cursor-pointer ${
                              player.government === g
                                ? 'bg-[#D9A441]/20 border-[#D9A441] text-[#F6DFA8]'
                                : 'bg-[#0B1520] border-slate-700 text-slate-400'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col gap-1.5 mt-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Tax Rate</span>
                          <span className="font-mono-num text-slate-200">{Math.round(player.taxRate * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={60}
                          value={Math.round(player.taxRate * 100)}
                          onChange={(e) => {
                            player.taxRate = Number(e.target.value) / 100;
                            onForceRefresh();
                          }}
                          className="atlas-slider w-full"
                        />

                        <div className="flex justify-between text-[11px] mt-1">
                          <span className="text-slate-400">Military Budget</span>
                          <span className="font-mono-num text-slate-200">{Math.round(player.militaryBudget * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={60}
                          value={Math.round(player.militaryBudget * 100)}
                          onChange={(e) => {
                            player.militaryBudget = Number(e.target.value) / 100;
                            onForceRefresh();
                          }}
                          className="atlas-slider w-full"
                        />

                        <div className="flex justify-between text-[11px] mt-1">
                          <span className="text-slate-400">Research Budget</span>
                          <span className="font-mono-num text-slate-200">{Math.round(player.researchBudget * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={50}
                          value={Math.round(player.researchBudget * 100)}
                          onChange={(e) => {
                            player.researchBudget = Number(e.target.value) / 100;
                            onForceRefresh();
                          }}
                          className="atlas-slider w-full"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Global Rankings */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-300 mb-2">World Power Rankings</div>
                  <div className="flex flex-col gap-1">
                    {topNations.map((n, idx) => (
                      <button
                        key={n.id}
                        onClick={() => onJumpToProvince(n.capitalProvinceId)}
                        className={`flex items-center justify-between px-2.5 py-2 rounded border text-left transition-colors cursor-pointer ${
                          n.isPlayer
                            ? 'bg-[#D9A441]/12 border-[#D9A441]/60'
                            : 'bg-[#0F1B29] border-slate-800/80 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono-num text-slate-500 w-4">{idx + 1}</span>
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: n.color }} />
                          <span className="truncate font-medium text-slate-100">{n.name}</span>
                        </div>
                        <div className="text-right font-mono-num text-[11px] text-slate-300 shrink-0">
                          {sim.getNationAreaPercent(n.id).toFixed(1)}%
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* MILITARY */}
            {activeTab === 'military' && player && (
              <>
                <div className="p-3 rounded bg-[#101E2E] border border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-200 mb-1.5">Active Strategy Doctrine</div>
                  <div className="flex flex-col gap-1.5">
                    {eraCfg.doctrines.map((d) => {
                      const active = player.activeDoctrineId === d.id;
                      return (
                        <button
                          key={d.id}
                          onClick={() => {
                            sim.setDoctrine(player.id, d.id);
                            onForceRefresh();
                          }}
                          className={`p-2 rounded border text-left cursor-pointer ${
                            active
                              ? 'bg-[#D9A441]/15 border-[#D9A441] text-slate-50'
                              : 'bg-[#0B1520] border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="font-semibold">{d.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{d.description}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-300 mb-1">
                    Deploy {eraCfg.name} Units {targetOwnedProv ? `→ ${targetOwnedProv.name}` : ''}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {eraCfg.units.map((u) => {
                      const locked = Boolean(u.requiresTech && !player.unlockedTechs.includes(u.requiresTech));
                      const canAfford =
                        !locked &&
                        targetOwnedProv &&
                        player.resources.money >= u.costMoney &&
                        player.resources.iron >= u.costIron &&
                        player.resources.oil >= u.costOil &&
                        player.resources.food >= u.costFood;
                      return (
                        <button
                          key={u.id}
                          onClick={() => {
                            if (!targetOwnedProv) return;
                            sim.recruitUnit(player.id, targetOwnedProv.id, u.id, 1);
                            onForceRefresh();
                          }}
                          disabled={!canAfford}
                          className="p-2.5 rounded border border-slate-800 bg-[#0F1B29] hover:border-[#D9A441] disabled:opacity-45 text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-100">{u.name}</span>
                            <span className="font-mono-num text-[#F6DFA8]">${u.costMoney}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{u.description}</div>
                          <div className="text-[10px] text-slate-300 font-mono-num mt-1">
                            {locked ? 'Locked (research required)' : `ATK ${u.power.toFixed(1)} · DEF ${u.defense.toFixed(1)} · SPD ${u.speed.toFixed(1)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* CONSTRUCTION */}
            {activeTab === 'construction' && player && (
              <>
                <div className="text-[11px] text-slate-400">
                  Target province:{' '}
                  <span className="text-[#F6DFA8] font-semibold">
                    {targetOwnedProv?.name || 'Select an owned province'}
                  </span>
                </div>
                {targetOwnedProv && (
                  <div className="flex flex-col gap-2">
                    {eraCfg.buildings.map((b) => {
                      const lvl = targetOwnedProv.buildings[b.id] || 0;
                      const mult = 1 + lvl * 0.55;
                      const costM = Math.round(b.costMoney * mult);
                      const costI = Math.round(b.costIron * mult);
                      const maxed = lvl >= b.maxLevel;
                      const canAfford = !maxed && player.resources.money >= costM && player.resources.iron >= costI;
                      return (
                        <button
                          key={b.id}
                          onClick={() => {
                            sim.buildBuilding(player.id, targetOwnedProv.id, b.id);
                            onForceRefresh();
                          }}
                          disabled={!canAfford}
                          className="p-2.5 rounded border border-slate-800 bg-[#0F1B29] hover:border-[#D9A441] disabled:opacity-45 text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-100">
                              {b.name} <span className="text-slate-400 font-mono-num">Lv {lvl}/{b.maxLevel}</span>
                            </span>
                            <span className="font-mono-num text-[#F6DFA8]">
                              {maxed ? 'MAX' : `$${costM} · Fe ${costI}`}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{b.shortDesc}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* RESEARCH (3 AGES TECH TREE) */}
            {activeTab === 'research' && player && (
              <div className="flex flex-col gap-4">
                <div className="p-2.5 bg-[#101E2E] border border-slate-800 rounded flex items-center justify-between font-mono-num">
                  <span className="text-slate-400">Research Rate</span>
                  <span className="text-sky-300 font-semibold">+{player.rates.research.toFixed(1)}/s</span>
                </div>

                {ERA_ORDER.map((eraId: EraId) => {
                  const e = ERAS[eraId];
                  return (
                    <div key={eraId} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold text-slate-100">{e.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono-num">{e.periodLabel}</span>
                      </div>
                      {e.techs.map((t) => {
                        const unlocked = player.unlockedTechs.includes(t.id);
                        const active = player.activeTechId === t.id;
                        const reqMet = !t.requires || t.requires.every((r) => player.unlockedTechs.includes(r));
                        const disabledEra = Boolean(t.effects.unlocksEra && !sim.config.allowEraProgression);
                        const pct = active ? Math.min(100, (player.techProgress / t.cost) * 100) : 0;
                        return (
                          <button
                            key={t.id}
                            onClick={() => {
                              sim.setActiveTech(player.id, t.id);
                              onForceRefresh();
                            }}
                            disabled={unlocked || !reqMet || disabledEra}
                            className={`p-2.5 rounded border text-left transition-colors cursor-pointer disabled:cursor-default ${
                              unlocked
                                ? 'bg-emerald-950/35 border-emerald-700/50 text-emerald-100'
                                : active
                                ? 'bg-[#D9A441]/15 border-[#D9A441] text-slate-50'
                                : reqMet && !disabledEra
                                ? 'bg-[#0F1B29] border-slate-800 hover:border-slate-600 text-slate-200'
                                : 'bg-[#0B1520] border-slate-800/50 text-slate-500 opacity-60'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">{t.name}</span>
                              <span className="font-mono-num text-[10px]">
                                {unlocked ? 'Done' : disabledEra ? 'Locked' : `${t.cost} pts`}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">{t.description}</div>
                            {active && (
                              <div className="w-full h-1.5 bg-slate-800 rounded mt-2 overflow-hidden">
                                <div className="h-full bg-[#D9A441]" style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* DIPLOMACY */}
            {activeTab === 'diplomacy' && player && (
              <>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={diploSearch}
                    onChange={(e) => setDiploSearch(e.target.value)}
                    placeholder="Filter nations…"
                    className="flex-1 px-2.5 py-1.5 rounded bg-[#0F1B29] border border-slate-800 text-xs focus:outline-none focus:border-[#D9A441]"
                  />
                  {(['all', 'war', 'ally'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setDiploFilter(f)}
                      className={`px-2 py-1.5 rounded text-[10px] capitalize border cursor-pointer ${
                        diploFilter === f ? 'border-[#D9A441] text-[#F6DFA8]' : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-2">
                  {rivalList.map((n) => {
                    const rel = player.relations[n.id];
                    return (
                      <div key={n.id} className="p-2.5 rounded border border-slate-800 bg-[#0F1B29]">
                        <div className="flex items-center justify-between">
                          <button
                            onClick={() => onJumpToProvince(n.capitalProvinceId)}
                            className="flex items-center gap-2 font-semibold text-slate-100 hover:text-[#F6DFA8] cursor-pointer"
                          >
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: n.color }} />
                            <span>{n.name}</span>
                          </button>
                          <span className="text-[10px] font-mono-num text-slate-400 capitalize">
                            {rel?.status} · {rel?.opinion}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-2">
                          {rel?.status === 'war' ? (
                            <button
                              onClick={() => {
                                sim.proposePeace(player.id, n.id);
                                onForceRefresh();
                              }}
                              className="flex-1 py-1 rounded bg-emerald-900/50 border border-emerald-700/60 text-emerald-100 text-[10px] cursor-pointer"
                            >
                              Peace
                            </button>
                          ) : (
                            <>
                              <button
                                onClick={() => {
                                  sim.declareWar(player.id, n.id);
                                  onForceRefresh();
                                }}
                                className="flex-1 py-1 rounded bg-rose-900/50 border border-rose-700/60 text-rose-100 text-[10px] cursor-pointer"
                              >
                                War
                              </button>
                              <button
                                onClick={() => {
                                  sim.formPact(player.id, n.id, 'trade');
                                  onForceRefresh();
                                }}
                                disabled={rel?.hasTradePact}
                                className="flex-1 py-1 rounded bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-40 text-[10px] cursor-pointer"
                              >
                                Trade
                              </button>
                              <button
                                onClick={() => {
                                  sim.formPact(player.id, n.id, 'alliance');
                                  onForceRefresh();
                                }}
                                disabled={rel?.status === 'alliance'}
                                className="flex-1 py-1 rounded bg-sky-900/40 border border-sky-700/60 text-sky-100 disabled:opacity-40 text-[10px] cursor-pointer"
                              >
                                Ally
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => {
                              sim.toggleSanctions(player.id, n.id);
                              onForceRefresh();
                            }}
                            className="px-2 py-1 rounded bg-slate-800/70 border border-slate-700 text-slate-300 text-[10px] cursor-pointer"
                          >
                            {rel?.sanctioned ? 'Unsanc.' : 'Sanc.'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* CHRONICLE */}
            {activeTab === 'chronicle' && (
              <div className="flex flex-col gap-1.5">
                {sim.chronicle.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => ev.provinceId !== undefined && onJumpToProvince(ev.provinceId)}
                    className={`p-2 rounded border border-slate-800/80 bg-[#0F1B29] ${
                      ev.provinceId !== undefined ? 'cursor-pointer hover:border-slate-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
                      <span className="capitalize text-[#D9A441]">{ev.category}</span>
                      <span>{ev.dateLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-200 mt-0.5 leading-snug">{ev.title}</div>
                  </div>
                ))}
              </div>
            )}

            {/* SANDBOX / GOD MODE */}
            {activeTab === 'sandbox' && (
              <div className="flex flex-col gap-3">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Shape the world instantly: grant resources, reinforce armies, advance eras, or transfer the selected province.
                </p>
                {player && (
                  <>
                    <button
                      onClick={() => {
                        sim.sandboxGrantResources(player.id, 1000, 300, 200);
                        onForceRefresh();
                      }}
                      className="w-full py-2 rounded border border-slate-700 bg-[#101E2E] hover:border-[#D9A441] text-slate-100 cursor-pointer"
                    >
                      Grant +$1000, +300 Iron, +200 Oil
                    </button>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ERA_ORDER.map((eid) => (
                        <button
                          key={eid}
                          onClick={() => {
                            sim.advanceNationEra(player, eid);
                            onForceRefresh();
                          }}
                          className="py-1.5 rounded border border-slate-700 bg-[#0F1B29] hover:border-[#D9A441] text-[10px] capitalize cursor-pointer"
                        >
                          Set {eid}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {selectedProv && (
                  <div className="p-3 rounded border border-slate-800 bg-[#101E2E] flex flex-col gap-2">
                    <div className="font-semibold text-slate-200">Selected: {selectedProv.name}</div>
                    <button
                      onClick={() => {
                        sim.sandboxAddTroops(selectedProv.id, 120);
                        onForceRefresh();
                      }}
                      className="w-full py-1.5 rounded bg-sky-900/50 border border-sky-700/60 text-sky-100 text-xs cursor-pointer"
                    >
                      Spawn +120 Troops Here
                    </button>
                    {player && selectedProv.ownerId !== player.id && (
                      <button
                        onClick={() => {
                          sim.sandboxTransferProvince(selectedProv.id, player.id);
                          onForceRefresh();
                        }}
                        className="w-full py-1.5 rounded bg-amber-900/50 border border-amber-600/60 text-amber-100 text-xs cursor-pointer"
                      >
                        Annex Province to {player.shortName}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
};
