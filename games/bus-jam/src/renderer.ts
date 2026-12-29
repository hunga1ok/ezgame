import type { ThemeTokens } from '@ezgame/core';
import { clamp, drawRoundedRect, easeOutCubic, lerp, type ParticleSystem } from '@ezgame/kit';
import {
  BUS_COLORS,
  DOCK_SLOTS,
  type BusColorId,
  type BusJamState,
  type Direction,
  type LotVehicle,
  type VehicleKind,
} from './state.js';

export const LOGICAL_WIDTH = 390;
export const LOGICAL_HEIGHT = 700;

// Zone bounds (leaving 0..84 clear for Safe-Area top HUD bar)
const PLAZA_TOP = 84;
const PLAZA_BOTTOM = 216;
const DOCK_TOP = 216;
const DOCK_BOTTOM = 312;
const LOT_AREA_TOP = 320;
const LOT_AREA_BOTTOM = 634;
const BOTTOM_BAR_Y = 646;

export const GATE_POINT = { x: LOGICAL_WIDTH / 2, y: 208 };

export interface LotMetrics {
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  cellSize: number;
}

export interface DrivingAnim {
  vehicleId: string;
  slotIndex: number;
  color: BusColorId;
  kind: VehicleKind;
  capacity: number;
  waypoints: Array<{ x: number; y: number }>;
  progress: number;
  duration: number;
  angle: number;
  puffTimer: number;
}

export interface DepartingAnim {
  color: BusColorId;
  kind: VehicleKind;
  capacity: number;
  x: number;
  y: number;
  vx: number;
  angle: number;
  alpha: number;
}

export interface BumpAnim {
  vehicleId: string;
  blockerId?: string;
  dir: Direction;
  progress: number;
}

export interface BoardingRunner {
  color: BusColorId;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
}

export interface BusJamVisuals {
  driving: DrivingAnim[];
  departing: DepartingAnim[];
  bumps: BumpAnim[];
  runners: BoardingRunner[];
  levelClearTimer: number;
  pulseTime: number;
  shakeTime: number;
  shakeIntensity: number;
}

