import { SeededRNG } from '@ezgame/core';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type VehicleKind = 'car' | 'bus';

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
  cyan: { id: 'cyan', main: '#06b6d4', roof: '#22d3ee', dark: '#0e7490', label: 'Cyan' },
  red: { id: 'red', main: '#ef4444', roof: '#f87171', dark: '#b91c1c', label: 'Red' },
  yellow: { id: 'yellow', main: '#eab308', roof: '#facc15', dark: '#a16207', label: 'Yellow' },
  green: { id: 'green', main: '#22c55e', roof: '#4ade80', dark: '#15803d', label: 'Green' },
  purple: { id: 'purple', main: '#a855f7', roof: '#c084fc', dark: '#7e22ce', label: 'Purple' },
  orange: { id: 'orange', main: '#f97316', roof: '#fb923c', dark: '#c2410c', label: 'Orange' },
  pink: { id: 'pink', main: '#ec4899', roof: '#f472b6', dark: '#be185d', label: 'Pink' },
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

export interface LotVehicle {
  id: string;
  color: BusColorId;
  kind: VehicleKind;
  length: 2 | 3;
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
  slotIndex: number;
  status: 'driving' | 'parked';
}

export interface LevelConfig {
  level: number;
  rows: number;
  cols: number;
  colorCount: number;
  targetVehicles: number;
  virtualDockLimit: number;
}

export interface BusJamState {
  level: number;
  rows: number;
  cols: number;
  lot: LotVehicle[];
  dock: (DockedVehicle | null)[];
  /** Front of queue is index 0 */
  queue: BusColorId[];
  totalPassengers: number;
  boardedPassengers: number;
  vehiclesCleared: number;
  score: number;
  moves: number;
  status: 'playing' | 'level-clear' | 'game-over';
  /** Hint vehicle id if player requested a hint */
  hintVehicleId: string | null;
}

export interface TapVehicleResult {
  outcome: 'launched' | 'blocked' | 'dock-full' | 'ignored';
  vehicle?: LotVehicle;
  blocker?: LotVehicle;
  slotIndex?: number;
}

export interface BoardStepResult {
  boarded: boolean;
  color?: BusColorId;
  slotIndex?: number;
  departedVehicle?: DockedVehicle;
  scoreDelta: number;
  levelCleared: boolean;
  deadlocked: boolean;
}

export function getLevelConfig(level: number): LevelConfig {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) {
    return { level: 1, rows: 5, cols: 5, colorCount: 3, targetVehicles: 7, virtualDockLimit: 3 };
  }
  if (lv === 2) {
    return { level: 2, rows: 6, cols: 5, colorCount: 4, targetVehicles: 10, virtualDockLimit: 3 };
  }
  if (lv === 3) {
    return { level: 3, rows: 6, cols: 6, colorCount: 5, targetVehicles: 13, virtualDockLimit: 4 };
  }
  const rows = 6;
  const cols = Math.min(7, 6 + Math.floor((lv - 3) / 2));
  const colorCount = Math.min(COLOR_ORDER.length, 5 + Math.floor((lv - 3) / 2));
  const targetVehicles = Math.min(18, 13 + (lv - 3));
  return {
    level: lv,
    rows,
    cols,
    colorCount,
    targetVehicles,
    virtualDockLimit: 4,
  };
}

