import React, { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { formatShortNum } from '../data/blitzEras';
import { hexToRgb } from '../data/blitzCountries';
import { BLITZ_COMBAT_CONFIG, BLITZ_GROWTH_CONFIG, BLITZ_STYLE } from '../config/blitzConfig';
import {
  BlitzSimulation,
  decodeTribeId,
  OWNER_FREE,
  OWNER_OCEAN,
  OWNER_SCORCHED,
} from '../engine/blitzSim';
import type { BoatUnit, EraId, FlagSpec, Landmark, PlacedBuilding } from '../types/blitz';
import { FANTASY_MAPS } from '../data/fantasy/maps';
import { FANTASY_BUILDING_LABELS } from '../data/fantasy/military';
import {
  buildDerivedGeoFields,
  buildLandscapeLayer,
  buildNaturalTerrainCanvas,
  createLandscapeStampBank,
  drawDriftingClouds,
  drawLandscapeStamps,
  drawOceanAnimations,
  type LandscapeLayer,
  type LandscapeStampBank,
} from '../engine/mapLandscapes';

export interface BlitzCanvasHandle {
  fitWorld: () => void;
  focusPoint: (mx: number, my: number, zoom?: number) => void;
  zoomBy: (factor: number) => void;
}

interface BlitzCanvasProps {
  sim: BlitzSimulation;
  onViewportChange?: (vp: { x: number; y: number; w: number; h: number }) => void;
  onSelectNation?: (nationId: number) => void;
  onRightClickNation?: (nationId: number, x: number, y: number) => void;
  onActionTaken?: () => void;
  dragonStrikeActiveId?: string | null;
  onDragonStrikeTarget?: (dragonId: string, x: number, y: number, targetNationId?: number) => void;
}

interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function rectsOverlap(a: ScreenRect, b: ScreenRect, pad = 3): boolean {
  return !(a.x1 + pad < b.x0 || b.x1 + pad < a.x0 || a.y1 + pad < b.y0 || b.y1 + pad < a.y0);
}

function drawFlag(ctx: CanvasRenderingContext2D, flag: FlagSpec, cx: number, cy: number, w: number, h: number): void {
  ctx.save();
  ctx.translate(cx - w / 2, cy - h / 2);
  ctx.fillStyle = flag.colors[0] || '#444';
  ctx.fillRect(0, 0, w, h);

  if (flag.type === 'hstripes') {
    const sh = h / flag.colors.length;
    flag.colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * sh, w, sh + 0.4);
    });
  } else if (flag.type === 'vstripes') {
    const sw = w / flag.colors.length;
    flag.colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * sw, 0, sw + 0.4, h);
    });
  } else if (flag.type === 'cross') {
    ctx.fillStyle = flag.colors[1] || '#FFFFFF';
    ctx.fillRect(0, h * 0.36, w, h * 0.28);
    ctx.fillRect(w * 0.3, 0, w * 0.22, h);
  } else if (flag.type === 'circle') {
    ctx.fillStyle = flag.colors[1] || '#FFFFFF';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (flag.type === 'canton') {
    const rows = 7;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = r % 2 === 0 ? flag.colors[0] : flag.colors[1];
      ctx.fillRect(0, (r * h) / rows, w, h / rows + 0.25);
    }
    const cw = w * 0.46;
    const ch = h * (4 / 7);
    ctx.fillStyle = flag.accent || '#00247D';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    const cols = 4;
    const sRows = 3;
    const dotR = Math.max(0.45, Math.min(w, h) * 0.042);
    for (let r = 0; r < sRows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = ((c + 0.65) / (cols + 0.3)) * cw;
        const sy = ((r + 0.65) / (sRows + 0.3)) * ch;
        ctx.fillRect(sx - dotR * 0.5, sy - dotR * 0.5, dotR, dotR);
      }
    }
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 0.85;
  ctx.strokeRect(0, 0, w, h);
  ctx.restore();
}

const BUILDING_LABELS: Record<string, string> = {
  city: 'City',
  port: 'Port',
  factory: 'Factory',
  bunker: 'Bunker',
  barracks: 'Barracks',
  airport: 'Airport',
  launchpad: 'Launch Pad',
  sam: 'Air Def.',
};

const BUILDING_DOT_COLORS: Record<string, string> = {
  city: '#F3C63F',
  port: '#38BDF8',
  factory: '#F59E0B',
  bunker: '#CBD5E1',
  barracks: '#FCA5A5',
  airport: '#7DD3FC',
  launchpad: '#FBBF24',
  sam: '#F87171',
};

function drawLandmarkIcon(ctx: CanvasRenderingContext2D, kind: Landmark['kind'], r: number): void {
  ctx.fillStyle = '#1D1807';
  ctx.strokeStyle = '#1D1807';
  ctx.lineWidth = Math.max(1, r * 0.22);

  if (kind === 'wonder') {
    // Classic temple/monument (matching Uluru gold plate in reference!)
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, -r * 0.25);
    ctx.lineTo(0, -r * 0.9);
    ctx.lineTo(r * 0.95, -r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-r * 0.72, -r * 0.15, r * 0.24, r * 0.85);
    ctx.fillRect(-r * 0.12, -r * 0.15, r * 0.24, r * 0.85);
    ctx.fillRect(r * 0.48, -r * 0.15, r * 0.24, r * 0.85);
    ctx.fillRect(-r * 0.95, r * 0.68, r * 1.9, r * 0.25);
  } else if (kind === 'mines') {
    // Mine cart / pick silhouette (matching Pilbara mines!)
    ctx.fillRect(-r * 0.8, -r * 0.25, r * 1.6, r * 0.85);
    ctx.fillRect(-r * 0.95, -r * 0.42, r * 1.9, r * 0.22);
    ctx.beginPath();
    ctx.arc(-r * 0.45, r * 0.78, r * 0.26, 0, Math.PI * 2);
    ctx.arc(r * 0.45, r * 0.78, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'oil') {
    // Oil derrick tower
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.7, r * 0.88);
    ctx.lineTo(-r * 0.7, r * 0.88);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, r * 0.18);
    ctx.lineTo(r * 0.45, r * 0.18);
    ctx.stroke();
    ctx.fillRect(-r * 0.2, -r * 0.3, r * 0.4, r * 0.45);
  } else if (kind === 'canal') {
    // Water canal waves + lock gates
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, -r * 0.15);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.65, 0, -r * 0.15);
    ctx.quadraticCurveTo(r * 0.45, r * 0.35, r * 0.9, -r * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.45);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.05, 0, r * 0.45);
    ctx.quadraticCurveTo(r * 0.45, r * 0.95, r * 0.9, r * 0.45);
    ctx.stroke();
  } else if (kind === 'space') {
    // Rocket silhouette
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.38, -r * 0.2);
    ctx.lineTo(r * 0.38, r * 0.65);
    ctx.lineTo(-r * 0.38, r * 0.65);
    ctx.lineTo(-r * 0.38, -r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-r * 0.72, r * 0.25, r * 1.44, r * 0.32);
  } else {
    // Gold bars stack
    ctx.fillRect(-r * 0.85, r * 0.18, r * 0.78, r * 0.55);
    ctx.fillRect(r * 0.08, r * 0.18, r * 0.78, r * 0.55);
    ctx.fillRect(-r * 0.4, -r * 0.48, r * 0.8, r * 0.55);
  }
}