export interface ActionButtonRect {
  id: 'hint' | 'reset';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ACTION_BUTTONS: readonly ActionButtonRect[] = [
  { id: 'hint', label: '💡 Gợi ý', x: 56, y: BOTTOM_BAR_Y, w: 128, h: 40 },
  { id: 'reset', label: '↻ Chơi lại màn', x: 206, y: BOTTOM_BAR_Y, w: 128, h: 40 },
];

// Vibrant glossy toy-plastic palette with highlight + main + deep shadow side
const TOY_PALETTE: Record<
  BusColorId,
  { highlight: string; roof: string; main: string; side: string; rim: string }
> = {
  cyan: {
    highlight: '#a5f3fc',
    roof: '#22d3ee',
    main: '#06b6d4',
    side: '#0891b2',
    rim: '#155e75',
  },
  red: {
    highlight: '#fecaca',
    roof: '#f87171',
    main: '#ef4444',
    side: '#dc2626',
    rim: '#991b1b',
  },
  yellow: {
    highlight: '#fef08a',
    roof: '#facc15',
    main: '#eab308',
    side: '#ca8a04',
    rim: '#854d0e',
  },
  green: {
    highlight: '#bbf7d0',
    roof: '#4ade80',
    main: '#22c55e',
    side: '#16a34a',
    rim: '#166534',
  },
  purple: {
    highlight: '#e9d5ff',
    roof: '#c084fc',
    main: '#a855f7',
    side: '#9333ea',
    rim: '#6b21a8',
  },
  orange: {
    highlight: '#fed7aa',
    roof: '#fb923c',
    main: '#f97316',
    side: '#ea580c',
    rim: '#9a3412',
  },
  pink: {
    highlight: '#fbcfe8',
    roof: '#f472b6',
    main: '#ec4899',
    side: '#db2777',
    rim: '#9d174d',
  },
};

export function computeLotMetrics(rows: number, cols: number): LotMetrics {
  const maxW = 330;
  const maxH = LOT_AREA_BOTTOM - LOT_AREA_TOP - 28;
  const cellSize = Math.floor(Math.min(maxW / cols, maxH / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const gridX = Math.round((LOGICAL_WIDTH - gridW) / 2);
  const gridY = Math.round(LOT_AREA_TOP + (LOT_AREA_BOTTOM - LOT_AREA_TOP - gridH) / 2);
  return { gridX, gridY, gridW, gridH, cellSize };
}

export function getDockSlotCenter(slotIndex: number): { x: number; y: number } {
  const spacing = 68;
  const startX = LOGICAL_WIDTH / 2 - ((DOCK_SLOTS - 1) * spacing) / 2;
  return {
    x: startX + slotIndex * spacing,
    y: (DOCK_TOP + DOCK_BOTTOM) / 2 + 2,
  };
}

export function getVehicleRect(
  v: LotVehicle,
  m: LotMetrics,
): { x: number; y: number; w: number; h: number } {
  const pad = 3.5;
  const horizontal = v.dir === 'left' || v.dir === 'right';
  const x = m.gridX + v.col * m.cellSize + pad;
  const y = m.gridY + v.row * m.cellSize + pad;
  const w = (horizontal ? v.length : 1) * m.cellSize - pad * 2;
  const h = (horizontal ? 1 : v.length) * m.cellSize - pad * 2;
  return { x, y, w, h };
}

/**
 * Generates smoothly rounded corner waypoints so exiting vehicles steer naturally
 * along the perimeter road into their assigned angled P bay.
 */
export function buildDriveWaypoints(
  v: LotVehicle,
  slotIndex: number,
  m: LotMetrics,
): Array<{ x: number; y: number }> {
  const rect = getVehicleRect(v, m);
  const start = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const target = getDockSlotCenter(slotIndex);

  const leftRoad = Math.max(16, m.gridX - 18);
  const rightRoad = Math.min(LOGICAL_WIDTH - 16, m.gridX + m.gridW + 18);
  const topRoad = DOCK_BOTTOM - 8;
  const bottomRoad = Math.min(LOT_AREA_BOTTOM - 6, m.gridY + m.gridH + 15);

  let raw: Array<{ x: number; y: number }>;
  if (v.dir === 'up') {
    raw = [start, { x: start.x, y: topRoad }, target];
  } else if (v.dir === 'left') {
    raw = [start, { x: leftRoad, y: start.y }, { x: leftRoad, y: topRoad }, target];
  } else if (v.dir === 'right') {
    raw = [start, { x: rightRoad, y: start.y }, { x: rightRoad, y: topRoad }, target];
  } else {
    const sideX = start.x < LOGICAL_WIDTH / 2 ? leftRoad : rightRoad;
    raw = [
      start,
      { x: start.x, y: bottomRoad },
      { x: sideX, y: bottomRoad },
      { x: sideX, y: topRoad },
      target,
    ];
  }

  return smoothCornerPolyline(raw, 16);
}

function smoothCornerPolyline(
  pts: Array<{ x: number; y: number }>,
  radius: number,
): Array<{ x: number; y: number }> {
  if (pts.length < 3) return pts;
  const out: Array<{ x: number; y: number }> = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]!;
    const curr = pts[i]!;
    const next = pts[i + 1]!;
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1 || l2 < 1) {
      out.push(curr);
      continue;
    }
    const r = Math.min(radius, l1 * 0.4, l2 * 0.4);
    const p1 = { x: curr.x + (v1x / l1) * r, y: curr.y + (v1y / l1) * r };
    const p2 = { x: curr.x + (v2x / l2) * r, y: curr.y + (v2y / l2) * r };
    // Quadratic corner curve sampled at 3 steps
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const omt = 1 - t;
      out.push({
        x: omt * omt * p1.x + 2 * omt * t * curr.x + t * t * p2.x,
        y: omt * omt * p1.y + 2 * omt * t * curr.y + t * t * p2.y,
      });
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

export function dirToAngle(dir: Direction): number {
  if (dir === 'up') return -Math.PI / 2;
  if (dir === 'down') return Math.PI / 2;
  if (dir === 'left') return Math.PI;
  return 0;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp(t, 0, 1);
}

export function samplePolyline(
  pts: readonly { x: number; y: number }[],
  t: number,
): { x: number; y: number; angle: number } {
  if (pts.length === 0) return { x: 0, y: 0, angle: 0 };
  if (pts.length === 1) return { x: pts[0]!.x, y: pts[0]!.y, angle: 0 };

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
    segLengths.push(len);
    total += len;
  }

  let dist = clamp(t, 0, 1) * total;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i]!;
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (dist <= segLen || i === segLengths.length - 1) {
      const localT = segLen > 0.001 ? clamp(dist / segLen, 0, 1) : 1;
      return {
        x: lerp(a.x, b.x, localT),
        y: lerp(a.y, b.y, localT),
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    dist -= segLen;
  }
  const last = pts[pts.length - 1]!;
  return { x: last.x, y: last.y, angle: 0 };
}

export function hitTestLotVehicle(x: number, y: number, state: BusJamState): LotVehicle | null {
  const m = computeLotMetrics(state.rows, state.cols);
  for (const v of state.lot) {
    const r = getVehicleRect(v, m);
    if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) {
      return v;
    }
  }
  return null;
}

export function hitTestActionButton(x: number, y: number): 'hint' | 'reset' | null {
  for (const btn of ACTION_BUTTONS) {
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      return btn.id;
    }
  }
  return null;
}

// Precomputed grand heart/arch walkway path matching top-grossing Bus Jam plaza geometry
const QUEUE_CONTROL_POINTS: Array<{ x: number; y: number }> = [
  { x: 195, y: 202 },
  { x: 195, y: 184 },
  { x: 244, y: 176 },
  { x: 294, y: 158 },
  { x: 318, y: 130 },
  { x: 290, y: 102 },
  { x: 230, y: 98 },
  { x: 160, y: 98 },
  { x: 98, y: 104 },
  { x: 72, y: 132 },
  { x: 96, y: 160 },
  { x: 148, y: 176 },
];

const QUEUE_PATH_SMOOTH = smoothCornerPolyline(QUEUE_CONTROL_POINTS, 22);
const QUEUE_TOTAL_LENGTH = (() => {
  let len = 0;
  for (let i = 0; i < QUEUE_PATH_SMOOTH.length - 1; i++) {
    len += Math.hypot(
      QUEUE_PATH_SMOOTH[i + 1]!.x - QUEUE_PATH_SMOOTH[i]!.x,
      QUEUE_PATH_SMOOTH[i + 1]!.y - QUEUE_PATH_SMOOTH[i]!.y,
    );
  }
  return len;
})();

