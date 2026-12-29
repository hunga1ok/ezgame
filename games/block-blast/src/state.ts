import { SeededRNG } from '@ezgame/core';

export const GRID_SIZE = 8;

export interface BlockShape {
  id: string;
  cells: ReadonlyArray<readonly [number, number]>; // [row, col]
  color: string;
  width: number;
  height: number;
}

export interface TrayPiece {
  shape: BlockShape;
  used: boolean;
}

export interface BlockBlastState {
  /** 8x8 grid storing hex color string or null */
  grid: (string | null)[][];
  tray: TrayPiece[];
  score: number;
  combo: number;
  maxCombo: number;
  linesCleared: number;
  moves: number;
  isOver: boolean;
}

export interface PlaceOutcome {
  placed: boolean;
  clearedRows: number[];
  clearedCols: number[];
  scoreDelta: number;
  combo: number;
  isOver: boolean;
}

const PALETTE = [
  '#38bdf8', // sky
  '#a855f7', // purple
  '#fb7185', // rose
  '#f59e0b', // amber
  '#34d399', // emerald
  '#6366f1', // indigo
  '#f97316', // orange
] as const;

const RAW_SHAPES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // Single & Dominoes
  [[0, 0]],
  [[0, 0], [0, 1]],
  [[0, 0], [1, 0]],
  // Lines 3 & 4
  [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  // Squares
  [[0, 0], [0, 1], [1, 0], [1, 1]],
  [
    [0, 0], [0, 1], [0, 2],
    [1, 0], [1, 1], [1, 2],
    [2, 0], [2, 1], [2, 2],
  ],
  // Small L corners
  [[0, 0], [1, 0], [1, 1]],
  [[0, 1], [1, 0], [1, 1]],
  [[0, 0], [0, 1], [1, 0]],
  [[0, 0], [0, 1], [1, 1]],
  // Classic L & T shapes
  [[0, 0], [1, 0], [2, 0], [2, 1]],
  [[0, 1], [1, 1], [2, 0], [2, 1]],
  [[0, 0], [0, 1], [0, 2], [1, 1]],
  [[0, 1], [1, 0], [1, 1], [1, 2]],
  // Z / S shapes
  [[0, 0], [0, 1], [1, 1], [1, 2]],
  [[0, 1], [0, 2], [1, 0], [1, 1]],
  // 2x3 rectangle
  [
    [0, 0], [0, 1], [0, 2],
    [1, 0], [1, 1], [1, 2],
  ],
];

function buildShape(cells: ReadonlyArray<readonly [number, number]>, color: string, idx: number): BlockShape {
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of cells) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  return {
    id: `shape-${idx}`,
    cells,
    color,
    width: maxC + 1,
    height: maxR + 1,
  };
}

export function createEmptyGrid(): (string | null)[][] {
  return Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => null));
}

export function canPlaceShape(
  grid: (string | null)[][],
  shape: BlockShape,
  originRow: number,
  originCol: number,
): boolean {
  for (const [dr, dc] of shape.cells) {
    const r = originRow + dr;
    const c = originCol + dc;
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return false;
    if (grid[r]![c] !== null) return false;
  }
  return true;
}

