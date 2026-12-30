import { SeededRNG } from '@ezgame/core';

export type Direction = 'up' | 'down' | 'left' | 'right';
/**
 * 4 distinct realistic vehicle classes:
 * - sedan:   Xe con 4 chỗ  (2 cells, 4 seats)
 * - suv:     Xe 7–8 chỗ    (2 cells wider/taller, 8 seats)
 * - minibus: Xe 16 chỗ     (3 cells commercial van, 16 seats)
 * - coach:   Xe 32 chỗ     (4 cells tour coach bus, 32 seats)
 */
export type VehicleKind = 'sedan' | 'suv' | 'minibus' | 'coach';

export const OPPOSITE_DIR: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export interface VehicleClassSpec {
  kind: VehicleKind;
  length: 2 | 3 | 4;
  capacity: number;
  labelVi: string;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleClassSpec> = {
  sedan: { kind: 'sedan', length: 2, capacity: 4, labelVi: 'Xe 4 chỗ' },
  suv: { kind: 'suv', length: 2, capacity: 8, labelVi: 'Xe 8 chỗ' },
  minibus: { kind: 'minibus', length: 3, capacity: 16, labelVi: 'Xe 16 chỗ' },
  coach: { kind: 'coach', length: 4, capacity: 32, labelVi: 'Xe 32 chỗ' },
};

export type BusColorId =
  | 'cyan'
  | 'red'
  | 'yellow'
  | 'green'
  | 'purple'
  | 'orange'
  | 'pink';

export interface BusColorSpec {
  id: BusColorId;
  main: string;
  roof: string;
  dark: string;
  label: string;
}

export const BUS_COLORS: Record<BusColorId, BusColorSpec> = {
  cyan: { id: 'cyan', main: '#00d8ff', roof: '#3be2ff', dark: '#006f8f', label: 'Lam' },
  red: { id: 'red', main: '#ff1e27', roof: '#ff474f', dark: '#9e0008', label: 'Đỏ' },
  yellow: { id: 'yellow', main: '#ffcc00', roof: '#ffdb38', dark: '#a67c00', label: 'Vàng' },
  green: { id: 'green', main: '#00d632', roof: '#2be856', dark: '#007518', label: 'Lục' },
  purple: { id: 'purple', main: '#9c36b5', roof: '#b94fd4', dark: '#521166', label: 'Tím' },
  orange: { id: 'orange', main: '#ff7b00', roof: '#ff9526', dark: '#a84700', label: 'Cam' },
  pink: { id: 'pink', main: '#ff5c97', roof: '#ff7aa9', dark: '#9e194b', label: 'Hồng' },
};

export const COLOR_ORDER: readonly BusColorId[] = [
  'cyan',
  'red',
  'yellow',
  'green',
  'purple',
  'orange',
  'pink',
];

export const DOCK_SLOTS = 5;
export const VIP_SLOT_INDEX = DOCK_SLOTS; // Index 5 represents the 6th Golden VIP bay

export interface BoosterCounts {
  shuffle: number;
  flip: number;
  vip: number;
}

export type ActiveBoosterMode = 'flip' | 'vip' | null;

export const DEFAULT_BOOSTERS: BoosterCounts = {
  shuffle: 3,
  flip: 3,
  vip: 2,
};

export interface LotVehicle {
  id: string;
  color: BusColorId;
  kind: VehicleKind;
  length: 2 | 3 | 4;
  capacity: number;
  row: number;
  col: number;
  dir: Direction;
}

export interface DockedVehicle {
  id: string;
  color: BusColorId;
  kind: VehicleKind;
  capacity: number;
  passengers: number;
  /** 0..4 for regular 'P' bays, VIP_SLOT_INDEX (5) for the Golden VIP bay */
  slotIndex: number;
  isVip: boolean;
  status: 'driving' | 'parked';
}

export interface LevelConfig {
  level: number;
  rows: number;
  cols: number;
  colorCount: number;
  fleetPlan: VehicleKind[];
  virtualDockLimit: number;
}

export interface BusJamState {
  level: number;
  rows: number;
  cols: number;
  lot: LotVehicle[];
  /** 5 regular angled 'P' bays */
  dock: (DockedVehicle | null)[];
  /** 6th Golden VIP bay exclusively usable via VIP Helicopter booster */
  vipSlot: DockedVehicle | null;
  /** Front of queue is index 0 */
  queue: BusColorId[];
  totalPassengers: number;
  boardedPassengers: number;
  vehiclesCleared: number;
  score: number;
  moves: number;
  boosters: BoosterCounts;
  activeBooster: ActiveBoosterMode;
  status: 'playing' | 'level-clear' | 'jammed' | 'game-over';
  hintVehicleId: string | null;
}

export interface TapVehicleResult {
  outcome: 'launched' | 'blocked' | 'dock-full' | 'ignored';
  vehicle?: LotVehicle;
  blocker?: LotVehicle;
  distCells?: number;
  slotIndex?: number;
  isVip?: boolean;
}

export interface BoardStepResult {
  boarded: boolean;
  boardedCount: number;
  color?: BusColorId;
  slotIndex?: number;
  departedVehicle?: DockedVehicle;
  scoreDelta: number;
  levelCleared: boolean;
  jammed: boolean;
  deadlocked: boolean;
}

export function getLevelConfig(level: number): LevelConfig {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) {
    return {
      level: 1,
      rows: 6,
      cols: 6,
      colorCount: 3,
      fleetPlan: ['coach', 'minibus', 'suv', 'suv', 'sedan', 'sedan', 'sedan'],
      virtualDockLimit: 3,
    };
  }
  if (lv === 2) {
    return {
      level: 2,
      rows: 6,
      cols: 6,
      colorCount: 4,
      fleetPlan: ['coach', 'minibus', 'minibus', 'suv', 'suv', 'suv', 'sedan', 'sedan', 'sedan'],
      virtualDockLimit: 3,
    };
  }
  if (lv === 3) {
    return {
      level: 3,
      rows: 7,
      cols: 6,
      colorCount: 5,
      fleetPlan: [
        'coach',
        'coach',
        'minibus',
        'minibus',
        'suv',
        'suv',
        'suv',
        'sedan',
        'sedan',
        'sedan',
        'sedan',
      ],
      virtualDockLimit: 4,
    };
  }

  const rows = 7;
  const cols = Math.min(7, 6 + Math.floor((lv - 3) / 2));
  const colorCount = Math.min(COLOR_ORDER.length, 5 + Math.floor((lv - 3) / 2));
  const extraSmall = Math.min(5, lv - 3);
  const fleetPlan: VehicleKind[] = [
    'coach',
    'coach',
    'minibus',
    'minibus',
    'minibus',
    'suv',
    'suv',
    'suv',
    'sedan',
    'sedan',
    'sedan',
    ...Array.from({ length: extraSmall }, (_, i): VehicleKind => (i % 2 === 0 ? 'suv' : 'sedan')),
  ];
  return {
    level: lv,
    rows,
    cols,
    colorCount,
    fleetPlan,
    virtualDockLimit: 4,
  };
}

