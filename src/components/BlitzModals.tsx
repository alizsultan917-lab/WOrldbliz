import React, { useState } from 'react';
import { AlertTriangle, Anchor, Building2, Coins, Crown, Percent, Shield, Swords, TrendingUp, X } from 'lucide-react';
import { formatShortNum } from '../data/blitzEras';
import type { BlitzSimulation } from '../engine/blitzSim';
import type { TerminationApproach } from '../types/diplomacy';

const HOW_TO_PLAY_RULES = [
  { title: 'Spread.', body: 'Tap free land next to yours. Your troops march in and paint it your colour.' },
  { title: 'Use the calm.', body: 'At first every nation is protected: 5 minutes on easy, 3 on normal, 2 on hard, 1.5 on expert/adaptive. Take free land and tribes before the war begins.' },
  { title: 'Mind your troops.', body: 'They grow fastest when you are about half full. Never send them all: what stays home defends you. In danger, buy reinforcements.' },
  { title: 'Attack.', body: 'Tap a nation to attack it. Pick on those with fewer troops than you. Hills and mountains slow you down.' },
  { title: 'Cross the sea.', body: 'Tap a far shore and a boat sails there. Up to three at a time.' },
  { title: 'Save your taps.', body: 'Auto-expand takes free land for you. "Place it for me" finds the best spot for a building. Tap the small map or a piece of news to go there.' },
  { title: 'Build.', body: 'Cities raise your troop limit. Ports and factories bring gold. Bunkers hold a border. Tap one of your buildings to upgrade it, up to level 3.' },
  { title: 'Seize landmarks.', body: 'Gold plates mark real places: oil fields, canals, mines, straits. Whoever holds the ground gets the bonus. The star lists them all.' },
  { title: 'Choose advantages.', body: 'Each time your nation passes a new size, the star turns gold: pick one advantage out of three.' },
  { title: 'Catch supply drops.', body: 'Crates of gold or soldiers fall every 45 seconds. They go to whoever holds the ground they land on.' },
  { title: 'Do the missions.', body: 'Three small goals at a time, paid in gold. They are listed beside the map, and behind the star.' },
  { title: 'Watch the world events.', body: 'Every few minutes one rule changes for everyone: gold rush, storm, war fever. You are told 15 seconds ahead.' },
  { title: 'Strike from the air.', body: 'An airport drops paratroopers behind enemy lines or across a sea. Air defence can shoot them down.' },
  { title: 'Use the wheel.', body: 'Right-click any rival land to offer an alliance, trade, send gold, or launch weapons.' },
  { title: 'Win.', body: 'Hold your configured goal % of the land (default 80%). Ground scorched by missiles does not count until someone retakes it.' },
];