export function hasAnyValidMove(grid: (string | null)[][], tray: TrayPiece[]): boolean {
  for (const piece of tray) {
    if (piece.used) continue;
    for (let r = 0; r <= GRID_SIZE - piece.shape.height; r++) {
      for (let c = 0; c <= GRID_SIZE - piece.shape.width; c++) {
        if (canPlaceShape(grid, piece.shape, r, c)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Generates 3 pieces with a fairness guard: guarantees at least 1 piece
 * fits the current board if any small piece can possibly fit.
 */
export function generateTray(grid: (string | null)[][], rng: SeededRNG): TrayPiece[] {
  const pieces: TrayPiece[] = [];
  for (let i = 0; i < 3; i++) {
    const idx = rng.int(0, RAW_SHAPES.length - 1);
    const color = rng.pick(PALETTE);
    pieces.push({
      shape: buildShape(RAW_SHAPES[idx]!, color, idx),
      used: false,
    });
  }

  // Ensure fair playability if board still has room
  if (!hasAnyValidMove(grid, pieces)) {
    const fittable = RAW_SHAPES.map((cells, idx) =>
      buildShape(cells, rng.pick(PALETTE), idx),
    ).filter((shape) => {
      for (let r = 0; r <= GRID_SIZE - shape.height; r++) {
        for (let c = 0; c <= GRID_SIZE - shape.width; c++) {
          if (canPlaceShape(grid, shape, r, c)) return true;
        }
      }
      return false;
    });

    if (fittable.length > 0) {
      pieces[0] = { shape: rng.pick(fittable), used: false };
    }
  }

  return pieces;
}

export function createInitialBlockBlastState(rng: SeededRNG): BlockBlastState {
  const grid = createEmptyGrid();
  return {
    grid,
    tray: generateTray(grid, rng),
    score: 0,
    combo: 0,
    maxCombo: 0,
    linesCleared: 0,
    moves: 0,
    isOver: false,
  };
}

/** Preview which rows & columns would be cleared if `shape` is placed at (originRow, originCol) */
export function previewClears(
  grid: (string | null)[][],
  shape: BlockShape,
  originRow: number,
  originCol: number,
): { rows: number[]; cols: number[] } {
  if (!canPlaceShape(grid, shape, originRow, originCol)) {
    return { rows: [], cols: [] };
  }
  const placedSet = new Set<string>();
  for (const [dr, dc] of shape.cells) {
    placedSet.add(`${originRow + dr},${originCol + dc}`);
  }

  const rows: number[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    let full = true;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r]![c] === null && !placedSet.has(`${r},${c}`)) {
        full = false;
        break;
      }
    }
    if (full) rows.push(r);
  }

  const cols: number[] = [];
  for (let c = 0; c < GRID_SIZE; c++) {
    let full = true;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (grid[r]![c] === null && !placedSet.has(`${r},${c}`)) {
        full = false;
        break;
      }
    }
    if (full) cols.push(c);
  }

  return { rows, cols };
}

export function placeTrayPiece(
  state: BlockBlastState,
  trayIndex: number,
  originRow: number,
  originCol: number,
  rng: SeededRNG,
): PlaceOutcome {
  const piece = state.tray[trayIndex];
  if (!piece || piece.used || state.isOver) {
    return { placed: false, clearedRows: [], clearedCols: [], scoreDelta: 0, combo: state.combo, isOver: state.isOver };
  }

  if (!canPlaceShape(state.grid, piece.shape, originRow, originCol)) {
    return { placed: false, clearedRows: [], clearedCols: [], scoreDelta: 0, combo: state.combo, isOver: state.isOver };
  }

  // Commit cells
  for (const [dr, dc] of piece.shape.cells) {
    state.grid[originRow + dr]![originCol + dc] = piece.shape.color;
  }
  piece.used = true;
  state.moves += 1;

  // Detect full rows & columns
  const clearedRows: number[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    if (state.grid[r]!.every((cell) => cell !== null)) {
      clearedRows.push(r);
    }
  }
  const clearedCols: number[] = [];
  for (let c = 0; c < GRID_SIZE; c++) {
    let full = true;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (state.grid[r]![c] === null) {
        full = false;
        break;
      }
    }
    if (full) clearedCols.push(c);
  }

  // Clear cells
  for (const r of clearedRows) {
    for (let c = 0; c < GRID_SIZE; c++) state.grid[r]![c] = null;
  }
  for (const c of clearedCols) {
    for (let r = 0; r < GRID_SIZE; r++) state.grid[r]![c] = null;
  }

  const totalLines = clearedRows.length + clearedCols.length;
  let scoreDelta = piece.shape.cells.length * 10;

  if (totalLines > 0) {
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.linesCleared += totalLines;
    // Reward multi-line blasts and combos exponentially
    const lineBonus = totalLines * 100 * totalLines;
    const comboMultiplier = 1 + (state.combo - 1) * 0.5;
    scoreDelta += Math.round(lineBonus * comboMultiplier);
  } else {
    state.combo = 0;
  }

  state.score += scoreDelta;

  // Refill tray if all 3 pieces placed
  if (state.tray.every((p) => p.used)) {
    state.tray = generateTray(state.grid, rng);
  }

  state.isOver = !hasAnyValidMove(state.grid, state.tray);

  return {
    placed: true,
    clearedRows,
    clearedCols,
    scoreDelta,
    combo: state.combo,
    isOver: state.isOver,
  };
}
