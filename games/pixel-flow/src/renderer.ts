import type { ThemeTokens } from '@ezgame/core';
import { clamp, drawRoundedRect, lerp, type ParticleSystem } from '@ezgame/kit';
import { FLOW_COLORS, type FlowColorId } from './levels.js';
import {
  BELT_CAPACITY,
  countExposedByColor,
  HOLDING_SLOTS,
  SUPPLY_LANES,
  type BeltSide,
  type PixelFlowState,
  type ShooterUnit,
} from './state.js';

export const LOGICAL_WIDTH = 390;
export const LOGICAL_HEIGHT = 700;

// Layout constants (0..78 reserved for Safe-Area top HUD bar)
const STATUS_Y = 82;
const BELT_OUTER_X = 42;
const BELT_OUTER_Y = 114;
const BELT_OUTER_W = 306;
const BELT_OUTER_H = 282;
const BELT_TRACK_W = 30;

const BOARD_INNER_X = BELT_OUTER_X + BELT_TRACK_W + 10;
const BOARD_INNER_Y = BELT_OUTER_Y + BELT_TRACK_W + 10;
const BOARD_INNER_W = BELT_OUTER_W - (BELT_TRACK_W + 10) * 2;
const BOARD_INNER_H = BELT_OUTER_H - (BELT_TRACK_W + 10) * 2;

const HOLDING_Y = 408;
const HOLDING_SLOT_W = 64;
const HOLDING_SLOT_H = 54;
const HOLDING_GAP = 8;

const SUPPLY_Y = 474;
const SUPPLY_LANE_W = 84;
const SUPPLY_LANE_H = 152;
const SUPPLY_GAP = 8;

const ACTION_BAR_Y = 638;

export interface LaserBeam {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: FlowColorId;
  life: number;
  maxLife: number;
}

export interface ToastNotice {
  text: string;
  life: number;
  maxLife: number;
}

export interface PixelFlowVisuals {
  beltScroll: number;
  pulseTime: number;
  lasers: LaserBeam[];
  toast: ToastNotice | null;
  tutorialTarget: { source: 'holding' | 'supply'; index: number } | null;
  levelClearTimer: number;
  shakeTime: number;
}

export type FlowControlHit =
  | { type: 'holding'; index: number }
  | { type: 'supply'; index: number }
  | { type: 'booster-shuffle' }
  | { type: 'booster-bomb' }
  | { type: 'booster-hint' }
  | { type: 'reset-level' }
  | { type: 'jam-bomb' }
  | { type: 'jam-giveup' };

const RESET_RECT = { x: 350, y: STATUS_Y, w: 26, h: 24 };

const BOTTOM_BUTTONS = [
  {
    id: 'booster-shuffle' as const,
    icon: '🔀',
    label: 'Đảo Hàng',
    x: 16,
    y: ACTION_BAR_Y,
    w: 114,
    h: 46,
    top: '#6366f1',
    bot: '#4f46e5',
    lip: '#312e81',
    border: '#a5b4fc',
  },
  {
    id: 'booster-bomb' as const,
    icon: '💥',
    label: 'Bom Màu',
    x: 138,
    y: ACTION_BAR_Y,
    w: 114,
    h: 46,
    top: '#f43f5e',
    bot: '#e11d48',
    lip: '#881337',
    border: '#fda4af',
  },
  {
    id: 'booster-hint' as const,
    icon: '💡',
    label: 'Gợi Ý',
    x: 260,
    y: ACTION_BAR_Y,
    w: 114,
    h: 46,
    top: '#06b6d4',
    bot: '#0284c7',
    lip: '#075985',
    border: '#a5f3fc',
  },
];

export function getBoardCellMetrics(rows: number, cols: number): {
  cellSize: number;
  startX: number;
  startY: number;
  boardW: number;
  boardH: number;
} {
  const cellSize = Math.floor(Math.min(BOARD_INNER_W / cols, BOARD_INNER_H / rows));
  const boardW = cellSize * cols;
  const boardH = cellSize * rows;
  const startX = Math.round(BOARD_INNER_X + (BOARD_INNER_W - boardW) / 2);
  const startY = Math.round(BOARD_INNER_Y + (BOARD_INNER_H - boardH) / 2);
  return { cellSize, startX, startY, boardW, boardH };
}

