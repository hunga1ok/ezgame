import { describe, expect, it } from 'vitest';
import {
  createBusJamLevel,
  DOCK_SLOTS,
  findBlockingVehicle,
  flushAllBoarding,
  isDockDeadlocked,
  isLotClearable,
  solveLevel,
  stepBoarding,
  tapLotVehicle,
  type BusColorId,
  type BusJamState,
} from './state.js';

describe('bus-jam headless simulation & solvability guarantees', () => {
  it('guarantees exact seat-to-passenger conservation, zero lot deadlocks, and full solvability across levels 1-8 and multiple seeds', () => {
    const seeds = ['alpha', 'beta', 'daily-2026'];

    for (const seed of seeds) {
      for (let lv = 1; lv <= 8; lv++) {
        const state = createBusJamLevel(lv, seed);

        // 1. Lot must have zero cyclic deadlocks
        expect(isLotClearable(state.lot, state.rows, state.cols)).toBe(true);

        // 2. Total seats per color must equal total passengers per color
        const seatsByColor = new Map<BusColorId, number>();
        for (const v of state.lot) {
          seatsByColor.set(v.color, (seatsByColor.get(v.color) ?? 0) + v.capacity);
        }
        const passByColor = new Map<BusColorId, number>();
        for (const c of state.queue) {
          passByColor.set(c, (passByColor.get(c) ?? 0) + 1);
        }
        expect(seatsByColor).toEqual(passByColor);

        // 3. Automated solver must actually beat the level under real 5-slot dock rules!
        const solution = solveLevel(state, 4000);
        expect(solution, `Level ${lv} (seed=${seed}) should be solvable`).not.toBeNull();
        expect(solution!.length).toBe(state.lot.length);

        // Replay the solution step-by-step on the real state machine
        for (const vid of solution!) {
          const res = tapLotVehicle(state, vid);
          expect(res.outcome).toBe('launched');
          flushAllBoarding(state);
        }
        expect(state.status).toBe('level-clear');
        expect(state.queue.length).toBe(0);
        expect(state.lot.length).toBe(0);
        expect(state.dock.every((s) => s === null)).toBe(true);
      }
    }
  });

  it('rejects tapping a blocked vehicle and returns the blocking vehicle', () => {
    const state: BusJamState = {
      level: 1,
      rows: 5,
      cols: 5,
      lot: [
        { id: 'front', color: 'cyan', kind: 'car', length: 2, capacity: 4, row: 1, col: 2, dir: 'up' },
        { id: 'back', color: 'red', kind: 'car', length: 2, capacity: 4, row: 3, col: 2, dir: 'up' },
      ],
      dock: Array.from({ length: DOCK_SLOTS }, () => null),
      queue: ['cyan', 'cyan', 'cyan', 'cyan', 'red', 'red', 'red', 'red'],
      totalPassengers: 8,
      boardedPassengers: 0,
      vehiclesCleared: 0,
      score: 0,
      moves: 0,
      status: 'playing',
      hintVehicleId: null,
    };

    expect(findBlockingVehicle(state.lot[1]!, state.lot, 5, 5)?.id).toBe('front');
    const blockedRes = tapLotVehicle(state, 'back');
    expect(blockedRes.outcome).toBe('blocked');
    expect(blockedRes.blocker?.id).toBe('front');
    expect(state.lot.length).toBe(2);

    // Tapping front vehicle clears the way for back vehicle
    const frontRes = tapLotVehicle(state, 'front');
    expect(frontRes.outcome).toBe('launched');
    const backRes = tapLotVehicle(state, 'back');
    expect(backRes.outcome).toBe('launched');
  });

  it('triggers game-over deadlock when all 5 dock slots are parked with non-matching colors', () => {
    const state: BusJamState = {
      level: 1,
      rows: 5,
      cols: 5,
      lot: [
        { id: 'last', color: 'purple', kind: 'car', length: 2, capacity: 4, row: 0, col: 0, dir: 'up' },
      ],
      dock: [
        { id: 'd0', color: 'red', kind: 'car', capacity: 4, passengers: 0, slotIndex: 0, status: 'parked' },
        { id: 'd1', color: 'red', kind: 'car', capacity: 4, passengers: 0, slotIndex: 1, status: 'parked' },
        { id: 'd2', color: 'yellow', kind: 'car', capacity: 4, passengers: 0, slotIndex: 2, status: 'parked' },
        { id: 'd3', color: 'green', kind: 'car', capacity: 4, passengers: 0, slotIndex: 3, status: 'parked' },
        { id: 'd4', color: 'orange', kind: 'car', capacity: 4, passengers: 0, slotIndex: 4, status: 'parked' },
      ],
      queue: ['purple', 'purple', 'purple', 'purple'],
      totalPassengers: 4,
      boardedPassengers: 0,
      vehiclesCleared: 0,
      score: 0,
      moves: 5,
      status: 'playing',
      hintVehicleId: null,
    };

    expect(isDockDeadlocked(state)).toBe(true);
    const step = stepBoarding(state);
    expect(step.deadlocked).toBe(true);
    expect(state.status).toBe('game-over');
  });
});
