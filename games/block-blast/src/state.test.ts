import { describe, expect, it } from 'vitest';
import { SeededRNG } from '@ezgame/core';
import {
  createInitialBlockBlastState,
  GRID_SIZE,
  placeTrayPiece,
  previewClears,
  type BlockShape,
} from './state.js';

describe('block-blast headless simulation', () => {
  it('clears a completed row and awards line + combo score', () => {
    const rng = new SeededRNG('bb-seed');
    const state = createInitialBlockBlastState(rng);

    // Fill row 0 except columns 6 and 7
    for (let c = 0; c < GRID_SIZE - 2; c++) {
      state.grid[0]![c] = '#38bdf8';
    }

    const domino: BlockShape = {
      id: 'domino',
      cells: [[0, 0], [0, 1]],
      color: '#a855f7',
      width: 2,
      height: 1,
    };
    state.tray[0] = { shape: domino, used: false };

    const preview = previewClears(state.grid, domino, 0, 6);
    expect(preview.rows).toEqual([0]);
    expect(preview.cols).toEqual([]);

    const outcome = placeTrayPiece(state, 0, 0, 6, rng);
    expect(outcome.placed).toBe(true);
    expect(outcome.clearedRows).toEqual([0]);
    expect(outcome.combo).toBe(1);
    expect(state.grid[0]!.every((cell) => cell === null)).toBe(true);
    expect(state.score).toBe(120); // 2*10 placement + 100 line clear
  });

  it('detects game over when no tray piece can fit on a nearly full board', () => {
    const rng = new SeededRNG('bb-over');
    const state = createInitialBlockBlastState(rng);

    // Fill board except two diagonals so no row/col is complete and no 3x3 block can fit
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const isHole = c === r || c === (r + 3) % GRID_SIZE;
        state.grid[r]![c] = isHole ? null : '#38bdf8';
      }
    }

    const single: BlockShape = { id: 'single', cells: [[0, 0]], color: '#f59e0b', width: 1, height: 1 };
    const big3x3: BlockShape = {
      id: 'big',
      cells: [
        [0, 0], [0, 1], [0, 2],
        [1, 0], [1, 1], [1, 2],
        [2, 0], [2, 1], [2, 2],
      ],
      color: '#fb7185',
      width: 3,
      height: 3,
    };

    state.tray = [
      { shape: single, used: false },
      { shape: big3x3, used: false },
      { shape: big3x3, used: false },
    ];

    const outcome = placeTrayPiece(state, 0, 0, 0, rng);
    expect(outcome.placed).toBe(true);
    expect(outcome.isOver).toBe(true);
  });
});