export function getVoxelCenter(
  row: number,
  col: number,
  rows: number,
  cols: number,
): { x: number; y: number } {
  const m = getBoardCellMetrics(rows, cols);
  return {
    x: m.startX + col * m.cellSize + m.cellSize / 2,
    y: m.startY + row * m.cellSize + m.cellSize / 2,
  };
}

/**
 * Maps normalized conveyor progress [0, 1) to exact (x, y) position and inward aim angle.
 */
export function getBeltPosition(progress: number): {
  x: number;
  y: number;
  aimAngle: number;
  side: BeltSide;
} {
  const p = ((progress % 1) + 1) % 1;
  const leftX = BELT_OUTER_X + BELT_TRACK_W / 2;
  const rightX = BELT_OUTER_X + BELT_OUTER_W - BELT_TRACK_W / 2;
  const topY = BELT_OUTER_Y + BELT_TRACK_W / 2;
  const botY = BELT_OUTER_Y + BELT_OUTER_H - BELT_TRACK_W / 2;

  if (p < 0.25) {
    const t = p / 0.25;
    return { x: leftX, y: lerp(botY, topY, t), aimAngle: 0, side: 'left' };
  }
  if (p < 0.5) {
    const t = (p - 0.25) / 0.25;
    return { x: lerp(leftX, rightX, t), y: topY, aimAngle: Math.PI / 2, side: 'top' };
  }
  if (p < 0.75) {
    const t = (p - 0.5) / 0.25;
    return { x: rightX, y: lerp(topY, botY, t), aimAngle: Math.PI, side: 'right' };
  }
  const t = (p - 0.75) / 0.25;
  return { x: lerp(rightX, leftX, t), y: botY, aimAngle: -Math.PI / 2, side: 'bottom' };
}

export function getHoldingSlotRect(index: number): { x: number; y: number; w: number; h: number } {
  const totalW = HOLDING_SLOTS * HOLDING_SLOT_W + (HOLDING_SLOTS - 1) * HOLDING_GAP;
  const startX = Math.round((LOGICAL_WIDTH - totalW) / 2);
  return {
    x: startX + index * (HOLDING_SLOT_W + HOLDING_GAP),
    y: HOLDING_Y,
    w: HOLDING_SLOT_W,
    h: HOLDING_SLOT_H,
  };
}

export function getSupplyLaneRect(index: number): { x: number; y: number; w: number; h: number } {
  const totalW = SUPPLY_LANES * SUPPLY_LANE_W + (SUPPLY_LANES - 1) * SUPPLY_GAP;
  const startX = Math.round((LOGICAL_WIDTH - totalW) / 2);
  return {
    x: startX + index * (SUPPLY_LANE_W + SUPPLY_GAP),
    y: SUPPLY_Y,
    w: SUPPLY_LANE_W,
    h: SUPPLY_LANE_H,
  };
}

export function hitTestPixelFlow(
  x: number,
  y: number,
  state: PixelFlowState,
): FlowControlHit | null {
  if (state.status === 'jammed') {
    if (x >= 70 && x <= 320 && y >= 372 && y <= 414 && state.boosters.bomb > 0) {
      return { type: 'jam-bomb' };
    }
    if (x >= 70 && x <= 320 && y >= 424 && y <= 462) {
      return { type: 'jam-giveup' };
    }
    return null;
  }

  if (
    x >= RESET_RECT.x - 4 &&
    x <= RESET_RECT.x + RESET_RECT.w + 4 &&
    y >= RESET_RECT.y - 4 &&
    y <= RESET_RECT.y + RESET_RECT.h + 4
  ) {
    return { type: 'reset-level' };
  }

  for (let i = 0; i < HOLDING_SLOTS; i++) {
    const r = getHoldingSlotRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return { type: 'holding', index: i };
    }
  }

  for (let i = 0; i < SUPPLY_LANES; i++) {
    const r = getSupplyLaneRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return { type: 'supply', index: i };
    }
  }

  for (const btn of BOTTOM_BUTTONS) {
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      return { type: btn.id };
    }
  }

  return null;
}