export function getVehicleCells(v: Pick<LotVehicle, 'row' | 'col' | 'dir' | 'length'>): Array<[number, number]> {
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

/**
 * Casts a ray forward in `v.dir` to the edge of the parking lot.
 * Returns the first blocking vehicle encountered, or null if the path out is clear.
 */
export function findBlockingVehicle(
  v: LotVehicle,
  vehicles: readonly LotVehicle[],
  rows: number,
  cols: number,
): LotVehicle | null {
  const grid = buildOccupancyGrid(vehicles, rows, cols);

  if (v.dir === 'up') {
    for (let r = v.row - 1; r >= 0; r--) {
      const hit = grid[r]![v.col];
      if (hit && hit.id !== v.id) return hit;
    }
  } else if (v.dir === 'down') {
    for (let r = v.row + v.length; r < rows; r++) {
      const hit = grid[r]![v.col];
      if (hit && hit.id !== v.id) return hit;
    }
  } else if (v.dir === 'left') {
    for (let c = v.col - 1; c >= 0; c--) {
      const hit = grid[v.row]![c];
      if (hit && hit.id !== v.id) return hit;
    }
  } else if (v.dir === 'right') {
    for (let c = v.col + v.length; c < cols; c++) {
      const hit = grid[v.row]![c];
      if (hit && hit.id !== v.id) return hit;
    }
  }

  return null;
}

/**
 * Returns true iff ALL vehicles in the parking lot can exit without cyclic deadlocks.
 */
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

/**
 * Generates an acyclic, dense parking lot with mixed cars (2 cells / 4 seats)
 * and buses (3 cells / 6 seats) pointing in varied directions.
 */
export function generateParkingLot(config: LevelConfig, rng: SeededRNG): LotVehicle[] {
  const { rows, cols, colorCount, targetVehicles } = config;
  const palette = COLOR_ORDER.slice(0, colorCount);
  const directions: Direction[] = ['up', 'down', 'left', 'right'];
  const vehicles: LotVehicle[] = [];
  const occupied = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));

  let idCounter = 1;
  const maxAttempts = targetVehicles * 35;

  for (let attempt = 0; attempt < maxAttempts && vehicles.length < targetVehicles; attempt++) {
    // Mix ~32% buses (3 cells, 6 seats) and ~68% cars (2 cells, 4 seats)
    const wantBus = rng.next() < 0.34 && (rows >= 5 || cols >= 5);
    const length: 2 | 3 = wantBus ? 3 : 2;
    const kind: VehicleKind = length === 3 ? 'bus' : 'car';
    const capacity = length === 3 ? 6 : 4;
    const dir = rng.pick(directions);
    const horizontal = dir === 'left' || dir === 'right';

    const maxRow = horizontal ? rows - 1 : rows - length;
    const maxCol = horizontal ? cols - length : cols - 1;
    if (maxRow < 0 || maxCol < 0) continue;

    const row = rng.int(0, maxRow);
    const col = rng.int(0, maxCol);

    const candidate: LotVehicle = {
      id: `v${idCounter}`,
      color: palette[(idCounter - 1) % palette.length]!,
      kind,
      length,
      capacity,
      row,
      col,
      dir,
    };

    const cells = getVehicleCells(candidate);
    if (cells.some(([r, c]) => occupied[r]![c])) continue;

    // Guarantee zero deadlocks!
    if (!isLotClearable([...vehicles, candidate], rows, cols)) continue;

    vehicles.push(candidate);
    for (const [r, c] of cells) occupied[r]![c] = true;
    idCounter++;
  }

  // Shuffle color assignment evenly across vehicles so color distribution feels varied
  const shuffledColors = rng.shuffle(
    vehicles.map((_, idx) => palette[idx % palette.length]!),
  );
  for (let i = 0; i < vehicles.length; i++) {
    vehicles[i]!.color = shuffledColors[i]!;
  }

  return vehicles;
}

/**
 * Generates a passenger queue guaranteed 100% solvable within `virtualDockLimit` (< DOCK_SLOTS = 5)
 * by simulating a valid extraction playthrough and interleaving color chunks among docked vehicles.
 */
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
    // Pull 1..maxDock unblocked vehicles into the virtual dock
    const desiredFill =
      remaining.length > 0
        ? Math.min(maxDock, Math.max(virtualDock.length, rng.int(Math.min(2, maxDock), maxDock)))
        : virtualDock.length;

    while (remaining.length > 0 && virtualDock.length < desiredFill) {
      const unblocked = remaining.filter((v) => !findBlockingVehicle(v, remaining, rows, cols));
      if (unblocked.length === 0) break;

      // Pick a random unblocked vehicle
      const chosen = rng.pick(unblocked);
      const idx = remaining.indexOf(chosen);
      remaining.splice(idx, 1);
      virtualDock.push({ vehicle: chosen, seatsLeft: chosen.capacity });
    }

    if (virtualDock.length === 0) break;

    // Emit a natural cluster (2..4 passengers) from one of the currently docked vehicles
    const mustClearOne = virtualDock.length >= maxDock && remaining.length > 0;
    const dockIdx = rng.int(0, virtualDock.length - 1);
    const slot = virtualDock[dockIdx]!;

    const chunkSize = mustClearOne
      ? slot.seatsLeft
      : slot.seatsLeft <= 3
        ? slot.seatsLeft
        : rng.int(2, Math.min(4, slot.seatsLeft));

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
    queue,
    totalPassengers: queue.length,
    boardedPassengers: 0,
    vehiclesCleared: 0,
    score: carryScore,
    moves: 0,
    status: 'playing',
    hintVehicleId: null,
  };
}