export function getVehicleCells(
  v: Pick<LotVehicle, 'row' | 'col' | 'dir' | 'length'>,
): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  const horizontal = v.dir === 'left' || v.dir === 'right';
  for (let i = 0; i < v.length; i++) {
    cells.push(horizontal ? [v.row, v.col + i] : [v.row + i, v.col]);
  }
  return cells;
}

export function buildOccupancyGrid(
  vehicles: readonly LotVehicle[],
  rows: number,
  cols: number,
): (LotVehicle | null)[][] {
  const grid: (LotVehicle | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null),
  );
  for (const v of vehicles) {
    for (const [r, c] of getVehicleCells(v)) {
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        grid[r]![c] = v;
      }
    }
  }
  return grid;
}

export function findBlockerWithDistance(
  v: LotVehicle,
  vehicles: readonly LotVehicle[],
  rows: number,
  cols: number,
): { blocker: LotVehicle | null; distCells: number } {
  const grid = buildOccupancyGrid(vehicles, rows, cols);

  if (v.dir === 'up') {
    for (let r = v.row - 1; r >= 0; r--) {
      const hit = grid[r]![v.col];
      if (hit && hit.id !== v.id) return { blocker: hit, distCells: v.row - 1 - r };
    }
  } else if (v.dir === 'down') {
    for (let r = v.row + v.length; r < rows; r++) {
      const hit = grid[r]![v.col];
      if (hit && hit.id !== v.id) return { blocker: hit, distCells: r - (v.row + v.length) };
    }
  } else if (v.dir === 'left') {
    for (let c = v.col - 1; c >= 0; c--) {
      const hit = grid[v.row]![c];
      if (hit && hit.id !== v.id) return { blocker: hit, distCells: v.col - 1 - c };
    }
  } else if (v.dir === 'right') {
    for (let c = v.col + v.length; c < cols; c++) {
      const hit = grid[v.row]![c];
      if (hit && hit.id !== v.id) return { blocker: hit, distCells: c - (v.col + v.length) };
    }
  }

  return { blocker: null, distCells: 0 };
}

