import React, { useState } from 'react';
import { Download, Save, Trash2, Upload, X } from 'lucide-react';
import type { GameSimulation } from '../engine/simulation';
import {
  deleteSave,
  exportSaveJson,
  listSaves,
  saveGame,
  type SavedGameEntry,
} from '../engine/storage';
import type { GameSnapshot } from '../types/game';

interface SaveModalProps {
  sim: GameSimulation;
  onClose: () => void;
  onLoadSnapshot: (snap: GameSnapshot) => void;
}

export const SaveModal: React.FC<SaveModalProps> = ({ sim, onClose, onLoadSnapshot }) => {
  const [saves, setSaves] = useState<SavedGameEntry[]>(() => listSaves());
  const [label, setLabel] = useState(
    `${sim.getPlayerNation()?.shortName || 'Spectator'} — ${sim.getDateLabel()}`
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = () => {
    saveGame(sim.serialize(label), label);
    setSaves(listSaves());
    setStatusMsg('Campaign saved locally.');
  };

  const handleDelete = (id: string) => {
    deleteSave(id);
    setSaves(listSaves());
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const snap = JSON.parse(String(reader.result)) as GameSnapshot;
        if (snap && snap.config && Array.isArray(snap.provinces)) {
          onLoadSnapshot(snap);
          onClose();
        } else {
          setStatusMsg('Invalid save file format.');
        }
      } catch {
        setStatusMsg('Could not parse JSON save file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#0D1826] border border-slate-700 rounded-md shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-100">Save & Load Campaigns</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Save name…"
              className="flex-1 px-3 py-2 bg-[#09121D] border border-slate-700 rounded text-xs text-slate-100 focus:outline-none focus:border-[#D9A441]"
            />
            <button
              onClick={handleSave}
              className="px-4 py-2 bg-[#D9A441] hover:bg-[#E7B758] text-[#0B1520] font-semibold text-xs rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-emerald-300">{statusMsg || ''}</span>
            <label className="text-slate-300 hover:text-[#F6DFA8] flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
              <input type="file" accept=".json" onChange={handleImport} className="hidden" />
            </label>
          </div>

          <div className="max-h-64 overflow-y-auto flex flex-col gap-2">
            {saves.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-6 border border-slate-800 rounded">
                No saved games found.
              </div>
            ) : (
              saves.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded border border-slate-800 bg-[#101E2E] flex items-center justify-between gap-3"
                >
                  <button
                    onClick={() => {
                      onLoadSnapshot(s.snapshot);
                      onClose();
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-100 truncate hover:text-[#F6DFA8]">
                      {s.label}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                      {s.mapRegion.toUpperCase()} · {s.worldSize.toUpperCase()} · {s.dateLabel}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => exportSaveJson(s)}
                      title="Export JSON"
                      className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(s.id)}
                      title="Delete save"
                      className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