export const HowToPlayModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[88vh] bg-[#111E33] border border-slate-700 rounded-md shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-700/80 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-50">How to play Blitz</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 flex flex-col gap-3 text-sm">
          {HOW_TO_PLAY_RULES.map((r, i) => (
            <div key={i} className="flex items-start gap-3">
              <span className="w-6 h-6 rounded bg-[#234A7C] text-slate-50 font-mono-num text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {i + 1}
              </span>
              <p className="text-slate-200 leading-snug">
                <strong className="text-white">{r.title}</strong> {r.body}
              </p>
            </div>
          ))}
        </div>
        <div className="p-4 border-t border-slate-700/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2 rounded bg-[#2B5D9E] hover:bg-[#3670BA] text-white text-sm font-semibold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

export const AdvantagesModal: React.FC<{
  sim: BlitzSimulation;
  onClose: () => void;
  onPickAdvantage: (id: string) => void;
}> = ({ sim, onClose, onPickAdvantage }) => {
  const player = sim.getPlayer();
  const choices = sim.getAdvantageChoices();

  const iconFor = (k: string) => {
    switch (k) {
      case 'sword':
        return <Swords className="w-4 h-4 text-[#F3C63F]" />;
      case 'coin':
        return <Coins className="w-4 h-4 text-[#F3C63F]" />;
      case 'shield':
        return <Shield className="w-4 h-4 text-[#F3C63F]" />;
      case 'anchor':
        return <Anchor className="w-4 h-4 text-[#F3C63F]" />;
      case 'discount':
        return <Percent className="w-4 h-4 text-[#F3C63F]" />;
      default:
        return <TrendingUp className="w-4 h-4 text-[#F3C63F]" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[88vh] bg-[#111E33] border border-slate-700 rounded-md shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-700/80 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Advantages and landmarks</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 flex flex-col gap-4 text-xs">
          {/* Missions */}
          <div>
            <div className="text-slate-300 font-semibold mb-2">Missions</div>
            <div className="flex flex-col gap-1.5">
              {sim.missions.map((m) => (
                <div key={m.id} className="flex items-center justify-between bg-[#0C1628] border border-slate-700/60 px-3 py-2 rounded">
                  <span className="text-slate-100 font-medium">{m.label}</span>
                  <span className="font-mono-num text-[#F3C63F]">+{formatShortNum(m.rewardGold)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Advantage Choices */}
          <div>
            <div className="text-slate-300 font-semibold mb-1.5">
              {player.pendingAdvantageChoices > 0
                ? 'Your nation has grown. Choose one advantage: it lasts the whole match.'
                : `Active advantages (${player.advantages.length})`}
            </div>
            {player.pendingAdvantageChoices > 0 ? (
              <div className="flex flex-col gap-2">
                {choices.map((adv) => (
                  <button
                    key={adv.id}
                    onClick={() => onPickAdvantage(adv.id)}
                    className="p-3 rounded border border-slate-600 bg-[#1B2E4B] hover:border-[#F3C63F] text-left flex items-center gap-3 cursor-pointer"
                  >
                    {iconFor(adv.icon)}
                    <div>
                      <div className="text-sm font-bold text-white">{adv.name}</div>
                      <div className="text-xs text-slate-300 mt-0.5">{adv.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-slate-400 text-xs">
                Grow to <span className="text-[#F3C63F] font-mono-num">{player.nextMilestonePct.toFixed(1)}%</span> of the land to unlock your next advantage!
              </div>
            )}
          </div>

          {/* Landmarks */}
          <div>
            <div className="text-slate-300 font-semibold mb-1.5">Landmarks: hold the ground, keep the bonus</div>
            <div className="text-[11px] text-slate-400 mb-2">Oil, gas, mines and canals pay +3K gold a second.</div>
            <div className="flex flex-wrap gap-1.5">
              {sim.landmarks.map((lm) => {
                const held = lm.ownerId === player.id;
                return (
                  <span
                    key={lm.id}
                    className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
                      held
                        ? 'bg-[#F3C63F] text-[#141A24] border-[#F3C63F] font-semibold'
                        : 'bg-[#0C1628] text-slate-200 border-slate-700'
                    }`}
                  >
                    <Building2 className="w-3 h-3" />
                    {lm.name}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BlitzVictoryModal: React.FC<{
  sim: BlitzSimulation;
  onContinue: () => void;
  onRestart: () => void;
}> = ({ sim, onContinue, onRestart }) => {
  if (sim.winnerId === null) return null;
  const winner = sim.nations[sim.winnerId];
  const isPlayerWin = sim.winnerId === sim.playerId;
  const top = [...sim.nations].sort((a, b) => b.pixels - a.pixels).slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111E33] border-2 border-[#F3C63F] rounded-md shadow-2xl p-6 text-center flex flex-col gap-4">
        <div className="mx-auto w-12 h-12 rounded-full bg-[#F3C63F]/20 flex items-center justify-center">
          <Crown className="w-7 h-7 text-[#F3C63F]" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white">{isPlayerWin ? 'Victory!' : `${winner?.name || 'Empire'} Wins!`}</h2>
          <p className="text-xs text-slate-300 mt-1">{sim.winReason}</p>
        </div>
        <div className="border-y border-slate-700 py-3 flex flex-col gap-1.5 text-xs font-mono-num">
          {top.map((n, i) => (
            <div key={n.id} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 w-4">{i + 1}</span>
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: n.color }} />
                <span className={n.isPlayer ? 'text-[#F3C63F] font-bold' : 'text-slate-100'}>{n.name}</span>
              </div>
              <span className="text-slate-300">{sim.getAreaPct(n.id).toFixed(1)}% · {formatShortNum(n.troops)}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            onClick={onContinue}
            className="flex-1 py-2.5 rounded border border-slate-600 bg-[#1B2E4B] hover:border-[#F3C63F] text-white text-xs font-semibold cursor-pointer"
          >
            {sim.getPlayer()?.alive ? 'Continue (∞)' : 'Spectate (∞)'}
          </button>
          <button
            onClick={onRestart}
            className="flex-1 py-2.5 rounded bg-[#F3C63F] hover:bg-[#FAD55A] text-[#101824] text-xs font-bold cursor-pointer"
          >
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
};

export const DiplomacyModal: React.FC<{
  sim: BlitzSimulation;
  onClose: () => void;
  onFocusNation: (x: number, y: number) => void;
  onAction: () => void;
  initialTab?: 'overview' | 'coalitions';
}> = ({ sim, onClose, onFocusNation, onAction, initialTab = 'overview' }) => {
  const [modalTab, setModalTab] = useState<'overview' | 'coalitions'>(initialTab);
  const [coalName, setCoalName] = useState('');
  const [coalPurpose, setCoalPurpose] = useState<'military' | 'economic' | 'anti_target'>('military');
  const [coalPosture, setCoalPosture] = useState<'defensive' | 'offensive' | 'balanced'>('defensive');
  const [coalRule, setCoalRule] = useState<'voluntary' | 'mandatory'>('voluntary');
  const [coalTargetId, setCoalTargetId] = useState<number>(-1);
  const [inviteIds, setInviteIds] = useState<number[]>([]);

  const player = sim.getPlayer();
  const pending = sim.diplomacy.getPendingPlayerProposals(player.id);
  const coalitions = sim.diplomacy.coalitions.filter((c) => c.active);
  const playerProf = sim.diplomacy.getProfile(player.id);
  const others = sim.nations
    .filter((n) => n.alive && !n.isPlayer)
    .sort((a, b) => b.pixels - a.pixels);

  const toggleInvite = (nid: number) => {
    setInviteIds((prev) => (prev.includes(nid) ? prev.filter((x) => x !== nid) : [...prev, nid].slice(0, 4)));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[88vh] bg-[#111E33] border border-slate-700 rounded-md shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-700/80 flex items-center justify-between bg-[#0D1829]">
          <div>
            <h2 className="text-base font-bold text-white">Diplomacy &amp; Coalitions</h2>
            <div className="text-[11px] text-slate-400 font-mono-num">
              Reputation: <span className="text-[#F3C63F] font-bold">{Math.round(playerProf.reputation)}</span> · Allies: <span className="text-emerald-400 font-bold">{player.allies.length}</span> · Deployed: <span className="text-sky-300 font-bold">{formatShortNum(sim.diplomacy.getDeployedTroopsFrom(player.id))}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="hidden sm:flex items-center gap-1.5 text-[10px] text-slate-200 cursor-pointer bg-[#14233B] border border-slate-700 px-2 py-1 rounded">
              <span>Negotiate exits</span>
              <input
                type="checkbox"
                checked={sim.config.negotiatedAllianceExits ?? true}
                onChange={(e) => {
                  sim.config.negotiatedAllianceExits = e.target.checked;
                  onAction();
                }}
                className="accent-[#F3C63F] w-3.5 h-3.5"
              />
            </label>
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2 border-b border-slate-800 bg-[#0B1525] flex items-center gap-1.5">
          {[
            { id: 'overview' as const, label: 'Powers & Doctrines' },
            { id: 'coalitions' as const, label: `Coalitions (${coalitions.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setModalTab(t.id)}
              className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                modalTab === t.id
                  ? 'bg-[#2B5D9E] text-white border border-sky-300/60'
                  : 'bg-[#13223A] text-slate-300 border border-slate-700 hover:border-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto p-4 flex flex-col gap-4 text-xs">
          {modalTab === 'coalitions' ? (
            <div className="flex flex-col gap-3.5">
              {/* Custom Coalition Builder */}
              <div className="p-3 rounded border border-[#F3C63F]/50 bg-[#0C1728] flex flex-col gap-2.5">
                <div className="text-[#F3C63F] font-bold uppercase tracking-wider text-[10px]">
                  Found New Coalition
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={coalName}
                    onChange={(e) => setCoalName(e.target.value)}
                    placeholder="Coalition name (optional)"
                    className="px-2.5 py-1.5 rounded bg-[#14233B] border border-slate-700 text-white text-[11px] outline-none focus:border-[#F3C63F]"
                  />
                  <select
                    value={coalPurpose}
                    onChange={(e) => setCoalPurpose(e.target.value as 'military' | 'economic' | 'anti_target')}
                    className="px-2.5 py-1.5 rounded bg-[#14233B] border border-slate-700 text-white text-[11px]"
                  >
                    <option value="military">Purpose: Military Alliance</option>
                    <option value="economic">Purpose: Economic Trade Bloc (+gold%)</option>
                    <option value="anti_target">Purpose: Against Specific Rival</option>
                  </select>
                  <select
                    value={coalPosture}
                    onChange={(e) => setCoalPosture(e.target.value as 'defensive' | 'offensive' | 'balanced')}
                    className="px-2.5 py-1.5 rounded bg-[#14233B] border border-slate-700 text-white text-[11px]"
                  >
                    <option value="defensive">Posture: Defensive (auto-aid on attack)</option>
                    <option value="offensive">Posture: Offensive (strike pact)</option>
                    <option value="balanced">Posture: Balanced</option>
                  </select>
                  <select
                    value={coalRule}
                    onChange={(e) => setCoalRule(e.target.value as 'voluntary' | 'mandatory')}
                    className="px-2.5 py-1.5 rounded bg-[#14233B] border border-slate-700 text-white text-[11px]"
                  >
                    <option value="voluntary">Aid Rule: Voluntary contributions</option>
                    <option value="mandatory">Aid Rule: Mandatory (10% troops / 40K gold)</option>
                  </select>
                </div>

                {coalPurpose === 'anti_target' && (
                  <select
                    value={coalTargetId}
                    onChange={(e) => setCoalTargetId(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded bg-[#21131A] border border-rose-500/60 text-rose-100 text-[11px]"
                  >
                    <option value={-1}>Choose rival nation to target...</option>
                    {others.map((n) => (
                      <option key={n.id} value={n.id}>
                        Target: {n.name} ({sim.getAreaPct(n.id).toFixed(1)}%)
                      </option>
                    ))}
                  </select>
                )}

                <div>
                  <div className="text-[10px] text-slate-400 mb-1">Invite up to 4 nations:</div>
                  <div className="flex flex-wrap gap-1 max-h-[68px] overflow-y-auto">
                    {others
                      .filter((n) => n.id !== coalTargetId)
                      .slice(0, 14)
                      .map((n) => {
                        const picked = inviteIds.includes(n.id);
                        return (
                          <button
                            key={n.id}
                            onClick={() => toggleInvite(n.id)}
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                              picked
                                ? 'bg-[#2B5D9E] border-[#F3C63F] text-white'
                                : 'bg-[#14233B] border-slate-700 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {n.name}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <button
                  disabled={coalPurpose === 'anti_target' && coalTargetId < 0}
                  onClick={() => {
                    sim.createPlayerCoalition({
                      name: coalName,
                      purpose: coalPurpose,
                      posture: coalPosture,
                      contributionRule: coalRule,
                      targetId: coalPurpose === 'anti_target' ? coalTargetId : -1,
                      inviteIds,
                    });
                    setCoalName('');
                    setInviteIds([]);
                    onAction();
                  }}
                  className="self-end px-4 py-1.5 rounded bg-[#F3C63F] hover:bg-[#FAD55A] disabled:opacity-40 text-[#101824] font-bold text-[11px] cursor-pointer"
                >
                  Launch Coalition
                </button>
              </div>

              {/* Active Coalitions Directory */}
              <div className="flex flex-col gap-2">
                <div className="text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                  Active Coalitions ({coalitions.length})
                </div>
                {coalitions.length === 0 ? (
                  <div className="text-slate-500 text-[11px] py-4 text-center">No active coalitions yet.</div>
                ) : (
                  coalitions.map((c) => {
                    const isMember = c.memberIds.includes(player.id);
                    const isTarget = c.targetId === player.id;
                    return (
                      <div key={c.id} className="p-3 rounded bg-[#0C1628] border border-purple-500/45 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-amber-300 text-xs">{c.name}</div>
                          <div className="flex flex-wrap items-center gap-1 text-[9.5px] font-bold uppercase">
                            <span className="px-1.5 py-0.5 rounded bg-sky-900/70 text-sky-200">{c.purpose.replace('_', ' ')}</span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-900/70 text-emerald-200">{c.posture}</span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-900/70 text-amber-200">{c.contributionRule}</span>
                          </div>
                        </div>
                        <div className="text-[10.5px] text-slate-300">
                          Members ({c.memberIds.length}): {c.memberIds.map((id) => sim.nations[id]?.name).filter(Boolean).join(', ')}
                          {c.targetId >= 0 && sim.nations[c.targetId] && (
                            <span className="text-rose-300 font-semibold"> · Against {sim.nations[c.targetId].name}</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isMember ? (
                            <>
                              <button
                                onClick={() => {
                                  sim.contributeToCoalition(c.id, 'troops');
                                  onAction();
                                }}
                                className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[10.5px] font-bold text-sky-100 cursor-pointer"
                              >
                                Send {c.mandatoryTroopPct ?? 10}% Troops
                              </button>
                              <button
                                onClick={() => {
                                  sim.contributeToCoalition(c.id, 'gold');
                                  onAction();
                                }}
                                className="px-2.5 py-1 rounded bg-[#1E3A5F] hover:bg-[#2B5286] border border-slate-600 text-[10.5px] font-bold text-[#F3C63F] cursor-pointer"
                              >
                                Pool {formatShortNum(c.mandatoryGoldAmt ?? 40_000)} Gold
                              </button>
                              <button
                                onClick={() => {
                                  sim.leaveCoalition(c.id);
                                  onAction();
                                }}
                                className="px-2.5 py-1 rounded bg-rose-900/80 hover:bg-rose-800 border border-rose-500/50 text-[10.5px] font-bold text-rose-100 cursor-pointer ml-auto"
                              >
                                Leave
                              </button>
                            </>
                          ) : !isTarget ? (
                            <button
                              onClick={() => {
                                sim.joinCoalition(c.id);
                                onAction();
                              }}
                              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold cursor-pointer"
                            >
                              Join Coalition
                            </button>
                          ) : (
                            <span className="text-[10px] text-rose-300 font-semibold">Targeting you</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Incoming Proposals */}
              {pending.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="text-[#F3C63F] font-bold uppercase tracking-wider text-[10px]">
                    Incoming Dispatches ({pending.length})
                  </div>
                  {pending.map((p) => {
                    const sender = sim.nations[p.fromId];
                    return (
                      <div key={p.id} className="p-3 rounded border border-purple-500/70 bg-[#1D1530] flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{sender?.name || 'Nation'} — {p.kind.replace(/_/g, ' ')}</span>
                          <span className="text-[10px] text-purple-200 font-mono-num">Pending</span>
                        </div>
                        <p className="text-slate-200 leading-snug">{p.message}</p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              sim.respondToProposal(p.id, 'accept');
                              onAction();
                            }}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            onClick={() => {
                              sim.respondToProposal(p.id, 'reject');
                              onAction();
                            }}
                            className="px-3 py-1 rounded bg-rose-700/80 hover:bg-rose-600 text-white font-semibold cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pending Advance Exit Notices */}
              {sim.diplomacy.pendingNotices.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="text-amber-300 font-bold uppercase tracking-wider text-[10px]">
                    Pending Alliance Exit Notices ({sim.diplomacy.pendingNotices.length})
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {sim.diplomacy.pendingNotices.map((nt) => {
                      const fromN = sim.nations[nt.fromId];
                      const toN = sim.nations[nt.toId];
                      const rem = Math.max(0, Math.ceil(nt.effectiveAt - sim.elapsedSeconds));
                      return (
                        <div
                          key={nt.id}
                          className="px-3 py-2 rounded bg-[#211C0E] border border-amber-500/50 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="text-amber-100">
                            <strong>{fromN?.name}</strong> withdrawing from <strong>{toN?.name}</strong> ({nt.reason})
                          </span>
                          <span className="font-mono-num text-amber-300 font-bold shrink-0">{rem}s left</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Nations & Strategic Doctrines */}
              <div className="flex flex-col gap-1.5">
                <div className="text-slate-300 font-bold uppercase tracking-wider text-[10px]">World Powers &amp; Doctrines</div>
                <div className="flex flex-col gap-1.5 max-h-[300px] overflow-y-auto pr-1">
                  {others.slice(0, 28).map((n) => {
                    const prof = sim.diplomacy.getProfile(n.id);
                    const rel = sim.diplomacy.getRelation(n.id, player.id);
                    const isAlly = player.allies.includes(n.id);
                    const allyRem = isAlly ? sim.getAllianceRemainingWith(n.id) : null;
                    const canRenew = isAlly && sim.canRenewAllianceWith(n.id);
                    const hasPeace = sim.hasPeaceTreatyWith(n.id);
                    const peaceRem = sim.getPeaceRemainingWith(n.id);
                    const formatRem = (s: number) => {
                      const ceil = Math.max(0, Math.ceil(s));
                      const m = Math.floor(ceil / 60);
                      const sec = ceil % 60;
                      return m > 0 ? `${m}:${String(sec).padStart(2, '0')}` : `${sec}s`;
                    };
                    return (
                      <div
                        key={n.id}
                        className="p-2 rounded bg-[#0C1628] border border-slate-700/70 flex flex-wrap items-center justify-between gap-2"
                      >
                        <button
                          onClick={() => {
                            onFocusNation(n.x, n.y);
                            onClose();
                          }}
                          className="flex items-center gap-2 text-left cursor-pointer hover:text-[#F3C63F]"
                        >
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: n.color }} />
                          <div>
                            <div className="font-bold text-white leading-tight flex items-center gap-1.5">
                              <span>{n.name}</span>
                              {isAlly && (
                                <span
                                  className={`text-[10px] font-semibold font-mono-num ${
                                    allyRem !== null && allyRem <= 50 ? 'text-amber-300' : 'text-emerald-400'
                                  }`}
                                >
                                  {allyRem !== null ? `(Ally · ${formatRem(allyRem)})` : '(Ally)'}
                                </span>
                              )}
                              {hasPeace && (
                                <span className="text-[10px] font-mono-num text-sky-300 font-semibold">
                                  ({peaceRem > 0 ? `Truce ${Math.ceil(peaceRem)}s` : 'Peace Pact'})
                                </span>
                              )}
                              {rel.betrayalMemory.length > 0 && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-500/50 text-rose-200 font-semibold">
                                  Remembers {rel.betrayalMemory[0].terminationType.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 capitalize">
                              {prof.primary.replace(/_/g, ' ')}
                              {prof.secondary ? ` · ${prof.secondary.replace(/_/g, ' ')}` : ''}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-2.5 font-mono-num text-[10px] text-slate-300">
                          <span title="Trust in you">T:{Math.round(rel.trust)}</span>
                          <span title="Hostility toward you">H:{Math.round(rel.hostility)}</span>
                          <span title="Global Reputation">R:{Math.round(prof.reputation)}</span>
                          {rel.allianceAcceptPenalty > 0 && (
                            <span className="text-rose-300" title="Future alliance acceptance penalty">
                              -{Math.round(rel.allianceAcceptPenalty)}
                            </span>
                          )}
                          <span className="capitalize text-slate-400">{rel.status}</span>
                          {isAlly && allyRem !== null && (
                            <button
                              disabled={!canRenew}
                              onClick={() => {
                                if (sim.renewAllianceWith(n.id)) onAction();
                              }}
                              title={
                                canRenew
                                  ? 'Renew alliance for another full term'
                                  : `Renewal opens in the final 50s (${Math.max(1, Math.ceil(allyRem - 50))}s left)`
                              }
                              className={`px-2 py-0.5 rounded border text-[10px] font-sans font-bold whitespace-nowrap ${
                                canRenew
                                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300/70 text-white cursor-pointer'
                                  : 'bg-slate-800/80 border-slate-700 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {canRenew ? 'Renew Alliance' : `Renew in ${Math.max(1, Math.ceil(allyRem - 50))}s`}
                            </button>
                          )}
                          {hasPeace && (
                            <button
                              onClick={() => {
                                sim.withdrawPeaceWith(n.id);
                                onAction();
                              }}
                              title="Withdraw peace immediately (-34 trust, -16 global reputation)"
                              className="px-2 py-0.5 rounded bg-[#8B1E24] hover:bg-[#A62830] border border-amber-400/60 text-[10px] font-sans font-bold text-white cursor-pointer whitespace-nowrap"
                            >
                              Withdraw Peace
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const EXIT_APPROACHES: { id: TerminationApproach; label: string; desc: string }[] = [
  { id: 'formal', label: 'Formal Explanation', desc: 'State strategic reasons diplomatically.' },
  { id: 'advance_notice', label: 'Advance Notice (30s)', desc: 'Delay dissolution to reduce hostility & betrayal.' },
  { id: 'mutual_dissolution', label: 'Mutual Dissolution', desc: 'Propose ending the pact peacefully by agreement.' },
  { id: 'emergency', label: 'Emergency Self-Defense', desc: 'Invoke urgent homeland threat to step back.' },
  { id: 'renegotiate_nap', label: 'Downgrade to NAP', desc: 'Convert the alliance into a 120s non-aggression pact.' },
  { id: 'compensated', label: 'Pay Compensation', desc: 'Offer 80K gold to soften resentment & penalties.' },
  { id: 'immediate', label: 'Immediate Withdrawal', desc: 'Sever the alliance right now with no notice.' },
];

export const BreakAllianceModal: React.FC<{
  sim: BlitzSimulation;
  targetId: number;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ sim, targetId, onClose, onConfirm }) => {
  const [approach, setApproach] = useState<TerminationApproach>('formal');
  const player = sim.getPlayer();
  const target = sim.nations[targetId];
  if (!target || !target.alive) return null;

  const goldOffered = approach === 'compensated' ? 80_000 : undefined;
  const canAfford = approach !== 'compensated' || player.gold >= 80_000;
  const preview = sim.previewBreakAlliance(targetId, approach, goldOffered);
  if (!preview) return null;

  const sevColor =
    preview.severity >= 62 ? 'bg-rose-500' : preview.severity >= 38 ? 'bg-amber-400' : 'bg-emerald-400';

  const deltaClass = (v: number, invert = false) => {
    const good = invert ? v < 0 : v > 0;
    const bad = invert ? v > 0 : v < 0;
    if (good) return 'text-emerald-300';
    if (bad) return 'text-rose-300';
    return 'text-slate-300';
  };
  const fmt = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[90vh] bg-[#111E33] border border-slate-600 rounded-md shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-700/80 bg-[#0D1829] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">End Alliance with {target.name}</h2>
              <div className="text-[11px] text-slate-400">Select how to exit · live diplomatic fallout preview</div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 flex flex-col gap-3 text-xs">
          {/* 7 Exit Approaches */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {EXIT_APPROACHES.map((a) => {
              const active = approach === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setApproach(a.id)}
                  className={`p-2 rounded border text-left cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D3557] border-[#F3C63F] text-white'
                      : 'bg-[#0C1628] border-slate-700/80 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <div className="font-bold text-[11px] flex items-center justify-between">
                    <span>{a.label}</span>
                    {a.id === 'compensated' && <span className="font-mono-num text-[#F3C63F]">80K</span>}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{a.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Live Fallout Preview */}
          <div className="p-3 rounded bg-[#0C1628] border border-slate-700 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white capitalize">
                {preview.classification.replace(/_/g, ' ')}
              </span>
              <span className="font-mono-num text-[11px] text-slate-300">
                Severity: <strong className="text-white">{Math.round(preview.severity)}/100</strong>
              </span>
            </div>
            <div className="w-full h-2 bg-slate-800 rounded overflow-hidden">
              <div className={`h-full transition-all duration-200 ${sevColor}`} style={{ width: `${Math.min(100, preview.severity)}%` }} />
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">{preview.summary}</p>

            {/* Separate consequence dimensions */}
            <div className="grid grid-cols-3 gap-2 font-mono-num text-[11px] border-t border-slate-800 pt-2">
              <div className="flex justify-between"><span className="text-slate-400">Trust</span><strong className={deltaClass(preview.trustDelta)}>{fmt(preview.trustDelta)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-400">Hostility</span><strong className={deltaClass(preview.hostilityDelta, true)}>{fmt(preview.hostilityDelta)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-400">Respect</span><strong className={deltaClass(preview.respectDelta)}>{fmt(preview.respectDelta)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-400">Reputation</span><strong className={deltaClass(preview.reputationDelta)}>{fmt(preview.reputationDelta)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-400">Coop.</span><strong className={deltaClass(preview.cooperationDelta)}>{fmt(preview.cooperationDelta)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-400">Ally Penalty</span><strong className={deltaClass(preview.alliancePenaltyDelta, true)}>{fmt(preview.alliancePenaltyDelta)}</strong></div>
            </div>

            {(preview.approvingNations.length > 0 || preview.disapprovingNations.length > 0) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] border-t border-slate-800 pt-2">
                {preview.approvingNations.length > 0 && (
                  <span className="text-emerald-300">
                    Approve: {preview.approvingNations.map((id) => sim.nations[id]?.name).filter(Boolean).slice(0, 4).join(', ')}
                  </span>
                )}
                {preview.disapprovingNations.length > 0 && (
                  <span className="text-rose-300">
                    Disapprove: {preview.disapprovingNations.map((id) => sim.nations[id]?.name).filter(Boolean).slice(0, 4).join(', ')}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-700/80 bg-[#0D1829] flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded border border-slate-600 text-xs font-semibold text-slate-200 hover:border-slate-400 cursor-pointer"
          >
            Keep Alliance
          </button>
          <button
            disabled={!canAfford}
            onClick={() => {
              sim.breakAllianceWithApproach(targetId, approach, goldOffered);
              onConfirm();
            }}
            className="px-4 py-1.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
          >
            {approach === 'advance_notice' ? 'Deliver 30s Notice' : approach === 'renegotiate_nap' ? 'Downgrade to NAP' : 'Execute Exit'}
          </button>
        </div>
      </div>
    </div>
  );
};


