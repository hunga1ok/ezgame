import type { ThemeTokens } from '@ezgame/core';
import { clamp, drawRoundedRect, easeOutCubic, lerp, type ParticleSystem } from '@ezgame/kit';
import {
  DOCK_SLOTS,
  type BusColorId,
  type BusJamState,
  type Direction,
  type LotVehicle,
  type VehicleKind,
} from './state.js';
import {
  drawDetailedVehicle,
  getVehicleAccentColor,
  VEHICLE_PAINT,
} from './vehicle-assets.js';

export const LOGICAL_WIDTH = 390;
export const LOGICAL_HEIGHT = 700;

// Zone bounds (leaving 0..84 clear for Safe-Area top HUD bar)
const PLAZA_TOP = 84;
const PLAZA_BOTTOM = 216;
const DOCK_TOP = 216;
const DOCK_BOTTOM = 314;
const LOT_AREA_TOP = 322;
const LOT_AREA_BOTTOM = 636;
const BOTTOM_BAR_Y = 648;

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

export function computeLotMetrics(rows: number, cols: number): LotMetrics {
  const maxW = 330;
  const maxH = LOT_AREA_BOTTOM - LOT_AREA_TOP - 26;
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
  const pad = 3;
  const horizontal = v.dir === 'left' || v.dir === 'right';
  const x = m.gridX + v.col * m.cellSize + pad;
  const y = m.gridY + v.row * m.cellSize + pad;
  const w = (horizontal ? v.length : 1) * m.cellSize - pad * 2;
  const h = (horizontal ? 1 : v.length) * m.cellSize - pad * 2;
  return { x, y, w, h };
}

/** Width & length in canonical UP-facing coordinates for each vehicle class inside the lot */
function getLotChassisDimensions(v: LotVehicle, m: LotMetrics): { chassisW: number; chassisH: number } {
  const widthFactor =
    v.kind === 'sedan' ? 0.78 : v.kind === 'suv' ? 0.88 : v.kind === 'minibus' ? 0.88 : 0.92;
  const chassisW = Math.max(26, m.cellSize * widthFactor);
  const chassisH = Math.max(46, v.length * m.cellSize - 8);
  return { chassisW, chassisH };
}

/** Distinct parked dimensions in the angled 'P' waiting bays so 4/8/16/32 classes are visually unmistakable */
function getDockChassisDimensions(kind: VehicleKind): { chassisW: number; chassisH: number } {
  switch (kind) {
    case 'sedan':
      return { chassisW: 30, chassisH: 48 };
    case 'suv':
      return { chassisW: 34, chassisH: 52 };
    case 'minibus':
      return { chassisW: 35, chassisH: 60 };
    case 'coach':
      return { chassisW: 37, chassisH: 68 };
  }
}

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

// Grand curved plaza walkway path supporting a dense 2-abreast passenger crowd!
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

/**
 * Computes 2-abreast crowd slot position along the winding plaza track so dense
 * 60–110 passenger levels look lush and vibrant like top-chart Bus Jam games!
 */