export function renderPixelFlow(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  visuals: PixelFlowVisuals,
  theme: ThemeTokens,
  particles: ParticleSystem,
): void {
  const isDark = theme.mode === 'dark';
  const exposedCounts = countExposedByColor(state.grid, state.rows, state.cols);

  ctx.save();
  if (visuals.shakeTime > 0) {
    ctx.translate((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
  }

  // Soft studio gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  if (isDark) {
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(1, '#1e293b');
  } else {
    bg.addColorStop(0, '#f1f5f9');
    bg.addColorStop(1, '#dbe4f0');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(-10, -10, LOGICAL_WIDTH + 20, LOGICAL_HEIGHT + 20);

  // 1. TOP STATUS STRIP (Level Title, Pixel Progress, Belt Load, Reset)
  drawStatusHeader(ctx, state, theme, isDark);

  // 2. CONVEYOR BELT LOOP & PIXEL ART VOXEL SCULPTURE
  drawConveyorAndBoard(ctx, state, visuals, isDark);

  // 3. ACTIVE SHOOTERS ON BELT + LASER BEAMS
  for (const beam of visuals.lasers) {
    const alpha = clamp(beam.life / beam.maxLife, 0, 1);
    const pal = FLOW_COLORS[beam.color];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 6 * alpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(beam.fromX, beam.fromY);
    ctx.lineTo(beam.toX, beam.toY);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2 * alpha;
    ctx.stroke();
    ctx.restore();
  }

  for (const s of state.belt) {
    const pos = getBeltPosition(s.progress);
    drawShooterBot(ctx, pos.x, pos.y, 13.5, s.color, s.ammo, pos.aimAngle, false);
  }

  // 4. 5 HOLDING SLOTS (with ready-to-shoot glow & danger warning)
  drawHoldingDock(ctx, state, visuals, exposedCounts, theme, isDark);

  // 5. 4 SUPPLY LANES (front shooter + queued depth preview)
  drawSupplyLanes(ctx, state, visuals, exposedCounts, theme, isDark);

  // 6. BOTTOM BOOSTER BAR
  drawBottomBar(ctx, state, isDark);

  // 7. TUTORIAL POINTER ON LEVEL 1
  if (visuals.tutorialTarget && state.status === 'playing') {
    const r =
      visuals.tutorialTarget.source === 'holding'
        ? getHoldingSlotRect(visuals.tutorialTarget.index)
        : getSupplyLaneRect(visuals.tutorialTarget.index);
    const cx = r.x + r.w / 2;
    const cy = visuals.tutorialTarget.source === 'supply' ? r.y + 38 : r.y + r.h / 2;
    const bounce = Math.sin(visuals.pulseTime * 6) * 6;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 22 + Math.sin(visuals.pulseTime * 7) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👆', cx + 10, cy + 20 + bounce);
    ctx.restore();
  }

  // 8. FLOATING TOAST
  if (visuals.toast && visuals.toast.life > 0) {
    const alpha = clamp(Math.min(visuals.toast.life * 2.5, 1), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 12px system-ui, sans-serif';
    const tw = ctx.measureText(visuals.toast.text).width;
    const pw = Math.min(LOGICAL_WIDTH - 24, tw + 26);
    const px = (LOGICAL_WIDTH - pw) / 2;
    const py = HOLDING_Y - 14;
    drawRoundedRect(ctx, px, py, pw, 26, 13);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(visuals.toast.text, LOGICAL_WIDTH / 2, py + 13.5);
    ctx.restore();
  }

  // 9. PARTICLES & POPUPS
  particles.render(ctx);

  // 10. MODALS
  if (state.status === 'jammed') {
    drawJammedModal(ctx, state, theme);
  } else if (state.status === 'level-clear') {
    drawLevelClearModal(ctx, state, theme);
  }

  ctx.restore();
}

function drawStatusHeader(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  theme: ThemeTokens,
  isDark: boolean,
): void {
  const pillBg = isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.95)';
  const pillBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.1)';

  // Level + Sculpture title pill
  ctx.save();
  drawRoundedRect(ctx, 14, STATUS_Y, 152, 24, 12);
  ctx.fillStyle = pillBg;
  ctx.fill();
  ctx.strokeStyle = pillBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`CẤP ${state.level}`, 24, STATUS_Y + 12.5);
  ctx.fillStyle = theme.textMuted;
  ctx.fillText(`· ${state.title}`, 64, STATUS_Y + 12.5);

  // Pixel completion progress pill + Belt load
  const cleared = state.totalPixels - state.remainingPixels;
  const pct = state.totalPixels > 0 ? cleared / state.totalPixels : 1;
  drawRoundedRect(ctx, 174, STATUS_Y, 170, 24, 12);
  ctx.fillStyle = pillBg;
  ctx.fill();
  ctx.strokeStyle = pillBorder;
  ctx.stroke();

  // Mini progress bar inside pill
  drawRoundedRect(ctx, 182, STATUS_Y + 8, 66, 8, 4);
  ctx.fillStyle = isDark ? '#334155' : '#e2e8f0';
  ctx.fill();
  if (pct > 0) {
    drawRoundedRect(ctx, 182, STATUS_Y + 8, Math.max(6, 66 * pct), 8, 4);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
  }
  ctx.fillStyle = theme.text;
  ctx.font = '800 10.5px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`⚡ ${state.belt.length}/${BELT_CAPACITY} · ${state.remainingPixels} ô`, 336, STATUS_Y + 12.5);

  // Compact reset level button
  drawRoundedRect(ctx, RESET_RECT.x, RESET_RECT.y, RESET_RECT.w, RESET_RECT.h, 8);
  ctx.fillStyle = pillBg;
  ctx.fill();
  ctx.strokeStyle = pillBorder;
  ctx.stroke();
  ctx.fillStyle = theme.text;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('↻', RESET_RECT.x + RESET_RECT.w / 2, RESET_RECT.y + RESET_RECT.h / 2 + 0.5);
  ctx.restore();
}