function getQueueSlotPosition(index: number): { x: number; y: number; angle: number } {
  const spacing = 14.8;
  const dist = Math.min(QUEUE_TOTAL_LENGTH, index * spacing);
  return samplePolyline(QUEUE_PATH_SMOOTH, QUEUE_TOTAL_LENGTH > 0 ? dist / QUEUE_TOTAL_LENGTH : 0);
}

export function renderBusJam(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  visuals: BusJamVisuals,
  theme: ThemeTokens,
  particles: ParticleSystem,
): void {
  const isDark = theme.mode === 'dark';

  ctx.save();
  // Subtle micro screen-shake on vehicle bump
  if (visuals.shakeTime > 0) {
    const sx = (Math.random() - 0.5) * 2 * visuals.shakeIntensity;
    const sy = (Math.random() - 0.5) * 2 * visuals.shakeIntensity;
    ctx.translate(sx, sy);
  }

  // Stylized world base backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  if (isDark) {
    bgGrad.addColorStop(0, '#131d33');
    bgGrad.addColorStop(0.45, '#1b2740');
    bgGrad.addColorStop(1, '#111a2d');
  } else {
    bgGrad.addColorStop(0, '#eef2f9');
    bgGrad.addColorStop(0.45, '#e2e8f4');
    bgGrad.addColorStop(1, '#d5deec');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-10, -10, LOGICAL_WIDTH + 20, LOGICAL_HEIGHT + 20);

  // 1. TOP BOARDING PLAZA & 3D PASSENGER QUEUE
  drawBoardingPlaza(ctx, state, visuals, theme, isDark);

  // 2. MIDDLE ASPHALT ROAD & 5 ANGLED 'P' WAITING BAYS
  drawWaitingDock(ctx, state, visuals, isDark);

  // 3. BOTTOM PARKING DECK & 2.5D TOY VEHICLES
  const metrics = computeLotMetrics(state.rows, state.cols);
  drawParkingLot(ctx, state, metrics, visuals, theme, isDark);

  // 4. ANIMATED DRIVING VEHICLES (lot -> perimeter road -> dock)
  for (const anim of visuals.driving) {
    const eased = easeOutCubic(anim.progress);
    const pos = samplePolyline(anim.waypoints, eased);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(anim.angle + Math.PI / 2);
    const w = 34;
    const h = anim.kind === 'bus' ? 58 : 44;
    drawToyVehicle(ctx, -w / 2, -h / 2, w, h, anim.color, 'up', anim.kind, anim.capacity, 0, false, isDark);
    ctx.restore();
  }

  // 5. ANIMATED DEPARTING FULL VEHICLES (zooming off right with headlight beams)
  for (const dep of visuals.departing) {
    ctx.save();
    ctx.globalAlpha = dep.alpha;
    ctx.translate(dep.x, dep.y);
    ctx.rotate(dep.angle);
    const w = dep.kind === 'bus' ? 60 : 46;
    const h = 34;

    // Headlight glow beams ahead of departing bus
    const beamGrad = ctx.createLinearGradient(w / 2, 0, w / 2 + 44, 0);
    beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.55)');
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 2, -10);
    ctx.lineTo(w / 2 + 44, -22);
    ctx.lineTo(w / 2 + 44, 22);
    ctx.lineTo(w / 2 - 2, 10);
    ctx.closePath();
    ctx.fill();

    drawToyVehicle(ctx, -w / 2, -h / 2, w, h, dep.color, 'right', dep.kind, dep.capacity, dep.capacity, false, isDark);
    ctx.restore();
  }

  // 6. ANIMATED BOARDING PASSENGERS (leaping from gate into matching vehicle)
  for (const run of visuals.runners) {
    const t = easeOutCubic(run.progress);
    const rx = lerp(run.fromX, run.toX, t);
    const ry = lerp(run.fromY, run.toY, t) - Math.sin(t * Math.PI) * 18;
    drawGlossyPassenger(ctx, rx, ry, run.color, 1.12);
  }

  // 7. GLOSSY 3D BOTTOM ACTION BUTTONS
  drawBottomControls(ctx, theme, state, isDark);

  // 8. PARTICLES & FLOATING POPUPS
  particles.render(ctx);

  // 9. LEVEL CLEAR CELEBRATION MODAL
  if (state.status === 'level-clear') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Card drop shadow
    drawRoundedRect(ctx, 50, 286, 290, 128, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill();

    // Card body
    drawRoundedRect(ctx, 50, 280, 290, 128, 22);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#22c55e';
    ctx.font = '900 25px system-ui, -apple-system, sans-serif';
    ctx.fillText(`🎉 HOÀN THÀNH MÀN ${state.level}!`, LOGICAL_WIDTH / 2, 330);

    ctx.fillStyle = theme.textMuted;
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('Đang mở bãi đỗ tiếp theo...', LOGICAL_WIDTH / 2, 366);
    ctx.restore();
  }

  ctx.restore();
}

