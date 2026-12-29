import type { ThemeTokens } from '@ezgame/core';
import { drawRoundedRect, type ParticleSystem } from '@ezgame/kit';
import {
  canPlaceShape,
  GRID_SIZE,
  previewClears,
  type BlockBlastState,
  type BlockShape,
} from './state.js';

export const LOGICAL_WIDTH = 390;
export const LOGICAL_HEIGHT = 700;

export const BOARD_SIZE = 344;
export const BOARD_X = (LOGICAL_WIDTH - BOARD_SIZE) / 2;
export const BOARD_Y = 122;
export const CELL_SIZE = BOARD_SIZE / GRID_SIZE;
export const CELL_GAP = 4;

export const TRAY_Y = 515;
export const TRAY_SLOT_WIDTH = 114;
export const TRAY_START_X = (LOGICAL_WIDTH - TRAY_SLOT_WIDTH * 3) / 2;
export const TRAY_CELL_SIZE = 20;

/** Lifts dragged piece above the user's thumb on mobile touch screens */
export const DRAG_THUMB_OFFSET_Y = -66;

export interface DragSession {
  trayIndex: number;
  pointerX: number;
  pointerY: number;
  snapRow: number | null;
  snapCol: number | null;
}

export function getTraySlotCenter(index: number): { x: number; y: number } {
  return {
    x: TRAY_START_X + index * TRAY_SLOT_WIDTH + TRAY_SLOT_WIDTH / 2,
    y: TRAY_Y + 62,
  };
}

export function hitTestTray(x: number, y: number, state: BlockBlastState): number {
  if (y < TRAY_Y - 12 || y > TRAY_Y + 135) return -1;
  for (let i = 0; i < state.tray.length; i++) {
    const piece = state.tray[i];
    if (!piece || piece.used) continue;
    const slotLeft = TRAY_START_X + i * TRAY_SLOT_WIDTH;
    if (x >= slotLeft && x <= slotLeft + TRAY_SLOT_WIDTH) {
      return i;
    }
  }
  return -1;
}

export function computeSnapTarget(
  shape: BlockShape,
  pointerX: number,
  pointerY: number,
  grid: (string | null)[][],
): { row: number; col: number } | null {
  const piecePixelW = shape.width * CELL_SIZE;
  const piecePixelH = shape.height * CELL_SIZE;
  const topLeftX = pointerX - piecePixelW / 2;
  const topLeftY = pointerY + DRAG_THUMB_OFFSET_Y - piecePixelH / 2;

  const col = Math.round((topLeftX - BOARD_X) / CELL_SIZE);
  const row = Math.round((topLeftY - BOARD_Y) / CELL_SIZE);

  if (canPlaceShape(grid, shape, row, col)) {
    return { row, col };
  }
  return null;
}

export function cellToCenter(row: number, col: number): { x: number; y: number } {
  return {
    x: BOARD_X + col * CELL_SIZE + CELL_SIZE / 2,
    y: BOARD_Y + row * CELL_SIZE + CELL_SIZE / 2,
  };
}