function drawBuildingScreenBadge(
  ctx: CanvasRenderingContext2D,
  b: PlacedBuilding,
  sx: number,
  sy: number,
  isPlayer: boolean,
  ownerColor: string,
  zoom: number,
  isHovered: boolean,
  samMaxCooldown: number,
  padTierName: string
): void {
  ctx.save();
  ctx.translate(sx, sy);

  // Tier 1 — Zoomed out (< 1.35): tiny crisp colored pixel squares matching reference atlas videos!
  if (zoom < 1.35 && !isHovered) {
    const sq = Math.max(5, Math.min(7, 4.4 + zoom * 1.9));
    ctx.fillStyle = '#09111E';
    ctx.fillRect(-sq / 2 - 0.85, -sq / 2 - 0.85, sq + 1.7, sq + 1.7);
    ctx.fillStyle = BUILDING_DOT_COLORS[b.type] || '#F3C63F';
    ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
    ctx.restore();
    return;
  }

  // Tier 2 — Mid zoom (1.35–2.2): compact mini square badge with owner border & tiny symbol (no pips/labels unless hovered)
  const isMidTier = zoom < 2.2 && !isHovered;
  const s = isMidTier
    ? Math.max(9.5, Math.min(11.8, 7.2 + zoom * 2.1))
    : Math.max(13, Math.min(20, 9.2 + zoom * 2.0));

  // Crisp subtle drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(-s / 2 + 1, -s / 2 + 1, s, s);

  ctx.fillStyle = isPlayer ? '#0E2038' : '#141E2C';
  ctx.strokeStyle = isPlayer ? '#F3C63F' : ownerColor;
  ctx.lineWidth = isMidTier ? 1.1 : isPlayer ? 1.5 : 1.25;
  ctx.fillRect(-s / 2, -s / 2, s, s);
  ctx.strokeRect(-s / 2, -s / 2, s, s);

  const r = s * (isMidTier ? 0.28 : 0.31);
  if (b.type === 'city') {
    ctx.fillStyle = '#F3C63F';
    ctx.fillRect(-r * 0.95, -r * 0.25, r * 0.82, r * 1.25);
    ctx.fillRect(r * 0.06, -r * 0.98, r * 0.88, r * 1.98);
    if (!isMidTier) {
      ctx.fillStyle = '#0E2038';
      ctx.fillRect(r * 0.3, -r * 0.65, r * 0.36, r * 0.3);
    }
  } else if (b.type === 'port') {
    // Crisp anchor icon
    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = Math.max(1.05, r * 0.32);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.85);
    ctx.lineTo(0, r * 0.8);
    ctx.moveTo(-r * 0.55, -r * 0.35);
    ctx.lineTo(r * 0.55, -r * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.1, r * 0.72, 0.25, Math.PI - 0.25);
    ctx.stroke();
  } else if (b.type === 'factory') {
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-r * 0.95, -r * 0.1, r * 1.9, r * 1.05);
    ctx.fillRect(r * 0.32, -r * 0.98, r * 0.52, r * 0.98);
    ctx.fillRect(-r * 0.75, -r * 0.58, r * 0.45, r * 0.55);
  } else if (b.type === 'bunker') {
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.9, -r * 0.2);
    ctx.lineTo(r * 0.68, r * 0.92);
    ctx.lineTo(-r * 0.68, r * 0.92);
    ctx.lineTo(-r * 0.9, -r * 0.2);
    ctx.closePath();
    ctx.fill();
  } else if (b.type === 'barracks') {
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = Math.max(1.05, r * 0.34);
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r * 0.78);
    ctx.lineTo(r * 0.78, r * 0.78);
    ctx.moveTo(r * 0.78, -r * 0.78);
    ctx.lineTo(-r * 0.78, r * 0.78);
    ctx.stroke();
  } else if (b.type === 'airport') {
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-r * 0.95, -r * 0.18, r * 1.9, r * 0.36);
    ctx.fillRect(-r * 0.2, -r * 0.92, r * 0.4, r * 1.84);
  } else if (b.type === 'launchpad') {
    // Concrete pad base + gold missile launch spire
    ctx.fillStyle = '#475569';
    ctx.fillRect(-r * 0.92, r * 0.48, r * 1.84, r * 0.44);
    ctx.fillStyle = b.level >= 4 ? '#38BDF8' : '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.02);
    ctx.lineTo(r * 0.46, r * 0.02);
    ctx.lineTo(r * 0.3, r * 0.52);
    ctx.lineTo(-r * 0.3, r * 0.52);
    ctx.lineTo(-r * 0.46, r * 0.02);
    ctx.closePath();
    ctx.fill();
    if (!isMidTier) {
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(-r * 0.12, -r * 0.45, r * 0.24, r * 0.65);
    }
  } else if (b.type === 'sam') {
    ctx.fillStyle = b.cooldown > 0 ? '#94A3B8' : '#F87171';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.85, r * 0.85);
    ctx.lineTo(-r * 0.85, r * 0.85);
    ctx.closePath();
    ctx.fill();

    // SAM cooldown reload ring / ready dot
    if (b.cooldown > 0 && samMaxCooldown > 0) {
      const frac = Math.max(0, Math.min(1, 1 - b.cooldown / samMaxCooldown));
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = Math.max(1.5, s * 0.12);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
    } else if (!isMidTier) {
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(s * 0.34, -s * 0.34, Math.max(1.8, s * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Upgrade level pips on top (Tier 3 only or hovered)
  if (!isMidTier && b.level > 1) {
    const pipStep = b.level >= 4 ? 3.8 : 5;
    const pipW = b.level >= 4 ? 3.0 : 3.8;
    for (let i = 0; i < b.level; i++) {
      ctx.fillStyle = b.type === 'launchpad' && b.level >= 4 ? '#38BDF8' : '#F3C63F';
      ctx.fillRect(-s / 2 + 2 + i * pipStep, -s / 2 - 4, pipW, 2.8);
    }
  }

  // Tier 3 — Reveal compact building text label (Launch Pad includes tier SRBM/MRBM/IRBM/ICBM!)
  if (zoom >= 4.2 && !isHovered) {
    const label =
      b.type === 'launchpad'
        ? padTierName
        : `${BUILDING_LABELS[b.type] || b.type}${b.level > 1 ? ` L${b.level}` : ''}`;
    ctx.font = `700 ${Math.min(10.5, 8.2 + zoom * 0.32)}px "Manrope", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = 'rgba(8, 13, 24, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.strokeText(label, 0, s / 2 + 2);
    ctx.fillStyle = b.type === 'launchpad' && b.level >= 4 ? '#7DD3FC' : isPlayer ? '#FEF08A' : '#E2E8F0';
    ctx.fillText(label, 0, s / 2 + 2);
  }

  ctx.restore();
}

/**
 * Draw authentic, unmistakable ship silhouettes on canvas (NOT triangles/arrows!),
 * clearly differentiating WARSHIPS, TRADE SHIPS, and TRANSPORT/INVASION BOATS,
 * and adapting stylistically across Ancient, Industrial, and Modern eras!
 */
function drawShipSprite(
  ctx: CanvasRenderingContext2D,
  b: BoatUnit,
  sx: number,
  sy: number,
  angle: number,
  era: EraId,
  zoom: number,
  nowMs: number
): void {
  const scale = Math.max(0.4, Math.min(1.35, 0.28 + zoom * 0.22));
  const bob = Math.sin(nowMs * 0.0035 + b.id * 1.7) * 0.65 * Math.min(1, scale);
  const ripplePulse = (nowMs * 0.002 + b.id * 0.4) % 1;
  ctx.save();
  ctx.translate(sx, sy + bob);

  // Grounded waterline shadow + animated foam wake & bow wave (makes ships sit IN the sea, NOT flying!)
  ctx.save();
  ctx.rotate(angle);

  // Dark translucent keel contact shadow hugging the waterline
  ctx.fillStyle = 'rgba(6, 18, 38, 0.48)';
  ctx.beginPath();
  ctx.ellipse(0.5 * scale, 1.8 * scale, (b.isWarship ? 12.5 : 10) * scale, (b.isWarship ? 4.4 : 3.9) * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft expanding waterline ring
  ctx.strokeStyle = `rgba(190, 232, 255, ${(1 - ripplePulse) * 0.36})`;
  ctx.lineWidth = 1.0 * scale;
  ctx.beginPath();
  ctx.ellipse(
    -1 * scale,
    0,
    (9 + ripplePulse * 7) * scale,
    (4 + ripplePulse * 3.5) * scale,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  // Layered trailing V-foam wake fading into the ocean
  const wakeLen = (b.isWarship ? 24 : b.isTrade ? 20 : 18) * scale;
  const wakeGrad = ctx.createLinearGradient(-7 * scale, 0, -wakeLen, 0);
  wakeGrad.addColorStop(0, 'rgba(225, 245, 255, 0.62)');
  wakeGrad.addColorStop(1, 'rgba(225, 245, 255, 0)');
  ctx.strokeStyle = wakeGrad;
  ctx.lineWidth = (b.isWarship ? 2.1 : 1.5) * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6.5 * scale, -2.1 * scale);
  ctx.lineTo(-wakeLen, -6.2 * scale);
  ctx.moveTo(-6.5 * scale, 2.1 * scale);
  ctx.lineTo(-wakeLen, 6.2 * scale);
  ctx.stroke();

  // Crisp bow wave splash
  ctx.strokeStyle = 'rgba(235, 248, 255, 0.68)';
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.moveTo(11.5 * scale, -0.5 * scale);
  ctx.quadraticCurveTo(8 * scale, -3.5 * scale, 3 * scale, -5 * scale);
  ctx.moveTo(11.5 * scale, 0.5 * scale);
  ctx.quadraticCurveTo(8 * scale, 3.5 * scale, 3 * scale, 5 * scale);
  ctx.stroke();

  if (b.isWarship) {
    // ── WARSHIP ──
    if (era === 'ancient') {
      // Armored Trireme Galley with bronze ram & oars
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 1.2 * scale;
      for (let ox = -6; ox <= 5; ox += 3.5) {
        ctx.beginPath();
        ctx.moveTo(ox * scale, -3.5 * scale);
        ctx.lineTo((ox - 1.5) * scale, -8 * scale);
        ctx.moveTo(ox * scale, 3.5 * scale);
        ctx.lineTo((ox - 1.5) * scale, 8 * scale);
        ctx.stroke();
      }
      ctx.fillStyle = '#78350F';
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(13 * scale, 0); // bronze ram bow
      ctx.lineTo(8 * scale, -3.6 * scale);
      ctx.lineTo(-10 * scale, -3.2 * scale);
      ctx.lineTo(-11 * scale, 0);
      ctx.lineTo(-10 * scale, 3.2 * scale);
      ctx.lineTo(8 * scale, 3.6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // War sail bar
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-1.5 * scale, -5.5 * scale, 2.2 * scale, 11 * scale);
    } else if (era === 'industrial') {
      // Ironclad Dreadnought with twin funnels & deck gun turrets
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(14 * scale, 0);
      ctx.lineTo(8 * scale, -4.4 * scale);
      ctx.lineTo(-11 * scale, -4 * scale);
      ctx.lineTo(-11 * scale, 4 * scale);
      ctx.lineTo(8 * scale, 4.4 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Twin smokestacks
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-4.5 * scale, -1.6 * scale, 3 * scale, 3.2 * scale);
      ctx.fillRect(0.2 * scale, -1.6 * scale, 3 * scale, 3.2 * scale);
      // Forward turret barrel
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(6.5 * scale, 0, 2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(6.5 * scale, -0.7 * scale, 5.5 * scale, 1.4 * scale);
    } else {
      // Modern Steel Destroyer / Cruiser
      ctx.fillStyle = '#64748B';
      ctx.strokeStyle = '#0B1220';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(15 * scale, 0);
      ctx.lineTo(8.5 * scale, -4.2 * scale);
      ctx.lineTo(-11 * scale, -3.8 * scale);
      ctx.lineTo(-11 * scale, 3.8 * scale);
      ctx.lineTo(8.5 * scale, 4.2 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Helipad stern stripe
      ctx.fillStyle = '#334155';
      ctx.fillRect(-10 * scale, -2.5 * scale, 5 * scale, 5 * scale);
      ctx.strokeStyle = '#F3C63F';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(-7.5 * scale, 0, 1.6 * scale, 0, Math.PI * 2);
      ctx.stroke();
      // Stepped bridge superstructure
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(-3.5 * scale, -2.4 * scale, 6.8 * scale, 4.8 * scale);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(-1.5 * scale, -1.6 * scale, 3.4 * scale, 3.2 * scale);
      // Forward main turret & barrel
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(7.5 * scale, 0, 1.8 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(7.5 * scale, -0.6 * scale, 4.8 * scale, 1.2 * scale);
    }
  } else if (b.isTrade) {
    // ── TRADE SHIP ──
    if (era === 'ancient') {
      // Merchant Cog with cream billowing sail
      ctx.fillStyle = '#92400E';
      ctx.strokeStyle = '#271305';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(10 * scale, 0);
      ctx.quadraticCurveTo(4 * scale, -4.5 * scale, -8 * scale, -3.5 * scale);
      ctx.lineTo(-9 * scale, 3.5 * scale);
      ctx.quadraticCurveTo(4 * scale, 4.5 * scale, 10 * scale, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(-1.5 * scale, -5 * scale, 2.8 * scale, 10 * scale);
    } else {
      // Merchant Cargo Vessel with colorful stacked containers & gold trim
      ctx.fillStyle = '#7C2D12'; // classic red-brown cargo hull
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(11.5 * scale, 0);
      ctx.lineTo(7.5 * scale, -3.8 * scale);
      ctx.lineTo(-10 * scale, -3.6 * scale);
      ctx.lineTo(-10 * scale, 3.6 * scale);
      ctx.lineTo(7.5 * scale, 3.8 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // White bridge at stern
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(-8.8 * scale, -2.5 * scale, 3.2 * scale, 5 * scale);
      // Stacked colorful cargo containers
      ctx.fillStyle = '#F3C63F';
      ctx.fillRect(-4.5 * scale, -2.5 * scale, 3.8 * scale, 2.2 * scale);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-4.5 * scale, 0.3 * scale, 3.8 * scale, 2.2 * scale);
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(0.2 * scale, -2.5 * scale, 3.8 * scale, 2.2 * scale);
      ctx.fillStyle = '#F97316';
      ctx.fillRect(0.2 * scale, 0.3 * scale, 3.8 * scale, 2.2 * scale);
      // Gold emblem stripe
      ctx.fillStyle = '#F3C63F';
      ctx.fillRect(5 * scale, -1.8 * scale, 2 * scale, 3.6 * scale);
    }
  } else {
    // ── TRANSPORT / INVASION LANDING BOAT ──
    ctx.fillStyle = b.color;
    ctx.strokeStyle = '#0B1220';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(10.5 * scale, -3.2 * scale); // flat landing bow ramp!
    ctx.lineTo(10.5 * scale, 3.2 * scale);
    ctx.lineTo(-9.5 * scale, 3.8 * scale);
    ctx.lineTo(-10.5 * scale, 0);
    ctx.lineTo(-9.5 * scale, -3.8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Open troop bay deck
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(-4.5 * scale, -2.2 * scale, 12.2 * scale, 4.4 * scale);
    // Tiny soldier helmet dots inside bay
    ctx.fillStyle = '#F8FAFC';
    for (let dx = -2.5; dx <= 5.5; dx += 2.6) {
      ctx.fillRect(dx * scale, -1.3 * scale, 1.4 * scale, 1.2 * scale);
      ctx.fillRect(dx * scale, 0.2 * scale, 1.4 * scale, 1.2 * scale);
    }
    // White stern cabin
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-8.5 * scale, -2.1 * scale, 3 * scale, 4.2 * scale);
  }
  ctx.restore();

  // Unrotated crisp label badge above ship (hidden when zoomed out so fleets stay sleek!)
  if (zoom >= 1.2) {
    if (b.isTrade) {
      ctx.fillStyle = '#F3C63F';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -8 * scale, 3.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (!b.isWarship && b.troops > 0) {
      ctx.font = `800 ${Math.max(8, 9.5 * Math.min(1.2, scale))}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.strokeStyle = 'rgba(6, 12, 24, 0.92)';
      ctx.lineWidth = 2.8;
      const tLabel = formatShortNum(b.troops);
      ctx.strokeText(tLabel, 0, -7 * scale);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tLabel, 0, -7 * scale);
    }
  }

  ctx.restore();
}

