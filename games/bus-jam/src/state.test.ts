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
  useFlipVehicle,
  useShuffleQueue,
  useVipRescue,
  VIP_SLOT_INDEX,
  type BusColorId,
  type BusJamState,
} from './state.js';

describe('bus-jam headless simulation, 4/8/16/32 fleet, and boosters', () => {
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

  it('guarantees exact seat-to-passenger conservation, zero lot deadlocks, and booster-free solvability across levels 1-8', () => {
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
        expect(state.vipSlot).toBeNull();
        expect(state.dock.every((s) => s === null)).toBe(true);
      }
    }
  });

  it('rejects tapping a blocked vehicle with exact distance and allows Flip & VIP Helicopter boosters to bypass', () => {
    const state: BusJamState = {
      level: 1,
      rows: 6,
      cols: 6,
      lot: [
        { id: 'front', color: 'cyan', kind: 'sedan', length: 2, capacity: 4, row: 0, col: 2, dir: 'up' },
        { id: 'back', color: 'red', kind: 'suv', length: 2, capacity: 8, row: 3, col: 2, dir: 'up' },
      ],
      dock: Array.from({ length: DOCK_SLOTS }, () => null),
      vipSlot: null,
      queue: [
        'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red',
        'cyan', 'cyan', 'cyan', 'cyan',
      ],
      totalPassengers: 12,
      boardedPassengers: 0,
      vehiclesCleared: 0,
      score: 0,
      moves: 0,
      boosters: { shuffle: 3, flip: 3, vip: 2 },
      activeBooster: null,
      status: 'playing',
      hintVehicleId: null,
    };

    expect(findBlockingVehicle(state.lot[1]!, state.lot, 6, 6)?.id).toBe('front');
    const blockedRes = tapLotVehicle(state, 'back');
    expect(blockedRes.outcome).toBe('blocked');
    expect(blockedRes.blocker?.id).toBe('front');
    expect(blockedRes.distCells).toBe(1); // 1 empty cell between row 1 and row 3

    // Flip booster reverses 'back' from 'up' -> 'down' (now unblocked!)
    const flipped = useFlipVehicle(state, 'back');
    expect(flipped?.dir).toBe('down');
    expect(state.boosters.flip).toBe(2);
    expect(findBlockingVehicle(flipped!, state.lot, 6, 6)).toBeNull();

    // Flip it back up and test VIP Helicopter Rescue airlifting straight into Golden VIP bay
    useFlipVehicle(state, 'back');
    const vipRes = useVipRescue(state, 'back');
    expect(vipRes.outcome).toBe('launched');
    expect(vipRes.slotIndex).toBe(VIP_SLOT_INDEX);
    expect(vipRes.isVip).toBe(true);
    expect(state.vipSlot?.id).toBe('back');
    expect(state.boosters.vip).toBe(1);

    // Boarding from VIP bay should board all 8 red passengers and clear VIP slot!
    flushAllBoarding(state);
    expect(state.vipSlot).toBeNull();
    expect(state.queue.length).toBe(4);
  });

  it('triggers jammed recovery when boosters exist, rescues via Shuffle, and triggers game-over when no boosters remain', () => {
    const state: BusJamState = {
      level: 1,
      rows: 6,
      cols: 6,
      lot: [
        { id: 'last', color: 'purple', kind: 'coach', length: 4, capacity: 32, row: 0, col: 0, dir: 'right' },
      ],
      dock: [
        { id: 'd0', color: 'red', kind: 'sedan', capacity: 4, passengers: 0, slotIndex: 0, isVip: false, status: 'parked' },
        { id: 'd1', color: 'red', kind: 'suv', capacity: 8, passengers: 0, slotIndex: 1, isVip: false, status: 'parked' },
        { id: 'd2', color: 'yellow', kind: 'minibus', capacity: 16, passengers: 0, slotIndex: 2, isVip: false, status: 'parked' },
        { id: 'd3', color: 'green', kind: 'sedan', capacity: 4, passengers: 0, slotIndex: 3, isVip: false, status: 'parked' },
        { id: 'd4', color: 'orange', kind: 'suv', capacity: 8, passengers: 0, slotIndex: 4, isVip: false, status: 'parked' },
      ],
      vipSlot: null,
      queue: [
        ...Array.from({ length: 4 }, () => 'purple' as BusColorId),
        ...Array.from({ length: 4 }, () => 'red' as BusColorId),
      ],
      totalPassengers: 8,
      boardedPassengers: 0,
      vehiclesCleared: 0,
      score: 0,
      moves: 5,
      boosters: { shuffle: 1, flip: 0, vip: 0 },
      activeBooster: null,
      status: 'playing',
      hintVehicleId: null,
    };

    expect(isDockDeadlocked(state)).toBe(true);
    const jamStep = stepBoarding(state);
    expect(jamStep.jammed).toBe(true);
    expect(state.status).toBe('jammed');

    // Shuffle booster rescues the jammed dock by pulling matching 'red' passengers to front!
    expect(useShuffleQueue(state)).toBe(true);
    expect(state.status).toBe('playing');
    expect(state.queue[0]).toBe('red');
    flushAllBoarding(state);
    expect(state.dock[0]).toBeNull(); // Red sedan filled & departed!

    // Now simulate true game-over with 0 boosters left
    state.dock[0] = { id: 'd5', color: 'green', kind: 'sedan', capacity: 4, passengers: 0, slotIndex: 0, isVip: false, status: 'parked' };
    state.boosters = { shuffle: 0, flip: 0, vip: 0 };
    const deadStep = stepBoarding(state);
    expect(deadStep.deadlocked).toBe(true);
    expect(state.status).toBe('game-over');
  });
});