export function renderBlockBlast(
  ctx: CanvasRenderingContext2D,
  state: BlockBlastState,
  drag: DragSession | null,
  theme: ThemeTokens,
  particles: ParticleSystem,
): void {
  // Background
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Combo indicator above board
  if (state.combo >= 1) {
    ctx.save();
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.accent;
    ctx.fillText(`⚡ COMBO STREAK x${state.combo}`, LOGICAL_WIDTH / 2, BOARD_Y - 18);
    ctx.restore();
  }

  // Board outer container
  ctx.save();
  drawRoundedRect(ctx, BOARD_X - 8, BOARD_Y - 8, BOARD_SIZE + 16, BOARD_SIZE + 16, 16);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.restore();

  // Compute clear preview if dragging over a valid slot
  const draggedPiece = drag ? state.tray[drag.trayIndex] : null;
  const clearHighlight =
    drag && draggedPiece && drag.snapRow !== null && drag.snapCol !== null
      ? previewClears(state.grid, draggedPiece.shape, drag.snapRow, drag.snapCol)
      : { rows: [], cols: [] };
  const highlightRows = new Set(clearHighlight.rows);
  const highlightCols = new Set(clearHighlight.cols);

  // Draw 8x8 board cells
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const x = BOARD_X + c * CELL_SIZE + CELL_GAP / 2;
      const y = BOARD_Y + r * CELL_SIZE + CELL_GAP / 2;
      const size = CELL_SIZE - CELL_GAP;
      const color = state.grid[r]![c];

      if (color) {
        const willClear = highlightRows.has(r) || highlightCols.has(c);
        drawGemCell(ctx, x, y, size, willClear ? theme.accent : color, willClear);
      } else {
        drawRoundedRect(ctx, x, y, size, size, 6);
        ctx.fillStyle = theme.surfaceAlt;
        ctx.fill();
      }
    }
  }

  // Draw ghost placement preview on board
  if (drag && draggedPiece && drag.snapRow !== null && drag.snapCol !== null) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (const [dr, dc] of draggedPiece.shape.cells) {
      const r = drag.snapRow + dr;
      const c = drag.snapCol + dc;
      const x = BOARD_X + c * CELL_SIZE + CELL_GAP / 2;
      const y = BOARD_Y + r * CELL_SIZE + CELL_GAP / 2;
      const size = CELL_SIZE - CELL_GAP;
      drawGemCell(ctx, x, y, size, draggedPiece.shape.color, false);
    }
    ctx.restore();
  }

  // Tray panel backdrop
  ctx.save();
  drawRoundedRect(ctx, BOARD_X - 8, TRAY_Y, BOARD_SIZE + 16, 126, 16);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.restore();

  // Draw resting tray pieces
  for (let i = 0; i < state.tray.length; i++) {
    const piece = state.tray[i];
    if (!piece || piece.used) continue;
    if (drag && drag.trayIndex === i) continue;

    const center = getTraySlotCenter(i);
    const pw = piece.shape.width * TRAY_CELL_SIZE;
    const ph = piece.shape.height * TRAY_CELL_SIZE;
    const startX = center.x - pw / 2;
    const startY = center.y - ph / 2;

    for (const [dr, dc] of piece.shape.cells) {
      drawGemCell(
        ctx,
        startX + dc * TRAY_CELL_SIZE + 1,
        startY + dr * TRAY_CELL_SIZE + 1,
        TRAY_CELL_SIZE - 2,
        piece.shape.color,
        false,
      );
    }
  }

  // Helper caption for first move
  if (state.moves === 0 && !drag) {
    ctx.save();
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.textMuted;
    ctx.fillText('DRAG A PIECE ONTO THE BOARD', LOGICAL_WIDTH / 2, TRAY_Y + 148);
    ctx.restore();
  }

  // Draw actively dragged piece floating above thumb
  if (drag && draggedPiece) {
    const shape = draggedPiece.shape;
    const cellSz = CELL_SIZE - CELL_GAP;
    const totalW = shape.width * CELL_SIZE;
    const totalH = shape.height * CELL_SIZE;
    const ox = drag.pointerX - totalW / 2;
    const oy = drag.pointerY + DRAG_THUMB_OFFSET_Y - totalH / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 8;
    for (const [dr, dc] of shape.cells) {
      drawGemCell(
        ctx,
        ox + dc * CELL_SIZE + CELL_GAP / 2,
        oy + dr * CELL_SIZE + CELL_GAP / 2,
        cellSz,
        shape.color,
        false,
      );
    }
    ctx.restore();
  }

  particles.render(ctx);
}

function drawGemCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  glow: boolean,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 7);
  ctx.fillStyle = color;
  ctx.fill();

  // Top highlight facet
  drawRoundedRect(ctx, x + 2, y + 2, size - 4, size * 0.42, 5);
  ctx.fillStyle = glow ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.22)';
  ctx.fill();

  // Subtle bottom shade
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(x + 3, y + size - 4, Math.max(0, size - 6), 2);
  ctx.restore();
}
