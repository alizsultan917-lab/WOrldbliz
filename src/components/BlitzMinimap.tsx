import React, { useEffect, useRef } from 'react';
import { BlitzSimulation, OWNER_FREE, OWNER_SCORCHED } from '../engine/blitzSim';

interface BlitzMinimapProps {
  sim: BlitzSimulation;
  viewport: { x: number; y: number; w: number; h: number };
  onNavigate: (nx: number, ny: number) => void;
}

export const BlitzMinimap: React.FC<BlitzMinimapProps> = ({ sim, viewport, onNavigate }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = 176;
  const h = 92;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const { width: mw, height: mh, terrain } = sim.map;

    for (let y = 0; y < h; y++) {
      const sy = Math.floor((y / h) * mh);
      for (let x = 0; x < w; x++) {
        const sx = Math.floor((x / w) * mw);
        const idx = sy * mw + sx;
        const o = (y * w + x) * 4;
        if (terrain[idx] === 0) {
          data[o] = 17;
          data[o + 1] = 43;
          data[o + 2] = 79;
          data[o + 3] = 255;
        } else {
          const owner = sim.ownerGrid[idx];
          if (owner >= 0 && sim.nations[owner]) {
            const rgb = sim.nations[owner].colorRgb;
            data[o] = rgb[0];
            data[o + 1] = rgb[1];
            data[o + 2] = rgb[2];
          } else if (owner === OWNER_SCORCHED) {
            data[o] = 65;
            data[o + 1] = 60;
            data[o + 2] = 58;
          } else if (owner === OWNER_FREE) {
            data[o] = 160;
            data[o + 1] = 172;
            data[o + 2] = 114;
          } else {
            data[o] = 190;
            data[o + 1] = 120;
            data[o + 2] = 95;
          }
          data[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw golden landmark dots
    ctx.fillStyle = '#F3C63F';
    for (const lm of sim.landmarks) {
      ctx.fillRect((lm.x / mw) * w - 1.5, (lm.y / mh) * h - 1.5, 3, 3);
    }

    // Draw white viewport frame
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(
      Math.max(0, viewport.x * w),
      Math.max(0, viewport.y * h),
      Math.min(w, Math.max(10, viewport.w * w)),
      Math.min(h, Math.max(7, viewport.h * h))
    );
  }, [sim, sim.elapsedSeconds, sim.dirtyFull, viewport]);

  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        onNavigate((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
      }}
      className="block w-full rounded border border-slate-700/80 cursor-crosshair bg-[#112B4F]"
    />
  );
};
