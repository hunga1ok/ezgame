import { describe, expect, it } from 'vitest';
import {
  canLaunchOntoBelt,
  createPixelFlowLevel,
  getBestFlowHint,
  launchFromHolding,
  launchFromSupply,
  stepPixelFlow,
  useColorBomb,
  useFlowShuffle,
  type FlowColorId,
} from './state.js';

describe('pixel-flow headless conveyor simulation & solvability', () => {
  it('conserves exact ammo-to-pixel counts per color across Levels 1-8', () => {
    for (let lv = 1; lv <= 8; lv++) {
      const state = createPixelFlowLevel(lv, 'pf-test');
      const gridCounts = new Map<FlowColorId, number>();
      for (let r = 0; r < state.rows; r++) {
        for (let c = 0; c < state.cols; c++) {
          const col = state.grid[r]![c];
          if (col) gridCounts.set(col, (gridCounts.get(col) ?? 0) + 1);
        }
      }

      const ammoCounts = new Map<FlowColorId, number>();
      for (const lane of state.supply) {
        for (const s of lane) {
          ammoCounts.set(s.color, (ammoCounts.get(s.color) ?? 0) + s.ammo);
        }
      }

      expect(ammoCounts, `Level ${lv} ammo should match grid pixels`).toEqual(gridCounts);
      expect(state.totalPixels).toBeGreaterThan(20);
    }
  });

  it('clears Levels 1-8 completely using the greedy hint policy without needing boosters', () => {
    for (let lv = 1; lv <= 8; lv++) {
      const state = createPixelFlowLevel(lv, 'pf-solve', 0, { shuffle: 0, bomb: 0 });

      let safetySteps = 0;
      while (state.status === 'playing' && safetySteps < 2000) {
        safetySteps++;
        if (canLaunchOntoBelt(state)) {
          const hint = getBestFlowHint(state);
          if (hint) {
            if (hint.source === 'holding') launchFromHolding(state, hint.index);
            else launchFromSupply(state, hint.index);
          }
        }
        // Step belt smoothly in 50ms increments
        stepPixelFlow(state, 0.05);
      }

      expect(state.status, `Level ${lv} (${state.title}) should clear cleanly`).toBe('level-clear');
      expect(state.remainingPixels).toBe(0);
    }
  });

  it('supports Shuffle and Color Bomb boosters including rescuing a jammed holding dock', () => {
    const state = createPixelFlowLevel(1, 'pf-boost');
    expect(useFlowShuffle(state)).toBe(true);
    expect(state.boosters.shuffle).toBe(1);

    // Simulate a jammed holding dock with an overflow shooter
    state.status = 'jammed';
    const front = state.supply[0]!.shift()!;
    state.pendingOverflow = front;
    const beforePixels = state.remainingPixels;

    const bombRes = useColorBomb(state);
    expect(bombRes).not.toBeNull();
    expect(bombRes!.clearedColor).toBe(front.color);
    expect(bombRes!.blastedCoords.length).toBe(front.ammo);
    expect(state.remainingPixels).toBe(beforePixels - front.ammo);
    expect(state.status).toBe('playing');
    expect(state.boosters.bomb).toBe(1);
  });
});