function drawBoardingPlaza(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  visuals: BusJamVisuals,
  theme: ThemeTokens,
  isDark: boolean,
): void {
  // Checkered marble courtyard
  const plazaGrad = ctx.createLinearGradient(0, PLAZA_TOP, 0, PLAZA_BOTTOM);
  if (isDark) {
    plazaGrad.addColorStop(0, '#1c2842');
    plazaGrad.addColorStop(1, '#243352');
  } else {
    plazaGrad.addColorStop(0, '#f8fafc');
    plazaGrad.addColorStop(1, '#e8eef7');
  }
  ctx.fillStyle = plazaGrad;
  ctx.fillRect(0, PLAZA_TOP, LOGICAL_WIDTH, PLAZA_BOTTOM - PLAZA_TOP);

  const tile = 20;
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(148,163,184,0.14)';
  for (let y = PLAZA_TOP; y < PLAZA_BOTTOM; y += tile) {
    for (let x = 0; x < LOGICAL_WIDTH; x += tile) {
      if ((Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0) {
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }

  // Stylized multi-lobe 3D bushes & decorative greenery on left and right
  drawStylizedBush(ctx, 28, 146, 17);
  drawStylizedBush(ctx, 18, 114, 11);
  drawStylizedBush(ctx, LOGICAL_WIDTH - 28, 146, 17);
  drawStylizedBush(ctx, LOGICAL_WIDTH - 18, 114, 11);

  // 3D Raised Curved Walkway Track (shadow -> raised curb wall -> recessed path)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const traceTrack = () => {
    ctx.beginPath();
    for (let i = 0; i < QUEUE_PATH_SMOOTH.length; i++) {
      const p = QUEUE_PATH_SMOOTH[i]!;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
  };

  // Outer drop shadow of track barrier
  ctx.save();
  ctx.translate(0, 4);
  traceTrack();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 36;
  ctx.stroke();
  ctx.restore();

  // Raised white/light-slate 3D border rails
  traceTrack();
  ctx.strokeStyle = isDark ? '#64748b' : '#ffffff';
  ctx.lineWidth = 34;
  ctx.stroke();

  // Inner track wall shading
  traceTrack();
  ctx.strokeStyle = isDark ? '#334155' : '#94a3b8';
  ctx.lineWidth = 28;
  ctx.stroke();

  // Inner walking surface
  traceTrack();
  ctx.strokeStyle = isDark ? '#475569' : '#cbd5e1';
  ctx.lineWidth = 23;
  ctx.stroke();
  ctx.restore();

  // 3D Boarding Gate Pillars & Glowing Arch at bottom-center of plaza
  ctx.save();
  // Crosswalk stripes leading from gate into dock road
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  for (let i = -2; i <= 2; i++) {
    ctx.fillRect(GATE_POINT.x + i * 7 - 2, PLAZA_BOTTOM - 5, 4, 8);
  }
  // Left & right gate bollards
  for (const gx of [GATE_POINT.x - 20, GATE_POINT.x + 20]) {
    ctx.fillStyle = isDark ? '#0f172a' : '#475569';
    ctx.beginPath();
    ctx.arc(gx, PLAZA_BOTTOM - 7, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(gx, PLAZA_BOTTOM - 8.5, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Draw waiting passengers back-to-front so front crowd layers naturally
  const maxVisible = Math.min(state.queue.length, 38);
  for (let i = maxVisible - 1; i >= 0; i--) {
    const color = state.queue[i]!;
    const pos = getQueueSlotPosition(i);
    const isFront = i === 0;
    // Gentle lively bounce for front few passengers
    const bob = i < 4 ? Math.sin(visuals.pulseTime * 7 - i * 0.7) * (isFront ? 2.4 : 1.0) : 0;

    if (isFront) {
      // Animated target ring under the lead passenger
      ctx.save();
      const pulseR = 11.5 + Math.sin(visuals.pulseTime * 6.5) * 2.2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + 2, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = TOY_PALETTE[color].highlight;
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.restore();
    }

    drawGlossyPassenger(ctx, pos.x, pos.y + bob, color, isFront ? 1.15 : 0.94);
  }

  // Glossy Level & Passenger Count pills flanking the gate (always clear of Safe Area HUD!)
  const badgeY = PLAZA_BOTTOM - 29;
  drawStatusPill(ctx, 12, badgeY, 78, 24, `LEVEL ${state.level}`, theme.accent, isDark);
  drawStatusPill(ctx, LOGICAL_WIDTH - 98, badgeY, 86, 24, `👥 ${state.queue.length} khách`, theme.text, isDark);
}

function drawStatusPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  textColor: string,
  isDark: boolean,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y + 2, w, h, 12);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fill();

  drawRoundedRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = isDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.96)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '800 11px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function drawStylizedBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  // Ground contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + r * 0.48, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  // Multi-lobe foliage silhouette
  const lobes: Array<[number, number, number]> = [
    [-r * 0.55, r * 0.1, r * 0.68],
    [r * 0.55, r * 0.1, r * 0.68],
    [0, -r * 0.2, r * 0.85],
  ];

  // Deep green base
  ctx.fillStyle = '#15803d';
  for (const [ox, oy, lr] of lobes) {
    ctx.beginPath();
    ctx.arc(x + ox, y + oy + 2, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vibrant mid green
  ctx.fillStyle = '#22c55e';
  for (const [ox, oy, lr] of lobes) {
    ctx.beginPath();
    ctx.arc(x + ox, y + oy, lr * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit crown highlights
  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.42, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 0.35, y - r * 0.14, r * 0.24, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Renders a glossy 3D clay-toy capsule passenger (Fall Guys / Bus Jam chibi look).
 */
function drawGlossyPassenger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: BusColorId,
  scale = 1,
): void {
  const pal = TOY_PALETTE[color];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 5.5, 6.8, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rim/lower torso
  ctx.fillStyle = pal.rim;
  ctx.beginPath();
  ctx.ellipse(0, 2.2, 7.2, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main rounded shoulders
  const bodyGrad = ctx.createRadialGradient(-2, -1, 1, 0, 1, 8);
  bodyGrad.addColorStop(0, pal.roof);
  bodyGrad.addColorStop(0.65, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 1, 6.5, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3D glossy spherical head
  const headGrad = ctx.createRadialGradient(-1.8, -4.4, 0.8, 0, -2.8, 5);
  headGrad.addColorStop(0, pal.highlight);
  headGrad.addColorStop(0.45, pal.roof);
  headGrad.addColorStop(1, pal.side);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, -2.8, 4.4, 0, Math.PI * 2);
  ctx.fill();

  // Tiny crisp specular gloss dot
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-1.5, -4.2, 1.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawWaitingDock(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  visuals: BusJamVisuals,
  isDark: boolean,
): void {
  // Rich asphalt road surface with subtle vertical gradient
  const roadGrad = ctx.createLinearGradient(0, DOCK_TOP, 0, DOCK_BOTTOM);
  if (isDark) {
    roadGrad.addColorStop(0, '#3b4860');
    roadGrad.addColorStop(0.5, '#475569');
    roadGrad.addColorStop(1, '#364156');
  } else {
    roadGrad.addColorStop(0, '#64748b');
    roadGrad.addColorStop(0.5, '#73839c');
    roadGrad.addColorStop(1, '#5b6b82');
  }
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, DOCK_TOP, LOGICAL_WIDTH, DOCK_BOTTOM - DOCK_TOP);

  // Raised 3D sidewalk curbs top & bottom of road
  ctx.fillStyle = isDark ? '#64748b' : '#e2e8f0';
  ctx.fillRect(0, DOCK_TOP, LOGICAL_WIDTH, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, DOCK_TOP + 4, LOGICAL_WIDTH, 2);

  ctx.fillStyle = isDark ? '#64748b' : '#cbd5e1';
  ctx.fillRect(0, DOCK_BOTTOM - 4, LOGICAL_WIDTH, 4);

  const filledCount = state.dock.filter((s) => s !== null).length;
  const dangerWarn = filledCount >= DOCK_SLOTS - 1;

  for (let i = 0; i < DOCK_SLOTS; i++) {
    const center = getDockSlotCenter(i);
    const slot = state.dock[i];

    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(-0.2); // Signature stylish angled parking bays

    // Subtle darkened asphalt bay pad
    drawRoundedRect(ctx, -23, -32, 46, 64, 11);
    ctx.fillStyle =
      dangerWarn && !slot
        ? `rgba(244, 63, 94, ${0.18 + Math.abs(Math.sin(visuals.pulseTime * 5.5)) * 0.18})`
        : 'rgba(15, 23, 42, 0.24)';
    ctx.fill();

    // Dashed crisp white bay border
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = dangerWarn ? '#fda4af' : 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // 3D yellow/white concrete wheel-stopper curb at top of each bay
    drawRoundedRect(ctx, -14, -29, 28, 4.5, 2);
    ctx.fillStyle = dangerWarn ? '#fb7185' : '#fde047';
    ctx.fill();

    if (!slot || slot.status === 'driving') {
      // Embossed 'P' parking icon
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.font = '900 19px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P', 0, 4);

      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText('P', 0, 2);
    } else {
      // Draw glossy parked toy vehicle with live seat indicators
      const w = 36;
      const h = slot.kind === 'bus' ? 58 : 50;
      drawToyVehicle(
        ctx,
        -w / 2,
        -h / 2 + 2,
        w,
        h,
        slot.color,
        'up',
        slot.kind,
        slot.capacity,
        slot.passengers,
        true,
        isDark,
      );
    }

    ctx.restore();
  }
}

function drawParkingLot(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  m: LotMetrics,
  visuals: BusJamVisuals,
  theme: ThemeTokens,
  isDark: boolean,
): void {
  // Perimeter exit road frame
  ctx.save();

  // Elevated concrete deck shadow
  drawRoundedRect(ctx, m.gridX - 11, m.gridY - 7, m.gridW + 22, m.gridH + 24, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();

  // Outer deck rim
  drawRoundedRect(ctx, m.gridX - 11, m.gridY - 11, m.gridW + 22, m.gridH + 22, 18);
  ctx.fillStyle = isDark ? '#334155' : '#94a3b8';
  ctx.fill();

  // Clean concrete interior deck
  const deckGrad = ctx.createLinearGradient(m.gridX, m.gridY, m.gridX, m.gridY + m.gridH);
  if (isDark) {
    deckGrad.addColorStop(0, '#243148');
    deckGrad.addColorStop(1, '#1b263b');
  } else {
    deckGrad.addColorStop(0, '#e2e8f0');
    deckGrad.addColorStop(1, '#cbd5e1');
  }
  drawRoundedRect(ctx, m.gridX - 7, m.gridY - 7, m.gridW + 14, m.gridH + 14, 14);
  ctx.fillStyle = deckGrad;
  ctx.fill();

  // Subtle painted parking stall lines & corner dots
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.25;
  for (let r = 1; r < state.rows; r++) {
    const y = m.gridY + r * m.cellSize;
    ctx.beginPath();
    ctx.setLineDash([4, 5]);
    ctx.moveTo(m.gridX + 2, y);
    ctx.lineTo(m.gridX + m.gridW - 2, y);
    ctx.stroke();
  }
  for (let c = 1; c < state.cols; c++) {
    const x = m.gridX + c * m.cellSize;
    ctx.beginPath();
    ctx.setLineDash([4, 5]);
    ctx.moveTo(x, m.gridY + 2);
    ctx.lineTo(x, m.gridY + m.gridH - 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Cute yellow/black corner safety bollards around the lot
  const corners: Array<[number, number]> = [
    [m.gridX - 10, m.gridY - 10],
    [m.gridX + m.gridW + 10, m.gridY - 10],
    [m.gridX - 10, m.gridY + m.gridH + 10],
    [m.gridX + m.gridW + 10, m.gridY + m.gridH + 10],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy + 1.5, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Sort vehicles top-to-bottom so 3D vertical extrusion overlaps naturally!
  const sortedLot = [...state.lot].sort((a, b) => a.row - b.row || a.col - b.col);

  for (const v of sortedLot) {
    const rect = getVehicleRect(v, m);
    let dx = 0;
    let dy = 0;

    // Active bump animation (tapped blocked vehicle lunges forward, blocker jiggles slightly!)
    const bump = visuals.bumps.find((b) => b.vehicleId === v.id);
    if (bump) {
      const mag = Math.sin(bump.progress * Math.PI) * 9;
      if (bump.dir === 'up') dy = -mag;
      else if (bump.dir === 'down') dy = mag;
      else if (bump.dir === 'left') dx = -mag;
      else if (bump.dir === 'right') dx = mag;
    } else {
      const hitAsBlocker = visuals.bumps.find((b) => b.blockerId === v.id && b.progress > 0.25);
      if (hitAsBlocker) {
        const jiggle = Math.sin((hitAsBlocker.progress - 0.25) * Math.PI * 2) * 3;
        if (hitAsBlocker.dir === 'up') dy = -jiggle;
        else if (hitAsBlocker.dir === 'down') dy = jiggle;
        else if (hitAsBlocker.dir === 'left') dx = -jiggle;
        else if (hitAsBlocker.dir === 'right') dx = jiggle;
      }
    }

    // Pulsing Hint Halo around recommended unblocked vehicle
    if (state.hintVehicleId === v.id) {
      const pulse = 0.5 + 0.5 * Math.sin(visuals.pulseTime * 8);
      ctx.save();
      drawRoundedRect(ctx, rect.x + dx - 5, rect.y + dy - 5, rect.w + 10, rect.h + 10, 14);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      ctx.stroke();
      ctx.restore();
    }

    drawToyVehicle(
      ctx,
      rect.x + dx,
      rect.y + dy,
      rect.w,
      rect.h,
      v.color,
      v.dir,
      v.kind,
      v.capacity,
      0,
      false,
      isDark,
    );
  }
}

/**
 * Renders a chunky, glossy 2.5D toy car or tour bus with:
 * - Soft ambient occlusion ground shadow
 * - 4 visible dark rubber tires
 * - Cute side wing mirrors
 * - 3D extruded lower chassis + gradient body + raised glossy roof
 * - Tinted front/rear windshields with diagonal glass reflections
 * - Warm glowing headlights & ruby taillights
 * - Embossed roof arrow (in lot) OR live seated passengers + remaining seats badge (in dock)
 */
function drawToyVehicle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: BusColorId,
  dir: Direction,
  kind: VehicleKind,
  capacity: number,
  passengers: number,
  parkedMode: boolean,
  isDark: boolean,
): void {
  const pal = TOY_PALETTE[color];
  const horizontal = dir === 'left' || dir === 'right';
  const extrudeY = 4.5; // 3D vertical thickness illusion

  ctx.save();

  // 1. Soft directional ground shadow
  drawRoundedRect(ctx, x + 2, y + extrudeY + 2.5, w, h - 1, 11);
  ctx.fillStyle = isDark ? 'rgba(0,0,0,0.42)' : 'rgba(15,23,42,0.24)';
  ctx.fill();

  // 2. Four dark rubber wheels protruding slightly from sides
  ctx.fillStyle = '#1e293b';
  if (horizontal) {
    const wheelW = kind === 'bus' ? 12 : 10;
    const wheelH = 4;
    const w1 = x + w * 0.18;
    const w2 = x + w * 0.82 - wheelW;
    drawRoundedRect(ctx, w1, y - 2, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, w2, y - 2, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, w1, y + h - 2, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, w2, y + h - 2, wheelW, wheelH, 2);
    ctx.fill();
  } else {
    const wheelW = 4;
    const wheelH = kind === 'bus' ? 12 : 10;
    const w1 = y + h * 0.18;
    const w2 = y + h * 0.82 - wheelH;
    drawRoundedRect(ctx, x - 2, w1, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, x - 2, w2, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 2, w1, wheelW, wheelH, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 2, w2, wheelW, wheelH, 2);
    ctx.fill();
  }

  // 3. Cute wing mirrors near the front windshield
  ctx.fillStyle = pal.side;
  if (dir === 'up') {
    drawRoundedRect(ctx, x - 3, y + 11, 4, 5, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 1, y + 11, 4, 5, 2);
    ctx.fill();
  } else if (dir === 'down') {
    drawRoundedRect(ctx, x - 3, y + h - 17, 4, 5, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 1, y + h - 17, 4, 5, 2);
    ctx.fill();
  } else if (dir === 'left') {
    drawRoundedRect(ctx, x + 11, y - 3, 5, 4, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + 11, y + h - 1, 5, 4, 2);
    ctx.fill();
  } else {
    drawRoundedRect(ctx, x + w - 16, y - 3, 5, 4, 2);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 16, y + h - 1, 5, 4, 2);
    ctx.fill();
  }

  // 4. 3D Extruded lower chassis skirt
  drawRoundedRect(ctx, x, y + extrudeY - 1, w, h - extrudeY + 2, 10);
  ctx.fillStyle = pal.rim;
  ctx.fill();

  drawRoundedRect(ctx, x + 1, y + extrudeY - 2, w - 2, h - extrudeY + 1, 9.5);
  ctx.fillStyle = pal.side;
  ctx.fill();

  // 5. Main upper vehicle body with glossy top-left gradient
  const bodyH = h - extrudeY;
  const bodyGrad = ctx.createLinearGradient(x, y, x + w, y + bodyH);
  bodyGrad.addColorStop(0, pal.roof);
  bodyGrad.addColorStop(0.55, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  drawRoundedRect(ctx, x + 1, y, w - 2, bodyH + 1, 9.5);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Crisp top specular rim stroke
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 6. Headlights (warm cream/yellow) & Taillights (ruby red)
  drawLights(ctx, x, y, w, bodyH, dir);

  // 7. Tinted curved Front Windshield + Rear Window with glass shine
  drawWindshields(ctx, x, y, w, bodyH, dir, kind);

  // 8. Raised 3D Cabin Roof Panel
  const frontPad = kind === 'bus' ? 14 : 16;
  const backPad = kind === 'bus' ? 9 : 11;
  const sidePad = 5.5;

  let rx: number;
  let ry: number;
  let rw: number;
  let rh: number;

  if (dir === 'up') {
    rx = x + sidePad;
    ry = y + frontPad;
    rw = Math.max(12, w - sidePad * 2);
    rh = Math.max(12, bodyH - frontPad - backPad);
  } else if (dir === 'down') {
    rx = x + sidePad;
    ry = y + backPad;
    rw = Math.max(12, w - sidePad * 2);
    rh = Math.max(12, bodyH - frontPad - backPad);
  } else if (dir === 'left') {
    rx = x + frontPad;
    ry = y + sidePad;
    rw = Math.max(12, w - frontPad - backPad);
    rh = Math.max(12, bodyH - sidePad * 2);
  } else {
    rx = x + backPad;
    ry = y + sidePad;
    rw = Math.max(12, w - frontPad - backPad);
    rh = Math.max(12, bodyH - sidePad * 2);
  }

  // Roof bevel shadow
  drawRoundedRect(ctx, rx, ry + 1.5, rw, rh, 6);
  ctx.fillStyle = pal.side;
  ctx.fill();

  // Glossy roof surface
  const roofGrad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
  roofGrad.addColorStop(0, pal.highlight);
  roofGrad.addColorStop(0.28, pal.roof);
  roofGrad.addColorStop(1, pal.main);
  drawRoundedRect(ctx, rx, ry, rw, rh, 6);
  ctx.fillStyle = roofGrad;
  ctx.fill();

  // Subtle bus side window ticks along roof edge
  if (kind === 'bus' && !parkedMode) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    if (horizontal) {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const sx = rx + 4 + (i * (rw - 12)) / (count - 1);
        ctx.fillRect(sx, y + 2, 5, 2.2);
        ctx.fillRect(sx, y + bodyH - 3.5, 5, 2.2);
      }
    } else {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const sy = ry + 4 + (i * (rh - 12)) / (count - 1);
        ctx.fillRect(x + 2, sy, 2.2, 5);
        ctx.fillRect(x + w - 4.2, sy, 2.2, 5);
      }
    }
  }

  const cx = rx + rw / 2;
  const cy = ry + rh / 2;

  if (parkedMode) {
    // Parked in waiting bay: show cute seat dots filling up + bold remaining-seats badge!
    const seatsLeft = Math.max(0, capacity - passengers);

    // Bold dark pill badge with crisp remaining count (inspired by screenshot's bold roof number!)
    drawRoundedRect(ctx, cx - 11, cy - 11, 22, 16, 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(seatsLeft), cx, cy - 2.5);

    // Cute seat dots row(s) below the badge showing boarded passengers!
    const cols = capacity <= 4 ? 4 : 3;
    const rows = Math.ceil(capacity / cols);
    const dotSpacing = 6;
    const startY = cy + 9;
    for (let s = 0; s < capacity; s++) {
      const r = Math.floor(s / cols);
      const c = s % cols;
      const dx = (c - (cols - 1) / 2) * dotSpacing;
      const dy = startY + r * 5.2;
      const filled = s < passengers;
      ctx.beginPath();
      ctx.arc(cx + dx, dy, filled ? 2.4 : 1.9, 0, Math.PI * 2);
      ctx.fillStyle = filled ? '#ffffff' : 'rgba(15,23,42,0.34)';
      ctx.fill();
    }
  } else {
    // In parking lot: crisp embossed white directional arrow on roof
    drawEmbossedRoofArrow(ctx, cx, cy, dir, Math.min(rw, rh) * 0.42);

    // Cute seat-capacity badge tucked cleanly at the rear corner
    const badgeX = x + w - 10;
    const badgeY = y + bodyH - 9;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(capacity), badgeX, badgeY + 0.5);
  }

  ctx.restore();
}

function drawLights(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dir: Direction,
): void {
  const head = '#fef9c3';
  const tail = '#fb7185';
  if (dir === 'up') {
    ctx.fillStyle = head;
    drawRoundedRect(ctx, x + 5, y + 1, 7, 3, 1.5);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 12, y + 1, 7, 3, 1.5);
    ctx.fill();
    ctx.fillStyle = tail;
    drawRoundedRect(ctx, x + 6, y + h - 3.5, 6, 2.5, 1);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 12, y + h - 3.5, 6, 2.5, 1);
    ctx.fill();
  } else if (dir === 'down') {
    ctx.fillStyle = head;
    drawRoundedRect(ctx, x + 5, y + h - 3.5, 7, 3, 1.5);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 12, y + h - 3.5, 7, 3, 1.5);
    ctx.fill();
    ctx.fillStyle = tail;
    drawRoundedRect(ctx, x + 6, y + 1, 6, 2.5, 1);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 12, y + 1, 6, 2.5, 1);
    ctx.fill();
  } else if (dir === 'left') {
    ctx.fillStyle = head;
    drawRoundedRect(ctx, x + 1.5, y + 5, 3, 7, 1.5);
    ctx.fill();
    drawRoundedRect(ctx, x + 1.5, y + h - 12, 3, 7, 1.5);
    ctx.fill();
    ctx.fillStyle = tail;
    drawRoundedRect(ctx, x + w - 4, y + 6, 2.5, 6, 1);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 4, y + h - 12, 2.5, 6, 1);
    ctx.fill();
  } else {
    ctx.fillStyle = head;
    drawRoundedRect(ctx, x + w - 4.5, y + 5, 3, 7, 1.5);
    ctx.fill();
    drawRoundedRect(ctx, x + w - 4.5, y + h - 12, 3, 7, 1.5);
    ctx.fill();
    ctx.fillStyle = tail;
    drawRoundedRect(ctx, x + 1.5, y + 6, 2.5, 6, 1);
    ctx.fill();
    drawRoundedRect(ctx, x + 1.5, y + h - 12, 2.5, 6, 1);
    ctx.fill();
  }
}

function drawWindshields(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dir: Direction,
  kind: VehicleKind,
): void {
  const drawGlass = (gx: number, gy: number, gw: number, gh: number) => {
    const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#0f172a');
    grad.addColorStop(1, '#1e293b');
    drawRoundedRect(ctx, gx, gy, gw, gh, 3.5);
    ctx.fillStyle = grad;
    ctx.fill();

    // Diagonal glass reflection shine
    ctx.save();
    ctx.beginPath();
    drawRoundedRect(ctx, gx, gy, gw, gh, 3.5);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(gx + gw * 0.15, gy);
    ctx.lineTo(gx + gw * 0.42, gy);
    ctx.lineTo(gx + gw * 0.18, gy + gh);
    ctx.lineTo(gx - gw * 0.05, gy + gh);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const frontD = kind === 'bus' ? 8.5 : 9.5;
  const rearD = 5;

  if (dir === 'up') {
    drawGlass(x + 5, y + 5, w - 10, frontD);
    drawGlass(x + 7, y + h - 9.5, w - 14, rearD);
  } else if (dir === 'down') {
    drawGlass(x + 5, y + h - 5 - frontD, w - 10, frontD);
    drawGlass(x + 7, y + 4.5, w - 14, rearD);
  } else if (dir === 'left') {
    drawGlass(x + 5, y + 5, frontD, h - 10);
    drawGlass(x + w - 9.5, y + 7, rearD, h - 14);
  } else {
    drawGlass(x + w - 5 - frontD, y + 5, frontD, h - 10);
    drawGlass(x + 4.5, y + 7, rearD, h - 14);
  }
}

function drawEmbossedRoofArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: Direction,
  size: number,
): void {
  const s = clamp(size, 6.5, 11.5);
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'right') ctx.rotate(Math.PI / 2);
  else if (dir === 'down') ctx.rotate(Math.PI);
  else if (dir === 'left') ctx.rotate(-Math.PI / 2);

  const traceArrow = () => {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.88, -s * 0.02);
    ctx.lineTo(s * 0.36, -s * 0.02);
    ctx.lineTo(s * 0.36, s);
    ctx.lineTo(-s * 0.36, s);
    ctx.lineTo(-s * 0.36, -s * 0.02);
    ctx.lineTo(-s * 0.88, -s * 0.02);
    ctx.closePath();
  };

  // Soft dark emboss shadow
  ctx.save();
  ctx.translate(0, 1.5);
  traceArrow();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.fill();
  ctx.restore();

  // Crisp bright white arrow
  traceArrow();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

