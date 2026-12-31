import React from 'react';
import { RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { DEFAULT_EXPANSION_CONTROLS, EXPANSION_DESIGNS, EXPANSION_DIAL_SPECS } from '../config/blitzConfig';
import type { ExpansionControlsConfig, ExpansionDesignId } from '../types/blitz';

interface ExpansionControlsPanelProps {
  design: ExpansionDesignId;
  controls: ExpansionControlsConfig;
  onChangeDesign: (id: ExpansionDesignId) => void;
  onChangeControl: (key: keyof ExpansionControlsConfig, value: number) => void;
  onResetControls: () => void;
  compact?: boolean;
}

function DesignMotifIcon({ id, color }: { id: ExpansionDesignId; color: string }) {
  switch (id) {
    case 'blitz_spearhead':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M3 14L14 3L25 14" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 14L14 8L20 14" stroke={color} strokeOpacity="0.6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'concentric_shockwave':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <circle cx="14" cy="9" r="2.2" fill={color} />
          <circle cx="14" cy="9" r="5" stroke={color} strokeWidth="1.3" />
          <circle cx="14" cy="9" r="8" stroke={color} strokeOpacity="0.45" strokeWidth="1.1" />
        </svg>
      );
    case 'pincer_envelopment':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M5 14C5 7 9 3 13 3" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M23 14C23 7 19 3 15 3" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="14" cy="11" r="2" stroke={color} strokeOpacity="0.55" strokeWidth="1.2" />
        </svg>
      );
    case 'coastal_ribbon':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M2 12C7 6 12 14 17 8C20 4 24 7 26 5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M2 15C8 10 13 16 18 11C21 8 24 10 26 9" stroke={color} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'diamond_phalanx':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <polygon points="14,2 22,9 14,16 6,9" stroke={color} strokeWidth="1.6" />
          <polygon points="14,5.5 18,9 14,12.5 10,9" fill={color} fillOpacity="0.4" />
        </svg>
      );
    case 'crossfire_axes':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M14 2V16M5 9H23" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="14" cy="9" r="2.2" fill={color} />
        </svg>
      );
    case 'spiral_vortex':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path
            d="M14 9C14 7 17 7 17 9.5C17 12.5 11.5 13 10.5 9.5C9.5 5 16.5 3.5 20 7.5"
            stroke={color}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'tendril_fingers':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M14 15V3M14 15L6 5M14 15L22 5M14 15L3 10M14 15L25 10" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'hexagonal_lattice':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <polygon points="14,2 20.5,5.5 20.5,12.5 14,16 7.5,12.5 7.5,5.5" stroke={color} strokeWidth="1.5" />
          <polygon points="14,5.5 17.5,7.5 17.5,10.5 14,12.5 10.5,10.5 10.5,7.5" stroke={color} strokeOpacity="0.5" strokeWidth="1.1" />
        </svg>
      );
    case 'serrated_sawtooth':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M2 13L7 5L12 13L17 5L22 13L26 6" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'starburst_surge':
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M14 1.5V16.5M6 9H22M8 3.5L20 14.5M20 3.5L8 14.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'balanced_tide':
    default:
      return (
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <path d="M3 12C7 8 11 12 15 8C19 4 22 7 25 6" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="14" cy="9" r="5.5" stroke={color} strokeOpacity="0.4" strokeWidth="1.2" />
        </svg>
      );
  }
}