function drawConveyorAndBoard(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  visuals: PixelFlowVisuals,
  isDark: boolean,
): void {
  ctx.save();

  // Outer shadow
  drawRoundedRect(ctx, BELT_OUTER_X, BELT_OUTER_Y + 5, BELT_OUTER_W, BELT_OUTER_H, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();

  // Conveyor Belt Metallic Frame
  drawRoundedRect(ctx, BELT_OUTER_X, BELT_OUTER_Y, BELT_OUTER_W, BELT_OUTER_H, 22);
  ctx.fillStyle = isDark ? '#334155' : '#475569';
  ctx.fill();
  ctx.strokeStyle = isDark ? '#64748b' : '#94a3b8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Recessed belt rubber track
  drawRoundedRect(
    ctx,
    BELT_OUTER_X + 4,
    BELT_OUTER_Y + 4,
    BELT_OUTER_W - 8,
    BELT_OUTER_H - 8,
    18,
  );
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  // Animated conveyor chevron treads scrolling clockwise around all 4 edges!
  const stepCount = 24;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < stepCount; i++) {
    const p = (i / stepCount + visuals.beltScroll) % 1;
    const pos = getBeltPosition(p);
    // Tangent along clockwise loop
    const tangent = pos.aimAngle - Math.PI / 2;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(tangent);
    ctx.beginPath();
    ctx.moveTo(-3.5, -5.5);
    ctx.lineTo(2.5, 0);
    ctx.lineTo(-3.5, 5.5);
    ctx.stroke();
    ctx.restore();
  }

  // Entry gate arrow at Bottom-Left corner of conveyor
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(BELT_OUTER_X + BELT_TRACK_W / 2, BELT_OUTER_Y + BELT_OUTER_H - BELT_TRACK_W / 2, 6, 0, Math.PI * 2);
  ctx.fill();

  // Inner Pixel Art Stage Plate
  const plateX = BELT_OUTER_X + BELT_TRACK_W;
  const plateY = BELT_OUTER_Y + BELT_TRACK_W;
  const plateW = BELT_OUTER_W - BELT_TRACK_W * 2;
  const plateH = BELT_OUTER_H - BELT_TRACK_W * 2;

  drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 14);
  ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Draw 2.5D glossy beveled pixel voxels
  const m = getBoardCellMetrics(state.rows, state.cols);

  // Subtle baseplate dots
  ctx.fillStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.28)';
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      if (!state.grid[r]![c]) {
        ctx.beginPath();
        ctx.arc(
          m.startX + c * m.cellSize + m.cellSize / 2,
          m.startY + r * m.cellSize + m.cellSize / 2,
          1.4,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }

  // Draw non-empty voxel cubes top-to-bottom for crisp 2.5D stacking
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const color = state.grid[r]![c];
      if (!color) continue;
      const pal = FLOW_COLORS[color];
      const vx = m.startX + c * m.cellSize + 1.2;
      const vy = m.startY + r * m.cellSize + 1.2;
      const vs = m.cellSize - 2.4;

      // 3D bottom bevel extrusion
      drawRoundedRect(ctx, vx, vy + 2.5, vs, vs - 1, 4);
      ctx.fillStyle = pal.rim;
      ctx.fill();

      // Main cube body
      drawRoundedRect(ctx, vx, vy, vs, vs - 2.5, 4);
      ctx.fillStyle = pal.main;
      ctx.fill();

      // Glossy top-left sheen
      drawRoundedRect(ctx, vx + 1.5, vy + 1.2, vs - 3, (vs - 3) * 0.42, 2.5);
      ctx.fillStyle = pal.highlight;
      ctx.globalAlpha = 0.48;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();
}

