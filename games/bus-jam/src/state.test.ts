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

describe('bus-jam headless simulation & 4/8/16/32 fleet solvability', () => {
  it('spawns all 4 realistic vehicle classes (4, 8, 16, 32 seats) on Level 1', () => {
    const state = createBusJamLevel(1, 'showcase-seed');
    const kinds = new Set(state.lot.map((v) => v.kind));
    expect(kinds.has('sedan')).toBe(true);
    expect(kinds.has('suv')).toBe(true);
    expect(kinds.has('minibus')).toBe(true);
    expect(kinds.has('coach')).toBe(true);

    const capacities = new Set(state.lot.map((v) => v.capacity));
    expect(capacities).toEqual(new Set([4, 8, 16, 32]));
  });

  it('guarantees exact seat-to-passenger conservation, zero lot deadlocks, and full solvability across levels 1-8 and multiple seeds', () => {
    const seeds = ['alpha', 'beta', 'daily-2026'];

    for (const seed of seeds) {
      for (let lv = 1; lv <= 8; lv++) {
        const state = createBusJamLevel(lv, seed);

        expect(isLotClearable(state.lot, state.rows, state.cols)).toBe(true);

        const seatsByColor = new Map<BusColorId, number>();
        for (const v of state.lot) {
          seatsByColor.set(v.color, (seatsByColor.get(v.color) ?? 0) + v.capacity);
        }
        const passByColor = new Map<BusColorId, number>();
        for (const c of state.queue) {
          passByColor.set(c, (passByColor.get(c) ?? 0) + 1);
        }
        expect(seatsByColor).toEqual(passByColor);

        const solution = solveLevel(state, 4000);
        expect(solution, `Level ${lv} (seed=${seed}) should be solvable`).not.toBeNull();
        expect(solution!.length).toBe(state.lot.length);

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
      rows: 6,
      cols: 6,
      lot: [
        { id: 'front', color: 'cyan', kind: 'sedan', length: 2, capacity: 4, row: 1, col: 2, dir: 'up' },
        { id: 'back', color: 'red', kind: 'suv', length: 2, capacity: 8, row: 3, col: 2, dir: 'up' },
      ],
      dock: Array.from({ length: DOCK_SLOTS }, () => null),
      queue: [
        'cyan', 'cyan', 'cyan', 'cyan',
        'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red',
      ],
      totalPassengers: 12,
      boardedPassengers: 0,
      vehiclesCleared: 0,
      score: 0,
      moves: 0,
      status: 'playing',
      hintVehicleId: null,
    };

    expect(findBlockingVehicle(state.lot[1]!, state.lot, 6, 6)?.id).toBe('front');
    const blockedRes = tapLotVehicle(state, 'back');
    expect(blockedRes.outcome).toBe('blocked');
    expect(blockedRes.blocker?.id).toBe('front');

    expect(tapLotVehicle(state, 'front').outcome).toBe('launched');
    expect(tapLotVehicle(state, 'back').outcome).toBe('launched');
  });

  it('triggers game-over deadlock when all 5 dock slots are parked with non-matching colors', () => {
    const state: BusJamState = {
      level: 1,
      rows: 6,
      cols: 6,
      lot: [
        { id: 'last', color: 'purple', kind: 'coach', length: 4, capacity: 32, row: 0, col: 0, dir: 'right' },
      ],
      dock: [
        { id: 'd0', color: 'red', kind: 'sedan', capacity: 4, passengers: 0, slotIndex: 0, status: 'parked' },
        { id: 'd1', color: 'red', kind: 'suv', capacity: 8, passengers: 0, slotIndex: 1, status: 'parked' },
        { id: 'd2', color: 'yellow', kind: 'minibus', capacity: 16, passengers: 0, slotIndex: 2, status: 'parked' },
        { id: 'd3', color: 'green', kind: 'sedan', capacity: 4, passengers: 0, slotIndex: 3, status: 'parked' },
        { id: 'd4', color: 'orange', kind: 'suv', capacity: 8, passengers: 0, slotIndex: 4, status: 'parked' },
      ],
      queue: Array.from({ length: 32 }, () => 'purple' as BusColorId),
      totalPassengers: 32,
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