export const ExpansionControlsPanel: React.FC<ExpansionControlsPanelProps> = ({
  design,
  controls,
  onChangeDesign,
  onChangeControl,
  onResetControls,
  compact = false,
}) => {
  const activeMeta = EXPANSION_DESIGNS.find((d) => d.id === design) || EXPANSION_DESIGNS[0];
  const isModified = (Object.keys(DEFAULT_EXPANSION_CONTROLS) as Array<keyof ExpansionControlsConfig>).some(
    (k) => Math.abs(controls[k] - DEFAULT_EXPANSION_CONTROLS[k]) > 0.01
  );

  return (
    <div className={`flex flex-col ${compact ? 'gap-3' : 'gap-4'}`}>
      {/* Section 1: 12 Planned Expansion Designs */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-[#F3C63F]" />
            <span>Expansion Designs (12)</span>
          </span>
          <span className="text-[11px] font-semibold" style={{ color: activeMeta.accentHex }}>
            {activeMeta.name}
          </span>
        </div>

        <div className={`grid ${compact ? 'grid-cols-3 gap-1.5' : 'grid-cols-3 sm:grid-cols-4 gap-1.5'}`}>
          {EXPANSION_DESIGNS.map((d) => {
            const selected = d.id === design;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onChangeDesign(d.id)}
                title={d.description}
                className={`px-2 py-1.5 rounded border text-left flex items-center gap-1.5 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-[#1D3557] border-[#F3C63F] text-white'
                    : 'bg-[#0B172A] border-slate-700/80 text-slate-300 hover:border-slate-500'
                }`}
              >
                <DesignMotifIcon id={d.id} color={selected ? d.accentHex : '#94A3B8'} />
                <span className="text-[10.5px] font-semibold truncate whitespace-nowrap">{d.shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-1.5 text-[10.5px] text-slate-300/90 leading-snug bg-[#0B172A]/80 border border-slate-800 rounded px-2.5 py-1.5">
          <span className="font-bold text-white">{activeMeta.name}:</span> {activeMeta.description}
        </div>
      </div>

      {/* Section 2: TERRITORIAL EXPANSION CONTROLS (7 Live Simulation Dials) */}
      <div className="bg-[#0B172A]/90 border border-slate-700/80 rounded-md p-2.5 sm:p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#F3C63F]">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>TERRITORIAL EXPANSION CONTROLS</span>
          </span>
          <button
            type="button"
            disabled={!isModified}
            onClick={onResetControls}
            className="px-2 py-0.5 rounded border border-slate-600 bg-[#14233B] hover:border-[#F3C63F] disabled:opacity-40 disabled:cursor-not-allowed text-[10px] font-bold text-slate-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restore Defaults</span>
          </button>
        </div>

        {/* Special highlighted slider: Combat Expansion Time */}
        {(() => {
          const combatSpec = EXPANSION_DIAL_SPECS.find((s) => s.key === 'combatExpansionTime');
          if (!combatSpec) return null;
          const val = controls.combatExpansionTime ?? DEFAULT_EXPANSION_CONTROLS.combatExpansionTime;
          return (
            <div className="rounded border border-emerald-400/55 bg-[#0C212A] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-extrabold text-emerald-200 truncate">
                  {combatSpec.label}
                </span>
                <span className="font-mono-num font-bold text-[#F3C63F] shrink-0">
                  {val.toFixed(2).replace(/\.00$/, '.0')}
                  {combatSpec.suffix}
                  <span className="text-[9.5px] font-sans font-semibold text-emerald-300/90 ml-1.5">
                    {val > 1.05 ? 'More response time' : val < 0.95 ? 'Faster capture' : 'Standard'}
                  </span>
                </span>
              </div>
              <input
                type="range"
                min={combatSpec.min}
                max={combatSpec.max}
                step={combatSpec.step}
                value={val}
                onChange={(e) => onChangeControl('combatExpansionTime', Number(e.target.value))}
                className="atlas-slider w-full"
              />
              <div className="text-[9.5px] text-emerald-100/80 leading-tight">
                {combatSpec.description}
              </div>
            </div>
          );
        })()}

        <div className={`grid ${compact ? 'grid-cols-1 gap-2' : 'grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2.5'}`}>
          {EXPANSION_DIAL_SPECS.filter((s) => s.key !== 'combatExpansionTime').map((spec) => {
            const val = controls[spec.key];
            return (
              <div key={spec.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-100 truncate">{spec.label}</span>
                  <span className="font-mono-num font-bold text-[#F3C63F] shrink-0">
                    {val.toFixed(1)}
                    {spec.suffix}
                  </span>
                </div>
                <input
                  type="range"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step}
                  value={val}
                  onChange={(e) => onChangeControl(spec.key, Number(e.target.value))}
                  className="atlas-slider w-full"
                />
                {!compact && <div className="text-[9.5px] text-slate-400 leading-tight">{spec.description}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