/**
 * Renders a cute glossy 2.5D chibi Color-Shooter Bot with twin blaster nozzle, visor eyes, and bold ammo count.
 */
function drawShooterBot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: FlowColorId,
  ammo: number,
  aimAngle: number,
  mutedPreview: boolean,
): void {
  const pal = FLOW_COLORS[color];
  ctx.save();
  ctx.translate(cx, cy);
  if (mutedPreview) ctx.globalAlpha = 0.72;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, radius * 0.78, radius * 0.95, radius * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Blaster barrel pointing along aimAngle
  ctx.save();
  ctx.rotate(aimAngle);
  drawRoundedRect(ctx, radius * 0.35, -4, radius * 0.85, 8, 3);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  drawRoundedRect(ctx, radius * 0.95, -4.5, 3.5, 9, 1.5);
  ctx.fillStyle = pal.highlight;
  ctx.fill();
  ctx.restore();

  // 3D Rounded Turret Body
  ctx.fillStyle = pal.rim;
  ctx.beginPath();
  ctx.arc(0, 2, radius, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, 2, 0, 0, radius * 1.15);
  grad.addColorStop(0, pal.highlight);
  grad.addColorStop(0.45, pal.main);
  grad.addColorStop(1, pal.side);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Bold high-contrast ammo number right on center
  ctx.font = `900 ${Math.round(radius * 0.92)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(String(ammo), 0, 0.8);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(ammo), 0, 0.8);

  ctx.restore();
}

function drawHoldingDock(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  visuals: PixelFlowVisuals,
  exposed: Map<FlowColorId, number>,
  theme: ThemeTokens,
  isDark: boolean,
): void {
  const occupied = state.holding.filter((s) => s !== null).length;
  const danger = occupied >= HOLDING_SLOTS - 1;

  for (let i = 0; i < HOLDING_SLOTS; i++) {
    const r = getHoldingSlotRect(i);
    const unit = state.holding[i] ?? null;
    const isHint = state.hintTarget?.source === 'holding' && state.hintTarget.index === i;
    const isReady = unit !== null && (exposed.get(unit.color) ?? 0) > 0;

    ctx.save();
    drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 13);
    ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.88)';
    ctx.fill();

    if (isHint) {
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 3;
    } else if (isReady) {
      const pulse = 0.55 + 0.45 * Math.sin(visuals.pulseTime * 7);
      ctx.strokeStyle = FLOW_COLORS[unit!.color].main;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = pulse;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = FLOW_COLORS[unit!.color].main;
      ctx.lineWidth = 1.8;
    } else if (danger && !unit) {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
    } else {
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.28)';
      ctx.lineWidth = 1.5;
      if (!unit) ctx.setLineDash([4, 3]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (unit) {
      drawShooterBot(ctx, r.x + r.w / 2, r.y + r.h / 2 + 2, 16, unit.color, unit.ammo, -Math.PI / 2, false);
      if (isReady) {
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(r.x + r.w - 9, r.y + 9, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.4)';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CHỜ', r.x + r.w / 2, r.y + r.h / 2);
    }
    ctx.restore();
  }
}

function drawSupplyLanes(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  visuals: PixelFlowVisuals,
  exposed: Map<FlowColorId, number>,
  theme: ThemeTokens,
  isDark: boolean,
): void {
  for (let i = 0; i < SUPPLY_LANES; i++) {
    const r = getSupplyLaneRect(i);
    const lane = state.supply[i] ?? [];
    const front = lane[0] ?? null;
    const isHint = state.hintTarget?.source === 'supply' && state.hintTarget.index === i;
    const isReady = front !== null && (exposed.get(front.color) ?? 0) > 0;

    ctx.save();
    // Lane tray background
    drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.fillStyle = isDark ? 'rgba(30, 41, 59, 0.72)' : 'rgba(255, 255, 255, 0.75)';
    ctx.fill();
    ctx.strokeStyle = isHint
      ? theme.accent
      : isReady
        ? FLOW_COLORS[front!.color].main
        : isDark
          ? 'rgba(148,163,184,0.18)'
          : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = isHint ? 3 : isReady ? 2 : 1.2;
    ctx.stroke();

    // Draw queued shooters behind front (indices 2, 1, then 0 on top)
    if (lane[2]) {
      drawShooterBot(ctx, r.x + r.w / 2, r.y + 124, 13, lane[2].color, lane[2].ammo, -Math.PI / 2, true);
    }
    if (lane[1]) {
      drawShooterBot(ctx, r.x + r.w / 2, r.y + 88, 15.5, lane[1].color, lane[1].ammo, -Math.PI / 2, true);
    }
    if (front) {
      const bob = isReady ? Math.sin(visuals.pulseTime * 6 + i) * 2.2 : 0;
      drawShooterBot(
        ctx,
        r.x + r.w / 2,
        r.y + 42 + bob,
        20,
        front.color,
        front.ammo,
        -Math.PI / 2,
        false,
      );
      if (isReady) {
        // Subtle green ready dot showing this color can shoot immediately
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(r.x + r.w - 11, r.y + 12, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = isDark ? 'rgba(148,163,184,0.3)' : 'rgba(100,116,139,0.35)';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HẾT', r.x + r.w / 2, r.y + r.h / 2);
    }

    // Remaining count badge if lane has > 3 shooters
    if (lane.length > 3) {
      drawRoundedRect(ctx, r.x + r.w / 2 - 14, r.y + r.h - 17, 28, 14, 7);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '800 9.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${lane.length - 3}`, r.x + r.w / 2, r.y + r.h - 9.5);
    }

    ctx.restore();
  }
}