export function findBlockingVehicle(
  v: LotVehicle,
  vehicles: readonly LotVehicle[],
  rows: number,
  cols: number,
): LotVehicle | null {
  return findBlockerWithDistance(v, vehicles, rows, cols).blocker;
}

export function isLotClearable(
  vehicles: readonly LotVehicle[],
  rows: number,
  cols: number,
): boolean {
  const remaining = [...vehicles];
  while (remaining.length > 0) {
    let removedAny = false;
    for (let i = remaining.length - 1; i >= 0; i--) {
      const v = remaining[i]!;
      if (!findBlockingVehicle(v, remaining, rows, cols)) {
        remaining.splice(i, 1);
        removedAny = true;
      }
    }
    if (!removedAny) return false;
  }
  return true;
}

export function generateParkingLot(config: LevelConfig, rng: SeededRNG): LotVehicle[] {
  const { rows, cols, colorCount, fleetPlan } = config;
  const palette = COLOR_ORDER.slice(0, colorCount);
  const directions: Direction[] = ['up', 'down', 'left', 'right'];
  const vehicles: LotVehicle[] = [];
  const occupied = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));

  let idCounter = 1;

  for (const kind of fleetPlan) {
    const spec = VEHICLE_SPECS[kind];
    let placed = false;

    const candidates: Array<{ row: number; col: number; dir: Direction }> = [];
    for (const dir of directions) {
      const horizontal = dir === 'left' || dir === 'right';
      const maxRow = horizontal ? rows - 1 : rows - spec.length;
      const maxCol = horizontal ? cols - spec.length : cols - 1;
      for (let r = 0; r <= maxRow; r++) {
        for (let c = 0; c <= maxCol; c++) {
          let free = true;
          for (let i = 0; i < spec.length; i++) {
            const rr = horizontal ? r : r + i;
            const cc = horizontal ? c + i : c;
            if (occupied[rr]![cc]) {
              free = false;
              break;
            }
          }
          if (free) candidates.push({ row: r, col: c, dir });
        }
      }
    }

    const shuffled = rng.shuffle(candidates);
    for (const cand of shuffled) {
      const v: LotVehicle = {
        id: `v${idCounter}`,
        color: palette[(idCounter - 1) % palette.length]!,
        kind: spec.kind,
        length: spec.length,
        capacity: spec.capacity,
        row: cand.row,
        col: cand.col,
        dir: cand.dir,
      };
      if (!isLotClearable([...vehicles, v], rows, cols)) continue;

      vehicles.push(v);
      for (const [r, c] of getVehicleCells(v)) occupied[r]![c] = true;
      idCounter++;
      placed = true;
      break;
    }

    if (!placed && kind === 'coach') {
      const fallback = VEHICLE_SPECS.minibus;
      for (const dir of rng.shuffle(directions)) {
        const horizontal = dir === 'left' || dir === 'right';
        const maxRow = horizontal ? rows - 1 : rows - fallback.length;
        const maxCol = horizontal ? cols - fallback.length : cols - 1;
        let done = false;
        for (let r = 0; r <= maxRow && !done; r++) {
          for (let c = 0; c <= maxCol && !done; c++) {
            const v: LotVehicle = {
              id: `v${idCounter}`,
              color: palette[(idCounter - 1) % palette.length]!,
              kind: fallback.kind,
              length: fallback.length,
              capacity: fallback.capacity,
              row: r,
              col: c,
              dir,
            };
            const cells = getVehicleCells(v);
            if (cells.some(([rr, cc]) => occupied[rr]![cc])) continue;
            if (!isLotClearable([...vehicles, v], rows, cols)) continue;
            vehicles.push(v);
            for (const [rr, cc] of cells) occupied[rr]![cc] = true;
            idCounter++;
            done = true;
          }
        }
        if (done) break;
      }
    }
  }

  const shuffledColors = rng.shuffle(vehicles.map((_, idx) => palette[idx % palette.length]!));
  for (let i = 0; i < vehicles.length; i++) {
    vehicles[i]!.color = shuffledColors[i]!;
  }

  return vehicles;
}

