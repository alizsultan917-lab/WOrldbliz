import React from 'react';
import { Castle, Coins, RotateCcw, ShieldPlus, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_ECONOMY_TUNING, ECONOMY_TUNING_GROUPS, type EconomySliderSpec } from '../config/blitzConfig';
import { formatShortNum } from '../data/blitzEras';
import type { EconomyTuningConfig } from '../types/blitz';

interface EconomyTuningPanelProps {
  tuning: EconomyTuningConfig;
  theme?: 'fantasy' | 'classic';
  onChange: (key: keyof EconomyTuningConfig, value: number) => void;
  onReset: () => void;
}

function formatSliderValue(value: number, spec: EconomySliderSpec): string {
  switch (spec.format) {
    case 'mult':
      return `${value.toFixed(2)}×`;
    case 'gold':
      return formatShortNum(value);
    case 'per_sec':
      return `+${formatShortNum(value)}/s`;
    case 'sec':
      return `${Math.round(value)}s`;
    case 'plus_sec':
      return `+${Math.round(value)}s`;
    case 'pct':
      return `${Math.round(value)}%`;
    case 'plus_pct':
      return `+${Math.round(value)}%`;
    case 'int':
    default:
      return `${Math.round(value)}`;
  }
}

export const EconomyTuningPanel: React.FC<EconomyTuningPanelProps> = ({
  tuning,
  theme = 'classic',
  onChange,
  onReset,
}) => {
  const isFantasy = theme === 'fantasy';

  const groupIcon = (id: 'growth' | 'buildings' | 'emergency') => {
    if (id === 'growth') return <Coins className={`w-3.5 h-3.5 ${isFantasy ? 'text-[#E6C068]' : 'text-[#F3C63F]'}`} />;
    if (id === 'buildings') return <Castle className={`w-3.5 h-3.5 ${isFantasy ? 'text-amber-300' : 'text-sky-400'}`} />;
    return <ShieldPlus className={`w-3.5 h-3.5 ${isFantasy ? 'text-emerald-300' : 'text-emerald-400'}`} />;
  };

  // Live preview for the first 3 activations of Emergency Reinforcement (+X% Troops)
  const previewUses = [0, 1, 2].map((uses) => {
    const cost = Math.round(tuning.emergencyBaseCost * Math.pow(1 + tuning.emergencyCostIncreasePct / 100, uses));
    const cd = Math.round(tuning.emergencyBaseCooldownSec + tuning.emergencyCooldownStepSec * uses);
    return { num: uses + 1, cost, cd };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${
              isFantasy ? 'text-[#F5E4B8]' : 'text-slate-100'
            }`}
          >
            <SlidersHorizontal className={`w-3.5 h-3.5 ${isFantasy ? 'text-[#E6C068]' : 'text-[#F3C63F]'}`} />
            Economy, Growth &amp; Reinforcement Tuning
          </h3>
          <p className={`text-[10px] mt-0.5 ${isFantasy ? 'text-[#A89E8B]' : 'text-slate-400'}`}>
            Fine-tune recruitment speed, landmass scaling, structure bonuses, and +{Math.round(tuning.emergencyTroopsPct)}% Troops escalation before launch.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className={`px-2.5 py-1 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
            isFantasy
              ? 'bg-[#1D1710] hover:bg-[#2A2116] border-[#6C583B]/60 text-[#E6C068]'
              : 'bg-[#0C1628] hover:bg-[#172842] border-slate-700 text-slate-200'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          Reset Economy Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {ECONOMY_TUNING_GROUPS.map((group) => (
          <div
            key={group.id}
            className={`rounded-lg border p-3 space-y-3 flex flex-col ${
              isFantasy
                ? 'bg-[#100E12]/90 border-[#6C583B]/40'
                : 'bg-[#0C1628]/90 border-slate-700/75'
            }`}
          >
            <div>
              <div
                className={`text-[11px] font-bold flex items-center gap-1.5 ${
                  isFantasy ? 'text-[#F5E4B8]' : 'text-white'
                }`}
              >
                {groupIcon(group.id)}
                <span>{group.title}</span>
              </div>
              <p className={`text-[9.5px] leading-snug mt-0.5 ${isFantasy ? 'text-[#9E937E]' : 'text-slate-400'}`}>
                {group.subtitle}
              </p>
            </div>

            <div className="space-y-2.5 flex-1">
              {group.sliders.map((spec) => {
                const value = tuning[spec.key];
                const defVal = DEFAULT_ECONOMY_TUNING[spec.key];
                const label = isFantasy && spec.fantasyLabel ? spec.fantasyLabel : spec.label;
                const modified = Math.abs(value - defVal) > 0.0001;
                return (
                  <div key={spec.key} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className={`${isFantasy ? 'text-[#E5DAC2]' : 'text-slate-200'} font-medium leading-tight`}>
                        {label}
                      </span>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          modified
                            ? isFantasy
                              ? 'text-[#FDE047]'
                              : 'text-[#F3C63F]'
                            : isFantasy
                            ? 'text-[#C9A255]'
                            : 'text-sky-300'
                        }`}
                      >
                        {formatSliderValue(value, spec)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      value={value}
                      onChange={(e) => onChange(spec.key, Number(e.target.value))}
                      className={`w-full cursor-pointer ${isFantasy ? 'accent-[#E6C068]' : 'atlas-slider'}`}
                    />
                    <div className={`flex justify-between text-[8.5px] ${isFantasy ? 'text-[#877B67]' : 'text-slate-500'}`}>
                      <span className="truncate pr-1">{spec.description}</span>
                      <span className="shrink-0 font-mono">
                        def {formatSliderValue(defVal, spec)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {group.id === 'emergency' && (
              <div
                className={`mt-1 pt-2 border-t text-[9.5px] space-y-1 ${
                  isFantasy ? 'border-[#6C583B]/35 text-[#C8BEA8]' : 'border-slate-700/70 text-slate-300'
                }`}
              >
                <div className={`font-semibold ${isFantasy ? 'text-[#E6C068]' : 'text-[#F3C63F]'}`}>
                  Live Escalation Preview (+{Math.round(tuning.emergencyTroopsPct)}% cap/use)
                </div>
                <div className="grid grid-cols-3 gap-1 font-mono text-[9px]">
                  {previewUses.map((u) => (
                    <div
                      key={u.num}
                      className={`rounded px-1.5 py-1 text-center ${
                        isFantasy ? 'bg-[#1B1610] border border-[#5B4B34]/40' : 'bg-[#111E33] border border-slate-700/60'
                      }`}
                    >
                      <div className="opacity-70">Use #{u.num}</div>
                      <div className={isFantasy ? 'text-[#FDE047]' : 'text-[#F3C63F]'}>{formatShortNum(u.cost)}</div>
                      <div>{u.cd}s cd</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