function drawBottomControls(
  ctx: CanvasRenderingContext2D,
  theme: ThemeTokens,
  state: BusJamState,
  isDark: boolean,
): void {
  for (const btn of ACTION_BUTTONS) {
    const isHintActive = btn.id === 'hint' && Boolean(state.hintVehicleId);
    ctx.save();

    // 3D Tactile bottom button lip
    drawRoundedRect(ctx, btn.x, btn.y + 3.5, btn.w, btn.h, 13);
    ctx.fillStyle = isHintActive
      ? '#0891b2'
      : isDark
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(100,116,139,0.4)';
    ctx.fill();

    // Top button face
    const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    if (isHintActive) {
      grad.addColorStop(0, '#22d3ee');
      grad.addColorStop(1, '#06b6d4');
    } else if (isDark) {
      grad.addColorStop(0, '#253352');
      grad.addColorStop(1, '#1a2540');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#f1f5f9');
    }
    drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 13);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = isHintActive
      ? '#a5f3fc'
      : isDark
        ? 'rgba(255,255,255,0.14)'
        : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = isHintActive ? '#082f49' : theme.text;
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);
    ctx.restore();
  }
}

export function getToyHighlightColor(color: BusColorId): string {
  return TOY_PALETTE[color].roof ?? BUS_COLORS[color].roof;
}