export function tapLotVehicle(state: BusJamState, vehicleId: string): TapVehicleResult {
  if (state.status !== 'playing') return { outcome: 'ignored' };

  const idx = state.lot.findIndex((v) => v.id === vehicleId);
  if (idx === -1) return { outcome: 'ignored' };

  const vehicle = state.lot[idx]!;
  const blocker = findBlockingVehicle(vehicle, state.lot, state.rows, state.cols);
  if (blocker) {
    return { outcome: 'blocked', vehicle, blocker };
  }

  const freeSlot = state.dock.findIndex((slot) => slot === null);
  if (freeSlot === -1) {
    return { outcome: 'dock-full', vehicle };
  }

  // Launch vehicle from lot to reserved dock slot
  state.lot.splice(idx, 1);
  state.dock[freeSlot] = {
    id: vehicle.id,
    color: vehicle.color,
    kind: vehicle.kind,
    capacity: vehicle.capacity,
    passengers: 0,
    slotIndex: freeSlot,
    status: 'driving',
  };
  state.moves += 1;
  state.hintVehicleId = null;

  return { outcome: 'launched', vehicle, slotIndex: freeSlot };
}

export function markDockedArrived(state: BusJamState, slotIndex: number): void {
  const d = state.dock[slotIndex];
  if (d && d.status === 'driving') {
    d.status = 'parked';
  }
}

/**
 * Finds the best parked vehicle matching the front passenger's color.
 * Always prioritizes the most-filled matching vehicle so dock slots free up as fast as possible.
 */
export function findMatchingParkedSlot(state: BusJamState): number {
  if (state.queue.length === 0) return -1;
  const frontColor = state.queue[0]!;
  let bestSlot = -1;
  let bestFilled = -1;

  for (let i = 0; i < state.dock.length; i++) {
    const v = state.dock[i];
    if (!v || v.status !== 'parked') continue;
    if (v.color === frontColor && v.passengers < v.capacity) {
      if (v.passengers > bestFilled) {
        bestFilled = v.passengers;
        bestSlot = i;
      }
    }
  }
  return bestSlot;
}

export function isDockDeadlocked(state: BusJamState): boolean {
  if (state.status !== 'playing') return false;
  if (state.queue.length === 0) return false;

  // Never deadlock if any slot is empty or a vehicle is still driving into the dock
  for (const slot of state.dock) {
    if (slot === null || slot.status === 'driving') return false;
  }

  // All 5 slots are parked — deadlocked iff nobody matches the front passenger
  return findMatchingParkedSlot(state) === -1;
}

/**
 * Boards a single passenger from the front of the queue into a matching parked vehicle.
 * Call repeatedly on a short timer (~85ms) for smooth visual boarding animations!
 */
export function stepBoarding(state: BusJamState): BoardStepResult {
  if (state.status !== 'playing') {
    return { boarded: false, scoreDelta: 0, levelCleared: false, deadlocked: false };
  }

  const slotIndex = findMatchingParkedSlot(state);
  if (slotIndex === -1) {
    const deadlocked = isDockDeadlocked(state);
    if (deadlocked) {
      state.status = 'game-over';
    }
    return { boarded: false, scoreDelta: 0, levelCleared: false, deadlocked };
  }

  const vehicle = state.dock[slotIndex]!;
  const color = state.queue.shift()!;
  vehicle.passengers += 1;
  state.boardedPassengers += 1;

  let scoreDelta = 10;
  let departedVehicle: DockedVehicle | undefined;

  if (vehicle.passengers >= vehicle.capacity) {
    departedVehicle = { ...vehicle };
    state.dock[slotIndex] = null;
    state.vehiclesCleared += 1;
    scoreDelta += vehicle.capacity * 10;
  }

  state.score += scoreDelta;

  const levelCleared =
    state.queue.length === 0 &&
    state.lot.length === 0 &&
    state.dock.every((s) => s === null);

  if (levelCleared) {
    state.status = 'level-clear';
    const clearBonus = 150 + state.level * 50;
    state.score += clearBonus;
    scoreDelta += clearBonus;
  }

  return {
    boarded: true,
    color,
    slotIndex,
    departedVehicle,
    scoreDelta,
    levelCleared,
    deadlocked: false,
  };
}