export function generateSolvableQueue(
  lot: readonly LotVehicle[],
  rows: number,
  cols: number,
  virtualDockLimit: number,
  rng: SeededRNG,
): BusColorId[] {
  const remaining = [...lot];
  const virtualDock: Array<{ vehicle: LotVehicle; seatsLeft: number }> = [];
  const queue: BusColorId[] = [];
  const maxDock = Math.max(2, Math.min(DOCK_SLOTS - 1, virtualDockLimit));

  while (remaining.length > 0 || virtualDock.length > 0) {
    const desiredFill =
      remaining.length > 0
        ? Math.min(maxDock, Math.max(virtualDock.length, rng.int(Math.min(2, maxDock), maxDock)))
        : virtualDock.length;

    while (remaining.length > 0 && virtualDock.length < desiredFill) {
      const unblocked = remaining.filter((v) => !findBlockingVehicle(v, remaining, rows, cols));
      if (unblocked.length === 0) break;

      const chosen = rng.pick(unblocked);
      const idx = remaining.indexOf(chosen);
      remaining.splice(idx, 1);
      virtualDock.push({ vehicle: chosen, seatsLeft: chosen.capacity });
    }

    if (virtualDock.length === 0) break;

    const mustClearOne = virtualDock.length >= maxDock && remaining.length > 0;
    const dockIdx = rng.int(0, virtualDock.length - 1);
    const slot = virtualDock[dockIdx]!;

    let chunkSize: number;
    if (mustClearOne) {
      chunkSize = slot.seatsLeft;
    } else if (slot.vehicle.capacity >= 32) {
      chunkSize = slot.seatsLeft <= 12 ? slot.seatsLeft : rng.int(8, Math.min(16, slot.seatsLeft));
    } else if (slot.vehicle.capacity >= 16) {
      chunkSize = slot.seatsLeft <= 8 ? slot.seatsLeft : rng.int(4, Math.min(8, slot.seatsLeft));
    } else {
      chunkSize = slot.seatsLeft <= 4 ? slot.seatsLeft : rng.int(2, Math.min(4, slot.seatsLeft));
    }

    for (let i = 0; i < chunkSize; i++) {
      queue.push(slot.vehicle.color);
    }
    slot.seatsLeft -= chunkSize;
    if (slot.seatsLeft <= 0) {
      virtualDock.splice(dockIdx, 1);
    }
  }

  return queue;
}

export function createBusJamLevel(
  level: number,
  seed: string,
  carryScore = 0,
  carryBoosters?: BoosterCounts,
): BusJamState {
  const config = getLevelConfig(level);
  const rng = new SeededRNG(`${seed}-lv${config.level}`);
  const lot = generateParkingLot(config, rng);
  const queue = generateSolvableQueue(lot, config.rows, config.cols, config.virtualDockLimit, rng);

  return {
    level: config.level,
    rows: config.rows,
    cols: config.cols,
    lot,
    dock: Array.from({ length: DOCK_SLOTS }, () => null),
    vipSlot: null,
    queue,
    totalPassengers: queue.length,
    boardedPassengers: 0,
    vehiclesCleared: 0,
    score: carryScore,
    moves: 0,
    boosters: carryBoosters ? { ...carryBoosters } : { ...DEFAULT_BOOSTERS },
    activeBooster: null,
    status: 'playing',
    hintVehicleId: null,
  };
}

export function getDockedByIndex(state: BusJamState, slotIndex: number): DockedVehicle | null {
  if (slotIndex === VIP_SLOT_INDEX) return state.vipSlot;
  return state.dock[slotIndex] ?? null;
}

function setDockedByIndex(state: BusJamState, slotIndex: number, val: DockedVehicle | null): void {
  if (slotIndex === VIP_SLOT_INDEX) {
    state.vipSlot = val;
  } else if (slotIndex >= 0 && slotIndex < DOCK_SLOTS) {
    state.dock[slotIndex] = val;
  }
}

