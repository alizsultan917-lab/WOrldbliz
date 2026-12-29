import React, { useEffect, useRef } from 'react';
import { hexToRgb } from '../data/countries';
import type { GameSimulation } from '../engine/simulation';

interface MinimapProps {
  sim: GameSimulation;
  viewport: { x: number; y: number; w: number; h: number };
  onNavigate: (normX: number, normY: number) => void;
}

export const Minimap: React.FC<MinimapProps> = ({ sim, viewport, onNavigate }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const w = 188;
  const h = 104;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const { width: mw, height: mh, idGrid } = sim.mapData;

    for (let y = 0; y < h; y++) {
      const sy = Math.floor((y / h) * mh);
      for (let x = 0; x < w; x++) {
        const sx = Math.floor((x / w) * mw);
        const pid = idGrid[sy * mw + sx];
        const o = (y * w + x) * 4;
        if (pid < 0) {
          data[o] = 10;
          data[o + 1] = 22;
          data[o + 2] = 36;
          data[o + 3] = 255;
        } else {
          const ownerId = sim.provinces[pid]?.ownerId;
          const owner = ownerId ? sim.nations[ownerId] : null;
          if (owner) {
            const [r, g, b] = hexToRgb(owner.color);
            data[o] = r;
            data[o + 1] = g;
            data[o + 2] = b;
            data[o + 3] = 255;
          } else {
            data[o] = 105;
            data[o + 1] = 114;
            data[o + 2] = 124;
            data[o + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw viewport frame
    ctx.strokeStyle = '#F6DFA8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(viewport.x * w, viewport.y * h, Math.max(8, viewport.w * w), Math.max(6, viewport.h * h));
  }, [sim, sim.elapsedSeconds, viewport]);

  const handleInteract = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onNavigate(nx, ny);
  };

  return (
    <div className="bg-[#0B1520]/90 border border-slate-700/70 rounded-md overflow-hidden shadow-2xl">
      <canvas
        ref={canvasRef}
        width={w}
        height={h}
        className="block cursor-crosshair"
        onClick={handleInteract}
      />
    </div>
  );
};