/**
 * Synchronously arrives all driving vehicles and boards all possible matching passengers.
 * Useful for headless verification and solver lookahead.
 */
export function flushAllBoarding(state: BusJamState): void {
  for (let i = 0; i < state.dock.length; i++) {
    markDockedArrived(state, i);
  }
  while (state.status === 'playing') {
    const res = stepBoarding(state);
    if (!res.boarded) break;
  }
}

function cloneState(state: BusJamState): BusJamState {
  return {
    ...state,
    lot: state.lot.map((v) => ({ ...v })),
    dock: state.dock.map((d) => (d ? { ...d } : null)),
    queue: [...state.queue],
  };
}

/**
 * Automated puzzle solver (best-first / DFS with memoized pruning) that verifies a level
 * is genuinely winnable under real game rules AND powers the in-game Hint button!
 * Returns an ordered list of vehicle IDs to tap, or null if no solution found within budget.
 */
export function solveLevel(initial: BusJamState, maxVisited = 2500): string[] | null {
  const start = cloneState(initial);
  flushAllBoarding(start);
  if (start.status === 'level-clear') return [];
  if (start.status === 'game-over') return null;

  const visited = new Set<string>();
  let explored = 0;

  const stateKey = (s: BusJamState): string => {
    const lotIds = s.lot.map((v) => v.id).join(',');
    const dockSig = s.dock
      .map((d) => (d ? `${d.color}:${d.capacity - d.passengers}` : '_'))
      .sort()
      .join('|');
    return `${s.queue.length}|${lotIds}|${dockSig}`;
  };

  const dfs = (cur: BusJamState, path: string[]): string[] | null => {
    if (cur.status === 'level-clear') return path;
    if (cur.status === 'game-over') return null;
    if (explored >= maxVisited) return null;

    const key = stateKey(cur);
    if (visited.has(key)) return null;
    visited.add(key);
    explored++;

    const freeSlots = cur.dock.filter((s) => s === null).length;
    if (freeSlots === 0) return null;

    const unblocked = cur.lot.filter((v) => !findBlockingVehicle(v, cur.lot, cur.rows, cur.cols));
    if (unblocked.length === 0) return null;

    // Heuristic ordering: prioritize colors nearest the front of the passenger queue
    const nextColors = cur.queue.slice(0, 12);
    const scoreVehicle = (v: LotVehicle): number => {
      const firstIdx = nextColors.indexOf(v.color);
      const colorScore = firstIdx === -1 ? -100 : 200 - firstIdx * 15;
      // Bonus if tapping this vehicle unlocks a currently blocked vehicle of the front color
      const without = cur.lot.filter((other) => other.id !== v.id);
      let unlockBonus = 0;
      const frontColor = cur.queue[0];
      for (const other of without) {
        if (other.color === frontColor && !findBlockingVehicle(other, without, cur.rows, cur.cols)) {
          if (findBlockingVehicle(other, cur.lot, cur.rows, cur.cols)) {
            unlockBonus += 60;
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
      if (next.status === 'game-over') continue;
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
  // Fallback: any unblocked vehicle matching front color, or any unblocked vehicle
  const unblocked = state.lot.filter((v) => !findBlockingVehicle(v, state.lot, state.rows, state.cols));
  if (unblocked.length === 0) return null;
  const front = state.queue[0];
  return unblocked.find((v) => v.color === front)?.id ?? unblocked[0]!.id;
}