export function tapLotVehicle(state: BusJamState, vehicleId: string): TapVehicleResult {
  if (state.status !== 'playing') return { outcome: 'ignored' };

  const idx = state.lot.findIndex((v) => v.id === vehicleId);
  if (idx === -1) return { outcome: 'ignored' };

  const vehicle = state.lot[idx]!;
  const { blocker, distCells } = findBlockerWithDistance(vehicle, state.lot, state.rows, state.cols);
  if (blocker) {
    return { outcome: 'blocked', vehicle, blocker, distCells };
  }

  const freeSlot = state.dock.findIndex((slot) => slot === null);
  if (freeSlot === -1) {
    return { outcome: 'dock-full', vehicle };
  }

  state.lot.splice(idx, 1);
  state.dock[freeSlot] = {
    id: vehicle.id,
    color: vehicle.color,
    kind: vehicle.kind,
    capacity: vehicle.capacity,
    passengers: 0,
    slotIndex: freeSlot,
    isVip: false,
    status: 'driving',
  };
  state.moves += 1;
  state.hintVehicleId = null;

  return { outcome: 'launched', vehicle, slotIndex: freeSlot, isVip: false };
}

/**
 * Booster 1 — Đảo Mũi Tên: Reverses the direction of any vehicle in the lot.
 */
export function useFlipVehicle(state: BusJamState, vehicleId: string): LotVehicle | null {
  if (state.boosters.flip <= 0) return null;
  const v = state.lot.find((car) => car.id === vehicleId);
  if (!v) return null;
  v.dir = OPPOSITE_DIR[v.dir];
  state.boosters.flip -= 1;
  state.activeBooster = null;
  state.hintVehicleId = null;
  return v;
}

/**
 * Booster 2 — Cứu Hộ VIP: Airlifts ANY vehicle (even blocked!) straight into the Golden VIP bay
 * (or a free regular 'P' bay if VIP is already occupied).
 */
export function useVipRescue(state: BusJamState, vehicleId: string): TapVehicleResult {
  if (state.boosters.vip <= 0) return { outcome: 'ignored' };
  const idx = state.lot.findIndex((car) => car.id === vehicleId);
  if (idx === -1) return { outcome: 'ignored' };

  const useVipBay = state.vipSlot === null;
  const freeRegularSlot = state.dock.findIndex((s) => s === null);
  if (!useVipBay && freeRegularSlot === -1) {
    return { outcome: 'dock-full', vehicle: state.lot[idx]! };
  }

  const vehicle = state.lot[idx]!;
  state.lot.splice(idx, 1);
  const slotIndex = useVipBay ? VIP_SLOT_INDEX : freeRegularSlot;

  setDockedByIndex(state, slotIndex, {
    id: vehicle.id,
    color: vehicle.color,
    kind: vehicle.kind,
    capacity: vehicle.capacity,
    passengers: 0,
    slotIndex,
    isVip: useVipBay,
    status: 'driving',
  });

  state.boosters.vip -= 1;
  state.activeBooster = null;
  state.hintVehicleId = null;
  state.moves += 1;
  if (state.status === 'jammed') {
    state.status = 'playing';
  }

  return { outcome: 'launched', vehicle, slotIndex, isVip: useVipBay };
}

/**
 * Booster 3 — Đảo Khách: Smartly moves passengers matching currently parked vehicles to the front
 * of the queue (rescuing jammed bays!), or reshuffles color blocks cleanly.
 */
