import React from 'react';
import {
  Crosshair,
  Hammer,
  Handshake,
  Shield,
  Swords,
  X,
} from 'lucide-react';
import { ERAS, getBuildingById, getUnitById } from '../data/eras';
import type { GameSimulation } from '../engine/simulation';

interface ProvincePanelProps {
  sim: GameSimulation;
  provinceId: number;
  attackPercent: number;
  onAttackPercentChange: (pct: number) => void;
  onClose: () => void;
  onForceRefresh: () => void;
}

export const ProvincePanel: React.FC<ProvincePanelProps> = ({
  sim,
  provinceId,
  attackPercent,
  onAttackPercentChange,
  onClose,
  onForceRefresh,
}) => {
  const prov = sim.provinces[provinceId];
  if (!prov) return null;

  const player = sim.getPlayerNation();
  const owner = prov.ownerId ? sim.nations[prov.ownerId] : null;
  const isOwned = Boolean(player && prov.ownerId === player.id);
  const rel = player && owner && !isOwned ? player.relations[owner.id] : null;
  const activeEra = ERAS[player ? player.era : sim.config.startingEra];

  const handleRecruit = (unitId: string) => {
    if (!player) return;
    sim.recruitUnit(player.id, prov.id, unitId, 1);
    onForceRefresh();
  };

  const handleBuild = (buildingId: string) => {
    if (!player) return;
    sim.buildBuilding(player.id, prov.id, buildingId);
    onForceRefresh();
  };

  const handleFortify = () => {
    if (!player) return;
    sim.fortifyProvince(player.id, prov.id);
    onForceRefresh();
  };

  const handleStrike = () => {
    if (!player) return;
    sim.launchEraSpecialStrike(player.id, prov.id);
    onForceRefresh();
  };

  return (
    <aside className="absolute right-3 top-3 bottom-16 w-[300px] bg-[#0B1520]/96 border border-slate-700/80 rounded-md shadow-2xl flex flex-col overflow-hidden z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: owner?.color || '#64748B' }} />
            <h3 className="font-display text-sm font-bold text-slate-100 truncate">{prov.name}</h3>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span>{owner?.name || 'Neutral Territory'}</span>
            {prov.landmark !== 'none' && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-[#F6DFA8] capitalize">{prov.landmark.replace('_', ' ')}</span>
              </>
            )}
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5 text-xs">
        {/* Core Territory Metrics */}
        <div className="grid grid-cols-2 gap-2 font-mono-num">
          <div className="p-2 bg-[#101E2E] rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400">Garrison</div>
            <div className="text-sm font-semibold text-sky-300">{Math.floor(prov.troops)}</div>
          </div>
          <div className="p-2 bg-[#101E2E] rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400">Population</div>
            <div className="text-sm font-semibold text-slate-100">{(prov.population / 1_000_000).toFixed(1)}M</div>
          </div>
          <div className="p-2 bg-[#101E2E] rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400">Loyalty / Supply</div>
            <div className="text-xs font-semibold text-slate-200">{Math.round(prov.loyalty)}% / {Math.round(prov.supply)}%</div>
          </div>
          <div className="p-2 bg-[#101E2E] rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400">Terrain / Fort</div>
            <div className="text-xs font-semibold capitalize text-slate-200">{prov.biome} · Lv {prov.fortLevel}</div>
          </div>
        </div>

        {/* Unit composition */}
        {Object.entries(prov.unitComposition).some(([, cnt]) => cnt > 0) && (
          <div>
            <div className="text-[11px] font-semibold text-slate-300 mb-1.5">Stationed Divisions</div>
            <div className="flex flex-wrap gap-1.5 font-mono-num">
              {Object.entries(prov.unitComposition)
                .filter(([, cnt]) => cnt > 0)
                .map(([uId, cnt]) => {
                  const u = getUnitById(uId);
                  return (
                    <span key={uId} className="text-[11px] text-slate-200 bg-slate-800/70 px-2 py-0.5 rounded">
                      {u?.shortCode || uId}: {cnt}
                    </span>
                  );
                })}
            </div>
          </div>
        )}

        {/* OWNED Province Actions */}
        {isOwned && player && (
          <>
            {/* Blitz Attack Ratio */}
            <div className="p-2.5 bg-[#101E2E] rounded border border-slate-800">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-slate-300 font-medium">Attack Dispatch %</span>
                <span className="font-mono-num text-[#F6DFA8]">{Math.round(attackPercent * 100)}%</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[0.25, 0.5, 0.75, 0.9].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => onAttackPercentChange(pct)}
                    className={`py-1 text-[11px] font-mono-num rounded border cursor-pointer ${
                      Math.abs(attackPercent - pct) < 0.02
                        ? 'bg-[#D9A441]/20 border-[#D9A441] text-[#F6DFA8]'
                        : 'bg-[#0B1520] border-slate-700 text-slate-400'
                    }`}
                  >
                    {Math.round(pct * 100)}%
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 mt-1.5">
                Click any highlighted border or sea-lane neighbor on the map to launch troops.
              </p>
            </div>

            {/* Fortify */}
            <button
              onClick={handleFortify}
              disabled={prov.fortLevel >= 4 || player.resources.money < 75 + prov.fortLevel * 55}
              className="w-full py-2 px-3 rounded border border-slate-700 bg-[#132234] hover:border-[#D9A441] disabled:opacity-45 text-xs font-medium flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-300" />
                {prov.fortLevel >= 4 ? 'Fortifications Maxed' : `Fortify (Lv ${prov.fortLevel} → ${prov.fortLevel + 1})`}
              </span>
              {prov.fortLevel < 4 && (
                <span className="font-mono-num text-[#F6DFA8]">${75 + prov.fortLevel * 55}</span>
              )}
            </button>

            {/* Quick Recruit */}
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1.5">
                <Swords className="w-3.5 h-3.5 text-[#D9A441]" />
                <span>Recruit ({activeEra.name})</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {activeEra.units.map((u) => {
                  const locked = Boolean(u.requiresTech && !player.unlockedTechs.includes(u.requiresTech));
                  const canAfford =
                    !locked &&
                    player.resources.money >= u.costMoney &&
                    player.resources.iron >= u.costIron &&
                    player.resources.oil >= u.costOil &&
                    player.resources.food >= u.costFood;
                  return (
                    <button
                      key={u.id}
                      onClick={() => handleRecruit(u.id)}
                      disabled={!canAfford}
                      className="p-2 rounded border border-slate-800 bg-[#0F1B29] hover:border-[#D9A441]/70 disabled:opacity-45 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-100">{u.name}</span>
                        <span className="font-mono-num text-[11px] text-[#F6DFA8]">+${u.costMoney}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                        {locked ? `Requires tech` : `+${u.strengthPerUnit} str · ${u.branch} · Fe:${u.costIron}${u.costOil > 0 ? ` Oil:${u.costOil}` : ''}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Build */}
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1.5">
                <Hammer className="w-3.5 h-3.5 text-[#D9A441]" />
                <span>Construct Infrastructure</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {activeEra.buildings.map((b) => {
                  const lvl = prov.buildings[b.id] || 0;
                  const mult = 1 + lvl * 0.55;
                  const costM = Math.round(b.costMoney * mult);
                  const costI = Math.round(b.costIron * mult);
                  const maxed = lvl >= b.maxLevel;
                  const canAfford = !maxed && player.resources.money >= costM && player.resources.iron >= costI;
                  return (
                    <button
                      key={b.id}
                      onClick={() => handleBuild(b.id)}
                      disabled={!canAfford}
                      className="p-2 rounded border border-slate-800 bg-[#0F1B29] hover:border-[#D9A441]/70 disabled:opacity-45 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-100">
                          {b.name} <span className="text-slate-400 font-mono-num">Lv {lvl}/{b.maxLevel}</span>
                        </span>
                        <span className="font-mono-num text-[10px] text-[#F6DFA8]">
                          {maxed ? 'MAX' : `$${costM}`}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{b.shortDesc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* FOREIGN Province Actions */}
        {!isOwned && player && (
          <div className="flex flex-col gap-2">
            {/* Era Special Strike */}
            <button
              onClick={handleStrike}
              disabled={player.resources.money < activeEra.specialActionCost}
              className="w-full py-2.5 px-3 rounded border border-amber-500/60 bg-amber-900/25 hover:bg-amber-900/45 disabled:opacity-40 text-xs font-semibold text-amber-200 flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5" />
                {activeEra.specialActionLabel}
              </span>
              <span className="font-mono-num">${activeEra.specialActionCost}</span>
            </button>

            {owner && rel && (
              <div className="p-3 bg-[#101E2E] rounded border border-slate-800 flex flex-col gap-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Handshake className="w-3.5 h-3.5 text-[#D9A441]" />
                    Diplomacy
                  </span>
                  <span className="capitalize font-mono-num text-slate-300">
                    {rel.status} · {rel.opinion > 0 ? '+' : ''}{rel.opinion}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num">
                  AI: {owner.personality} · Power {owner.militaryPower} · {owner.provinceCount} provs
                </div>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  {rel.status === 'war' ? (
                    <button
                      onClick={() => {
                        sim.proposePeace(player.id, owner.id);
                        onForceRefresh();
                      }}
                      className="col-span-2 py-1.5 rounded bg-emerald-800/60 border border-emerald-600/60 text-emerald-100 hover:bg-emerald-700/70 text-xs font-medium cursor-pointer"
                    >
                      Propose Peace
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          sim.declareWar(player.id, owner.id);
                          onForceRefresh();
                        }}
                        className="py-1.5 rounded bg-rose-900/55 border border-rose-700/60 text-rose-100 hover:bg-rose-800/70 text-xs font-medium cursor-pointer"
                      >
                        Declare War
                      </button>
                      <button
                        onClick={() => {
                          sim.formPact(player.id, owner.id, 'trade');
                          onForceRefresh();
                        }}
                        disabled={rel.hasTradePact}
                        className="py-1.5 rounded bg-slate-800 border border-slate-700 text-slate-200 hover:border-[#D9A441] disabled:opacity-45 text-xs font-medium cursor-pointer"
                      >
                        {rel.hasTradePact ? 'Trading' : 'Trade Pact'}
                      </button>
                      <button
                        onClick={() => {
                          sim.formPact(player.id, owner.id, 'nap');
                          onForceRefresh();
                        }}
                        className="py-1.5 rounded bg-slate-800 border border-slate-700 text-slate-200 hover:border-[#D9A441] text-xs font-medium cursor-pointer"
                      >
                        Non-Aggression
                      </button>
                      <button
                        onClick={() => {
                          sim.formPact(player.id, owner.id, 'alliance');
                          onForceRefresh();
                        }}
                        disabled={rel.status === 'alliance'}
                        className="py-1.5 rounded bg-sky-900/45 border border-sky-700/60 text-sky-100 hover:bg-sky-800/60 disabled:opacity-45 text-xs font-medium cursor-pointer"
                      >
                        {rel.status === 'alliance' ? 'Allied' : 'Alliance'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Existing buildings */}
            {Object.keys(prov.buildings).length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-slate-400 mb-1">Infrastructure</div>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(prov.buildings).map(([bId, lvl]) => (
                    <span key={bId} className="text-[10px] bg-slate-800/80 text-slate-300 px-2 py-0.5 rounded">
                      {getBuildingById(bId)?.name || bId} Lv {lvl}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
