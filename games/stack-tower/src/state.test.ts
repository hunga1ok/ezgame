import { describe, expect, it } from 'vitest';
import {
  createInitialStackState,
  dropMovingBlock,
  INITIAL_BLOCK_WIDTH,
  PERFECT_TOLERANCE,
} from './state.js';

describe('stack-tower headless simulation', () => {
  it('awards perfect combo bonus when dropped within tolerance', () => {
    const state = createInitialStackState('test-seed');
    const base = state.blocks[0]!;
    state.moving.x = base.x + PERFECT_TOLERANCE - 1;

    const res = dropMovingBlock(state, () => 400);
    expect(res.outcome).toBe('perfect');
    expect(state.combo).toBe(1);
    expect(state.blocks.length).toBe(2);
    expect(state.blocks[1]!.width).toBe(INITIAL_BLOCK_WIDTH);
  });

  it('slices overhanging block when misaligned', () => {
    const state = createInitialStackState('test-seed');
    const base = state.blocks[0]!;
    state.moving.x = base.x + 40;

    const res = dropMovingBlock(state, () => 400);
    expect(res.outcome).toBe('sliced');
    expect(state.blocks[1]!.width).toBe(INITIAL_BLOCK_WIDTH - 40);
    expect(state.falling.length).toBe(1);
  });

  it('ends game when completely missing the stack', () => {
    const state = createInitialStackState('test-seed');
    state.moving.x = 390;

    const res = dropMovingBlock(state, () => 400);
    expect(res.outcome).toBe('miss');
    expect(state.isOver).toBe(true);
  });
});