export function useShuffleQueue(state: BusJamState, rng?: SeededRNG): boolean {
  if (state.boosters.shuffle <= 0 || state.queue.length <= 1) return false;
  state.boosters.shuffle -= 1;
  state.activeBooster = null;

  const parkedCars = [...state.dock, state.vipSlot].filter(
    (s): s is DockedVehicle => s !== null && s.status === 'parked' && s.passengers < s.capacity,
  );

  if (parkedCars.length > 0) {
    // Prioritize bringing passengers matching the most-filled parked car straight to the gate!
    parkedCars.sort((a, b) => b.passengers / b.capacity - a.passengers / a.capacity);
    const targetColor = parkedCars[0]!.color;
    const matching = state.queue.filter((c) => c === targetColor);
    const others = state.queue.filter((c) => c !== targetColor);
    state.queue = [...matching, ...others];
  } else {
    const counts = new Map<BusColorId, number>();
    for (const c of state.queue) {
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    const clumps: Array<{ color: BusColorId; count: number }> = [];
    for (const [color, total] of counts.entries()) {
      let rem = total;
      while (rem > 0) {
        const take = Math.min(8, rem);
        clumps.push({ color, count: take });
        rem -= take;
      }
    }
    const r = rng ?? new SeededRNG(`shuffle-${Date.now().toString(36)}`);
    const shuffled = r.shuffle(clumps);
    state.queue = [];
    for (const cl of shuffled) {
      for (let i = 0; i < cl.count; i++) state.queue.push(cl.color);
    }
  }

  if (state.status === 'jammed') {
    state.status = 'playing';
  }
  return true;
}

export function markDockedArrived(state: BusJamState, slotIndex: number): void {
  const d = getDockedByIndex(state, slotIndex);
  if (d && d.status === 'driving') {
    d.status = 'parked';
  }
}

export function findMatchingParkedSlot(state: BusJamState): number {
  if (state.queue.length === 0) return -1;
  const frontColor = state.queue[0]!;
  let bestSlot = -1;
  let bestFilledRatio = -1;

  for (let i = 0; i <= VIP_SLOT_INDEX; i++) {
    const v = getDockedByIndex(state, i);
    if (!v || v.status !== 'parked') continue;
    if (v.color === frontColor && v.passengers < v.capacity) {
      const ratio = v.passengers / v.capacity;
      if (ratio > bestFilledRatio) {
        bestFilledRatio = ratio;
        bestSlot = i;
      }
    }
  }
  return bestSlot;
}

export function isDockDeadlocked(state: BusJamState): boolean {
  if (state.status !== 'playing') return false;
  if (state.queue.length === 0) return false;

  // Regular 5 bays must all be parked (not empty, not driving)
  for (const slot of state.dock) {
    if (slot === null || slot.status === 'driving') return false;
  }
  // If VIP car is mid-airlift, wait for it to land first
  if (state.vipSlot && state.vipSlot.status === 'driving') return false;

  return findMatchingParkedSlot(state) === -1;
}

export function hasClutchBoosterAvailable(state: BusJamState): boolean {
  if (state.boosters.shuffle > 0 && state.queue.length > 0) return true;
  if (state.boosters.vip > 0 && state.vipSlot === null && state.lot.length > 0) return true;
  return false;
}

export function stepBoarding(state: BusJamState, maxBatch = 1): BoardStepResult {
  if (state.status !== 'playing') {
    return {
      boarded: false,
      boardedCount: 0,
      scoreDelta: 0,
      levelCleared: false,
      jammed: false,
      deadlocked: false,
    };
  }

  const slotIndex = findMatchingParkedSlot(state);
  if (slotIndex === -1) {
    const isDead = isDockDeadlocked(state);
    if (isDead) {
      if (hasClutchBoosterAvailable(state)) {
        state.status = 'jammed';
        return {
          boarded: false,
          boardedCount: 0,
          scoreDelta: 0,
          levelCleared: false,
          jammed: true,
          deadlocked: false,
        };
      }
      state.status = 'game-over';
      return {
        boarded: false,
        boardedCount: 0,
        scoreDelta: 0,
        levelCleared: false,
        jammed: false,
        deadlocked: true,
      };
    }
    return {
      boarded: false,
      boardedCount: 0,
      scoreDelta: 0,
      levelCleared: false,
      jammed: false,
      deadlocked: false,
    };
  }

  const vehicle = getDockedByIndex(state, slotIndex)!;
  const color = vehicle.color;
  let boardedCount = 0;
  const limit = Math.max(1, maxBatch);

  while (
    boardedCount < limit &&
    state.queue.length > 0 &&
    state.queue[0] === color &&
    vehicle.passengers < vehicle.capacity
  ) {
    state.queue.shift();
    vehicle.passengers += 1;
    state.boardedPassengers += 1;
    boardedCount += 1;
  }

  let scoreDelta = boardedCount * 5;
  let departedVehicle: DockedVehicle | undefined;

  if (vehicle.passengers >= vehicle.capacity) {
    departedVehicle = { ...vehicle };
    setDockedByIndex(state, slotIndex, null);
    state.vehiclesCleared += 1;
    scoreDelta += vehicle.capacity * 5;
  }

  state.score += scoreDelta;

  const levelCleared =
    state.queue.length === 0 &&
    state.lot.length === 0 &&
    state.vipSlot === null &&
    state.dock.every((s) => s === null);

  if (levelCleared) {
    state.status = 'level-clear';
    const clearBonus = 150 + state.level * 50;
    state.score += clearBonus;
    scoreDelta += clearBonus;
  }

  return {
    boarded: boardedCount > 0,
    boardedCount,
    color,
    slotIndex,
    departedVehicle,
    scoreDelta,
    levelCleared,
    jammed: false,
    deadlocked: false,
  };
}

export function flushAllBoarding(state: BusJamState): void {
  for (let i = 0; i <= VIP_SLOT_INDEX; i++) {
    markDockedArrived(state, i);
  }
  while (state.status === 'playing') {
    const res = stepBoarding(state, 32);
    if (!res.boarded) break;
  }
}

function cloneState(state: BusJamState): BusJamState {
  return {
    ...state,
    lot: state.lot.map((v) => ({ ...v })),
    dock: state.dock.map((d) => (d ? { ...d } : null)),
    vipSlot: state.vipSlot ? { ...state.vipSlot } : null,
    queue: [...state.queue],
    boosters: { ...state.boosters },
  };
}

export function solveLevel(initial: BusJamState, maxVisited = 2500): string[] | null {
  const start = cloneState(initial);
  // Disable boosters during pure solvability verification so every level is strictly winnable WITHOUT boosters!
  start.boosters = { shuffle: 0, flip: 0, vip: 0 };
  flushAllBoarding(start);
  if (start.status === 'level-clear') return [];
  if (start.status === 'game-over' || start.status === 'jammed') return null;

  const visited = new Set<string>();
  let explored = 0;

  const stateKey = (s: BusJamState): string => {
    const lotIds = s.lot.map((v) => v.id).join(',');
    const dockSig = [...s.dock, s.vipSlot]
      .map((d) => (d ? `${d.color}:${d.capacity - d.passengers}` : '_'))
      .sort()
      .join('|');
    return `${s.queue.length}|${lotIds}|${dockSig}`;
  };

  const dfs = (cur: BusJamState, path: string[]): string[] | null => {
    if (cur.status === 'level-clear') return path;
    if (cur.status === 'game-over' || cur.status === 'jammed') return null;
    if (explored >= maxVisited) return null;

    const key = stateKey(cur);
    if (visited.has(key)) return null;
    visited.add(key);
    explored++;

    const freeSlots = cur.dock.filter((s) => s === null).length;
    if (freeSlots === 0) return null;

    const unblocked = cur.lot.filter((v) => !findBlockingVehicle(v, cur.lot, cur.rows, cur.cols));
    if (unblocked.length === 0) return null;

    const upcomingRuns: BusColorId[] = [];
    for (let i = 0; i < cur.queue.length && upcomingRuns.length < 6; i++) {
      const c = cur.queue[i]!;
      if (upcomingRuns[upcomingRuns.length - 1] !== c) {
        upcomingRuns.push(c);
      }
    }

    const scoreVehicle = (v: LotVehicle): number => {
      const runIdx = upcomingRuns.indexOf(v.color);
      const colorScore = runIdx === -1 ? -100 : 220 - runIdx * 35;
      const without = cur.lot.filter((other) => other.id !== v.id);
      let unlockBonus = 0;
      const frontColor = cur.queue[0];
      for (const other of without) {
        if (other.color === frontColor && !findBlockingVehicle(other, without, cur.rows, cur.cols)) {
          if (findBlockingVehicle(other, cur.lot, cur.rows, cur.cols)) {
            unlockBonus += 65;
          }
        }
      }
      return colorScore + unlockBonus;
    };

    const ordered = [...unblocked].sort((a, b) => scoreVehicle(b) - scoreVehicle(a));

    for (const v of ordered) {
      const next = cloneState(cur);
      const tapRes = tapLotVehicle(next, v.id);
      if (tapRes.outcome !== 'launched') continue;
      flushAllBoarding(next);
      if (next.status === 'game-over' || next.status === 'jammed') continue;
      const solved = dfs(next, [...path, v.id]);
      if (solved) return solved;
    }

    return null;
  };

  return dfs(start, []);
}

export function getHintVehicleId(state: BusJamState): string | null {
  const plan = solveLevel(state, 1200);
  if (plan && plan.length > 0) return plan[0]!;
  const unblocked = state.lot.filter((v) => !findBlockingVehicle(v, state.lot, state.rows, state.cols));
  if (unblocked.length === 0) return null;
  const front = state.queue[0];
  return unblocked.find((v) => v.color === front)?.id ?? unblocked[0]!.id;
}
