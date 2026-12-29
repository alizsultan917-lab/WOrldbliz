import React from 'react';
import { Crown, RotateCcw } from 'lucide-react';
import type { GameSimulation } from '../engine/simulation';

interface VictoryModalProps {
  sim: GameSimulation;
  onContinueSandbox: () => void;
  onNewCampaign: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  sim,
  onContinueSandbox,
  onNewCampaign,
}) => {
  if (!sim.winnerId) return null;
  const winner = sim.nations[sim.winnerId];
  const player = sim.getPlayerNation();
  const isPlayerWin = Boolean(player && player.id === sim.winnerId);

  const standings = Object.values(sim.nations)
    .sort((a, b) => b.totalLandPixels - a.totalLandPixels)
    .slice(0, 6);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0D1826] border border-[#D9A441]/60 rounded-md shadow-2xl p-6 text-center flex flex-col gap-4">
        <div className="mx-auto w-12 h-12 rounded-full bg-[#D9A441]/15 border border-[#D9A441]/50 flex items-center justify-center">
          <Crown className="w-6 h-6 text-[#F6DFA8]" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-50">
            {isPlayerWin ? 'Victory!' : `${winner?.name || 'Empire'} Prevails`}
          </h2>
          <p className="text-xs text-slate-300 mt-1">{sim.winReason}</p>
        </div>

        <div className="border-t border-b border-slate-800 py-3 flex flex-col gap-1.5 text-left text-xs font-mono-num">
          {standings.map((n, i) => (
            <div key={n.id} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 w-4">{i + 1}.</span>
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: n.color }} />
                <span className={n.isPlayer ? 'text-[#F6DFA8] font-semibold' : 'text-slate-200'}>
                  {n.name}
                </span>
              </div>
              <span className="text-slate-300">{sim.getNationAreaPercent(n.id).toFixed(1)}%</span>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            onClick={onContinueSandbox}
            className="flex-1 py-2.5 rounded border border-slate-700 bg-[#122031] hover:border-[#D9A441] text-slate-100 text-xs font-medium cursor-pointer"
          >
            Continue (∞ Sandbox)
          </button>
          <button
            onClick={onNewCampaign}
            className="flex-1 py-2.5 rounded bg-[#D9A441] hover:bg-[#E7B758] text-[#0B1520] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Campaign
          </button>
        </div>
      </div>
    </div>
  );
};