function getCrowdSlotPosition(index: number): { x: number; y: number } {
  const row = Math.floor(index / 2);
  const lane = index % 2 === 0 ? -5.2 : 5.2;
  const spacing = 12.2;
  const dist = Math.min(QUEUE_TOTAL_LENGTH, row * spacing);
  const sample = samplePolyline(QUEUE_PATH_SMOOTH, QUEUE_TOTAL_LENGTH > 0 ? dist / QUEUE_TOTAL_LENGTH : 0);
  // Perpendicular normal vector for side-by-side 2-abreast rows
  const nx = -Math.sin(sample.angle);
  const ny = Math.cos(sample.angle);
  return {
    x: sample.x + nx * lane,
    y: sample.y + ny * lane,
  };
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

  // 1. TOP BOARDING PLAZA & DENSE 2-ABREAST CROWD QUEUE
  drawBoardingPlaza(ctx, state, visuals, theme, isDark);

  // 2. MIDDLE ASPHALT ROAD & 5 ANGLED 'P' WAITING BAYS
  drawWaitingDock(ctx, state, visuals, isDark);

  // 3. BOTTOM PARKING DECK & DETAILED 4/8/16/32 VEHICLES
  const metrics = computeLotMetrics(state.rows, state.cols);
  drawParkingLot(ctx, state, metrics, visuals, theme, isDark);

  // 4. ANIMATED DRIVING VEHICLES (lot -> perimeter road -> dock)
  for (const anim of visuals.driving) {
    const eased = easeOutCubic(anim.progress);
    const pos = samplePolyline(anim.waypoints, eased);
    const dims = getDockChassisDimensions(anim.kind);
    drawDetailedVehicle(
      ctx,
      pos.x,
      pos.y,
      dims.chassisW,
      dims.chassisH,
      anim.color,
      anim.kind,
      anim.angle,
      {
        capacity: anim.capacity,
        parkedMode: false,
        isDark,
      },
    );
  }

  // 5. ANIMATED DEPARTING FULL VEHICLES (zooming off right with glowing headlights!)
  for (const dep of visuals.departing) {
    ctx.save();
    ctx.globalAlpha = dep.alpha;
    const dims = getDockChassisDimensions(dep.kind);
    drawDetailedVehicle(
      ctx,
      dep.x,
      dep.y,
      dims.chassisW,
      dims.chassisH,
      dep.color,
      dep.kind,
      dep.angle,
      {
        capacity: dep.capacity,
        passengers: dep.capacity,
        parkedMode: false,
        isDark,
        showHeadlightBeams: true,
      },
    );
    ctx.restore();
  }

  // 6. ANIMATED BOARDING PASSENGER RUNNERS
  for (const run of visuals.runners) {
    const t = easeOutCubic(run.progress);
    const rx = lerp(run.fromX, run.toX, t);
    const ry = lerp(run.fromY, run.toY, t) - Math.sin(t * Math.PI) * 18;
    drawGlossyPassenger(ctx, rx, ry, run.color, 1.05);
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

    drawRoundedRect(ctx, 50, 286, 290, 128, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill();

    drawRoundedRect(ctx, 50, 280, 290, 128, 22);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#22c55e';
    ctx.font = '900 24px system-ui, -apple-system, sans-serif';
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

  // Stylized multi-lobe 3D bushes flanking plaza
  drawStylizedBush(ctx, 26, 146, 16);
  drawStylizedBush(ctx, 18, 114, 11);
  drawStylizedBush(ctx, LOGICAL_WIDTH - 26, 146, 16);
  drawStylizedBush(ctx, LOGICAL_WIDTH - 18, 114, 11);

  // 3D Raised Wide Curved Walkway Track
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

  ctx.save();
  ctx.translate(0, 4);
  traceTrack();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 38;
  ctx.stroke();
  ctx.restore();

  traceTrack();
  ctx.strokeStyle = isDark ? '#64748b' : '#ffffff';
  ctx.lineWidth = 36;
  ctx.stroke();

  traceTrack();
  ctx.strokeStyle = isDark ? '#334155' : '#94a3b8';
  ctx.lineWidth = 30;
  ctx.stroke();

  traceTrack();
  ctx.strokeStyle = isDark ? '#475569' : '#cbd5e1';
  ctx.lineWidth = 25;
  ctx.stroke();
  ctx.restore();

  // 3D Boarding Gate Pillars & Crosswalk
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  for (let i = -2; i <= 2; i++) {
    ctx.fillRect(GATE_POINT.x + i * 7 - 2, PLAZA_BOTTOM - 5, 4, 8);
  }
  for (const gx of [GATE_POINT.x - 21, GATE_POINT.x + 21]) {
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

  // Draw dense 2-abreast waiting crowd back-to-front (up to 76 visible passengers!)
  const maxVisible = Math.min(state.queue.length, 76);
  for (let i = maxVisible - 1; i >= 0; i--) {
    const color = state.queue[i]!;
    const pos = getCrowdSlotPosition(i);
    const isFront = i === 0;
    const bob = i < 6 ? Math.sin(visuals.pulseTime * 7 - i * 0.65) * (isFront ? 2.2 : 0.9) : 0;

    if (isFront) {
      ctx.save();
      const pulseR = 10.5 + Math.sin(visuals.pulseTime * 6.5) * 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + 2, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = VEHICLE_PAINT[color].highlight;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.restore();
    }

    drawGlossyPassenger(ctx, pos.x, pos.y + bob, color, isFront ? 1.02 : 0.82);
  }

  // Glossy Level & Passenger Count pills flanking the gate
  const badgeY = PLAZA_BOTTOM - 29;
  drawStatusPill(ctx, 12, badgeY, 78, 24, `LEVEL ${state.level}`, theme.accent, isDark);
  drawStatusPill(
    ctx,
    LOGICAL_WIDTH - 102,
    badgeY,
    90,
    24,
    `👥 ${state.queue.length} khách`,
    theme.text,
    isDark,
  );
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
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + r * 0.48, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  const lobes: Array<[number, number, number]> = [
    [-r * 0.55, r * 0.1, r * 0.68],
    [r * 0.55, r * 0.1, r * 0.68],
    [0, -r * 0.2, r * 0.85],
  ];

  ctx.fillStyle = '#15803d';
  for (const [ox, oy, lr] of lobes) {
    ctx.beginPath();
    ctx.arc(x + ox, y + oy + 2, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#22c55e';
  for (const [ox, oy, lr] of lobes) {
    ctx.beginPath();
    ctx.arc(x + ox, y + oy, lr * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.42, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 0.35, y - r * 0.14, r * 0.24, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGlossyPassenger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: BusColorId,
  scale = 1,
): void {
  const pal = VEHICLE_PAINT[color];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 5.2, 6.4, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.rim;
  ctx.beginPath();
  ctx.ellipse(0, 2, 6.8, 4.9, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyGrad = ctx.createRadialGradient(-2, -1, 1, 0, 1, 7.5);
  bodyGrad.addColorStop(0, pal.roof);
  bodyGrad.addColorStop(0.65, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0.9, 6.1, 4.3, 0, 0, Math.PI * 2);
  ctx.fill();

  const headGrad = ctx.createRadialGradient(-1.6, -4.2, 0.8, 0, -2.7, 4.6);
  headGrad.addColorStop(0, pal.highlight);
  headGrad.addColorStop(0.45, pal.roof);
  headGrad.addColorStop(1, pal.side);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, -2.7, 4.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-1.4, -4, 1.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawWaitingDock(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  visuals: BusJamVisuals,
  isDark: boolean,
): void {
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
    ctx.rotate(-0.2);

    drawRoundedRect(ctx, -23, -34, 46, 68, 11);
    ctx.fillStyle =
      dangerWarn && !slot
        ? `rgba(244, 63, 94, ${0.18 + Math.abs(Math.sin(visuals.pulseTime * 5.5)) * 0.18})`
        : 'rgba(15, 23, 42, 0.24)';
    ctx.fill();

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = dangerWarn ? '#fda4af' : 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // 3D yellow concrete wheel-stopper curb at top of each bay
    drawRoundedRect(ctx, -14, -31, 28, 4.5, 2);
    ctx.fillStyle = dangerWarn ? '#fb7185' : '#fde047';
    ctx.fill();

    if (!slot || slot.status === 'driving') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.font = '900 19px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P', 0, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText('P', 0, 2);
    }
    ctx.restore();

    // Render parked detailed vehicle cleanly at the same sleek bay angle!
    if (slot && slot.status === 'parked') {
      const dims = getDockChassisDimensions(slot.kind);
      drawDetailedVehicle(
        ctx,
        center.x,
        center.y + 2,
        dims.chassisW,
        dims.chassisH,
        slot.color,
        slot.kind,
        -Math.PI / 2 - 0.2,
        {
          capacity: slot.capacity,
          passengers: slot.passengers,
          parkedMode: true,
          isDark,
        },
      );
    }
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
  ctx.save();

  drawRoundedRect(ctx, m.gridX - 11, m.gridY - 7, m.gridW + 22, m.gridH + 24, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();

  drawRoundedRect(ctx, m.gridX - 11, m.gridY - 11, m.gridW + 22, m.gridH + 22, 18);
  ctx.fillStyle = isDark ? '#334155' : '#94a3b8';
  ctx.fill();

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

  const sortedLot = [...state.lot].sort((a, b) => a.row - b.row || a.col - b.col);

  for (const v of sortedLot) {
    const rect = getVehicleRect(v, m);
    let dx = 0;
    let dy = 0;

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

    if (state.hintVehicleId === v.id) {
      const pulse = 0.5 + 0.5 * Math.sin(visuals.pulseTime * 8);
      ctx.save();
      drawRoundedRect(ctx, rect.x + dx - 4, rect.y + dy - 4, rect.w + 8, rect.h + 8, 13);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      ctx.stroke();
      ctx.restore();
    }

    const dims = getLotChassisDimensions(v, m);
    drawDetailedVehicle(
      ctx,
      rect.x + rect.w / 2 + dx,
      rect.y + rect.h / 2 + dy,
      dims.chassisW,
      dims.chassisH,
      v.color,
      v.kind,
      dirToAngle(v.dir),
      {
        capacity: v.capacity,
        dirForArrow: v.dir,
        parkedMode: false,
        isDark,
      },
    );
  }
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

    drawRoundedRect(ctx, btn.x, btn.y + 3.5, btn.w, btn.h, 13);
    ctx.fillStyle = isHintActive
      ? '#0891b2'
      : isDark
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(100,116,139,0.4)';
    ctx.fill();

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
  return getVehicleAccentColor(color);
}
