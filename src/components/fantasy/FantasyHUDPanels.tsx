import React, { useState } from 'react';
import {
  Anchor,
  Castle,
  Coins,
  Crown,
  Flame,
  HeartHandshake,
  Layers,
  Save,
  ScrollText,
  Shield,
  Snowflake,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { formatShortNum } from '../../data/blitzEras';
import { FANTASY_RESOURCE_LABELS, FANTASY_SIEGE_ENGINES } from '../../data/fantasy/military';
import { BlitzSimulation } from '../../engine/blitzSim';
import { deleteFantasySave, listFantasySaves, saveFantasyGameWithStatus, type FantasySaveEntry } from '../../engine/fantasy/fantasyStorage';
import type { FantasyMapLayerId, FantasyResourceId, FantasySiegeEngineId } from '../../types/fantasy';

export type FantasyPanelId =
  | null
  | 'treasury'
  | 'prestige'
  | 'dragons'
  | 'sieges'
  | 'trade'
  | 'supply'
  | 'winter'
  | 'chronicle'
  | 'layers'
  | 'saves'
  | 'house';

interface FantasyHUDPanelsProps {
  sim: BlitzSimulation;
  openPanel: FantasyPanelId;
  selectedHouseId: number | null;
  dragonStrikeActiveId: string | null;
  onClose: () => void;
  onSelectDragonStrike: (dragonId: string | null) => void;
  onFocusPoint: (x: number, y: number, zoom?: number) => void;
  onLoadSave: (entry: FantasySaveEntry) => void;
  onLayersChange: (layers: Record<FantasyMapLayerId, boolean>) => void;
  onNotify: () => void;
}

const LAYER_LABELS: Array<[FantasyMapLayerId, string]> = [
  ['political', 'Political Borders'],
  ['terrain', 'Terrain Relief'],
  ['houses', 'House Crests'],
  ['military', 'Armies & Fronts'],
  ['naval', 'Fleets & Raiders'],
  ['resources', 'Resources'],
  ['fortifications', 'Castles & Passes'],
  ['trade', 'Trade & Smuggling'],
  ['supply', 'Supply Lines'],
  ['diplomacy', 'Alliance Web'],
  ['dragons', 'Dragons'],
  ['winter_threat', 'Winter Front'],
];

const PanelShell: React.FC<{ title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({
  title,
  icon,
  onClose,
  children,
  wide,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 pointer-events-auto">
    <div
      className={`${
        wide ? 'max-w-2xl' : 'max-w-lg'
      } w-full max-h-[82vh] flex flex-col rounded-xl bg-[#141216] border border-[#C9A255]/55 shadow-2xl text-[#F1E8D2] overflow-hidden`}
    >
      <div className="flex items-center justify-between px-4 py-3 bg-[#1D1812] border-b border-[#6C583B]/45">
        <div className="flex items-center gap-2 text-sm font-bold text-[#F5E4B8]" style={{ fontFamily: '"Cinzel", serif' }}>
          {icon}
          <span>{title}</span>
        </div>
        <button type="button" onClick={onClose} className="text-[#A89E8B] hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 overflow-y-auto space-y-3 text-xs">{children}</div>
    </div>
  </div>
);

export const FantasyHUDPanels: React.FC<FantasyHUDPanelsProps> = ({
  sim,
  openPanel,
  selectedHouseId,
  dragonStrikeActiveId,
  onClose,
  onSelectDragonStrike,
  onFocusPoint,
  onLoadSave,
  onLayersChange,
  onNotify,
}) => {
  const f = sim.fantasy;
  const [saveLabel, setSaveLabel] = useState('');
  const [saves, setSaves] = useState<FantasySaveEntry[]>(() => listFantasySaves());
  const [saveNotice, setSaveNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [chronicleFilter, setChronicleFilter] = useState<string>('all');

  if (!f || !openPanel) return null;

  const player = sim.getPlayer();
  const pHouse = f.getHouseState(player.id);

  // 1. House Diplomacy & Info Card
  if (openPanel === 'house' && selectedHouseId !== null) {
    const target = sim.nations[selectedHouseId];
    const hs = f.getHouseState(selectedHouseId);
    const doc = f.getDoctrine(selectedHouseId);
    if (!target || !hs) return null;
    const isSelf = target.id === player.id;
    const married = pHouse?.marriages.includes(target.id);
    const canMarry = !isSelf && target.alive && !married;
    return (
      <PanelShell title={target.name} icon={<Shield className="w-4 h-4 text-[#E6C068]" />} onClose={onClose}>
        <div className="flex items-center justify-between bg-[#1C1712] border border-[#6C583B]/40 rounded-lg p-3">
          <div>
            <div className="text-sm font-bold text-[#F5E4B8]">{hs.isIronThroneHolder ? '★ Iron Throne Holder' : doc.title}</div>
            <div className="text-[11px] text-[#B8A889] mt-0.5">{doc.summary}</div>
          </div>
          <div className="text-right font-mono">
            <div className="text-[#E6C068] font-bold">{Math.round(hs.prestige)} Prestige</div>
            <div className="text-[10px] text-[#A89E8B]">{hs.prestigeTier}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Troops</div>
            <div className="font-mono font-bold text-[#F5E4B8]">{formatShortNum(Math.round(target.troops))}</div>
          </div>
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Treasury</div>
            <div className="font-mono font-bold text-amber-300">{formatShortNum(Math.round(target.gold))}</div>
          </div>
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Supply</div>
            <div className="font-mono font-bold text-emerald-300">{Math.round(hs.supplyEfficiency * 100)}%</div>
          </div>
        </div>

        {hs.liegeId !== null && sim.nations[hs.liegeId] && (
          <div className="text-[11px] text-[#C8BEA8]">
            Sworn to <strong className="text-[#F5E4B8]">{sim.nations[hs.liegeId].name}</strong> · Loyalty{' '}
            <span className="font-mono text-[#E6C068]">{Math.round(hs.loyalty)}%</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {canMarry && (
            <button
              type="button"
              onClick={() => {
                f.proposeMarriage(player.id, target.id);
                onNotify();
              }}
              className="px-3 py-1.5 rounded bg-[#7A3E48] hover:bg-[#944D58] text-[#FFE8EC] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <HeartHandshake className="w-3.5 h-3.5" /> Propose Royal Marriage
            </button>
          )}
          {isSelf && !hs.isIronThroneHolder && (
            <button
              type="button"
              onClick={() => {
                f.claimIronThrone(player.id, 'Claimed by right of conquest and bloodline');
                onNotify();
              }}
              className="px-3 py-1.5 rounded bg-[#8C6322] hover:bg-[#A6782B] text-[#FFF4D6] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" /> Claim Iron Throne
            </button>
          )}
          {isSelf && !hs.dragonglassArmed && (
            <button
              type="button"
              onClick={() => {
                f.mobilizeDragonglass(player.id);
                onNotify();
              }}
              className="px-3 py-1.5 rounded bg-sky-900/80 hover:bg-sky-800 border border-sky-400/50 text-sky-100 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Snowflake className="w-3.5 h-3.5" /> Arm Dragonglass Vanguard
            </button>
          )}
        </div>
      </PanelShell>
    );
  }

  // 2. Royal Treasury & Politics
  if (openPanel === 'treasury') {
    const isRuler = f.treasury.rulerNationId === player.id;
    const vassals = sim.nations.filter((n) => n.alive && f.getHouseState(n.id)?.liegeId === player.id);
    return (
      <PanelShell title="Royal Treasury & Small Council" icon={<Crown className="w-4 h-4 text-[#E6C068]" />} onClose={onClose}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Crown Coffers</div>
            <div className="font-mono font-bold text-amber-300">{formatShortNum(Math.round(f.treasury.treasuryGold))}</div>
          </div>
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Tax Rate</div>
            <div className="font-mono font-bold text-[#F5E4B8]">{Math.round(f.treasury.taxRate * 100)}%</div>
          </div>
          <div className="bg-[#0F0D11] border border-[#4A3E2C]/40 rounded p-2">
            <div className="text-[10px] text-[#9E937E]">Discontent</div>
            <div className="font-mono font-bold text-rose-300">{Math.round(f.treasury.vassalDiscontent)}%</div>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] text-[#B8A889]">Realm Taxation (0% – 35%)</label>
          <input
            type="range"
            min={0}
            max={35}
            step={1}
            value={Math.round(f.treasury.taxRate * 100)}
            disabled={!isRuler}
            onChange={(e) => {
              f.setRoyalTaxRate(Number(e.target.value) / 100);
              onNotify();
            }}
            className="w-full accent-[#E6C068] disabled:opacity-50"
          />
          {!isRuler && (
            <div className="text-[10px] text-[#9E937E] italic">
              Claim the Iron Throne (hold King&apos;s Landing or 40%+ of the realm) to set royal taxes.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            ['raise_host', 'Raise Royal Host'],
            ['build_fleet', 'Expand Royal Fleet'],
            ['fortify_wall', 'Fund the Wall'],
            ['royal_roads', 'Upgrade Royal Roads'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={!isRuler}
              onClick={() => {
                f.executeRoyalAction(id as 'raise_host' | 'build_fleet' | 'fortify_wall' | 'royal_roads');
                onNotify();
              }}
              className="py-2 rounded bg-[#272016] hover:bg-[#3A2F20] border border-[#C9A255]/45 text-[11px] font-semibold text-[#F5E4B8] disabled:opacity-45 cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>

        {vassals.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-[#D4B97B]">Sworn Vassals ({vassals.length})</div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {vassals.map((v) => {
                const vhs = f.getHouseState(v.id);
                return (
                  <div key={v.id} className="flex items-center justify-between bg-[#0F0D11] rounded px-2.5 py-1.5">
                    <span>{v.name}</span>
                    <span className={`font-mono text-[10px] ${(vhs?.loyalty ?? 50) < 35 ? 'text-red-400' : 'text-emerald-300'}`}>
                      Loyalty {Math.round(vhs?.loyalty ?? 50)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </PanelShell>
    );
  }

  // 3. Prestige Leaderboard
  if (openPanel === 'prestige') {
    const ranking = f.getPrestigeRanking().slice(0, 18);
    return (
      <PanelShell title="House Prestige & Lineage" icon={<Crown className="w-4 h-4 text-amber-300" />} onClose={onClose}>
        <div className="space-y-1">
          {ranking.map((hs, i) => {
            const n = sim.nations[hs.nationId];
            if (!n) return null;
            return (
              <div
                key={hs.nationId}
                className={`flex items-center justify-between rounded px-2.5 py-1.5 border ${
                  n.isPlayer ? 'bg-[#282016] border-[#E6C068]/65' : 'bg-[#0F0D11] border-[#4A3E2C]/35'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-[#9E937E] w-4">{i + 1}.</span>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: n.color }} />
                  <span className={hs.isExtinct ? 'line-through text-[#7E7463]' : 'text-[#F5E4B8] font-semibold'}>{n.name}</span>
                  {hs.isIronThroneHolder && <Crown className="w-3 h-3 text-amber-300" />}
                </div>
                <div className="font-mono text-[11px] text-[#E6C068]">
                  {Math.round(hs.prestige)} <span className="text-[9px] text-[#A89E8B]">{hs.prestigeTier}</span>
                </div>
              </div>
            );
          })}
        </div>
      </PanelShell>
    );
  }

  // 4. Dragons Panel
  if (openPanel === 'dragons') {
    const myDragons = f.dragons.filter((d) => d.alive && d.ownerId === player.id);
    const otherDragons = f.dragons.filter((d) => d.alive && d.ownerId !== player.id);
    return (
      <PanelShell title="Dragons & Eggs" icon={<Flame className="w-4 h-4 text-orange-400" />} onClose={onClose}>
        {pHouse && (pHouse.dragonEggCount > 0 || pHouse.dragonEggProgress > 0) && (
          <div className="bg-[#1E1712] border border-orange-500/40 rounded-lg p-3 space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className="font-semibold text-orange-200">Dragon Eggs: {pHouse.dragonEggCount}</span>
              <span className="font-mono text-amber-300">{Math.round(pHouse.dragonEggProgress)}%</span>
            </div>
            <div className="w-full h-2 rounded bg-black/50 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-red-600 to-amber-400" style={{ width: `${Math.min(100, pHouse.dragonEggProgress)}%` }} />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-[#D4B97B]">Your Dragons ({myDragons.length})</div>
          {myDragons.length === 0 ? (
            <div className="text-[#9E937E] italic">No active dragons under your banner.</div>
          ) : (
            myDragons.map((d) => (
              <div key={d.id} className="bg-[#0F0D11] border border-orange-500/35 rounded-lg p-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#FDE047]">{d.name} <span className="text-[10px] text-[#A89E8B]">({d.riderName})</span></div>
                  <div className="text-[10px] text-[#C8BEA8] font-mono">
                    Age {d.age.toFixed(0)} · Size {d.size.toFixed(1)} · HP {Math.round(d.health)}% · XP {Math.round(d.xp)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={d.cooldownSec > 0}
                  onClick={() => {
                    onSelectDragonStrike(dragonStrikeActiveId === d.id ? null : d.id);
                    onClose();
                  }}
                  className="px-2.5 py-1.5 rounded bg-orange-700 hover:bg-orange-600 disabled:opacity-45 text-[10px] font-bold text-white cursor-pointer"
                >
                  {d.cooldownSec > 0 ? `${Math.ceil(d.cooldownSec)}s` : dragonStrikeActiveId === d.id ? 'Cancel' : 'Dragon Strike'}
                </button>
              </div>
            ))
          )}
        </div>

        {otherDragons.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-[#A89E8B]">Other Dragons in the Realm ({otherDragons.length})</div>
            {otherDragons.map((d) => (
              <div key={d.id} className="flex items-center justify-between bg-[#0F0D11] rounded px-2.5 py-1.5 text-[11px]">
                <span className={d.isIceWyrm ? 'text-sky-300 font-semibold' : 'text-amber-200'}>{d.name}</span>
                <span className="text-[10px] text-[#9E937E]">{sim.nations[d.ownerId]?.name ?? 'Wild'} · HP {Math.round(d.health)}%</span>
              </div>
            ))}
          </div>
        )}
      </PanelShell>
    );
  }

  // 5. Sieges Panel
  if (openPanel === 'sieges') {
    const activeSieges = Array.from(f.sieges.values());
    return (
      <PanelShell title="Castles, Sieges & Siege Engines" icon={<Castle className="w-4 h-4 text-[#E6C068]" />} onClose={onClose} wide>
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#D4B97B]">Commission Siege Engines</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(Object.keys(FANTASY_SIEGE_ENGINES) as FantasySiegeEngineId[]).map((eid) => {
              const e = FANTASY_SIEGE_ENGINES[eid];
              const owned = pHouse?.siegeEngines[eid] ?? 0;
              return (
                <button
                  key={eid}
                  type="button"
                  disabled={player.gold < e.cost}
                  onClick={() => {
                    f.buySiegeEngine(player.id, eid);
                    onNotify();
                  }}
                  className="text-left p-2 rounded bg-[#1C1712] hover:bg-[#2A221A] border border-[#6C583B]/45 disabled:opacity-45 cursor-pointer"
                >
                  <div className="flex justify-between text-[11px] font-semibold text-[#F5E4B8]">
                    <span>{e.name}</span>
                    <span className="text-[#E6C068]">×{owned}</span>
                  </div>
                  <div className="text-[10px] text-amber-300 font-mono">{formatShortNum(e.cost)} Gold</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#D4B97B]">Active Sieges ({activeSieges.length})</div>
          {activeSieges.length === 0 ? (
            <div className="text-[#9E937E] italic">No Tier 3–5 strongholds are currently under siege.</div>
          ) : (
            activeSieges.map((s) => (
              <div
                key={s.holdingDefId}
                onClick={() => {
                  onFocusPoint(s.x, s.y, 2.2);
                  onClose();
                }}
                className="bg-[#0F0D11] border border-red-500/40 rounded-lg p-2.5 cursor-pointer hover:border-red-400"
              >
                <div className="flex justify-between font-bold text-[#F5E4B8]">
                  <span>{s.holdingName} (Tier {s.tier})</span>
                  <span className="font-mono text-red-300">Walls {Math.round(s.wallIntegrity)}%</span>
                </div>
                <div className="text-[10px] text-[#C8BEA8] font-mono mt-0.5">
                  Garrison {formatShortNum(Math.round(s.garrison))} · Food {Math.round(s.foodReserves)}% · Breach {Math.round(s.breachProgress)}%
                </div>
              </div>
            ))
          )}
        </div>
      </PanelShell>
    );
  }

  // 6. Trade & Smuggling Panel
  if (openPanel === 'trade') {
    const myRoutes = f.tradeRoutes.filter((r) => r.fromOwnerId === player.id || r.toOwnerId === player.id).slice(0, 12);
    const mySmuggling = f.smugglingRoutes.filter((r) => r.ownerId === player.id);
    return (
      <PanelShell title="Maritime Trade & Smuggling" icon={<Anchor className="w-4 h-4 text-amber-300" />} onClose={onClose} wide>
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#D4B97B]">Active Trade Lanes ({myRoutes.length})</div>
          {myRoutes.length === 0 ? (
            <div className="text-[#9E937E] italic">Capture ports to establish trade lanes.</div>
          ) : (
            myRoutes.map((tr) => (
              <div key={tr.id} className="flex items-center justify-between bg-[#0F0D11] rounded px-2.5 py-1.5 text-[11px]">
                <span>{tr.fromHoldingId} ⇄ {tr.toHoldingId}</span>
                <span className={`font-mono ${tr.blockaded ? 'text-red-400' : 'text-emerald-300'}`}>
                  {tr.blockaded ? 'BLOCKADED' : `+${formatShortNum(Math.round(tr.goldPerSec * 12))}/s`}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-purple-300">Secret Smuggling Routes ({mySmuggling.length})</div>
          {mySmuggling.length === 0 ? (
            <div className="text-[#9E937E] italic">Smuggling opportunities appear during blockades or wars near maritime chokepoints.</div>
          ) : (
            mySmuggling.map((sm) => (
              <div key={sm.id} className="flex items-center justify-between gap-2 bg-[#1A1322] border border-purple-500/35 rounded px-2.5 py-2">
                <div>
                  <div className="text-[11px] font-semibold text-purple-100">{sm.label}</div>
                  <div className="text-[10px] text-[#B8A889] font-mono">
                    +{formatShortNum(Math.round(sm.estimatedGoldPerSec))}/s · Risk {Math.round(sm.interceptionRisk * 100)}%
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    f.toggleSmugglingRoute(sm.id);
                    onNotify();
                  }}
                  className={`px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    sm.active ? 'bg-purple-600 text-white' : 'bg-black/40 border border-purple-400/50 text-purple-200'
                  }`}
                >
                  {sm.active ? 'Active' : 'Enable'}
                </button>
              </div>
            ))
          )}
        </div>
      </PanelShell>
    );
  }

  // 7. Supply, Winter & Resources
  if (openPanel === 'supply') {
    return (
      <PanelShell title="Seasons, Supply & Resources" icon={<Coins className="w-4 h-4 text-emerald-300" />} onClose={onClose}>
        <div className="flex items-center justify-between bg-[#1C1712] border border-[#6C583B]/45 rounded-lg p-3">
          <div>
            <div className="text-[10px] text-[#9E937E] uppercase">Current Season</div>
            <div className="text-sm font-bold text-[#F5E4B8] capitalize">{f.season.replace('_', ' ')} · {f.getCurrentYearLabel()}</div>
          </div>
          <div className="text-right font-mono">
            <div className="text-[10px] text-[#9E937E]">Supply Efficiency</div>
            <div className="text-emerald-300 font-bold">{Math.round((pHouse?.supplyEfficiency ?? 1) * 100)}%</div>
          </div>
        </div>
        {pHouse && (
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(FANTASY_RESOURCE_LABELS) as FantasyResourceId[]).map((rid) => (
              <div key={rid} className="flex items-center justify-between bg-[#0F0D11] border border-[#4A3E2C]/35 rounded px-2.5 py-1.5">
                <span className="text-[#C8BEA8]">{FANTASY_RESOURCE_LABELS[rid]}</span>
                <span className="font-mono text-[#E6C068]">{formatShortNum(Math.round(pHouse.resources[rid] ?? 0))}</span>
              </div>
            ))}
          </div>
        )}
      </PanelShell>
    );
  }

  // 8. Winter Has Arrived Campaign Tracker
  if (openPanel === 'winter') {
    const wt = f.winterThreat;
    return (
      <PanelShell title="Winter Has Arrived" icon={<Snowflake className="w-4 h-4 text-sky-300" />} onClose={onClose}>
        <div className="bg-[#0D1A2B] border border-sky-400/45 rounded-lg p-3 space-y-1">
          <div className="flex justify-between font-bold text-sky-100">
            <span>Phase {wt.phase}: {wt.phaseLabel}</span>
            <span className="font-mono text-sky-300">Night King HP {Math.round(wt.nightKingHp)}%</span>
          </div>
          <div className="w-full h-2 rounded bg-black/50 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-sky-500 to-cyan-200" style={{ width: `${Math.max(0, Math.min(100, wt.nightKingHp))}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {Object.entries(wt.wallIntegrity).map(([gate, hp]) => (
            <div key={gate} className="bg-[#0F0D11] border border-sky-500/30 rounded p-2">
              <div className="flex justify-between text-[10px] capitalize">
                <span>{gate.replace('_', ' ')}</span>
                <span className="font-mono text-sky-300">{Math.round(hp)}%</span>
              </div>
              <div className="w-full h-1.5 rounded bg-black/60 mt-1 overflow-hidden">
                <div className="h-full bg-sky-400" style={{ width: `${Math.max(0, Math.min(100, hp))}%` }} />
              </div>
            </div>
          ))}
        </div>

        {!pHouse?.dragonglassArmed && (
          <button
            type="button"
            onClick={() => {
              f.mobilizeDragonglass(player.id);
              onNotify();
            }}
            className="w-full py-2 rounded bg-sky-800 hover:bg-sky-700 border border-sky-400/60 text-sky-100 font-bold cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Swords className="w-3.5 h-3.5" /> Mobilize Dragonglass Vanguard
          </button>
        )}
      </PanelShell>
    );
  }

  // 9. Chronicle
  if (openPanel === 'chronicle') {
    const entries = f.chronicle.filter((e) => chronicleFilter === 'all' || e.category === chronicleFilter);
    return (
      <PanelShell title="Royal Chronicle" icon={<ScrollText className="w-4 h-4 text-[#E6C068]" />} onClose={onClose} wide>
        <div className="flex flex-wrap gap-1">
          {['all', 'war', 'politics', 'dragon', 'siege', 'winter', 'dynasty', 'extinction'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChronicleFilter(c)}
              className={`px-2 py-0.5 rounded text-[10px] capitalize cursor-pointer ${
                chronicleFilter === c ? 'bg-[#8C6322] text-[#FFF4D6]' : 'bg-[#0F0D11] text-[#9E937E]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="space-y-1.5 max-h-96 overflow-y-auto">
          {entries.map((e) => (
            <div
              key={e.id}
              onClick={() => {
                if (e.x !== undefined && e.y !== undefined) {
                  onFocusPoint(e.x, e.y, 2.0);
                  onClose();
                }
              }}
              className={`bg-[#0F0D11] border border-[#4A3E2C]/35 rounded p-2.5 ${e.x !== undefined ? 'cursor-pointer hover:border-[#E6C068]/50' : ''}`}
            >
              <div className="flex justify-between text-[11px] font-bold text-[#F5E4B8]">
                <span>{e.title}</span>
                <span className="font-mono text-[10px] text-[#E6C068]">{e.yearLabel}</span>
              </div>
              <div className="text-[11px] text-[#B8A889] mt-0.5">{e.body}</div>
            </div>
          ))}
        </div>
      </PanelShell>
    );
  }

  // 10. Map Layer Toggles
  if (openPanel === 'layers') {
    return (
      <PanelShell title="Atlas Map Layers" icon={<Layers className="w-4 h-4 text-[#E6C068]" />} onClose={onClose}>
        <div className="grid grid-cols-2 gap-2">
          {LAYER_LABELS.map(([id, label]) => {
            const on = !!f.activeLayers[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const next = { ...f.activeLayers, [id]: !on };
                  f.activeLayers = next;
                  onLayersChange(next);
                  onNotify();
                }}
                className={`px-3 py-2 rounded border text-left text-[11px] font-semibold cursor-pointer flex items-center justify-between ${
                  on
                    ? 'bg-[#282016] border-[#E6C068]/70 text-[#F5E4B8]'
                    : 'bg-[#0F0D11] border-[#4A3E2C]/35 text-[#8E826D]'
                }`}
              >
                <span>{label}</span>
                <span className={`w-2 h-2 rounded-full ${on ? 'bg-emerald-400' : 'bg-slate-600'}`} />
              </button>
            );
          })}
        </div>
      </PanelShell>
    );
  }

  // 11. Save / Load Modal
  if (openPanel === 'saves') {
    return (
      <PanelShell title="Save & Load Realm" icon={<Save className="w-4 h-4 text-[#E6C068]" />} onClose={onClose}>
        <div className="flex gap-2">
          <input
            value={saveLabel}
            onChange={(e) => setSaveLabel(e.target.value)}
            placeholder={`${player.name} · ${f.getCurrentYearLabel()}`}
            className="flex-1 rounded bg-[#0D0B0F] border border-[#5B4B34]/55 px-2.5 py-1.5 text-xs text-[#F5E4B8]"
          />
          <button
            type="button"
            onClick={() => {
              const snap = sim.createFantasySnapshot(saveLabel.trim() || `${player.name} · ${f.getCurrentYearLabel()}`);
              if (snap) {
                const res = saveFantasyGameWithStatus(snap);
                setSaves(listFantasySaves());
                if (res.warning) {
                  setSaveNotice({ tone: 'warn', text: res.warning });
                } else {
                  setSaveNotice({ tone: 'ok', text: `Saved "${snap.label}" (${snap.gridWidth}×${snap.gridHeight}).` });
                  setSaveLabel('');
                }
              }
            }}
            className="px-3.5 py-1.5 rounded bg-[#8C6322] hover:bg-[#A6782B] text-[#FFF4D6] font-bold cursor-pointer"
          >
            Save
          </button>
        </div>

        {saveNotice && (
          <div
            className={`rounded px-2.5 py-1.5 text-[10px] border ${
              saveNotice.tone === 'warn'
                ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                : 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
            }`}
          >
            {saveNotice.text}
          </div>
        )}

        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {saves.length === 0 ? (
            <div className="text-[#9E937E] italic">No Fantasy saves yet.</div>
          ) : (
            saves.map((s) => {
              const sameMapMismatch =
                s.mapId === f.config.mapId &&
                (s.snapshot.gridWidth !== sim.map.width || s.snapshot.gridHeight !== sim.map.height);
              return (
                <div key={s.id} className="flex items-center justify-between gap-2 bg-[#0F0D11] border border-[#4A3E2C]/40 rounded px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#F5E4B8] truncate">{s.label}</div>
                    <div className="text-[10px] text-[#8E826D] uppercase">
                      {s.mapId} ({s.snapshot.gridWidth}×{s.snapshot.gridHeight}) · Phase {s.winterPhase}
                    </div>
                    {sameMapMismatch && (
                      <div className="text-[9px] text-amber-300">
                        Different grid resolution than current match (loads on its saved map size).
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSaveNotice(null);
                        onLoadSave(s);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-[#7A5620] hover:bg-[#936829] text-[10px] font-bold text-[#FFF4D6] cursor-pointer"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteFantasySave(s.id);
                        setSaves(listFantasySaves());
                      }}
                      className="p-1 text-[#8E826D] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </PanelShell>
    );
  }

  return null;
};
