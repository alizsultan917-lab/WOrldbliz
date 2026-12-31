import React, { useEffect, useRef } from 'react';
import { BlitzSimulation, OWNER_FREE, OWNER_SCORCHED } from '../engine/blitzSim';

interface BlitzMinimapProps {
  sim: BlitzSimulation;
  viewport: { x: number; y: number; w: number; h: number };
  onNavigate: (nx: number, ny: number) => void;
}

export const BlitzMinimap: React.FC<BlitzMinimapProps> = React.memo(({ sim, viewport, onNavigate }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImgRef = useRef<ImageData | null>(null);
  const lastSimRef = useRef<BlitzSimulation | null>(null);
  const lastRevisionRef = useRef<number>(-1);
  const lastPaintTimeRef = useRef<number>(-1);

  const ratio = sim.map.width / Math.max(1, sim.map.height);
  // Keep portrait Westeros tall & crisp without squishing, and wide maps compact
  const isPortrait = ratio < 0.8;
  const w = isPortrait ? Math.max(88, Math.round(184 * ratio)) : 176;
  const h = isPortrait ? 184 : Math.max(76, Math.min(148, Math.round(176 / ratio)));

  // Re-rasterize map pixels only when sim/dimensions change or at most every 0.3s of sim time
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (!baseCanvasRef.current || baseCanvasRef.current.width !== w || baseCanvasRef.current.height !== h) {
      const bc = document.createElement('canvas');
      bc.width = w;
      bc.height = h;
      baseCanvasRef.current = bc;
      baseImgRef.current = bc.getContext('2d')!.createImageData(w, h);
      lastRevisionRef.current = -1;
    }

    const baseCanvas = baseCanvasRef.current;
    const baseCtx = baseCanvas.getContext('2d')!;
    const revChanged = lastRevisionRef.current !== sim.mapRevision;
    const simChanged = lastSimRef.current !== sim;
    const timeDue = sim.elapsedSeconds === 0 || Math.abs(sim.elapsedSeconds - lastPaintTimeRef.current) >= 0.3;

    if (simChanged || lastRevisionRef.current === -1 || (revChanged && timeDue)) {
      lastSimRef.current = sim;
      lastRevisionRef.current = sim.mapRevision;
      lastPaintTimeRef.current = sim.elapsedSeconds;

      const img = baseImgRef.current!;
      const data = img.data;
      const { width: mw, height: mh, terrain } = sim.map;
      const fantasy = sim.fantasy;
      const winterY = fantasy?.winterThreat.enabled && fantasy.winterThreat.phase >= 1 ? fantasy.winterThreat.winterFrontYNorm * h : -1;

      for (let y = 0; y < h; y++) {
        const sy = Math.floor((y / h) * mh);
        const isFrost = winterY > 0 && y <= winterY;
        for (let x = 0; x < w; x++) {
          const sx = Math.floor((x / w) * mw);
          const idx = sy * mw + sx;
          const o = (y * w + x) * 4;
          if (terrain[idx] === 0) {
            data[o] = isFrost ? 28 : 17;
            data[o + 1] = isFrost ? 58 : 43;
            data[o + 2] = isFrost ? 98 : 79;
            data[o + 3] = 255;
          } else {
            const owner = sim.ownerGrid[idx];
            if (owner >= 0 && sim.nations[owner]) {
              const rgb = sim.nations[owner].colorRgb;
              data[o] = isFrost ? Math.min(255, rgb[0] * 0.72 + 52) : rgb[0];
              data[o + 1] = isFrost ? Math.min(255, rgb[1] * 0.74 + 62) : rgb[1];
              data[o + 2] = isFrost ? Math.min(255, rgb[2] * 0.78 + 72) : rgb[2];
            } else if (owner === OWNER_SCORCHED) {
              data[o] = 65;
              data[o + 1] = 60;
              data[o + 2] = 58;
            } else if (owner === OWNER_FREE) {
              data[o] = isFrost ? 196 : 160;
              data[o + 1] = isFrost ? 210 : 172;
              data[o + 2] = isFrost ? 224 : 114;
            } else {
              data[o] = 190;
              data[o + 1] = 120;
              data[o + 2] = 95;
            }
            data[o + 3] = 255;
          }
        }
      }
      baseCtx.putImageData(img, 0, 0);

      if (fantasy) {
        for (const hd of fantasy.holdings) {
          if (hd.tier < 4) continue;
          baseCtx.fillStyle = hd.underSiege ? '#EF4444' : '#F3C63F';
          baseCtx.fillRect((hd.x / mw) * w - 1.5, (hd.y / mh) * h - 1.5, 3, 3);
        }
        if (winterY > 0) {
          baseCtx.strokeStyle = 'rgba(125,211,252,0.85)';
          baseCtx.lineWidth = 1;
          baseCtx.beginPath();
          baseCtx.moveTo(0, winterY);
          baseCtx.lineTo(w, winterY);
          baseCtx.stroke();
        }
      } else {
        baseCtx.fillStyle = '#F3C63F';
        for (const lm of sim.landmarks) {
          baseCtx.fillRect((lm.x / mw) * w - 1.5, (lm.y / mh) * h - 1.5, 3, 3);
        }
      }
    }

    // Fast blit of cached base minimap + viewport rectangle on pan/zoom
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(baseCanvas, 0, 0);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(
      Math.max(0, viewport.x * w),
      Math.max(0, viewport.y * h),
      Math.min(w, Math.max(10, viewport.w * w)),
      Math.min(h, Math.max(7, viewport.h * h))
    );
  }, [sim, sim.elapsedSeconds, sim.mapRevision, viewport, w, h]);

  return (
    <div className="flex justify-center">
      <canvas
        ref={ref}
        width={w}
        height={h}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          onNavigate((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
        }}
        style={{ width: `${w}px`, height: `${h}px` }}
        className="block rounded border border-slate-700/80 cursor-crosshair bg-[#112B4F]"
      />
    </div>
  );
});
