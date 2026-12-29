import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { hexToRgb } from '../data/countries';
import type { GameSimulation } from '../engine/simulation';
import type { MapModeId, Nation, Province } from '../types/game';

export interface MapCanvasHandle {
  fitWorld: () => void;
  focusPoint: (mx: number, my: number, zoom?: number) => void;
  zoomBy: (factor: number) => void;
  getViewport: () => { x: number; y: number; w: number; h: number };
}

interface MapCanvasProps {
  sim: GameSimulation;
  mapMode: MapModeId;
  selectedProvinceId: number | null;
  onSelectProvince: (id: number | null) => void;
  onDispatchRequest: (fromId: number, toId: number) => void;
  showLabels: boolean;
  showSeaLanes: boolean;
  onViewportChange?: (vp: { x: number; y: number; w: number; h: number }) => void;
}

function getModeColor(
  prov: Province,
  nations: Record<string, Nation>,
  playerId: string,
  mapMode: MapModeId
): [number, number, number, number] {
  const owner = prov.ownerId ? nations[prov.ownerId] : null;
  if (mapMode === 'terrain') {
    return [0, 0, 0, 0]; // Show pure shaded relief
  }
  if (mapMode === 'political') {
    if (!owner) return [110, 118, 128, 85];
    const [r, g, b] = hexToRgb(owner.color);
    return [r, g, b, 152];
  }
  if (mapMode === 'population') {
    const t = Math.min(1, Math.log10(Math.max(1, prov.population / 300_000)) / 2.4);
    return [Math.round(55 + t * 190), Math.round(80 + (1 - Math.abs(t - 0.5) * 2) * 140), Math.round(160 - t * 115), 178];
  }
  if (mapMode === 'economy') {
    const score = Math.min(1, (prov.resources.gold * 0.6 + prov.resources.fertility * 0.4 + Object.values(prov.buildings).reduce((a, b) => a + b * 0.2, 0)) / 1.4);
    return [Math.round(40 + score * 195), Math.round(105 + score * 120), Math.round(70 - score * 20), 178];
  }
  if (mapMode === 'resources') {
    if (prov.resources.oil > 0.65) return [42, 46, 56, 200];
    if (prov.resources.gold > 0.5) return [218, 174, 58, 185];
    if (prov.resources.iron > 0.68) return [132, 148, 168, 185];
    if (prov.resources.fertility > 0.72) return [72, 168, 88, 172];
    return [95, 108, 118, 110];
  }
  if (mapMode === 'military') {
    const t = Math.min(1, prov.troops / 180);
    return [Math.round(60 + t * 175), Math.round(150 - t * 105), Math.round(190 - t * 145), 182];
  }
  if (mapMode === 'diplomacy') {
    if (!owner) return [105, 112, 122, 100];
    if (owner.id === playerId) return [64, 152, 224, 188];
    const player = nations[playerId];
    const rel = player?.relations[owner.id];
    if (!rel) return [120, 128, 138, 130];
    if (rel.status === 'war') return [204, 60, 60, 192];
    if (rel.status === 'alliance') return [56, 178, 124, 190];
    if (rel.status === 'nap') return [86, 172, 188, 175];
    if (rel.hasTradePact) return [212, 168, 68, 170];
    return [122, 128, 138, 135];
  }
  if (mapMode === 'conflict') {
    if (prov.inBattle || prov.battleTimer > 0) return [236, 68, 48, 225];
    if (prov.occupationTimer > 0) return [224, 146, 48, 195];
    if (owner && Object.values(owner.relations).some((r) => r.status === 'war')) return [148, 86, 86, 145];
    return [72, 108, 92, 110];
  }
  if (mapMode === 'infrastructure') {
    const lvls = Object.values(prov.buildings).reduce((a, b) => a + b, 0) + prov.fortLevel;
    const t = Math.min(1, lvls / 8);
    return [Math.round(52 + t * 50), Math.round(92 + t * 135), Math.round(115 + t * 125), 178];
  }
  if (mapMode === 'stability') {
    const t = Math.max(0, Math.min(1, prov.loyalty / 100));
    return [Math.round(215 - t * 165), Math.round(62 + t * 138), Math.round(62 + t * 48), 182];
  }
  return [100, 110, 120, 120];
}

