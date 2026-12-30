import type { ThemeTokens } from '@ezgame/core';
import { clamp, drawRoundedRect, easeOutCubic, lerp, type ParticleSystem } from '@ezgame/kit';
import {
  DOCK_SLOTS,
  getDockedByIndex,
  VIP_SLOT_INDEX,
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

// Zone bounds (leaving 0..80 clear for Safe-Area top HUD bar)
const PLAZA_TOP = 80;
const PLAZA_BOTTOM = 216;
const DOCK_TOP = 216;
const DOCK_BOTTOM = 312;
const LOT_AREA_TOP = 318;
const LOT_AREA_BOTTOM = 632;
const BOOSTER_BAR_Y = 640;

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
  isVip: boolean;
  isAirlift: boolean;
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
  vy: number;
  angle: number;
  alpha: number;
}

export interface BumpAnim {
  vehicleId: string;
  blockerId?: string;
  dir: Direction;
  maxBumpPx: number;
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

export interface ToastMessage {
  text: string;
  life: number;
  maxLife: number;
}

export interface BusJamVisuals {
  driving: DrivingAnim[];
  departing: DepartingAnim[];
  bumps: BumpAnim[];
  runners: BoardingRunner[];
  /** Per-slot boarding bounce scale (indices 0..5) */
  slotScales: number[];
  toast: ToastMessage | null;
  showHelp: boolean;
  tutorialTargetId: string | null;
  levelClearTimer: number;
  pulseTime: number;
  shakeTime: number;
  shakeIntensity: number;
}

export type CanvasControlId =
  | 'booster-shuffle'
  | 'booster-flip'
  | 'booster-vip'
  | 'booster-hint'
  | 'cancel-booster'
  | 'help'
  | 'reset-level'
  | 'modal-close-help'
  | 'jam-shuffle'
  | 'jam-vip'
  | 'jam-giveup';

export interface HitRect {
  id: CanvasControlId;
  x: number;
  y: number;
  w: number;
  h: number;
}

const BOOSTER_BUTTONS: ReadonlyArray<{
  id: 'booster-shuffle' | 'booster-flip' | 'booster-vip' | 'booster-hint';
  icon: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  gradTop: string;
  gradBot: string;
  lip: string;
  border: string;
}> = [
  {
    id: 'booster-shuffle',
    icon: '🔀',
    label: 'Đảo Khách',
    x: 10,
    y: BOOSTER_BAR_Y,
    w: 90,
    h: 48,
    gradTop: '#6366f1',
    gradBot: '#4f46e5',
    lip: '#312e81',
    border: '#a5b4fc',
  },
  {
    id: 'booster-flip',
    icon: '🔄',
    label: 'Đảo Hướng',
    x: 105,
    y: BOOSTER_BAR_Y,
    w: 90,
    h: 48,
    gradTop: '#f59e0b',
    gradBot: '#ea580c',
    lip: '#9a3412',
    border: '#fde68a',
  },
  {
    id: 'booster-vip',
    icon: '🚁',
    label: 'Cứu VIP',
    x: 200,
    y: BOOSTER_BAR_Y,
    w: 90,
    h: 48,
    gradTop: '#10b981',
    gradBot: '#0d9488',
    lip: '#115e59',
    border: '#6ee7b7',
  },
  {
    id: 'booster-hint',
    icon: '💡',
    label: 'Gợi Ý',
    x: 295,
    y: BOOSTER_BAR_Y,
    w: 85,
    h: 48,
    gradTop: '#06b6d4',
    gradBot: '#0284c7',
    lip: '#075985',
    border: '#a5f3fc',
  },
];

// Compact utility icons tucked cleanly into the plaza corners
const HELP_BTN_RECT: HitRect = { id: 'help', x: 88, y: PLAZA_BOTTOM - 29, w: 24, h: 24 };
const RESET_BTN_RECT: HitRect = { id: 'reset-level', x: 116, y: PLAZA_BOTTOM - 29, w: 24, h: 24 };
const CANCEL_BOOSTER_RECT: HitRect = { id: 'cancel-booster', x: 334, y: DOCK_TOP - 12, w: 28, h: 22 };

export function computeLotMetrics(rows: number, cols: number): LotMetrics {
  const maxW = 332;
  const maxH = LOT_AREA_BOTTOM - LOT_AREA_TOP - 22;
  const cellSize = Math.floor(Math.min(maxW / cols, maxH / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const gridX = Math.round((LOGICAL_WIDTH - gridW) / 2);
  const gridY = Math.round(LOT_AREA_TOP + (LOT_AREA_BOTTOM - LOT_AREA_TOP - gridH) / 2);
  return { gridX, gridY, gridW, gridH, cellSize };
}

/**
 * 6 angled parking bays: 5 regular 'P' slots (0..4) + 1 Golden VIP slot (5) on the right!
 */
export function getDockSlotCenter(slotIndex: number): { x: number; y: number } {
  const totalBays = DOCK_SLOTS + 1; // 5 regular + 1 VIP
  const spacing = 58;
  const startX = LOGICAL_WIDTH / 2 - ((totalBays - 1) * spacing) / 2;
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

function getLotChassisDimensions(v: LotVehicle, m: LotMetrics): { chassisW: number; chassisH: number } {
  const widthFactor =
    v.kind === 'sedan' ? 0.78 : v.kind === 'suv' ? 0.88 : v.kind === 'minibus' ? 0.88 : 0.92;
  const chassisW = Math.max(26, m.cellSize * widthFactor);
  const chassisH = Math.max(46, v.length * m.cellSize - 8);
  return { chassisW, chassisH };
}

function getDockChassisDimensions(kind: VehicleKind): { chassisW: number; chassisH: number } {
  switch (kind) {
    case 'sedan':
      return { chassisW: 27, chassisH: 46 };
    case 'suv':
      return { chassisW: 30, chassisH: 50 };
    case 'minibus':
      return { chassisW: 31, chassisH: 58 };
    case 'coach':
      return { chassisW: 33, chassisH: 64 };
  }
}

export function buildDriveWaypoints(
  v: LotVehicle,
  slotIndex: number,
  m: LotMetrics,
  isAirlift = false,
): Array<{ x: number; y: number }> {
  const rect = getVehicleRect(v, m);
  const start = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const target = getDockSlotCenter(slotIndex);

  if (isAirlift) {
    return [start, target];
  }

  const leftRoad = Math.max(15, m.gridX - 17);
  const rightRoad = Math.min(LOGICAL_WIDTH - 15, m.gridX + m.gridW + 17);
  const topRoad = DOCK_BOTTOM - 6;
  const bottomRoad = Math.min(LOT_AREA_BOTTOM - 4, m.gridY + m.gridH + 14);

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

  return smoothCornerPolyline(raw, 15);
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

export function getActiveModalButtons(state: BusJamState, visuals: BusJamVisuals): HitRect[] {
  if (visuals.showHelp) {
    return [{ id: 'modal-close-help', x: 75, y: 454, w: 240, h: 42 }];
  }
  if (state.status === 'jammed') {
    const btns: HitRect[] = [];
    let curY = 382;
    if (state.boosters.shuffle > 0) {
      btns.push({ id: 'jam-shuffle', x: 70, y: curY, w: 250, h: 40 });
      curY += 48;
    }
    if (state.boosters.vip > 0 && state.vipSlot === null) {
      btns.push({ id: 'jam-vip', x: 70, y: curY, w: 250, h: 40 });
      curY += 48;
    }
    btns.push({ id: 'jam-giveup', x: 70, y: curY, w: 250, h: 38 });
    return btns;
  }
  return [];
}

export function hitTestControl(
  x: number,
  y: number,
  state: BusJamState,
  visuals: BusJamVisuals,
): CanvasControlId | null {
  const modalBtns = getActiveModalButtons(state, visuals);
  if (modalBtns.length > 0) {
    for (const b of modalBtns) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return null;
  }

  if (state.activeBooster) {
    const c = CANCEL_BOOSTER_RECT;
    if (x >= c.x - 4 && x <= c.x + c.w + 4 && y >= c.y - 4 && y <= c.y + c.h + 4) {
      return c.id;
    }
  }

  for (const r of [HELP_BTN_RECT, RESET_BTN_RECT]) {
    if (x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 3 && y <= r.y + r.h + 3) {
      return r.id;
    }
  }

  for (const btn of BOOSTER_BUTTONS) {
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      return btn.id;
    }
  }

  return null;
}

/**
 * Single continuous, monotonic U-arch stadium walkway spline from the central boarding gate
 * sweeping smoothly up the right wing, across the upper arch, and down the left wing.
 * Guarantees 100% continuous visual queue order (zero left/right teleporting, zero HUD clipping).
 */
const STADIUM_CONTROL_POINTS: Array<{ x: number; y: number }> = [
  { x: 195, y: 206 },
  { x: 195, y: 184 },
  { x: 242, y: 178 },
  { x: 296, y: 162 },
  { x: 320, y: 134 },
  { x: 298, y: 108 },
  { x: 245, y: 102 },
  { x: 195, y: 100 },
  { x: 145, y: 102 },
  { x: 92, y: 108 },
  { x: 70, y: 134 },
  { x: 94, y: 162 },
  { x: 142, y: 178 },
];

const STADIUM_PATH = smoothCornerPolyline(STADIUM_CONTROL_POINTS, 22);
const STADIUM_TOTAL_LEN = (() => {
  let len = 0;
  for (let i = 0; i < STADIUM_PATH.length - 1; i++) {
    len += Math.hypot(
      STADIUM_PATH[i + 1]!.x - STADIUM_PATH[i]!.x,
      STADIUM_PATH[i + 1]!.y - STADIUM_PATH[i]!.y,
    );
  }
  return len;
})();

const TRACK_ROW_SPACING = 11.4;
const MAX_TRACK_ROWS = Math.floor((STADIUM_TOTAL_LEN - 26) / TRACK_ROW_SPACING);
const MAX_VISIBLE_CROWD = 3 + MAX_TRACK_ROWS * 3; // 3 funneling at gate + 3-abreast rows along full spline

function sampleStadiumAtDist(dist: number): { x: number; y: number; angle: number } {
  const t = STADIUM_TOTAL_LEN > 0 ? clamp(dist / STADIUM_TOTAL_LEN, 0, 1) : 0;
  return samplePolyline(STADIUM_PATH, t);
}

/**
 * Maps queue index `i` monotonically along the single continuous stadium walkway:
 * - Indices 0..2 funnel cleanly in staggered single/double file into the central gate
 * - Indices 3+ form tidy 3-abreast rows evenly spaced along arc-length inside the curb rails
 */
function getContinuousCrowdPos(index: number): { x: number; y: number; scale: number } | null {
  if (index === 0) return { x: GATE_POINT.x, y: GATE_POINT.y - 3, scale: 1.02 };
  if (index === 1) return { x: GATE_POINT.x - 6, y: GATE_POINT.y - 12, scale: 0.94 };
  if (index === 2) return { x: GATE_POINT.x + 6, y: GATE_POINT.y - 14, scale: 0.92 };

  const adj = index - 3;
  const row = Math.floor(adj / 3);
  if (row >= MAX_TRACK_ROWS) return null; // Overflow shown cleanly as "+N" tail pill instead of piling up

  const lane = (adj % 3) - 1; // -1 (inner), 0 (center), +1 (outer)
  const dist = 26 + row * TRACK_ROW_SPACING;
  const sample = sampleStadiumAtDist(dist);
  const nx = -Math.sin(sample.angle);
  const ny = Math.cos(sample.angle);
  const laneSpread = 9.2;

  return {
    x: sample.x + nx * lane * laneSpread,
    y: sample.y + ny * lane * laneSpread,
    scale: 0.8,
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
    bgGrad.addColorStop(0.45, '#dfe5f0');
    bgGrad.addColorStop(1, '#cfd6e4');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(-10, -10, LOGICAL_WIDTH + 20, LOGICAL_HEIGHT + 20);

  // 1. TOP HORSESHOE STADIUM & 4-ABREAST CROWD QUEUE
  drawBoardingPlaza(ctx, state, visuals, theme, isDark);

  // 2. MIDDLE ASPHALT ROAD & 5 'P' BAYS + 1 GOLDEN VIP BAY
  drawWaitingDock(ctx, state, visuals, isDark);

  // 3. BOTTOM PARKING DECK & DETAILED 4/8/16/32 VEHICLES
  const metrics = computeLotMetrics(state.rows, state.cols);
  drawParkingLot(ctx, state, metrics, visuals, theme, isDark);

  // 4. ANIMATED DRIVING / AIRLIFTED VEHICLES
  for (const anim of visuals.driving) {
    const eased = easeOutCubic(anim.progress);
    const pos = samplePolyline(anim.waypoints, eased);
    const dims = getDockChassisDimensions(anim.kind);

    if (anim.isAirlift) {
      // Helicopter airlift arcs upward and scales slightly bigger mid-air!
      const liftArc = Math.sin(eased * Math.PI) * 26;
      const liftScale = 1 + Math.sin(eased * Math.PI) * 0.16;
      ctx.save();
      // Ground shadow beneath airborne car
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 8, 20, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(pos.x, pos.y - liftArc);
      ctx.scale(liftScale, liftScale);
      drawDetailedVehicle(ctx, 0, 0, dims.chassisW, dims.chassisH, anim.color, anim.kind, anim.angle, {
        capacity: anim.capacity,
        parkedMode: false,
        isDark,
      });

      // Cute helicopter icon hoisting above!
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚁', 0, -dims.chassisH * 0.48 - 10);
      ctx.restore();
    } else {
      drawDetailedVehicle(ctx, pos.x, pos.y, dims.chassisW, dims.chassisH, anim.color, anim.kind, anim.angle, {
        capacity: anim.capacity,
        parkedMode: false,
        isDark,
      });
    }
  }

  // 5. ANIMATED DEPARTING FULL VEHICLES (zooming off with glowing headlights!)
  for (const dep of visuals.departing) {
    ctx.save();
    ctx.globalAlpha = dep.alpha;
    const dims = getDockChassisDimensions(dep.kind);
    drawDetailedVehicle(ctx, dep.x, dep.y, dims.chassisW, dims.chassisH, dep.color, dep.kind, dep.angle, {
      capacity: dep.capacity,
      passengers: dep.capacity,
      parkedMode: false,
      isDark,
      showHeadlightBeams: true,
    });
    ctx.restore();
  }

  // 6. ANIMATED BOARDING PASSENGER RUNNERS WITH GLOWING RUSH TRAIL
  for (const run of visuals.runners) {
    const t = easeOutCubic(run.progress);
    const rx = lerp(run.fromX, run.toX, t);
    const ry = lerp(run.fromY, run.toY, t) - Math.sin(t * Math.PI) * 22;
    const trailT = Math.max(0, t - 0.34);
    const tx0 = lerp(run.fromX, run.toX, trailT);
    const ty0 = lerp(run.fromY, run.toY, trailT) - Math.sin(trailT * Math.PI) * 22;

    const pal = VEHICLE_PAINT[run.color];
    ctx.save();
    const trailGrad = ctx.createLinearGradient(tx0, ty0, rx, ry);
    trailGrad.addColorStop(0, 'rgba(255,255,255,0)');
    trailGrad.addColorStop(1, pal.main + 'aa');
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx0, ty0);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.restore();

    drawGlossyPassenger(ctx, rx, ry, run.color, false, 1.0);
  }

  // 7. LEVEL-1 TUTORIAL HAND POINTER
  if (visuals.tutorialTargetId && state.status === 'playing' && !visuals.showHelp) {
    const targetCar = state.lot.find((c) => c.id === visuals.tutorialTargetId);
    if (targetCar) {
      drawTutorialPointer(ctx, targetCar, metrics, visuals.pulseTime);
    }
  }

  // 8. ACTIVE BOOSTER ARMED BANNER (Flip / VIP)
  if (state.activeBooster && state.status === 'playing') {
    drawActiveBoosterBanner(ctx, state.activeBooster);
  }

  // 9. BOTTOM 4-BOOSTER ACTION BAR
  drawBoosterBar(ctx, state, visuals);

  // 10. FLOATING TOAST NOTIFICATION
  if (visuals.toast && visuals.toast.life > 0) {
    drawToast(ctx, visuals.toast);
  }

  // 11. PARTICLES & FLOATING POPUPS
  particles.render(ctx);

  // 12. MODALS (Help / Clutch Jam Recovery / Level Clear)
  if (visuals.showHelp) {
    drawHelpModal(ctx, theme);
  } else if (state.status === 'jammed') {
    drawJammedModal(ctx, state, theme);
  } else if (state.status === 'level-clear') {
    drawLevelClearModal(ctx, state, theme);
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
    plazaGrad.addColorStop(0, '#ebeff6');
    plazaGrad.addColorStop(1, '#dfe5f0');
  }
  ctx.fillStyle = plazaGrad;
  ctx.fillRect(0, PLAZA_TOP, LOGICAL_WIDTH, PLAZA_BOTTOM - PLAZA_TOP);

  // Checkered courtyard tiles
  const tile = 20;
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(148,163,184,0.16)';
  for (let y = PLAZA_TOP; y < PLAZA_BOTTOM; y += tile) {
    for (let x = 0; x < LOGICAL_WIDTH; x += tile) {
      if ((Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0) {
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }

  // 3D Raised Continuous U-Arch Walkway Track (strictly bounded inside PLAZA_TOP..PLAZA_BOTTOM)
  const trackWidth = 34;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const traceTrack = () => {
    ctx.beginPath();
    for (let i = 0; i < STADIUM_PATH.length; i++) {
      const p = STADIUM_PATH[i]!;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
  };

  // Drop shadow on courtyard tiles
  ctx.save();
  ctx.translate(0, 4.5);
  traceTrack();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = trackWidth + 12;
  ctx.stroke();
  ctx.restore();

  // 3D extruded curb outer wall
  ctx.save();
  ctx.translate(0, 2.2);
  traceTrack();
  ctx.strokeStyle = isDark ? '#475569' : '#7c8596';
  ctx.lineWidth = trackWidth + 10;
  ctx.stroke();
  ctx.restore();

  // Crisp light curb rim
  traceTrack();
  ctx.strokeStyle = isDark ? '#64748b' : '#ffffff';
  ctx.lineWidth = trackWidth + 8;
  ctx.stroke();

  // Recessed track inner lip
  traceTrack();
  ctx.strokeStyle = isDark ? '#334155' : '#9aa3b5';
  ctx.lineWidth = trackWidth;
  ctx.stroke();

  // Smooth inner walking deck
  traceTrack();
  ctx.strokeStyle = isDark ? '#475569' : '#cbd5e1';
  ctx.lineWidth = trackWidth - 4;
  ctx.stroke();

  // Subtle floor chevrons indicating flow direction toward the boarding gate
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.6;
  for (let d = 54; d < STADIUM_TOTAL_LEN - 24; d += 54) {
    const pt = sampleStadiumAtDist(d);
    // Arrow points backward along decreasing dist (toward gate at dist=0!)
    const flowAngle = pt.angle + Math.PI;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(flowAngle);
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(3, 0);
    ctx.lineTo(-4, 5);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Bottom Exit Chute & 3D Curb Divider
  const cx = LOGICAL_WIDTH / 2;
  const chuteHalfW = 20;
  ctx.fillStyle = isDark ? '#475569' : '#858e9e';
  ctx.fillRect(0, PLAZA_BOTTOM - 7, cx - chuteHalfW, 7);
  ctx.fillRect(cx + chuteHalfW, PLAZA_BOTTOM - 7, cx - chuteHalfW, 7);
  ctx.fillStyle = isDark ? '#64748b' : '#b8c0ce';
  ctx.fillRect(0, PLAZA_BOTTOM - 9, cx - chuteHalfW, 2.5);
  ctx.fillRect(cx + chuteHalfW, PLAZA_BOTTOM - 9, cx - chuteHalfW, 2.5);

  // Glowing gate pillars flanking the chute opening
  for (const gx of [cx - chuteHalfW - 2, cx + chuteHalfW + 2]) {
    ctx.fillStyle = isDark ? '#0f172a' : '#475569';
    ctx.beginPath();
    ctx.arc(gx, PLAZA_BOTTOM - 6, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(gx, PLAZA_BOTTOM - 7.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Decorative 3D Green Bushes on Left & Right
  drawStylizedBush(ctx, 25, PLAZA_BOTTOM - 46, 14);
  drawStylizedBush(ctx, LOGICAL_WIDTH - 25, PLAZA_BOTTOM - 46, 14);

  // Draw continuous 3-abreast crowd sorted top-to-bottom (Painter's Algorithm!)
  const visibleLimit = Math.min(state.queue.length, MAX_VISIBLE_CROWD);
  const drawList: Array<{ idx: number; color: BusColorId; x: number; y: number; scale: number }> = [];
  for (let i = 0; i < visibleLimit; i++) {
    const pos = getContinuousCrowdPos(i);
    if (!pos) break;
    drawList.push({ idx: i, color: state.queue[i]!, x: pos.x, y: pos.y, scale: pos.scale });
  }
  drawList.sort((a, b) => a.y - b.y);
  for (const p of drawList) {
    const bob =
      p.idx < 5 ? Math.sin(visuals.pulseTime * 7 - p.idx * 0.6) * (p.idx === 0 ? 1.8 : 0.8) : 0;
    drawGlossyPassenger(ctx, p.x, p.y + bob, p.color, p.idx === 0, p.scale);
  }

  // Clean "+N" overflow pill at the tail of the track if level has more passengers than visible slots
  const overflowCount = state.queue.length - drawList.length;
  if (overflowCount > 0) {
    const tail = sampleStadiumAtDist(STADIUM_TOTAL_LEN);
    ctx.save();
    drawRoundedRect(ctx, tail.x - 16, tail.y - 10, 32, 18, 9);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${overflowCount}`, tail.x, tail.y - 0.5);
    ctx.restore();
  }

  // Status pills & compact Help (?) + Reset (↻) utility icons flanking the chute
  const badgeY = PLAZA_BOTTOM - 29;
  drawStatusPill(ctx, 10, badgeY, 72, 24, `CẤP ${state.level}`, theme.accent, isDark);
  drawMiniCircleButton(ctx, HELP_BTN_RECT, '?', isDark, theme.text);
  drawMiniCircleButton(ctx, RESET_BTN_RECT, '↻', isDark, theme.text);
  drawStatusPill(
    ctx,
    LOGICAL_WIDTH - 96,
    badgeY,
    86,
    24,
    `👥 ${state.queue.length} khách`,
    theme.text,
    isDark,
  );
}

function drawMiniCircleButton(
  ctx: CanvasRenderingContext2D,
  r: HitRect,
  symbol: string,
  isDark: boolean,
  textColor: string,
): void {
  ctx.save();
  drawRoundedRect(ctx, r.x, r.y + 1.5, r.w, r.h, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fill();
  drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = isDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.96)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, r.x + r.w / 2, r.y + r.h / 2 + 0.5);
  ctx.restore();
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
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + r * 0.45, r * 1.12, r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  const lobes: Array<[number, number, number]> = [
    [-r * 0.52, r * 0.1, r * 0.66],
    [r * 0.52, r * 0.1, r * 0.66],
    [0, -r * 0.18, r * 0.84],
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
  ctx.arc(x - r * 0.25, y - r * 0.4, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 3D Glossy Toy Pawn Passenger with directional floor shadow, neck ambient occlusion, and radial lighting.
 */
function drawGlossyPassenger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: BusColorId,
  isFront: boolean,
  scale = 1,
): void {
  const pal = VEHICLE_PAINT[color];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Directional soft floor drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.beginPath();
  ctx.ellipse(2, 6, 6.4, 3.6, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // 3D Rounded Pawn Torso
  const bodyGrad = ctx.createRadialGradient(-2, -2, 1, 0, 1.2, 8.2);
  bodyGrad.addColorStop(0, pal.highlight);
  bodyGrad.addColorStop(0.45, pal.main);
  bodyGrad.addColorStop(1, pal.rim);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 6.1, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Neck ambient occlusion
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0.5, -2, 4.3, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3D Spherical Glossy Head
  const headGrad = ctx.createRadialGradient(-1.8, -6.8, 0.7, 0, -4.8, 6);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.24, pal.highlight);
  headGrad.addColorStop(0.62, pal.main);
  headGrad.addColorStop(1, pal.rim);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, -4.9, 5, 0, Math.PI * 2);
  ctx.fill();

  // Specular highlight dot
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-1.8, -6.8, 1.6, 1, -0.4, 0, Math.PI * 2);
  ctx.fill();

  if (isFront) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 5.8, 8.2, 4.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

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
    roadGrad.addColorStop(0, '#7c8596');
    roadGrad.addColorStop(0.5, '#8b92a2');
    roadGrad.addColorStop(1, '#737a8a');
  }
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, DOCK_TOP, LOGICAL_WIDTH, DOCK_BOTTOM - DOCK_TOP);

  ctx.fillStyle = isDark ? '#64748b' : '#cbd5e1';
  ctx.fillRect(0, DOCK_BOTTOM - 4, LOGICAL_WIDTH, 4);

  const filledRegular = state.dock.filter((s) => s !== null).length;
  const dangerWarn = filledRegular >= DOCK_SLOTS - 1;

  // Draw all 6 bays: 0..4 regular 'P' bays + index 5 Golden 'VIP' bay!
  for (let i = 0; i <= VIP_SLOT_INDEX; i++) {
    const isVipBay = i === VIP_SLOT_INDEX;
    const center = getDockSlotCenter(i);
    const slot = getDockedByIndex(state, i);

    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(-0.28);

    drawRoundedRect(ctx, -20, -33, 40, 66, 9);
    if (isVipBay) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
    } else if (dangerWarn && !slot) {
      ctx.fillStyle = `rgba(244, 63, 94, ${0.18 + Math.abs(Math.sin(visuals.pulseTime * 5.5)) * 0.18})`;
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    }
    ctx.fill();

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isVipBay
      ? '#fde047'
      : dangerWarn
        ? '#fda4af'
        : 'rgba(255,255,255,0.84)';
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.setLineDash([]);

    // Wheel-stopper curb
    drawRoundedRect(ctx, -12, -30, 24, 4, 2);
    ctx.fillStyle = isVipBay ? '#facc15' : dangerWarn ? '#fb7185' : '#fde047';
    ctx.fill();

    if (!slot || slot.status === 'driving') {
      ctx.fillStyle = isVipBay ? '#fef08a' : 'rgba(255,255,255,0.86)';
      ctx.font = isVipBay ? '900 11px system-ui, sans-serif' : '900 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isVipBay ? 'VIP' : 'P', 0, 2);
    }
    ctx.restore();

    if (slot && slot.status === 'parked') {
      const dims = getDockChassisDimensions(slot.kind);
      const bounceScale = visuals.slotScales[i] ?? 1;
      ctx.save();
      ctx.translate(center.x, center.y + 2);
      if (bounceScale !== 1) ctx.scale(bounceScale, bounceScale);
      drawDetailedVehicle(ctx, 0, 0, dims.chassisW, dims.chassisH, slot.color, slot.kind, -Math.PI / 2 - 0.28, {
        capacity: slot.capacity,
        passengers: slot.passengers,
        parkedMode: true,
        isDark,
      });
      ctx.restore();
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

  drawRoundedRect(ctx, m.gridX - 10, m.gridY - 6, m.gridW + 20, m.gridH + 22, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fill();

  drawRoundedRect(ctx, m.gridX - 10, m.gridY - 10, m.gridW + 20, m.gridH + 20, 16);
  ctx.fillStyle = isDark ? '#334155' : '#b8c0ce';
  ctx.fill();

  const deckGrad = ctx.createLinearGradient(m.gridX, m.gridY, m.gridX, m.gridY + m.gridH);
  if (isDark) {
    deckGrad.addColorStop(0, '#243148');
    deckGrad.addColorStop(1, '#1b263b');
  } else {
    deckGrad.addColorStop(0, '#d8dde8');
    deckGrad.addColorStop(1, '#c5cbd8');
  }
  drawRoundedRect(ctx, m.gridX - 6, m.gridY - 6, m.gridW + 12, m.gridH + 12, 13);
  ctx.fillStyle = deckGrad;
  ctx.fill();

  // Dashed perimeter road lane marking
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.58)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 6]);
  drawRoundedRect(ctx, m.gridX - 6, m.gridY - 6, m.gridW + 12, m.gridH + 12, 13);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle intersection guide dots
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(100,116,139,0.28)';
  for (let r = 0; r <= state.rows; r++) {
    for (let c = 0; c <= state.cols; c++) {
      ctx.beginPath();
      ctx.arc(m.gridX + c * m.cellSize, m.gridY + r * m.cellSize, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Yellow safety corner bollards
  for (const [cx, cy] of [
    [m.gridX - 9, m.gridY - 9],
    [m.gridX + m.gridW + 9, m.gridY - 9],
    [m.gridX - 9, m.gridY + m.gridH + 9],
    [m.gridX + m.gridW + 9, m.gridY + m.gridH + 9],
  ] as const) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy + 1.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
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
      const mag = Math.sin(bump.progress * Math.PI) * bump.maxBumpPx;
      if (bump.dir === 'up') dy = -mag;
      else if (bump.dir === 'down') dy = mag;
      else if (bump.dir === 'left') dx = -mag;
      else if (bump.dir === 'right') dx = mag;
    } else {
      const hitAsBlocker = visuals.bumps.find((b) => b.blockerId === v.id && b.progress > 0.35);
      if (hitAsBlocker) {
        const jiggle = Math.sin((hitAsBlocker.progress - 0.35) * Math.PI * 2.2) * 3.2;
        if (hitAsBlocker.dir === 'up') dy = -jiggle;
        else if (hitAsBlocker.dir === 'down') dy = jiggle;
        else if (hitAsBlocker.dir === 'left') dx = -jiggle;
        else if (hitAsBlocker.dir === 'right') dx = jiggle;
      }
    }

    // Highlight halo for Hint OR armed targeting booster (Flip / VIP)
    if (state.hintVehicleId === v.id || state.activeBooster !== null) {
      const pulse = 0.5 + 0.5 * Math.sin(visuals.pulseTime * 8);
      const haloColor =
        state.activeBooster === 'flip'
          ? '#facc15'
          : state.activeBooster === 'vip'
            ? '#34d399'
            : theme.accent;
      ctx.save();
      drawRoundedRect(ctx, rect.x + dx - 3.5, rect.y + dy - 3.5, rect.w + 7, rect.h + 7, 12);
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = state.hintVehicleId === v.id ? 3.5 : 2;
      ctx.globalAlpha = state.hintVehicleId === v.id ? 0.65 + pulse * 0.35 : 0.3 + pulse * 0.35;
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

function drawTutorialPointer(
  ctx: CanvasRenderingContext2D,
  car: LotVehicle,
  m: LotMetrics,
  t: number,
): void {
  const rect = getVehicleRect(car, m);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const bounce = Math.sin(t * 5) * 6;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 20 + Math.sin(t * 6) * 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8;
  ctx.fillText('👆', cx + 10, cy + 18 + bounce);
  ctx.restore();
}

function drawActiveBoosterBanner(ctx: CanvasRenderingContext2D, mode: 'flip' | 'vip'): void {
  const text =
    mode === 'flip'
      ? '🔄 Chạm 1 xe để ĐẢO CHIỀU mũi tên!'
      : '🚁 Chạm 1 xe để CẨU LÊN Ô VIP!';
  const bannerY = DOCK_TOP - 15;

  ctx.save();
  drawRoundedRect(ctx, 22, bannerY, 346, 28, 14);
  ctx.fillStyle = mode === 'flip' ? '#facc15' : '#34d399';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 36, bannerY + 14.5);

  const c = CANCEL_BOOSTER_RECT;
  drawRoundedRect(ctx, c.x, c.y, c.w, c.h, 11);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✕', c.x + c.w / 2, c.y + c.h / 2 + 0.5);
  ctx.restore();
}

function drawBoosterBar(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  visuals: BusJamVisuals,
): void {
  // Sleek dark dock bar at bottom
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
  ctx.fillRect(0, BOOSTER_BAR_Y - 7, LOGICAL_WIDTH, LOGICAL_HEIGHT - (BOOSTER_BAR_Y - 7));
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.fillRect(0, BOOSTER_BAR_Y - 7, LOGICAL_WIDTH, 1.5);

  for (const btn of BOOSTER_BUTTONS) {
    const count =
      btn.id === 'booster-shuffle'
        ? state.boosters.shuffle
        : btn.id === 'booster-flip'
          ? state.boosters.flip
          : btn.id === 'booster-vip'
            ? state.boosters.vip
            : null;
    const isArmed =
      (btn.id === 'booster-flip' && state.activeBooster === 'flip') ||
      (btn.id === 'booster-vip' && state.activeBooster === 'vip');
    const isEmpty = count !== null && count <= 0;

    ctx.save();
    if (isEmpty) ctx.globalAlpha = 0.45;
    if (isArmed) {
      const pulse = 1 + Math.sin(visuals.pulseTime * 8) * 0.035;
      ctx.translate(btn.x + btn.w / 2, btn.y + btn.h / 2);
      ctx.scale(pulse, pulse);
      ctx.translate(-(btn.x + btn.w / 2), -(btn.y + btn.h / 2));
    }

    // 3D bottom lip
    drawRoundedRect(ctx, btn.x, btn.y + 4, btn.w, btn.h - 2, 13);
    ctx.fillStyle = btn.lip;
    ctx.fill();

    // Glossy gradient button face
    const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    if (isArmed) {
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(1, '#facc15');
    } else {
      grad.addColorStop(0, btn.gradTop);
      grad.addColorStop(1, btn.gradBot);
    }
    drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h - 2, 13);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = isArmed ? '#ffffff' : btn.border;
    ctx.lineWidth = isArmed ? 2.2 : 1.2;
    ctx.stroke();

    // Icon + Vietnamese label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '16px sans-serif';
    ctx.fillText(btn.icon, btn.x + btn.w / 2, btn.y + 15);

    ctx.fillStyle = isArmed ? '#713f12' : '#ffffff';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + 34);

    // Remaining count badge in top-right corner
    if (count !== null) {
      const bx = btn.x + btn.w - 9;
      const by = btn.y + 8;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.font = '900 10px system-ui, sans-serif';
      ctx.fillText(String(count), bx, by + 0.5);
    }

    ctx.restore();
  }
  ctx.restore();
}

function drawToast(ctx: CanvasRenderingContext2D, toast: ToastMessage): void {
  const alpha = clamp(Math.min(toast.life * 2.5, (toast.maxLife - toast.life) * 6 + 0.2), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const textW = ctx.measureText(toast.text).width;
  const pillW = Math.min(LOGICAL_WIDTH - 24, textW + 28);
  const px = (LOGICAL_WIDTH - pillW) / 2;
  const py = DOCK_TOP - 15;

  drawRoundedRect(ctx, px, py, pillW, 26, 13);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(toast.text, LOGICAL_WIDTH / 2, py + 13.5);
  ctx.restore();
}

function drawHelpModal(ctx: CanvasRenderingContext2D, theme: ThemeTokens): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  drawRoundedRect(ctx, 34, 185, 322, 330, 22);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '38px sans-serif';
  ctx.fillText('🚌', LOGICAL_WIDTH / 2, 232);

  ctx.fillStyle = theme.text;
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('CÁCH CHƠI GIẢI CỨU BÃI XE', LOGICAL_WIDTH / 2, 270);

  const lines = [
    '1. Xem màu hành khách ĐẦU HÀNG tại cổng đón.',
    '2. Chạm xe cùng màu (4 / 8 / 16 / 32 chỗ) có đường thoáng.',
    '3. Xe đón đủ khách sẽ rời bến & giải phóng ô đỗ P.',
    '4. Dùng 🔀 Đảo Khách, 🔄 Đảo Hướng, 🚁 Cứu VIP khi kẹt!',
  ];
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, 52, 312 + i * 32);
  });

  // Close CTA button
  drawRoundedRect(ctx, 75, 454, 240, 42, 13);
  ctx.fillStyle = '#10b981';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Đã Hiểu, Chơi Tiếp!', LOGICAL_WIDTH / 2, 475);
  ctx.restore();
}

function drawJammedModal(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  theme: ThemeTokens,
): void {
  const btns = getActiveModalButtons(state, {
    driving: [],
    departing: [],
    bumps: [],
    runners: [],
    slotScales: [],
    toast: null,
    showHelp: false,
    tutorialTargetId: null,
    levelClearTimer: 0,
    pulseTime: 0,
    shakeTime: 0,
    shakeIntensity: 0,
  });
  const cardH = 190 + btns.length * 48;
  const cardY = 215;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  drawRoundedRect(ctx, 38, cardY, 314, cardH, 22);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '40px sans-serif';
  ctx.fillText('🚧', LOGICAL_WIDTH / 2, cardY + 46);

  ctx.fillStyle = theme.text;
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('KÍN 5 Ô ĐẬU XE!', LOGICAL_WIDTH / 2, cardY + 86);

  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
  ctx.fillText('Không có xe nào khớp màu hành khách đầu hàng.', LOGICAL_WIDTH / 2, cardY + 114);
  ctx.fillText('Dùng vật phẩm cứu nguy ngay để chơi tiếp!', LOGICAL_WIDTH / 2, cardY + 134);

  for (const b of btns) {
    drawRoundedRect(ctx, b.x, b.y, b.w, b.h, 12);
    if (b.id === 'jam-shuffle') {
      ctx.fillStyle = '#6366f1';
    } else if (b.id === 'jam-vip') {
      ctx.fillStyle = '#10b981';
    } else {
      ctx.fillStyle = '#475569';
    }
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    const label =
      b.id === 'jam-shuffle'
        ? `🔀 Dùng Đảo Khách (còn ${state.boosters.shuffle})`
        : b.id === 'jam-vip'
          ? `🚁 Dùng Cứu Hộ VIP (còn ${state.boosters.vip})`
          : 'Kết thúc & Chơi lại';
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  }

  ctx.restore();
}

function drawLevelClearModal(
  ctx: CanvasRenderingContext2D,
  state: BusJamState,
  theme: ThemeTokens,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  drawRoundedRect(ctx, 44, 276, 302, 134, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();

  drawRoundedRect(ctx, 44, 270, 302, 134, 22);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e';
  ctx.font = '900 23px system-ui, -apple-system, sans-serif';
  ctx.fillText(`🏆 THẮNG MÀN ${state.level}!`, LOGICAL_WIDTH / 2, 318);

  ctx.fillStyle = theme.textMuted;
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  const rewardNote =
    (state.level + 1) % 2 === 0
      ? '🎁 Thưởng +1 Đảo Khách & +1 Đảo Hướng!'
      : 'Đang mở bãi đỗ tiếp theo...';
  ctx.fillText(rewardNote, LOGICAL_WIDTH / 2, 354);
  ctx.restore();
}

export function getToyHighlightColor(color: BusColorId): string {
  return getVehicleAccentColor(color);
}