function drawBottomBar(ctx: CanvasRenderingContext2D, state: PixelFlowState, isDark: boolean): void {
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(0, ACTION_BAR_Y - 7, LOGICAL_WIDTH, LOGICAL_HEIGHT - (ACTION_BAR_Y - 7));
  ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.fillRect(0, ACTION_BAR_Y - 7, LOGICAL_WIDTH, 1.5);

  for (const btn of BOTTOM_BUTTONS) {
    const count =
      btn.id === 'booster-shuffle'
        ? state.boosters.shuffle
        : btn.id === 'booster-bomb'
          ? state.boosters.bomb
          : null;
    const disabled = count !== null && count <= 0;

    ctx.save();
    if (disabled) ctx.globalAlpha = 0.45;

    drawRoundedRect(ctx, btn.x, btn.y + 4, btn.w, btn.h - 2, 13);
    ctx.fillStyle = btn.lip;
    ctx.fill();

    const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    grad.addColorStop(0, btn.top);
    grad.addColorStop(1, btn.bot);
    drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h - 2, 13);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = btn.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${btn.icon} ${btn.label}`, btn.x + btn.w / 2, btn.y + (btn.h - 2) / 2 + 0.5);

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

function drawJammedModal(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  theme: ThemeTokens,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  drawRoundedRect(ctx, 40, 225, 310, 256, 22);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '40px sans-serif';
  ctx.fillText('⚠️', LOGICAL_WIDTH / 2, 272);

  ctx.fillStyle = theme.text;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('KÍN 5 Ô CHỜ!', LOGICAL_WIDTH / 2, 310);

  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('Khay chờ đã đầy khi shooter về bến!', LOGICAL_WIDTH / 2, 338);
  ctx.fillText('Dùng Bom Màu để phá ngay 1 shooter!', LOGICAL_WIDTH / 2, 356);

  // Bomb rescue CTA
  drawRoundedRect(ctx, 70, 372, 250, 42, 12);
  ctx.fillStyle = '#f43f5e';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13.5px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`💥 Dùng Bom Màu (còn ${state.boosters.bomb})`, LOGICAL_WIDTH / 2, 393);

  // Give up CTA
  drawRoundedRect(ctx, 70, 424, 250, 38, 12);
  ctx.fillStyle = '#475569';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('Kết thúc & Chơi lại', LOGICAL_WIDTH / 2, 443);
  ctx.restore();
}

function drawLevelClearModal(
  ctx: CanvasRenderingContext2D,
  state: PixelFlowState,
  theme: ThemeTokens,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  drawRoundedRect(ctx, 44, 276, 302, 132, 22);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(`✨ HOÀN THÀNH CẤP ${state.level}!`, LOGICAL_WIDTH / 2, 322);

  ctx.fillStyle = theme.textMuted;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`Đã phá sạch tranh ${state.title}!`, LOGICAL_WIDTH / 2, 356);
  ctx.restore();
}