export const BlitzCanvas = React.memo(
  React.forwardRef<BlitzCanvasHandle, BlitzCanvasProps>(function BlitzCanvas(
    { sim, onViewportChange, onSelectNation, onRightClickNation, onActionTaken, dragonStrikeActiveId, onDragonStrikeTarget },
    ref
  ) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainMapRef = useRef<BlitzSimulation['map'] | null>(null);
  const politicalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const politicalImgDataRef = useRef<ImageData | null>(null);
  const camRef = useRef({ x: 0, y: 0, zoom: 1.5 });
  const dragRef = useRef({ active: false, moved: false, sx: 0, sy: 0, cx: 0, cy: 0 });
  const hoverPxRef = useRef<{ x: number; y: number } | null>(null);
  const lastSimRef = useRef<BlitzSimulation | null>(null);
  const stampBankRef = useRef<LandscapeStampBank | null>(null);
  const landscapeRef = useRef<LandscapeLayer | null>(null);
  const reducedMotionRef = useRef(false);
  const dragonStrikeRef = useRef<string | null>(null);
  dragonStrikeRef.current = dragonStrikeActiveId ?? null;

  const notifyViewport = useCallback(() => {
    const c = containerRef.current;
    if (!c || !onViewportChange) return;
    const { x, y, zoom } = camRef.current;
    onViewportChange({
      x: (-x / zoom) / sim.map.width,
      y: (-y / zoom) / sim.map.height,
      w: (c.clientWidth / zoom) / sim.map.width,
      h: (c.clientHeight / zoom) / sim.map.height,
    });
  }, [onViewportChange, sim.map.height, sim.map.width]);

  const fitWorld = useCallback(() => {
    const c = containerRef.current;
    if (!c) return;
    const zoom = Math.min(c.clientWidth / sim.map.width, c.clientHeight / sim.map.height) * 1.02;
    camRef.current = {
      zoom,
      x: (c.clientWidth - sim.map.width * zoom) / 2,
      y: (c.clientHeight - sim.map.height * zoom) / 2,
    };
    notifyViewport();
  }, [notifyViewport, sim.map.height, sim.map.width]);

  const focusPoint = useCallback(
    (mx: number, my: number, zoom?: number) => {
      const c = containerRef.current;
      if (!c) return;
      const nz = zoom !== undefined ? Math.max(0.5, Math.min(12, zoom)) : camRef.current.zoom;
      camRef.current = {
        zoom: nz,
        x: c.clientWidth / 2 - mx * nz,
        y: c.clientHeight / 2 - my * nz,
      };
      notifyViewport();
    },
    [notifyViewport]
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const c = containerRef.current;
      if (!c) return;
      const cx = c.clientWidth / 2;
      const cy = c.clientHeight / 2;
      const cam = camRef.current;
      const maxZoom = sim.fantasy ? 28 : 14;
      const nz = Math.max(0.5, Math.min(maxZoom, cam.zoom * factor));
      const wx = (cx - cam.x) / cam.zoom;
      const wy = (cy - cam.y) / cam.zoom;
      camRef.current = { zoom: nz, x: cx - wx * nz, y: cy - wy * nz };
      notifyViewport();
    },
    [notifyViewport, sim]
  );

  useImperativeHandle(ref, () => ({ fitWorld, focusPoint, zoomBy }));

  const paintPixel = useCallback(
    (idx: number, data: Uint8ClampedArray) => {
      const { width, height, terrain } = sim.map;
      const o = idx * 4;
      if (terrain[idx] === 0) {
        data[o + 3] = 0;
        return;
      }

      const owner = sim.ownerGrid[idx];
      if (owner === OWNER_FREE || owner === OWNER_OCEAN) {
        // Transparent over unclaimed land so pure natural terrain & illustrated landscapes shine through!
        data[o + 3] = 0;
        return;
      }

      if (owner === OWNER_SCORCHED) {
        data[o] = 58;
        data[o + 1] = 52;
        data[o + 2] = 50;
        data[o + 3] = 220;
        return;
      }

      const x = idx % width;
      const y = (idx / width) | 0;
      // Strictly 1-cell 4-directional border check (up, down, left, right)
      const isBorder =
        (x > 0 && sim.ownerGrid[idx - 1] !== owner) ||
        (x < width - 1 && sim.ownerGrid[idx + 1] !== owner) ||
        (y > 0 && sim.ownerGrid[idx - width] !== owner) ||
        (y < height - 1 && sim.ownerGrid[idx + width] !== owner);

      if (owner >= 0) {
        const n = sim.nations[owner];
        if (!n) {
          data[o + 3] = 0;
          return;
        }
        if (isBorder) {
          if (n.isPlayer) {
            // Pure white (#FFFFFF) 100%-opaque 1px player outline ABOVE all terrain/landscapes
            data[o] = 255;
            data[o + 1] = 255;
            data[o + 2] = 255;
          } else {
            // Rich darkened border outline ABOVE all terrain/landscapes
            const shade = BLITZ_GROWTH_CONFIG.enemyBorderShade;
            data[o] = (n.colorRgb[0] * shade) | 0;
            data[o + 1] = (n.colorRgb[1] * shade) | 0;
            data[o + 2] = (n.colorRgb[2] * shade) | 0;
          }
          data[o + 3] = 255;
          return;
        }
        // Dominant semi-transparent political fill letting natural mountain relief & forest canopies show beneath
        data[o] = n.colorRgb[0];
        data[o + 1] = n.colorRgb[1];
        data[o + 2] = n.colorRgb[2];
        data[o + 3] = n.isPlayer ? 174 : 162;
        return;
      }

      // Neutral tribe (opaque darkened outline + translucent interior over landscape)
      const tid = decodeTribeId(owner);
      const tribe = sim.tribes[tid];
      if (tribe) {
        const rgb = hexToRgb(tribe.color);
        if (isBorder) {
          data[o] = (rgb[0] * 0.58) | 0;
          data[o + 1] = (rgb[1] * 0.58) | 0;
          data[o + 2] = (rgb[2] * 0.58) | 0;
          data[o + 3] = 255;
          return;
        }
        data[o] = rgb[0];
        data[o + 1] = rgb[1];
        data[o + 2] = rgb[2];
        data[o + 3] = 164;
      } else {
        data[o + 3] = 0;
      }
    },
    [sim]
  );

  // Main render loop
  useEffect(() => {
    let rafId = 0;

    const frame = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const { width, height } = sim.map;
        if (
          !politicalCanvasRef.current ||
          politicalCanvasRef.current.width !== width ||
          politicalCanvasRef.current.height !== height ||
          lastSimRef.current !== sim
        ) {
          const pCanvas = document.createElement('canvas');
          pCanvas.width = width;
          pCanvas.height = height;
          politicalCanvasRef.current = pCanvas;
          politicalImgDataRef.current = pCanvas.getContext('2d')!.createImageData(width, height);
          lastSimRef.current = sim;
          sim.dirtyFull = true;
        }
        const needTerrain = !terrainCanvasRef.current || terrainMapRef.current !== sim.map;
        const needLandscape = !landscapeRef.current || landscapeRef.current.mapRef !== sim.map;
        if (needTerrain || needLandscape) {
          const sharedGeo = buildDerivedGeoFields(sim.map);
          if (needTerrain) {
            terrainCanvasRef.current = buildNaturalTerrainCanvas(sim.map, sharedGeo);
            terrainMapRef.current = sim.map;
          }
          if (needLandscape) {
            landscapeRef.current = buildLandscapeLayer(sim.map, sharedGeo);
          }
        }
        if (!stampBankRef.current) {
          stampBankRef.current = createLandscapeStampBank();
          reducedMotionRef.current =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }

        const polCtx = politicalCanvasRef.current.getContext('2d')!;
        const imgData = politicalImgDataRef.current!;

        if (sim.dirtyFull) {
          const total = width * height;
          for (let i = 0; i < total; i++) paintPixel(i, imgData.data);
          polCtx.putImageData(imgData, 0, 0);
          sim.dirtyFull = false;
          for (let i = 0; i < sim.dirtyChunkCount; i++) {
            sim.dirtyChunkFlags[sim.dirtyChunkQueue[i]] = 0;
          }
          sim.dirtyChunkCount = 0;
          sim.dirtyPixels.length = 0;
        } else if (sim.dirtyPixels.length > 0 || sim.dirtyChunkCount > 0) {
          // Chunked per-region dirty uploads (128x128 chunks clamped to exact dirty bounds):
          // eliminates 12-21MB full-map bbox stalls on simultaneous fronts & nation eliminations!
          const dirty = sim.dirtyPixels;
          const data = imgData.data;
          for (let i = 0; i < dirty.length; i++) {
            const p = dirty[i];
            const px = p % width;
            const py = (p / width) | 0;
            paintPixel(p, data);
            if (px > 0) paintPixel(p - 1, data);
            if (px < width - 1) paintPixel(p + 1, data);
            if (py > 0) paintPixel(p - width, data);
            if (py < height - 1) paintPixel(p + width, data);
          }
          const cCount = sim.dirtyChunkCount;
          const cQueue = sim.dirtyChunkQueue;
          const cFlags = sim.dirtyChunkFlags;
          const cMinX = sim.dirtyChunkMinX;
          const cMaxX = sim.dirtyChunkMaxX;
          const cMinY = sim.dirtyChunkMinY;
          const cMaxY = sim.dirtyChunkMaxY;
          for (let i = 0; i < cCount; i++) {
            const cIdx = cQueue[i];
            const flag = cFlags[cIdx];
            if (flag === 0) continue;
            const rx = cMinX[cIdx];
            const ry = cMinY[cIdx];
            const maxX = cMaxX[cIdx];
            const maxY = cMaxY[cIdx];
            if (flag === 2) {
              for (let y = ry; y <= maxY; y++) {
                const row = y * width;
                for (let x = rx; x <= maxX; x++) {
                  paintPixel(row + x, data);
                }
              }
            }
            const rw = maxX - rx + 1;
            const rh = maxY - ry + 1;
            if (rw > 0 && rh > 0) {
              polCtx.putImageData(imgData, 0, 0, rx, ry, rw, rh);
            }
            cFlags[cIdx] = 0;
          }
          sim.dirtyChunkCount = 0;
          dirty.length = 0;
        }

        const dpr = Math.min(2.5, window.devicePixelRatio || 1);
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
          canvas.width = Math.floor(cw * dpr);
          canvas.height = Math.floor(ch * dpr);
        }

        const ctx = canvas.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // Prevent spiky miter artifacts on all outlined canvas labels!
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.fillStyle = BLITZ_STYLE.oceanHex;
        ctx.fillRect(0, 0, cw, ch);

        const nowMs = performance.now();
        const { x: camX, y: camY, zoom } = camRef.current;
        const toScreen = (wx: number, wy: number): [number, number] => [camX + wx * zoom, camY + wy * zoom];

        ctx.save();
        ctx.translate(camX, camY);
        ctx.scale(zoom, zoom);

        // 1. Pre-baked painterly hillshaded natural terrain & ocean bathymetry
        ctx.imageSmoothingEnabled = true;
        if (terrainCanvasRef.current) {
          ctx.drawImage(terrainCanvasRef.current, 0, 0);
        }

        // 2. Calm living ocean swells, sunlit glints, shoreline foam & compass rose (strictly in water!)
        const stampBank = stampBankRef.current;
        const landscapeLayer = landscapeRef.current;
        if (stampBank && landscapeLayer) {
          const minWX = -camX / zoom;
          const minWY = -camY / zoom;
          const maxWX = minWX + cw / zoom;
          const maxWY = minWY + ch / zoom;
          drawOceanAnimations(
            ctx,
            landscapeLayer,
            stampBank,
            minWX,
            minWY,
            maxWX,
            maxWY,
            zoom,
            nowMs,
            reducedMotionRef.current
          );
          // 3. Zoom-adaptive connected mountain ranges, forest canopies, nested trees & biome landforms
          //    Drawn BENEATH the political ownership layer!
          drawLandscapeStamps(ctx, landscapeLayer, stampBank, minWX, minWY, maxWX, maxWY, zoom);
        }

        // 4. Dynamic Political Ownership Colors & 100%-Opaque Crisp 1px National/Player/Tribe Borders
        ctx.imageSmoothingEnabled = zoom < 0.65;
        ctx.drawImage(politicalCanvasRef.current, 0, 0);
        ctx.imageSmoothingEnabled = true;

        // 1b. Live frontier shimmer trails shaped by the active Expansion Design
        const invZoom = 1 / Math.max(0.6, zoom);
        for (let ti = 0; ti < sim.captureTrails.length; ti++) {
          const tr = sim.captureTrails[ti];
          const t = tr.age / tr.duration;
          const alpha = (1 - t) * 0.78;
          if (alpha <= 0.03) continue;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = tr.designId === 'coastal_ribbon' ? '#2DD4BF' : tr.designId === 'blitz_spearhead' ? '#F3C63F' : '#FFFFFF';
          ctx.strokeStyle = tr.color;
          ctx.lineWidth = Math.max(0.55, 1.0 * invZoom);
          if (tr.designId === 'concentric_shockwave' || tr.designId === 'starburst_surge') {
            ctx.beginPath();
            ctx.arc(tr.x + 0.5, tr.y + 0.5, (1.1 + t * 2.2) * Math.max(0.7, invZoom * 0.65), 0, Math.PI * 2);
            ctx.stroke();
          } else if (tr.designId === 'diamond_phalanx' || tr.designId === 'hexagonal_lattice') {
            const s = (1.5 + (1 - t) * 1.2) * Math.max(0.8, invZoom * 0.6);
            ctx.beginPath();
            ctx.moveTo(tr.x + 0.5, tr.y + 0.5 - s);
            ctx.lineTo(tr.x + 0.5 + s, tr.y + 0.5);
            ctx.lineTo(tr.x + 0.5, tr.y + 0.5 + s);
            ctx.lineTo(tr.x + 0.5 - s, tr.y + 0.5);
            ctx.closePath();
            ctx.fill();
          } else {
            const sz = (1.4 + (1 - t) * 1.1) * Math.max(0.75, invZoom * 0.55);
            ctx.fillRect(tr.x + 0.5 - sz * 0.5, tr.y + 0.5 - sz * 0.5, sz, sz);
          }
          ctx.restore();
        }

        // 1c. Scenario-specific Tactical Shockwaves & Perimeter Border Flashes (Nation Defeat & Landmass Conquest)
        for (let si = 0; si < sim.shockwaves.length; si++) {
          const sw = sim.shockwaves[si];
          const t = Math.min(1, sw.age / sw.duration);
          const easeOut = 1 - (1 - t) * (1 - t);
          ctx.save();
          if (sw.kind === 'landmass_conquest') {
            // Triple brushed-gold & sky concentric shockwaves across the secured landmass
            const rings = [
              { delay: 0.0, col: sw.accentColor, lw: 3.2 },
              { delay: 0.14, col: '#FFFFFF', lw: 2.2 },
              { delay: 0.28, col: '#38BDF8', lw: 2.0 },
            ];
            for (const ring of rings) {
              const rt = Math.max(0, Math.min(1, (t - ring.delay) / (1 - ring.delay)));
              if (rt <= 0) continue;
              ctx.globalAlpha = (1 - rt) * 0.92;
              ctx.strokeStyle = ring.col;
              ctx.lineWidth = ring.lw * Math.max(0.9, invZoom * 0.9);
              ctx.beginPath();
              ctx.arc(sw.x, sw.y, sw.radius * (0.25 + rt * 1.05), 0, Math.PI * 2);
              ctx.stroke();
            }
            // Luminous gold coastline border sweep
            if (sw.borderSamples && sw.borderSamples.length > 0) {
              const flashAlpha = Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.9;
              ctx.globalAlpha = Math.max(0, flashAlpha);
              ctx.fillStyle = '#FEF08A';
              const dotR = Math.max(1.4, 2.2 * invZoom);
              for (let bi = 0; bi < sw.borderSamples.length; bi++) {
                const [bx, by] = sw.borderSamples[bi];
                ctx.fillRect(bx - dotR * 0.5, by - dotR * 0.5, dotR, dotR);
              }
            }
          } else {
            // Nation Defeat: crisp tactical shockwave + annexed perimeter border flash
            ctx.globalAlpha = (1 - easeOut) * 0.9;
            ctx.strokeStyle = sw.color;
            ctx.lineWidth = 3.0 * Math.max(0.9, invZoom * 0.85);
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.radius * (0.2 + easeOut * 1.1), 0, Math.PI * 2);
            ctx.stroke();

            ctx.globalAlpha = (1 - easeOut) * 0.85;
            ctx.strokeStyle = sw.accentColor;
            ctx.lineWidth = 1.6 * Math.max(0.85, invZoom * 0.8);
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.radius * (0.1 + easeOut * 0.82), 0, Math.PI * 2);
            ctx.stroke();

            if (sw.borderSamples && sw.borderSamples.length > 0 && t < 0.78) {
              ctx.globalAlpha = (1 - t / 0.78) * 0.95;
              ctx.fillStyle = '#FFFFFF';
              const dotR = Math.max(1.3, 2.0 * invZoom);
              for (let bi = 0; bi < sw.borderSamples.length; bi++) {
                const [bx, by] = sw.borderSamples[bi];
                ctx.fillRect(bx - dotR * 0.5, by - dotR * 0.5, dotR, dotR);
              }
            }
          }
          ctx.restore();
        }

        // Subtle missile / artillery arcs in world space
        for (const m of sim.missiles) {
          const cx = m.startX + (m.targetX - m.startX) * m.progress;
          const cy = m.startY + (m.targetY - m.startY) * m.progress - Math.sin(m.progress * Math.PI) * 28;
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 1.8 / Math.max(0.7, zoom * 0.45);
          ctx.beginPath();
          ctx.moveTo(m.startX, m.startY);
          ctx.quadraticCurveTo((m.startX + m.targetX) / 2, (m.startY + m.targetY) / 2 - 32, cx, cy);
          ctx.stroke();
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.arc(cx, cy, 2.8 / Math.max(0.7, zoom * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }

        // Explosions & floating popups
        for (const fx of sim.explosions) {
          const t = fx.age / fx.duration;
          ctx.save();
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.2 / Math.max(0.7, zoom * 0.45);
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, fx.radius * t, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Ultra-subtle slow-drifting cloud wisps (fades out when zoomed close into combat)
        if (stampBankRef.current && landscapeRef.current) {
          drawDriftingClouds(ctx, landscapeRef.current, stampBankRef.current, zoom, nowMs, reducedMotionRef.current);
        }

        // Live Building & Weapon Radius Rings (matches actual gameplay radii 1:1!)
        if (sim.activeBuildSlot) {
          const slot = sim.activeBuildSlot;
          const r = sim.getSlotRadius(slot);
          if (r > 0) {
            const strokeCol =
              slot === 'nuke' || slot === 'mirv'
                ? 'rgba(249, 115, 22, 0.82)'
                : slot === 'missile'
                ? 'rgba(239, 68, 68, 0.82)'
                : slot === 'sam'
                ? 'rgba(248, 113, 113, 0.72)'
                : slot === 'airport' || slot === 'paratrooper'
                ? 'rgba(190, 232, 255, 0.72)'
                : 'rgba(200, 236, 255, 0.72)';
            const fillCol =
              slot === 'nuke' || slot === 'mirv'
                ? 'rgba(249, 115, 22, 0.14)'
                : slot === 'missile'
                ? 'rgba(239, 68, 68, 0.14)'
                : slot === 'sam'
                ? 'rgba(248, 113, 113, 0.1)'
                : 'rgba(186, 230, 253, 0.12)';

            // Existing owned building coverage circles (Bunker / Airport / Paratrooper / SAM / Launch Pad!)
            const isWeaponSlot = slot === 'missile' || slot === 'nuke' || slot === 'mirv';
            if (slot === 'launchpad' || isWeaponSlot) {
              const minLv = slot === 'mirv' ? 4 : slot === 'nuke' ? 2 : 1;
              ctx.lineWidth = Math.max(0.85, 1.45 / zoom);
              for (const b of sim.buildings) {
                if (b.ownerId !== sim.playerId || b.type !== 'launchpad') continue;
                const padRange = sim.getLaunchPadRange(b.level);
                const eligible = b.level >= minLv;
                ctx.save();
                ctx.strokeStyle = eligible
                  ? b.level >= 4
                    ? 'rgba(56, 189, 248, 0.78)'
                    : 'rgba(251, 191, 36, 0.78)'
                  : 'rgba(148, 163, 184, 0.42)';
                ctx.fillStyle = eligible
                  ? b.level >= 4
                    ? 'rgba(56, 189, 248, 0.06)'
                    : 'rgba(251, 191, 36, 0.07)'
                  : 'rgba(148, 163, 184, 0.03)';
                if (!eligible) ctx.setLineDash([6 / zoom, 5 / zoom]);
                ctx.beginPath();
                ctx.arc(b.x, b.y, padRange, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
              }
            } else {
              const matchType =
                slot === 'paratrooper' ? 'airport' : slot === 'bunker' || slot === 'airport' || slot === 'sam' ? slot : null;
              if (matchType) {
                ctx.lineWidth = Math.max(0.8, 1.35 / zoom);
                ctx.strokeStyle = strokeCol;
                ctx.fillStyle = fillCol;
                for (const b of sim.buildings) {
                  if (b.ownerId !== sim.playerId || b.type !== matchType) continue;
                  ctx.beginPath();
                  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.stroke();
                }
              }
            }

            // Live cursor preview ring
            if (hoverPxRef.current) {
              const hp = hoverPxRef.current;
              ctx.save();
              ctx.strokeStyle = slot === 'missile' || slot === 'nuke' || slot === 'mirv' ? strokeCol : '#F3C63F';
              ctx.fillStyle = slot === 'paratrooper' ? 'rgba(243, 198, 63, 0.08)' : fillCol;
              ctx.lineWidth = Math.max(0.9, 1.6 / zoom);
              if (slot === 'paratrooper') {
                // Show smaller landing drop reticle at cursor inside Airport circles
                ctx.beginPath();
                ctx.arc(hp.x, hp.y, 12, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              } else {
                ctx.beginPath();
                ctx.arc(hp.x, hp.y, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              }
              ctx.restore();
            }
          } else if (hoverPxRef.current) {
            const hp = hoverPxRef.current;
            ctx.strokeStyle = '#F3C63F';
            ctx.lineWidth = Math.max(0.9, 1.6 / zoom);
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, 10, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();

        // ── SCREEN-SPACE OVERLAYS (ultra-sharp text, zero-overlap collision culling, clear badges & ship sprites!) ──
        const placedRects: ScreenRect[] = [];

        // Floating reward/reinforcement texts
        for (const fx of sim.explosions) {
          if (!fx.text) continue;
          const [sx, sy] = toScreen(fx.x, fx.y);
          const t = fx.age / fx.duration;
          ctx.save();
          ctx.globalAlpha = 1 - t;
          ctx.font = `800 12px "Manrope", sans-serif`;
          ctx.textAlign = 'center';
          ctx.strokeStyle = 'rgba(0,0,0,0.88)';
          ctx.lineWidth = 3;
          ctx.strokeText(fx.text, sx, sy - 10 - t * 24);
          ctx.fillStyle = fx.text.startsWith('-') ? '#FCA5A5' : '#FEF08A';
          ctx.fillText(fx.text, sx, sy - 10 - t * 24);
          ctx.restore();
        }

        // Tactical shockwave callouts (Nation Defeat & Landmass Secured)
        for (const sw of sim.shockwaves) {
          const [sx, sy] = toScreen(sw.x, sw.y);
          if (sx < -120 || sy < -80 || sx > cw + 120 || sy > ch + 80) continue;
          const t = Math.min(1, sw.age / sw.duration);
          const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const driftY = sy - 12 - t * 22;
          ctx.font = '800 12px "Cinzel", serif';
          ctx.strokeStyle = 'rgba(6, 12, 24, 0.94)';
          ctx.lineWidth = 3.6;
          ctx.strokeText(sw.title, sx, driftY);
          ctx.fillStyle = sw.kind === 'landmass_conquest' ? '#F3C63F' : '#FFFFFF';
          ctx.fillText(sw.title, sx, driftY);
          if (sw.subtitle) {
            ctx.font = '700 10px "Manrope", sans-serif';
            ctx.lineWidth = 2.8;
            ctx.strokeText(sw.subtitle, sx, driftY + 14);
            ctx.fillStyle = sw.kind === 'landmass_conquest' ? '#7DD3FC' : '#FDE68A';
            ctx.fillText(sw.subtitle, sx, driftY + 14);
          }
          ctx.restore();
        }

        // 2. Placed Buildings (3-tier zoom-adaptive markers + owner tint; hover label checked against nation rects later!)
        const hover = hoverPxRef.current;
        const hoverR2 = Math.max(4, Math.min(12, 12 / Math.max(0.6, zoom))) ** 2;
        let hoveredBuilding: { b: PlacedBuilding; sx: number; sy: number } | null = null;
        for (const b of sim.buildings) {
          const [sx, sy] = toScreen(b.x, b.y);
          if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
          const isHovered = !!hover && (b.x - hover.x) ** 2 + (b.y - hover.y) ** 2 < hoverR2;
          const ownerColor = sim.nations[b.ownerId]?.color || 'rgba(241,245,249,0.72)';
          drawBuildingScreenBadge(
            ctx,
            b,
            sx,
            sy,
            b.ownerId === sim.playerId,
            ownerColor,
            zoom,
            isHovered,
            b.type === 'sam' ? sim.getSamMaxCooldown(b.level) : 0,
            b.type === 'launchpad' ? sim.getLaunchPadTierName(b.level) : ''
          );
          if (isHovered) hoveredBuilding = { b, sx, sy };
        }

        // 3. Golden Landmark Plates (square gold badge + authentic icon + clear outlined name!)
        for (const lm of sim.landmarks) {
          const [sx, sy] = toScreen(lm.x, lm.y);
          if (sx < -50 || sy < -50 || sx > cw + 50 || sy > ch + 50) continue;
          const badgeS = zoom < 1.1 ? 8 : Math.max(14, Math.min(22, 12 + zoom * 2.2));
          ctx.save();
          ctx.translate(sx, sy);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(-badgeS / 2 - 1, -badgeS / 2 - 1, badgeS + 2, badgeS + 2);
          ctx.fillStyle = '#F3C63F';
          ctx.fillRect(-badgeS / 2, -badgeS / 2, badgeS, badgeS);
          ctx.strokeStyle = '#6B4706';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-badgeS / 2 + 1.5, -badgeS / 2 + 1.5, badgeS - 3, badgeS - 3);
          if (badgeS >= 12) {
            drawLandmarkIcon(ctx, lm.kind, badgeS * 0.34);
          }

          const isChoke = !!lm.isChokepoint || lm.kind === 'canal';
          if (isChoke) {
            const pulseR = badgeS * 0.85 + Math.sin(nowMs * 0.004 + sx * 0.03) * 2.5;
            ctx.strokeStyle = lm.ownerId === sim.playerId ? 'rgba(243, 198, 63, 0.85)' : 'rgba(56, 189, 248, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
            ctx.stroke();
          }

          if (zoom >= 1.25 || lm.ownerId === sim.playerId || (isChoke && zoom >= 0.95)) {
            const fs = Math.max(9.5, Math.min(12.5, 9 + zoom * 0.8));
            const effRate = lm.effectiveGoldPerSec || lm.goldPerSec;
            const subLabel = isChoke ? `${lm.name} +${formatShortNum(effRate)}/s` : lm.name;
            ctx.font = `700 ${fs}px "Manrope", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.strokeStyle = 'rgba(10, 14, 24, 0.92)';
            ctx.lineWidth = 3;
            ctx.strokeText(subLabel, 0, badgeS / 2 + 3);
            ctx.fillStyle = isChoke ? '#7DD3FC' : '#FDE68A';
            ctx.fillText(subLabel, 0, badgeS / 2 + 3);
            const tw = ctx.measureText(subLabel).width;
            placedRects.push({
              x0: sx - tw / 2,
              y0: sy - badgeS / 2,
              x1: sx + tw / 2,
              y1: sy + badgeS / 2 + fs + 4,
            });
          }
          ctx.restore();
        }

        // 4. Supply drops
        for (const sd of sim.supplyDrops) {
          const [sx, sy] = toScreen(sd.x, sd.y);
          if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
          const ringR = 12 + Math.sin(performance.now() * 0.006) * 4;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.strokeStyle = 'rgba(243, 198, 63, 0.88)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#F3C63F';
          ctx.fillRect(-5, -5, 10, 10);
          ctx.strokeStyle = '#3B2804';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-5, -5, 10, 10);
          ctx.restore();
        }

        // 5a. Sea trade-route tracks: white normal, warm gold superpower-rerouted, crimson blockaded
        if (zoom >= 0.85) {
          ctx.save();
          ctx.lineWidth = Math.max(0.9, Math.min(1.9, 0.7 + zoom * 0.25));
          ctx.setLineDash([4, 5]);
          ctx.lineCap = 'round';
          for (const b of sim.boats) {
            if (!b.isTrade || !b.waypoints || b.waypoints.length < 2) continue;
            ctx.strokeStyle =
              b.blockedBy !== undefined
                ? 'rgba(248, 113, 113, 0.62)'
                : b.reroutedBy !== undefined
                ? 'rgba(243, 198, 63, 0.56)'
                : 'rgba(225, 245, 255, 0.26)';
            ctx.beginPath();
            for (let i = 0; i < b.waypoints.length; i++) {
              const [wx, wy] = b.waypoints[i];
              const [px, py] = toScreen(wx, wy);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          // Subtle dashed crimson arcs showing active superpower trade blockades
          ctx.setLineDash([5, 6]);
          ctx.lineWidth = 1.4;
          for (const sp of sim.nations) {
            if (!sp || !sp.alive || !sp.isSuperpower || !sp.tradeBlockedTargets?.length) continue;
            const [sx0, sy0] = toScreen(sp.x, sp.y);
            for (const tid of sp.tradeBlockedTargets) {
              const t = sim.nations[tid];
              if (!t || !t.alive) continue;
              const [tx0, ty0] = toScreen(t.x, t.y);
              ctx.strokeStyle = 'rgba(248, 113, 113, 0.52)';
              ctx.beginPath();
              ctx.moveTo(sx0, sy0);
              ctx.quadraticCurveTo((sx0 + tx0) * 0.5, (sy0 + ty0) * 0.5 - 24, tx0, ty0);
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        // 5b. Distinct Grounded Sailing Ship Sprites (Warship / Trade Ship / Transport Boat)
        const era = sim.config.startingEra;
        for (const b of sim.boats) {
          const [sx, sy] = toScreen(b.x, b.y);
          if (sx < -60 || sy < -60 || sx > cw + 60 || sy > ch + 60) continue;
          const angle = b.heading ?? Math.atan2(b.targetY - b.startY, b.targetX - b.startX);
          drawShipSprite(ctx, b, sx, sy, angle, era, zoom, nowMs);
        }

        // 6. Paratrooper Planes
        for (const p of sim.planes) {
          const [sx, sy] = toScreen(p.x, p.y);
          if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.atan2(p.targetY - p.startY, p.targetX - p.startX));
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(-8, -11);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-8, 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // 7. Nation Labels — sorted by priority (Player first, then largest territory)
        //    with AABB screen-space collision prevention & smooth zoom-adaptive font sizing!
        const visibleNations = sim.nations
          .filter((n) => n.alive)
          .sort((a, b) => {
            if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
            return b.pixels - a.pixels;
          });

        for (const n of visibleNations) {
          const [sx, sy] = toScreen(n.x, n.y);
          if (sx < -80 || sy < -60 || sx > cw + 80 || sy > ch + 60) continue;

          // Estimate screen territory span from the nation's LARGEST contiguous landmass!
          const screenSpan = Math.sqrt(Math.max(12, n.largestComponentPixels || n.pixels)) * zoom;
          if (!n.isPlayer && screenSpan < 24 && zoom < 1.8) continue;

          // Smooth zoom-adaptive font size matching reference screenshots (Sweden 8.3K smaller than Poland 10.3K, etc.)
          const fs = n.isPlayer
            ? Math.max(11.5, Math.min(20, 9.5 + screenSpan * 0.085))
            : Math.max(9.5, Math.min(18.5, 6.2 + screenSpan * 0.11));

          const fw = Math.round(fs * 1.42);
          const fh = Math.round(fs * 0.94);

          ctx.font = `800 ${fs}px "Manrope", sans-serif`;
          const nameW = ctx.measureText(n.name).width;
          const trText = formatShortNum(n.troops);
          const trFs = Math.max(8.5, fs * 0.8);
          ctx.font = `700 ${trFs}px "IBM Plex Mono", monospace`;
          const trW = ctx.measureText(trText).width;
          const boxW = Math.max(nameW, trW, fw) + 6;
          const boxTop = sy - fh - fs * 0.68;
          const boxBot = sy + fs * 0.48 + trFs * 1.05;

          const rect: ScreenRect = {
            x0: sx - boxW / 2,
            y0: boxTop,
            x1: sx + boxW / 2,
            y1: boxBot,
          };

          // Prevent overlapping labels (player always wins its label spot!)
          if (!n.isPlayer && placedRects.some((r) => rectsOverlap(r, rect, 4))) {
            continue;
          }
          placedRects.push(rect);

          // Draw mini vector flag (Classic) OR heraldic shield crest (Fantasy)
          if (sim.fantasy) {
            const fState = sim.fantasy.getHouseState(n.id);
            const sx0 = sx - fw * 0.45;
            const sy0 = sy - fs * 0.68 - fh * 1.1;
            const sw = fw * 0.9;
            const sh = fh * 1.15;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sx0, sy0);
            ctx.lineTo(sx0 + sw, sy0);
            ctx.lineTo(sx0 + sw, sy0 + sh * 0.58);
            ctx.lineTo(sx, sy0 + sh);
            ctx.lineTo(sx0, sy0 + sh * 0.58);
            ctx.closePath();
            ctx.fillStyle = n.color;
            ctx.fill();
            ctx.strokeStyle = fState?.isIronThroneHolder ? '#FDE047' : 'rgba(15,23,42,0.9)';
            ctx.lineWidth = fState?.isIronThroneHolder ? 1.8 : 1.0;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.font = `800 ${Math.max(5.5, sh * 0.48)}px "Cinzel", serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(n.code.slice(0, 2), sx, sy0 + sh * 0.42);
            ctx.restore();
            if (fState?.isIronThroneHolder) {
              ctx.save();
              ctx.fillStyle = '#F3C63F';
              ctx.strokeStyle = '#0B172A';
              ctx.lineWidth = 1.1;
              const cy = sy0 - 3.5;
              ctx.beginPath();
              ctx.moveTo(sx - 5, cy + 2);
              ctx.lineTo(sx - 3.5, cy - 3);
              ctx.lineTo(sx, cy - 0.5);
              ctx.lineTo(sx + 3.5, cy - 3);
              ctx.lineTo(sx + 5, cy + 2);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          } else {
            drawFlag(ctx, n.flag, sx, sy - fs * 0.68 - fh * 0.55, fw, fh);
            if (n.isSuperpower || n.ambitionTier === 'rising') {
              ctx.save();
              ctx.fillStyle = n.isSuperpower ? '#F3C63F' : '#C084FC';
              ctx.strokeStyle = '#0B172A';
              ctx.lineWidth = 1.1;
              const cy = sy - fs * 0.68 - fh - 3.5;
              ctx.beginPath();
              ctx.moveTo(sx - 4.5, cy + 2);
              ctx.lineTo(sx - 3.2, cy - 2.5);
              ctx.lineTo(sx, cy - 0.3);
              ctx.lineTo(sx + 3.2, cy - 2.5);
              ctx.lineTo(sx + 4.5, cy + 2);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }

          const isAlly = sim.getPlayer().allies.includes(n.id);

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = sim.fantasy ? `700 ${fs}px "Cinzel", serif` : `800 ${fs}px "Manrope", sans-serif`;
          ctx.strokeStyle = 'rgba(6, 12, 24, 0.92)';
          ctx.lineWidth = Math.max(2.6, fs * 0.28);
          ctx.strokeText(n.name, sx, sy);
          ctx.fillStyle = n.isPlayer ? '#FFFFFF' : isAlly ? '#86EFAC' : '#F8FAFC';
          ctx.fillText(n.name, sx, sy);

          ctx.font = `700 ${trFs}px "IBM Plex Mono", monospace`;
          ctx.strokeStyle = 'rgba(6, 12, 24, 0.92)';
          ctx.lineWidth = Math.max(2.2, trFs * 0.28);
          ctx.strokeText(trText, sx, sy + fs * 0.88);
          ctx.fillStyle = n.isPlayer ? '#FDE68A' : '#E2E8F0';
          ctx.fillText(trText, sx, sy + fs * 0.88);
        }

        // Draw hovered building label only if it does not collide with a nation/landmark label
        if (hoveredBuilding) {
          const { b, sx, sy } = hoveredBuilding;
          const label = sim.fantasy
            ? `${FANTASY_BUILDING_LABELS[b.type] || BUILDING_LABELS[b.type] || b.type}${b.level > 1 ? ` L${b.level}` : ''}`
            : b.type === 'launchpad'
            ? `Launch Pad · ${sim.getLaunchPadTierName(b.level)} (Lv${b.level})`
            : b.type === 'sam'
            ? `Air Def. L${b.level}${b.cooldown > 0 ? ` (${Math.ceil(b.cooldown)}s)` : ' (Ready)'}`
            : `${BUILDING_LABELS[b.type] || b.type}${b.level > 1 ? ` L${b.level}` : ''}`;
          const fs = Math.min(11, Math.max(9.5, 8.2 + zoom * 0.32));
          ctx.font = `700 ${fs}px "Manrope", sans-serif`;
          const lw = ctx.measureText(label).width;
          const badgeS = Math.max(13, Math.min(20, 9.2 + zoom * 2.0));
          const ly = sy + badgeS / 2 + 2;
          const lRect: ScreenRect = { x0: sx - lw / 2 - 2, y0: ly, x1: sx + lw / 2 + 2, y1: ly + fs + 2 };
          if (!placedRects.some((r) => rectsOverlap(r, lRect, 2))) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            ctx.strokeStyle = 'rgba(8, 13, 24, 0.94)';
            ctx.lineWidth = 2.8;
            ctx.strokeText(label, sx, ly);
            ctx.fillStyle = b.ownerId === sim.playerId ? '#FEF08A' : '#E2E8F0';
            ctx.fillText(label, sx, ly);
          }
        }

        // 8. Neutral Tribe / Clan Labels (strictly collision-checked so they never overlap nations!)
        const tribeLabelMinZoom = sim.fantasy ? 2.15 : 1.25;
        if (zoom >= tribeLabelMinZoom) {
          for (const t of sim.tribes) {
            if (!t.alive) continue;
            const [sx, sy] = toScreen(t.x, t.y);
            if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
            const fs = sim.fantasy
              ? Math.max(8.5, Math.min(11.5, 7.2 + zoom * 0.55))
              : Math.max(9, Math.min(12, 7.5 + zoom * 1.1));
            ctx.font = `700 ${fs}px "Manrope", sans-serif`;
            const w = Math.max(ctx.measureText(t.name).width, 28);
            const rect: ScreenRect = { x0: sx - w / 2, y0: sy - fs, x1: sx + w / 2, y1: sy + fs * 1.1 };
            if (placedRects.some((r) => rectsOverlap(r, rect, 3))) continue;
            placedRects.push(rect);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0,0,0,0.9)';
            ctx.lineWidth = 2.8;
            ctx.strokeText(t.name, sx, sy - fs * 0.42);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(t.name, sx, sy - fs * 0.42);
            ctx.font = `700 ${fs * 0.84}px "IBM Plex Mono", monospace`;
            const tr = formatShortNum(t.troops);
            ctx.strokeText(tr, sx, sy + fs * 0.56);
            ctx.fillStyle = '#E2E8F0';
            ctx.fillText(tr, sx, sy + fs * 0.56);
          }
        }

        // 9. Front troop-count badges: blue for player's deployed troops, red for enemy attacking player
        for (const w of sim.waves) {
          if (!w.active || w.troops < BLITZ_COMBAT_CONFIG.minBadgeTroops) continue;
          const isPlayerWave = w.ownerId === sim.playerId;
          const isEnemyAttack = w.targetId === sim.playerId;
          if (!isPlayerWave && !isEnemyAttack) continue;
          const [sx, sy] = toScreen(w.frontX, w.frontY);
          if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
          const label = formatShortNum(Math.round(w.troops));
          const offsetY = isPlayerWave ? -11 : 11;
          const byCenter = sy + (sim.waves.some((o) => o.active && o.ownerId === w.targetId && o.targetId === w.ownerId) ? offsetY : 0);
          ctx.save();
          ctx.font = '800 10.5px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(label).width;
          const bw = Math.max(32, tw + 12);
          const bh = 17;
          const bx = sx - bw / 2;
          const by = byCenter - bh / 2;
          ctx.fillStyle = isPlayerWave ? BLITZ_STYLE.playerAttackBadgeFill : BLITZ_STYLE.attackBadgeFill;
          ctx.strokeStyle = isPlayerWave ? BLITZ_STYLE.playerAttackBadgeBorder : BLITZ_STYLE.attackBadgeBorder;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = BLITZ_STYLE.attackBadgeText;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, sx, byCenter + 0.5);
          ctx.restore();
        }

        // 10. Fantasy Atlas Overlays (winter front, routes, castles/sieges, passes, region labels, dragons)
        if (sim.fantasy) {
          const f = sim.fantasy;
          const layers = f.activeLayers;
          const nowSec = performance.now() / 1000;

          // Winter Frost Front creeping southward
          if (layers.winter_threat && f.winterThreat.enabled && f.winterThreat.phase >= 1) {
            const [, wy] = toScreen(0, f.winterThreat.winterFrontYNorm * sim.map.height);
            const [lx] = toScreen(0, 0);
            const [rx] = toScreen(sim.map.width, 0);
            const [ty] = toScreen(0, 0);
            const frostGrad = ctx.createLinearGradient(0, Math.min(ty, wy - 120), 0, wy + 28);
            frostGrad.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
            frostGrad.addColorStop(0.75, 'rgba(125, 211, 252, 0.14)');
            frostGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
            ctx.save();
            ctx.fillStyle = frostGrad;
            ctx.fillRect(lx, Math.max(0, ty), rx - lx, Math.max(0, wy + 28 - Math.max(0, ty)));
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
            ctx.setLineDash([8, 6]);
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(lx, wy);
            ctx.lineTo(rx, wy);
            ctx.stroke();
            ctx.restore();
          }

          // Trade & Smuggling route lines
          if (layers.trade) {
            ctx.save();
            for (const tr of f.tradeRoutes) {
              const fromH = f.holdingByDefId.get(tr.fromHoldingId);
              const toH = f.holdingByDefId.get(tr.toHoldingId);
              if (!fromH || !toH) continue;
              const [x1, y1] = toScreen(fromH.x, fromH.y);
              const [x2, y2] = toScreen(toH.x, toH.y);
              ctx.strokeStyle = tr.blockaded ? 'rgba(248, 113, 113, 0.55)' : 'rgba(251, 191, 36, 0.45)';
              ctx.lineWidth = tr.blockaded ? 1.2 : 1.5;
              ctx.setLineDash(tr.blockaded ? [4, 4] : []);
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 - 14, x2, y2);
              ctx.stroke();
            }
            for (const sm of f.smugglingRoutes) {
              if (!sm.active) continue;
              const fromH = f.holdingByDefId.get(sm.originHoldingId);
              const toH = f.holdingByDefId.get(sm.targetHoldingId);
              if (!fromH || !toH) continue;
              const [x1, y1] = toScreen(fromH.x, fromH.y);
              const [x2, y2] = toScreen(toH.x, toH.y);
              ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
              ctx.lineWidth = 1.6;
              ctx.setLineDash([5, 5]);
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Diplomatic alliance web
          if (layers.diplomacy) {
            ctx.save();
            ctx.lineWidth = 1.4;
            for (const n of sim.nations) {
              if (!n.alive) continue;
              for (const allyId of n.allies) {
                if (allyId <= n.id) continue;
                const other = sim.nations[allyId];
                if (!other || !other.alive) continue;
                const [x1, y1] = toScreen(n.x, n.y);
                const [x2, y2] = toScreen(other.x, other.y);
                ctx.strokeStyle = 'rgba(74, 222, 128, 0.5)';
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
              }
            }
            ctx.restore();
          }

          // Supply efficiency indicator rings on houses
          if (layers.supply) {
            ctx.save();
            for (const n of sim.nations) {
              if (!n.alive) continue;
              const hs = f.getHouseState(n.id);
              if (!hs) continue;
              const [sx, sy] = toScreen(n.x, n.y);
              const color = hs.supplyEfficiency >= 0.8 ? '#4ADE80' : hs.supplyEfficiency >= 0.6 ? '#FBBF24' : '#F87171';
              ctx.strokeStyle = color;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(sx, sy, 14, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Atlas region & sea labels
          const meta = FANTASY_MAPS[f.config.mapId];
          if (meta) {
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const rl of meta.regionLabels) {
              const [sx, sy] = toScreen(rl.pos[0] * sim.map.width, rl.pos[1] * sim.map.height);
              if (sx < -80 || sy < -30 || sx > cw + 80 || sy > ch + 30) continue;
              if (rl.tier === 'sea') {
                ctx.font = `italic 600 ${Math.max(9, Math.min(13, 8 + zoom * 1.1))}px "Cinzel", serif`;
                ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
                ctx.fillText(rl.name, sx, sy);
              } else if (zoom < 2.4) {
                const sz = rl.tier === 'continent' ? Math.max(10, Math.min(16, 9 + zoom * 1.5)) : Math.max(8, Math.min(12, 7.5 + zoom * 0.9));
                ctx.font = `700 ${sz}px "Cinzel", serif`;
                ctx.strokeStyle = 'rgba(10, 14, 24, 0.65)';
                ctx.lineWidth = 2.4;
                ctx.strokeText(rl.name, sx, sy);
                ctx.fillStyle = 'rgba(245, 232, 199, 0.42)';
                ctx.fillText(rl.name, sx, sy);
              }
            }
            ctx.restore();
          }

          // Strategic pass diamond markers
          if (layers.fortifications && zoom >= 0.9) {
            ctx.save();
            for (const p of f.resolvedPasses) {
              const [sx, sy] = toScreen(p.x, p.y);
              if (sx < -30 || sy < -30 || sx > cw + 30 || sy > ch + 30) continue;
              ctx.fillStyle = p.kind === 'wall_gate' ? '#7DD3FC' : '#F5D08A';
              ctx.strokeStyle = '#0F172A';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(sx, sy - 4.5);
              ctx.lineTo(sx + 4.5, sy);
              ctx.lineTo(sx, sy + 4.5);
              ctx.lineTo(sx - 4.5, sy);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              if (zoom >= 1.55) {
                ctx.font = '600 9px "Manrope", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.strokeStyle = 'rgba(0,0,0,0.85)';
                ctx.lineWidth = 2.2;
                ctx.strokeText(p.name, sx, sy + 6);
                ctx.fillStyle = '#FDE68A';
                ctx.fillText(p.name, sx, sy + 6);
              }
            }
            ctx.restore();
          }

          // Castles & Holdings with active siege rings
          if (layers.fortifications) {
            ctx.save();
            for (const hd of f.holdings) {
              if (zoom < 1.0 && hd.tier < 4) continue;
              const [sx, sy] = toScreen(hd.x, hd.y);
              if (sx < -24 || sy < -24 || sx > cw + 24 || sy > ch + 24) continue;
              const sz = hd.tier >= 5 ? 6.5 : hd.tier >= 4 ? 5.2 : 3.8;
              if (hd.underSiege) {
                const pulse = 0.5 + 0.5 * Math.sin(nowSec * 6);
                ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + pulse * 0.4})`;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(sx, sy, sz + 5 + pulse * 3, 0, Math.PI * 2);
                ctx.stroke();
              }
              // Keep square with battlements
              ctx.fillStyle = hd.isWallGate ? '#BAE6FD' : hd.isDragonseat ? '#F97316' : '#F3C63F';
              ctx.strokeStyle = '#111827';
              ctx.lineWidth = 1.2;
              ctx.fillRect(sx - sz, sy - sz, sz * 2, sz * 2);
              ctx.strokeRect(sx - sz, sy - sz, sz * 2, sz * 2);
              if (zoom >= 1.35 && hd.tier >= 3) {
                ctx.font = '700 9px "Cinzel", serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.strokeStyle = 'rgba(0,0,0,0.88)';
                ctx.lineWidth = 2.4;
                ctx.strokeText(hd.name, sx, sy + sz + 2.5);
                ctx.fillStyle = hd.underSiege ? '#FCA5A5' : '#FEF3C7';
                ctx.fillText(hd.name, sx, sy + sz + 2.5);
              }
            }
            ctx.restore();
          }

          // Animated Dragons & Ice Wyrms
          if (layers.dragons) {
            for (const d of f.dragons) {
              if (!d.alive) continue;
              const [sx, sy] = toScreen(d.x, d.y);
              if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
              const angle = Math.atan2(d.targetY - d.y, d.targetX - d.x);
              const flap = Math.sin(nowSec * 9 + d.age) * 0.25;
              const scale = Math.max(0.75, Math.min(1.65, 0.72 + d.size * 0.34));
              ctx.save();
              ctx.translate(sx, sy);
              ctx.rotate(angle);
              ctx.scale(scale, scale);
              // Glow aura
              ctx.fillStyle = d.isIceWyrm ? 'rgba(56, 189, 248, 0.26)' : 'rgba(249, 115, 22, 0.26)';
              ctx.beginPath();
              ctx.arc(0, 0, 14, 0, Math.PI * 2);
              ctx.fill();
              // Wings & body silhouette
              ctx.fillStyle = d.isIceWyrm ? '#7DD3FC' : d.color;
              ctx.strokeStyle = '#0B1220';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(10, 0);
              ctx.lineTo(-2, -11 - flap * 9);
              ctx.lineTo(-6, -3);
              ctx.lineTo(-12, 0);
              ctx.lineTo(-6, 3);
              ctx.lineTo(-2, 11 + flap * 9);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
              // Name tag
              ctx.save();
              ctx.font = '700 9.5px "Cinzel", serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.strokeStyle = 'rgba(0,0,0,0.9)';
              ctx.lineWidth = 2.4;
              ctx.strokeText(d.name, sx, sy - 11 * scale);
              ctx.fillStyle = d.isIceWyrm ? '#BAE6FD' : '#FDE047';
              ctx.fillText(d.name, sx, sy - 11 * scale);
              ctx.restore();
            }
          }

          // Dragon Strike targeting crosshair overlay
          if (dragonStrikeRef.current && hoverPxRef.current) {
            const [hx, hy] = toScreen(hoverPxRef.current.x, hoverPxRef.current.y);
            ctx.save();
            ctx.strokeStyle = '#FB923C';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(hx, hy, 22, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
            ctx.fill();
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [paintPixel, sim]);

  useEffect(() => {
    const onResize = () => fitWorld();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fitWorld]);

  const toMapCoords = (clientX: number, clientY: number): [number, number] | null => {
    const c = containerRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const { x, y, zoom } = camRef.current;
    return [(clientX - rect.left - x) / zoom, (clientY - rect.top - y) / zoom];
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const c = containerRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cam = camRef.current;
    const maxZoom = sim.fantasy ? 28 : 14;
    const nz = Math.max(0.5, Math.min(maxZoom, cam.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
    const wx = (sx - cam.x) / cam.zoom;
    const wy = (sy - cam.y) / cam.zoom;
    camRef.current = { zoom: nz, x: sx - wx * nz, y: sy - wy * nz };
    notifyViewport();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    dragRef.current = {
      active: true,
      moved: false,
      sx: e.clientX,
      sy: e.clientY,
      cx: camRef.current.x,
      cy: camRef.current.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const mp = toMapCoords(e.clientX, e.clientY);
    if (mp) hoverPxRef.current = { x: mp[0], y: mp[1] };

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.sx;
      const dy = e.clientY - dragRef.current.sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
      camRef.current.x = dragRef.current.cx + dx;
      camRef.current.y = dragRef.current.cy + dy;
      notifyViewport();
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!dragRef.current.active) return;
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    if (moved || e.button !== 0) return;

    const mp = toMapCoords(e.clientX, e.clientY);
    if (mp) {
      const mx = Math.max(0, Math.min(sim.map.width - 1, Math.floor(mp[0])));
      const my = Math.max(0, Math.min(sim.map.height - 1, Math.floor(mp[1])));
      const clickedOwner = sim.ownerGrid[my * sim.map.width + mx];
      if (dragonStrikeRef.current && onDragonStrikeTarget) {
        onDragonStrikeTarget(dragonStrikeRef.current, mx, my, clickedOwner >= 0 ? clickedOwner : undefined);
        onActionTaken?.();
        return;
      }
      if (
        sim.stage === 'PLAYING' &&
        !sim.activeBuildSlot &&
        clickedOwner >= 0 &&
        clickedOwner !== sim.playerId &&
        sim.nations[clickedOwner]?.alive
      ) {
        onSelectNation?.(clickedOwner);
      }
      sim.clickMap(mp[0], mp[1]);
      onActionTaken?.();
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (sim.stage !== 'PLAYING') return;
    const mp = toMapCoords(e.clientX, e.clientY);
    if (!mp) return;
    const x = Math.max(0, Math.min(sim.map.width - 1, Math.floor(mp[0])));
    const y = Math.max(0, Math.min(sim.map.height - 1, Math.floor(mp[1])));
    const owner = sim.ownerGrid[y * sim.map.width + x];
    if (owner >= 0 && owner !== sim.playerId && sim.nations[owner]?.alive) {
      onRightClickNation?.(owner, e.clientX, e.clientY);
    }
  };

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden cursor-crosshair">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.active = false;
          hoverPxRef.current = null;
        }}
        onContextMenu={handleContextMenu}
      />
    </div>
  );
  })
);