export const MapCanvas = React.forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(
  {
    sim,
    mapMode,
    selectedProvinceId,
    onSelectProvince,
    onDispatchRequest,
    showLabels,
    showSeaLanes,
    onViewportChange,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const imgDataRef = useRef<ImageData | null>(null);
  const path2DCacheRef = useRef<Path2D[]>([]);
  const gratCacheRef = useRef<Path2D[]>([]);
  const lastModeRef = useRef<MapModeId | null>(null);
  const lastMapKeyRef = useRef<string>('');

  // Camera transform stored in ref for buttery 60fps pan/zoom without React re-renders
  const camRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, camStartX: 0, camStartY: 0 });
  const hoverIdRef = useRef<number | null>(null);

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    prov: Province;
    ownerName: string;
    ownerColor: string;
  } | null>(null);

  const notifyViewport = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onViewportChange) return;
    const rect = canvas.getBoundingClientRect();
    const { x, y, zoom } = camRef.current;
    const vx = -x / zoom;
    const vy = -y / zoom;
    const vw = rect.width / zoom;
    const vh = rect.height / zoom;
    onViewportChange({
      x: vx / sim.mapData.width,
      y: vy / sim.mapData.height,
      w: vw / sim.mapData.width,
      h: vh / sim.mapData.height,
    });
  }, [onViewportChange, sim.mapData.height, sim.mapData.width]);

  const fitWorld = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const cw = container.clientWidth || 1200;
    const ch = container.clientHeight || 700;
    const mw = sim.mapData.width;
    const mh = sim.mapData.height;
    const zoom = Math.min(cw / mw, ch / mh) * 0.98;
    camRef.current = {
      zoom,
      x: (cw - mw * zoom) / 2,
      y: (ch - mh * zoom) / 2,
    };
    notifyViewport();
  }, [notifyViewport, sim.mapData.height, sim.mapData.width]);

  const focusPoint = useCallback(
    (mx: number, my: number, zoom?: number) => {
      const container = containerRef.current;
      if (!container) return;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const nextZ = zoom !== undefined ? Math.max(0.4, Math.min(8, zoom)) : camRef.current.zoom;
      camRef.current = {
        zoom: nextZ,
        x: cw / 2 - mx * nextZ,
        y: ch / 2 - my * nextZ,
      };
      notifyViewport();
    },
    [notifyViewport]
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const container = containerRef.current;
      if (!container) return;
      const cx = container.clientWidth / 2;
      const cy = container.clientHeight / 2;
      const cam = camRef.current;
      const nextZ = Math.max(0.4, Math.min(9, cam.zoom * factor));
      const worldX = (cx - cam.x) / cam.zoom;
      const worldY = (cy - cam.y) / cam.zoom;
      camRef.current = {
        zoom: nextZ,
        x: cx - worldX * nextZ,
        y: cy - worldY * nextZ,
      };
      notifyViewport();
    },
    [notifyViewport]
  );

  useImperativeHandle(ref, () => ({
    fitWorld,
    focusPoint,
    zoomBy,
    getViewport: () => {
      const c = canvasRef.current;
      const cw = c?.clientWidth || 1000;
      const ch = c?.clientHeight || 600;
      const { x, y, zoom } = camRef.current;
      return {
        x: (-x / zoom) / sim.mapData.width,
        y: (-y / zoom) / sim.mapData.height,
        w: (cw / zoom) / sim.mapData.width,
        h: (ch / zoom) / sim.mapData.height,
      };
    },
  }));

  // Paint province box (or full map) into offscreen RGBA buffer
  const paintOffscreenRegion = useCallback(
    (minX: number, minY: number, maxX: number, maxY: number) => {
      const imgData = imgDataRef.current;
      const offCtx = offscreenRef.current?.getContext('2d');
      if (!imgData || !offCtx) return;

      const { width, height, idGrid, terrainBuffer } = sim.mapData;
      const data = imgData.data;
      const playerId = sim.config.playerCountryId;

      const x0 = Math.max(0, minX);
      const y0 = Math.max(0, minY);
      const x1 = Math.min(width - 1, maxX);
      const y1 = Math.min(height - 1, maxY);

      // Cache mode colors for fast inner pixel loop
      const colorCache = new Map<number, [number, number, number, number]>();
      const getCached = (pid: number) => {
        let c = colorCache.get(pid);
        if (!c) {
          const p = sim.provinces[pid];
          c = p ? getModeColor(p, sim.nations, playerId, mapMode) : [0, 0, 0, 0];
          colorCache.set(pid, c);
        }
        return c;
      };

      for (let y = y0; y <= y1; y++) {
        const row = y * width;
        for (let x = x0; x <= x1; x++) {
          const idx = row + x;
          const o = idx * 4;
          const pid = idGrid[idx];
          if (pid < 0) {
            data[o] = terrainBuffer[o];
            data[o + 1] = terrainBuffer[o + 1];
            data[o + 2] = terrainBuffer[o + 2];
            data[o + 3] = 255;
            continue;
          }

          const [cr, cg, cb, ca] = getCached(pid);
          const alpha = ca / 255;
          let r = terrainBuffer[o] * (1 - alpha) + cr * alpha;
          let g = terrainBuffer[o + 1] * (1 - alpha) + cg * alpha;
          let b = terrainBuffer[o + 2] * (1 - alpha) + cb * alpha;

          // Internal province border & nation border detection
          const pOwner = sim.provinces[pid]?.ownerId;
          const rightPid = x + 1 < width ? idGrid[idx + 1] : -1;
          const downPid = y + 1 < height ? idGrid[idx + width] : -1;

          if (rightPid >= 0 && rightPid !== pid) {
            const rOwner = sim.provinces[rightPid]?.ownerId;
            if (rOwner !== pOwner) {
              r *= 0.28;
              g *= 0.28;
              b *= 0.28;
            } else {
              r *= 0.72;
              g *= 0.72;
              b *= 0.72;
            }
          } else if (downPid >= 0 && downPid !== pid) {
            const dOwner = sim.provinces[downPid]?.ownerId;
            if (dOwner !== pOwner) {
              r *= 0.28;
              g *= 0.28;
              b *= 0.28;
            } else {
              r *= 0.72;
              g *= 0.72;
              b *= 0.72;
            }
          }

          data[o] = r;
          data[o + 1] = g;
          data[o + 2] = b;
          data[o + 3] = 255;
        }
      }

      offCtx.putImageData(imgData, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    },
    [mapMode, sim]
  );

  // Initialize offscreen buffers when simulation world changes
  useEffect(() => {
    const { width, height, countryPaths, graticulePaths, seed, region, size } = sim.mapData;
    if (!offscreenRef.current || offscreenRef.current.width !== width || offscreenRef.current.height !== height) {
      const off = document.createElement('canvas');
      off.width = width;
      off.height = height;
      offscreenRef.current = off;
      imgDataRef.current = off.getContext('2d')!.createImageData(width, height);
    }
    const key = `${region}_${size}_${seed}_${width}`;
    if (lastMapKeyRef.current !== key) {
      path2DCacheRef.current = countryPaths.map((cp) => new Path2D(cp.pathData));
      gratCacheRef.current = graticulePaths.map((gp) => new Path2D(gp));
      lastMapKeyRef.current = key;
      fitWorld();
    }
    paintOffscreenRegion(0, 0, width - 1, height - 1);
    lastModeRef.current = mapMode;
    sim.dirtyFullMap = false;
    sim.dirtyProvinceIds.clear();
  }, [fitWorld, mapMode, paintOffscreenRegion, sim, sim.mapData]);

  // Repaint on resize
  useEffect(() => {
    const handleResize = () => fitWorld();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitWorld]);

  // Main 60 FPS animation/rendering loop
  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      const off = offscreenRef.current;
      if (canvas && container && off) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
          canvas.width = Math.floor(cw * dpr);
          canvas.height = Math.floor(ch * dpr);
        }

        // Flush dirty province rectangles from simulation
        if (sim.dirtyFullMap || lastModeRef.current !== mapMode) {
          paintOffscreenRegion(0, 0, sim.mapData.width - 1, sim.mapData.height - 1);
          sim.dirtyFullMap = false;
          sim.dirtyProvinceIds.clear();
          lastModeRef.current = mapMode;
        } else if (sim.dirtyProvinceIds.size > 0) {
          for (const pid of sim.dirtyProvinceIds) {
            const p = sim.provinces[pid];
            if (p) {
              paintOffscreenRegion(p.minX - 2, p.minY - 2, p.maxX + 2, p.maxY + 2);
            }
          }
          sim.dirtyProvinceIds.clear();
        }

        const ctx = canvas.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Deep ocean background fill around world bounds
        const oceanBg =
          sim.config.startingEra === 'ancient'
            ? '#0F1F2E'
            : sim.config.startingEra === 'industrial'
            ? '#0C1B28'
            : '#091522';
        ctx.fillStyle = oceanBg;
        ctx.fillRect(0, 0, cw, ch);

        const { x, y, zoom } = camRef.current;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(zoom, zoom);

        // 1. Graticule lines over map space
        ctx.strokeStyle = 'rgba(148, 178, 208, 0.08)';
        ctx.lineWidth = Math.max(0.5, 0.8 / zoom);
        for (const gp of gratCacheRef.current) {
          ctx.stroke(gp);
        }

        // 2. Main territory + terrain relief canvas
        ctx.imageSmoothingEnabled = zoom < 1.8;
        ctx.drawImage(off, 0, 0);

        // 3. Sharp vector coastlines from Natural Earth TopoJSON
        ctx.strokeStyle =
          sim.config.startingEra === 'ancient'
            ? 'rgba(232, 210, 165, 0.32)'
            : 'rgba(205, 224, 240, 0.25)';
        ctx.lineWidth = Math.max(0.4, 0.9 / zoom);
        for (const p2d of path2DCacheRef.current) {
          ctx.stroke(p2d);
        }

        // 4. Optional maritime sea lanes
        if (showSeaLanes) {
          ctx.save();
          ctx.setLineDash([4 / zoom, 5 / zoom]);
          ctx.strokeStyle = 'rgba(130, 190, 230, 0.22)';
          ctx.lineWidth = Math.max(0.5, 0.85 / zoom);
          ctx.beginPath();
          for (const lane of sim.mapData.seaLanes) {
            ctx.moveTo(lane.x1, lane.y1);
            ctx.lineTo(lane.x2, lane.y2);
          }
          ctx.stroke();
          ctx.restore();
        }

        // 5. Capture flash / Active battle pulse on provinces
        const nowSec = performance.now() / 1000;
        for (const p of sim.provinces) {
          if (p.captureFlash > 0) {
            ctx.fillStyle = `rgba(255, 245, 210, ${p.captureFlash * 0.45})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 12 + (1 - p.captureFlash) * 20, 0, Math.PI * 2);
            ctx.fill();
          }
          if (p.inBattle && p.battleTimer > 0) {
            const pulse = 0.5 + 0.5 * Math.sin(nowSec * 14);
            ctx.strokeStyle = `rgba(248, 113, 113, ${0.45 + pulse * 0.45})`;
            ctx.lineWidth = 1.6 / zoom;
            ctx.beginPath();
            ctx.arc(p.x, p.y, (8 + pulse * 6) / Math.max(0.7, zoom * 0.55), 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // 6. Selected province highlight + adjacent target indicators
        const sel = selectedProvinceId !== null ? sim.provinces[selectedProvinceId] : null;
        if (sel) {
          const ringR = Math.max(6, Math.min(26, Math.sqrt(sel.pixelCount) * 0.55));
          ctx.strokeStyle = '#F6DFA8';
          ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
          ctx.beginPath();
          ctx.arc(sel.x, sel.y, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // If player owns selected province, show subtle movement/attack target arrows
          if (sel.ownerId === sim.config.playerCountryId) {
            const adjIds = [...sel.neighbors, ...sel.seaNeighbors];
            for (const tid of adjIds) {
              const target = sim.provinces[tid];
              if (!target) continue;
              const isEnemy = target.ownerId !== sel.ownerId;
              const isSea = !sel.neighbors.includes(tid);
              ctx.save();
              ctx.strokeStyle = isEnemy
                ? isSea
                  ? 'rgba(56, 189, 248, 0.72)'
                  : 'rgba(245, 158, 11, 0.72)'
                : 'rgba(134, 239, 172, 0.52)';
              ctx.lineWidth = 1.3 / zoom;
              if (isSea) ctx.setLineDash([4 / zoom, 4 / zoom]);
              ctx.beginPath();
              ctx.moveTo(sel.x, sel.y);
              ctx.lineTo(target.x, target.y);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // 7. Hover marker
        const hid = hoverIdRef.current;
        if (hid !== null && hid !== selectedProvinceId && sim.provinces[hid]) {
          const hp = sim.provinces[hid];
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.4 / zoom;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 7 / Math.max(0.7, zoom * 0.55), 0, Math.PI * 2);
          ctx.stroke();
        }

        // 8. Capitals, Strategic Landmarks & Garrison pills (zoom-scaled)
        for (const p of sim.provinces) {
          const isCap = p.ownerId && sim.nations[p.ownerId]?.capitalProvinceId === p.id;
          const showDot = isCap || p.landmark === 'canal' || p.landmark === 'oil_field' || p.landmark === 'gold_deposit' || zoom >= 1.35;
          if (!showDot) continue;

          if (isCap) {
            ctx.fillStyle = '#F6DFA8';
            ctx.strokeStyle = '#111827';
            ctx.lineWidth = 1.2 / zoom;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3.8 / Math.max(0.65, zoom * 0.5), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (p.landmark === 'canal') {
            ctx.fillStyle = '#38BDF8';
            ctx.fillRect(p.x - 2.5 / zoom, p.y - 2.5 / zoom, 5 / zoom, 5 / zoom);
          } else if (p.landmark === 'oil_field' && zoom >= 1.0) {
            ctx.fillStyle = '#1E293B';
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 0.8 / zoom;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2.4 / Math.max(0.7, zoom * 0.5), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Troop garrison number when zoomed in or selected
          if (zoom >= 1.85 || p.id === selectedProvinceId || p.id === hid) {
            const label = Math.floor(p.troops).toString();
            const fontSize = Math.max(7.5, 10 / Math.max(0.75, zoom * 0.48));
            ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const oy = isCap ? -9 / Math.max(0.7, zoom * 0.5) : 0;
            ctx.lineWidth = 2.6 / Math.max(0.8, zoom * 0.5);
            ctx.strokeStyle = 'rgba(10, 18, 28, 0.9)';
            ctx.strokeText(label, p.x, p.y + oy);
            ctx.fillStyle = p.ownerId === sim.config.playerCountryId ? '#FDE68A' : '#F1F5F9';
            ctx.fillText(label, p.x, p.y + oy);
          }
        }

        // 9. Moving Armies (Land, Naval, Air Strikes)
        for (const a of sim.armies) {
          const ax = a.fromX + (a.toX - a.fromX) * a.progress;
          const ay = a.fromY + (a.toY - a.fromY) * a.progress;
          const ownerColor = sim.nations[a.ownerId]?.color || '#E5E7EB';

          // Trail line
          ctx.save();
          ctx.strokeStyle = a.isAirStrike ? '#38BDF8' : ownerColor;
          ctx.globalAlpha = 0.72;
          ctx.lineWidth = (a.isAirStrike ? 1.8 : 1.5) / Math.max(0.7, zoom * 0.5);
          ctx.beginPath();
          ctx.moveTo(a.fromX + (a.toX - a.fromX) * Math.max(0, a.progress - 0.35), a.fromY + (a.toY - a.fromY) * Math.max(0, a.progress - 0.35));
          ctx.lineTo(ax, ay);
          ctx.stroke();
          ctx.restore();

          // Unit emblem dot
          const angle = Math.atan2(a.toY - a.fromY, a.toX - a.fromX);
          const sz = Math.max(4, 6.2 / Math.max(0.7, zoom * 0.5));
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(angle);
          ctx.fillStyle = ownerColor;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1 / Math.max(0.7, zoom * 0.5);
          ctx.beginPath();
          if (a.isAirStrike) {
            ctx.moveTo(sz * 1.3, 0);
            ctx.lineTo(-sz, -sz * 0.85);
            ctx.lineTo(-sz * 0.4, 0);
            ctx.lineTo(-sz, sz * 0.85);
          } else if (a.isNaval) {
            ctx.moveTo(sz * 1.15, 0);
            ctx.lineTo(0, -sz * 0.65);
            ctx.lineTo(-sz, -sz * 0.4);
            ctx.lineTo(-sz, sz * 0.4);
            ctx.lineTo(0, sz * 0.65);
          } else {
            ctx.moveTo(sz * 1.1, 0);
            ctx.lineTo(-sz * 0.85, -sz * 0.75);
            ctx.lineTo(-sz * 0.85, sz * 0.75);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // 10. Battle & Strike Visual Effects
        for (const fx of sim.effects) {
          const t = fx.age / fx.duration;
          const r = 4 + t * (fx.type === 'strike' ? 32 : 20);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - t);
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = (fx.type === 'strike' ? 3 : 2) / Math.max(0.7, zoom * 0.5);
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
          ctx.stroke();
          if (fx.label && t < 0.85 && zoom > 0.75) {
            const fs = Math.max(7.5, 10.5 / Math.max(0.75, zoom * 0.5));
            ctx.font = `600 ${fs}px "Manrope", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(fx.label, fx.x, fx.y - 10 - t * 14);
          }
          ctx.restore();
        }

        // 11. Real-World Nation Labels (weighted by live territory centroids!)
        if (showLabels) {
          const sumMap = new Map<string, { x: number; y: number; w: number; count: number }>();
          for (const p of sim.provinces) {
            if (!p.ownerId) continue;
            const entry = sumMap.get(p.ownerId);
            if (entry) {
              entry.x += p.x * p.pixelCount;
              entry.y += p.y * p.pixelCount;
              entry.w += p.pixelCount;
              entry.count++;
            } else {
              sumMap.set(p.ownerId, { x: p.x * p.pixelCount, y: p.y * p.pixelCount, w: p.pixelCount, count: 1 });
            }
          }

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const [nId, agg] of sumMap.entries()) {
            const n = sim.nations[nId];
            if (!n || !n.alive) continue;
            const areaScreen = agg.w * zoom * zoom;
            if (areaScreen < 950 && !n.isPlayer) continue;
            const cx = agg.x / Math.max(1, agg.w);
            const cy = agg.y / Math.max(1, agg.w);
            const fontSize = Math.max(7.5, Math.min(20, Math.sqrt(agg.w) * 0.145));
            ctx.font = `700 ${fontSize.toFixed(1)}px "Cinzel", Georgia, serif`;
            ctx.lineWidth = Math.max(2, fontSize * 0.28);
            ctx.strokeStyle = 'rgba(8, 14, 22, 0.85)';
            const label = zoom < 0.85 ? n.shortName.toUpperCase() : n.name.toUpperCase();
            ctx.strokeText(label, cx, cy);
            ctx.fillStyle = n.isPlayer ? '#FDE68A' : 'rgba(241, 245, 249, 0.92)';
            ctx.fillText(label, cx, cy);
          }
        }

        // 12. Subtle fog-of-war dim for distant nations when enabled
        if (sim.config.fogOfWar && sim.config.playerCountryId !== 'SPECTATOR') {
          const visible = new Set<number>();
          for (const p of sim.provinces) {
            if (p.ownerId === sim.config.playerCountryId) {
              visible.add(p.id);
              p.neighbors.forEach((n) => visible.add(n));
              p.seaNeighbors.forEach((n) => visible.add(n));
            }
          }
          ctx.fillStyle = 'rgba(8, 14, 22, 0.34)';
          for (const p of sim.provinces) {
            if (!visible.has(p.id)) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, Math.sqrt(p.pixelCount) * 0.58, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        ctx.restore();
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [mapMode, paintOffscreenRegion, selectedProvinceId, showLabels, showSeaLanes, sim]);

  const screenToProvinceId = useCallback(
    (clientX: number, clientY: number): number | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { x, y, zoom } = camRef.current;
      const mx = Math.floor((sx - x) / zoom);
      const my = Math.floor((sy - y) / zoom);
      if (mx < 0 || my < 0 || mx >= sim.mapData.width || my >= sim.mapData.height) return null;
      const pid = sim.mapData.idGrid[my * sim.mapData.width + mx];
      return pid >= 0 ? pid : null;
    },
    [sim.mapData.height, sim.mapData.idGrid, sim.mapData.width]
  );

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cam = camRef.current;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZ = Math.max(0.42, Math.min(9.5, cam.zoom * factor));
    const wx = (sx - cam.x) / cam.zoom;
    const wy = (sy - cam.y) / cam.zoom;
    camRef.current = {
      zoom: nextZ,
      x: sx - wx * nextZ,
      y: sy - wy * nextZ,
    };
    notifyViewport();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      camStartX: camRef.current.x,
      camStartY: camRef.current.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
      camRef.current.x = dragRef.current.camStartX + dx;
      camRef.current.y = dragRef.current.camStartY + dy;
      notifyViewport();
      return;
    }

    const pid = screenToProvinceId(e.clientX, e.clientY);
    hoverIdRef.current = pid;
    if (pid !== null && sim.provinces[pid]) {
      const prov = sim.provinces[pid];
      const owner = prov.ownerId ? sim.nations[prov.ownerId] : null;
      const rect = containerRef.current?.getBoundingClientRect();
      setTooltip({
        x: e.clientX - (rect?.left || 0) + 16,
        y: e.clientY - (rect?.top || 0) + 14,
        prov,
        ownerName: owner?.name || 'Neutral Territory',
        ownerColor: owner?.color || '#64748B',
      });
    } else {
      setTooltip(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved || e.button !== 0) return;

    const clickedId = screenToProvinceId(e.clientX, e.clientY);
    if (clickedId === null) {
      onSelectProvince(null);
      return;
    }

    // Blitz quick-action: if player already selected an owned province and clicks an adjacent/sea target, dispatch!
    if (selectedProvinceId !== null && selectedProvinceId !== clickedId) {
      const sel = sim.provinces[selectedProvinceId];
      const clicked = sim.provinces[clickedId];
      if (
        sel &&
        clicked &&
        sel.ownerId === sim.config.playerCountryId &&
        clicked.ownerId !== sim.config.playerCountryId &&
        (sel.neighbors.includes(clickedId) || sel.seaNeighbors.includes(clickedId))
      ) {
        onDispatchRequest(selectedProvinceId, clickedId);
        return;
      }
    }
    onSelectProvince(clickedId);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const targetId = screenToProvinceId(e.clientX, e.clientY);
    if (targetId === null || selectedProvinceId === null || selectedProvinceId === targetId) return;
    const sel = sim.provinces[selectedProvinceId];
    if (sel?.ownerId === sim.config.playerCountryId) {
      onDispatchRequest(selectedProvinceId, targetId);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden cursor-grab active:cursor-grabbing">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.active = false;
          hoverIdRef.current = null;
          setTooltip(null);
        }}
        onContextMenu={handleContextMenu}
      />

      {tooltip && (
        <div
          className="pointer-events-none absolute z-30 px-3 py-2 bg-[#0C1622]/95 border border-slate-700/80 rounded-md shadow-xl text-xs"
          style={{
            left: Math.min(tooltip.x, (containerRef.current?.clientWidth || 1000) - 210),
            top: Math.min(tooltip.y, (containerRef.current?.clientHeight || 600) - 90),
          }}
        >
          <div className="flex items-center gap-2 font-semibold text-slate-100">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: tooltip.ownerColor }} />
            <span className="truncate max-w-[160px]">{tooltip.prov.name}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{tooltip.ownerName}</div>
          <div className="flex items-center gap-2 text-[11px] text-slate-300 mt-1 font-mono-num">
            <span>{Math.floor(tooltip.prov.troops)} troops</span>
            <span className="text-slate-600">·</span>
            <span className="capitalize">{tooltip.prov.biome}</span>
            {tooltip.prov.fortLevel > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-amber-300">Fort {tooltip.prov.fortLevel}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
