import { SeededRNG } from '@ezgame/core';
import { getPixelArtLevel, type FlowColorId } from './levels.js';

export type BeltSide = 'left' | 'top' | 'right' | 'bottom';

export const HOLDING_SLOTS = 5;
export const SUPPLY_LANES = 4;
export const BELT_CAPACITY = 5;
export const BELT_LAP_SECONDS = 5.4;

export interface ShooterUnit {
  id: string;
  color: FlowColorId;
  ammo: number;
  maxAmmo: number;
}

export interface BeltShooter extends ShooterUnit {
  /** Normalized progress around the conveyor loop in [0, 1) */
  progress: number;
  /** Seconds remaining before next shot */
  fireCooldown: number;
}

export interface ShotEvent {
  shooterId: string;
  color: FlowColorId;
  side: BeltSide;
  progress: number;
  targetRow: number;
  targetCol: number;
  shooterFinished: boolean;
}

export interface BeltStepOutcome {
  shots: ShotEvent[];
  finishedShooters: Array<{ id: string; color: FlowColorId; progress: number }>;
  parkedShooters: Array<{ id: string; color: FlowColorId; slotIndex: number }>;
  scoreDelta: number;
  levelCleared: boolean;
  jammed: boolean;
  gameOver: boolean;
}

export interface FlowBoosters {
  shuffle: number;
  bomb: number;
}

export const DEFAULT_FLOW_BOOSTERS: FlowBoosters = {
  shuffle: 2,
  bomb: 2,
};

export interface PixelFlowState {
  level: number;
  title: string;
  rows: number;
  cols: number;
  grid: (FlowColorId | null)[][];
  totalPixels: number;
  remainingPixels: number;
  belt: BeltShooter[];
  /** 5 holding slots for shooters that finish a lap with remaining ammo */
  holding: (ShooterUnit | null)[];
  /** 4 supply lanes; index 0 in each lane is the launchable front shooter */
  supply: ShooterUnit[][];
  score: number;
  shotsFired: number;
  shootersCleared: number;
  boosters: FlowBoosters;
  /** Holding overflow shooter waiting if jammed with bomb booster available */
  pendingOverflow: ShooterUnit | null;
  status: 'playing' | 'level-clear' | 'jammed' | 'game-over';
  hintTarget: { source: 'holding' | 'supply'; index: number } | null;
}

/**
 * Casts an inward ray from `side` at `lineIndex` and returns the FIRST exposed voxel.
 */
export function findExposedTarget(
  grid: (FlowColorId | null)[][],
  rows: number,
  cols: number,
  side: BeltSide,
  lineIndex: number,
): { row: number; col: number; color: FlowColorId } | null {
  if (side === 'left') {
    if (lineIndex < 0 || lineIndex >= rows) return null;
    for (let c = 0; c < cols; c++) {
      const color = grid[lineIndex]![c];
      if (color) return { row: lineIndex, col: c, color };
    }
  } else if (side === 'right') {
    if (lineIndex < 0 || lineIndex >= rows) return null;
    for (let c = cols - 1; c >= 0; c--) {
      const color = grid[lineIndex]![c];
      if (color) return { row: lineIndex, col: c, color };
    }
  } else if (side === 'top') {
    if (lineIndex < 0 || lineIndex >= cols) return null;
    for (let r = 0; r < rows; r++) {
      const color = grid[r]![lineIndex];
      if (color) return { row: r, col: lineIndex, color };
    }
  } else if (side === 'bottom') {
    if (lineIndex < 0 || lineIndex >= cols) return null;
    for (let r = rows - 1; r >= 0; r--) {
      const color = grid[r]![lineIndex];
      if (color) return { row: r, col: lineIndex, color };
    }
  }
  return null;
}

/**
 * Returns the set of currently exposed voxel coordinates and counts per color
 * (any voxel reachable from at least one of the 4 conveyor sides).
 */
export function countExposedByColor(
  grid: (FlowColorId | null)[][],
  rows: number,
  cols: number,
): Map<FlowColorId, number> {
  const seen = new Set<string>();
  const counts = new Map<FlowColorId, number>();

  const record = (hit: { row: number; col: number; color: FlowColorId } | null) => {
    if (!hit) return;
    const key = `${hit.row},${hit.col}`;
    if (seen.has(key)) return;
    seen.add(key);
    counts.set(hit.color, (counts.get(hit.color) ?? 0) + 1);
  };

  for (let r = 0; r < rows; r++) {
    record(findExposedTarget(grid, rows, cols, 'left', r));
    record(findExposedTarget(grid, rows, cols, 'right', r));
  }
  for (let c = 0; c < cols; c++) {
    record(findExposedTarget(grid, rows, cols, 'top', c));
    record(findExposedTarget(grid, rows, cols, 'bottom', c));
  }
  return counts;
}

/**
 * Maps normalized conveyor progress [0, 1) to active belt side and aligned row/col index.
 * Clockwise from Bottom-Left:
 * - [0.00, 0.25): LEFT edge moving UP (row rows-1 -> 0)
 * - [0.25, 0.50): TOP edge moving RIGHT (col 0 -> cols-1)
 * - [0.50, 0.75): RIGHT edge moving DOWN (row 0 -> rows-1)
 * - [0.75, 1.00): BOTTOM edge moving LEFT (col cols-1 -> 0)
 */
export function progressToBeltAlignment(
  progress: number,
  rows: number,
  cols: number,
): { side: BeltSide; lineIndex: number; localT: number } {
  const p = ((progress % 1) + 1) % 1;
  if (p < 0.25) {
    const localT = p / 0.25;
    const lineIndex = Math.max(0, Math.min(rows - 1, Math.floor((1 - localT) * rows)));
    return { side: 'left', lineIndex, localT };
  }
  if (p < 0.5) {
    const localT = (p - 0.25) / 0.25;
    const lineIndex = Math.max(0, Math.min(cols - 1, Math.floor(localT * cols)));
    return { side: 'top', lineIndex, localT };
  }
  if (p < 0.75) {
    const localT = (p - 0.5) / 0.25;
    const lineIndex = Math.max(0, Math.min(rows - 1, Math.floor(localT * rows)));
    return { side: 'right', lineIndex, localT };
  }
  const localT = (p - 0.75) / 0.25;
  const lineIndex = Math.max(0, Math.min(cols - 1, Math.floor((1 - localT) * cols)));
  return { side: 'bottom', lineIndex, localT };
}

/**
 * Peels the pixel art grid from outside-in to determine natural layer order per color,
 * then builds balanced shooter units whose ammo sums EXACTLY to each color's pixel count!
 */
function buildPeelOrderedSupply(
  grid: (FlowColorId | null)[][],
  rows: number,
  cols: number,
  rng: SeededRNG,
): ShooterUnit[][] {
  const clone = grid.map((r) => [...r]);
  const colorTotals = new Map<FlowColorId, number>();
  const colorPeelSequence: Array<{ color: FlowColorId; layer: number }> = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const col = clone[r]![c];
      if (col) colorTotals.set(col, (colorTotals.get(col) ?? 0) + 1);
    }
  }

  // Peel layer by layer so outer colors naturally schedule ahead of deeply buried inner colors
  let layer = 0;
  while (true) {
    const exposedCoords = new Set<string>();
    const exposedList: Array<{ row: number; col: number; color: FlowColorId }> = [];
    const addHit = (hit: { row: number; col: number; color: FlowColorId } | null) => {
      if (!hit) return;
      const key = `${hit.row},${hit.col}`;
      if (exposedCoords.has(key)) return;
      exposedCoords.add(key);
      exposedList.push(hit);
    };

    for (let r = 0; r < rows; r++) {
      addHit(findExposedTarget(clone, rows, cols, 'left', r));
      addHit(findExposedTarget(clone, rows, cols, 'right', r));
    }
    for (let c = 0; c < cols; c++) {
      addHit(findExposedTarget(clone, rows, cols, 'top', c));
      addHit(findExposedTarget(clone, rows, cols, 'bottom', c));
    }

    if (exposedList.length === 0) break;

    const layerCounts = new Map<FlowColorId, number>();
    for (const item of exposedList) {
      clone[item.row]![item.col] = null;
      layerCounts.set(item.color, (layerCounts.get(item.color) ?? 0) + 1);
    }

    // Sort colors in this layer by dominance (most exposed first)
    const sortedLayerColors = [...layerCounts.entries()].sort((a, b) => b[1] - a[1]);
    for (const [color] of sortedLayerColors) {
      colorPeelSequence.push({ color, layer });
    }
    layer++;
  }

  // Compute average exposure layer per color
  const colorFirstLayer = new Map<FlowColorId, number>();
  for (const entry of colorPeelSequence) {
    if (!colorFirstLayer.has(entry.color)) {
      colorFirstLayer.set(entry.color, entry.layer);
    }
  }

  // Split each color's exact pixel total into crisp shooter ammo chunks (6..12 ammo)
  const allShooters: Array<{ unit: ShooterUnit; sortKey: number }> = [];
  let idCounter = 1;

  for (const [color, total] of colorTotals.entries()) {
    let rem = total;
    let waveIdx = 0;
    const baseLayer = colorFirstLayer.get(color) ?? 0;

    while (rem > 0) {
      let chunk: number;
      if (rem <= 12) {
        chunk = rem;
      } else if (rem <= 18) {
        chunk = Math.ceil(rem / 2);
      } else {
        chunk = rng.int(8, 12);
        if (rem - chunk < 4) chunk = Math.ceil(rem / 2);
      }
      allShooters.push({
        unit: {
          id: `s${idCounter++}`,
          color,
          ammo: chunk,
          maxAmmo: chunk,
        },
        // Outer layers first; subsequent chunks of same color spaced across waves
        sortKey: baseLayer * 2 + waveIdx * 2.2 + rng.range(0, 0.9),
      });
      rem -= chunk;
      waveIdx++;
    }
  }

  allShooters.sort((a, b) => a.sortKey - b.sortKey);

  // Deal ordered shooters round-robin across the 4 supply lanes
  const lanes: ShooterUnit[][] = Array.from({ length: SUPPLY_LANES }, () => []);
  for (let i = 0; i < allShooters.length; i++) {
    lanes[i % SUPPLY_LANES]!.push(allShooters[i]!.unit);
  }
  return lanes;
}

export function createPixelFlowLevel(
  level: number,
  seed: string,
  carryScore = 0,
  carryBoosters?: FlowBoosters,
): PixelFlowState {
  const lv = Math.max(1, Math.floor(level));
  const rng = new SeededRNG(`${seed}-pf-lv${lv}`);
  const art = getPixelArtLevel(lv, rng);

  let totalPixels = 0;
  for (let r = 0; r < art.rows; r++) {
    for (let c = 0; c < art.cols; c++) {
      if (art.grid[r]![c]) totalPixels++;
    }
  }

  const supply = buildPeelOrderedSupply(art.grid, art.rows, art.cols, rng);

  return {
    level: lv,
    title: art.title,
    rows: art.rows,
    cols: art.cols,
    grid: art.grid.map((row) => [...row]),
    totalPixels,
    remainingPixels: totalPixels,
    belt: [],
    holding: Array.from({ length: HOLDING_SLOTS }, () => null),
    supply,
    score: carryScore,
    shotsFired: 0,
    shootersCleared: 0,
    boosters: carryBoosters ? { ...carryBoosters } : { ...DEFAULT_FLOW_BOOSTERS },
    pendingOverflow: null,
    status: 'playing',
    hintTarget: null,
  };
}

export function canLaunchOntoBelt(state: PixelFlowState): boolean {
  if (state.status !== 'playing') return false;
  if (state.belt.length >= BELT_CAPACITY) return false;
  // Prevent stacking shooters on top of each other right at the entry gate
  if (state.belt.some((s) => s.progress < 0.055)) return false;
  return true;
}

export function launchFromSupply(state: PixelFlowState, laneIndex: number): BeltShooter | null {
  if (!canLaunchOntoBelt(state)) return null;
  const lane = state.supply[laneIndex];
  if (!lane || lane.length === 0) return null;

  const unit = lane.shift()!;
  const active: BeltShooter = { ...unit, progress: 0, fireCooldown: 0 };
  state.belt.push(active);
  state.hintTarget = null;
  return active;
}

export function launchFromHolding(state: PixelFlowState, slotIndex: number): BeltShooter | null {
  if (!canLaunchOntoBelt(state)) return null;
  const unit = state.holding[slotIndex];
  if (!unit) return null;

  state.holding[slotIndex] = null;
  const active: BeltShooter = { ...unit, progress: 0, fireCooldown: 0 };
  state.belt.push(active);
  state.hintTarget = null;
  return active;
}

/**
 * Advances all shooters on the conveyor belt by `dt` seconds, firing automatically at exposed
 * matching pixels and parking/clearing shooters when they finish ammo or complete a lap.
 */
export function stepPixelFlow(state: PixelFlowState, dt: number): BeltStepOutcome {
  const outcome: BeltStepOutcome = {
    shots: [],
    finishedShooters: [],
    parkedShooters: [],
    scoreDelta: 0,
    levelCleared: false,
    jammed: false,
    gameOver: false,
  };

  if (state.status !== 'playing') return outcome;

  const speed = 1 / BELT_LAP_SECONDS;

  for (let i = state.belt.length - 1; i >= 0; i--) {
    const shooter = state.belt[i]!;
    shooter.progress += dt * speed;
    shooter.fireCooldown = Math.max(0, shooter.fireCooldown - dt);

    // Check firing against currently aligned row/column on the conveyor perimeter
    if (shooter.progress < 1 && shooter.ammo > 0 && shooter.fireCooldown <= 0) {
      const { side, lineIndex } = progressToBeltAlignment(shooter.progress, state.rows, state.cols);
      const hit = findExposedTarget(state.grid, state.rows, state.cols, side, lineIndex);
      if (hit && hit.color === shooter.color) {
        state.grid[hit.row]![hit.col] = null;
        shooter.ammo -= 1;
        shooter.fireCooldown = 0.055;
        state.remainingPixels -= 1;
        state.shotsFired += 1;
        state.score += 10;
        outcome.scoreDelta += 10;

        const finished = shooter.ammo <= 0;
        outcome.shots.push({
          shooterId: shooter.id,
          color: shooter.color,
          side,
          progress: shooter.progress,
          targetRow: hit.row,
          targetCol: hit.col,
          shooterFinished: finished,
        });

        if (finished) {
          state.belt.splice(i, 1);
          state.shootersCleared += 1;
          state.score += 50;
          outcome.scoreDelta += 50;
          outcome.finishedShooters.push({
            id: shooter.id,
            color: shooter.color,
            progress: shooter.progress,
          });
          continue;
        }
      }
    }

    // Completed 1 full lap around the pixel art with remaining ammo -> move into Holding Slot
    if (shooter.progress >= 1) {
      state.belt.splice(i, 1);
      const freeSlot = state.holding.findIndex((s) => s === null);
      const parkedUnit: ShooterUnit = {
        id: shooter.id,
        color: shooter.color,
        ammo: shooter.ammo,
        maxAmmo: shooter.maxAmmo,
      };

      if (freeSlot !== -1) {
        state.holding[freeSlot] = parkedUnit;
        outcome.parkedShooters.push({
          id: parkedUnit.id,
          color: parkedUnit.color,
          slotIndex: freeSlot,
        });
      } else {
        // All 5 holding slots are full! Trigger clutch jam rescue if bomb available, else game over
        state.pendingOverflow = parkedUnit;
        if (state.boosters.bomb > 0) {
          state.status = 'jammed';
          outcome.jammed = true;
        } else {
          state.status = 'game-over';
          outcome.gameOver = true;
        }
        return outcome;
      }
    }
  }

  // Check Level Clear
  if (state.remainingPixels <= 0) {
    state.status = 'level-clear';
    const bonus = 200 + state.level * 50;
    state.score += bonus;
    outcome.scoreDelta += bonus;
    outcome.levelCleared = true;
  }

  return outcome;
}

/**
 * Booster 1 — Đảo Hàng: Pulls supply shooters whose colors are currently exposed
 * on the outer boundary to the front of the 4 supply lanes!
 */
export function useFlowShuffle(state: PixelFlowState): boolean {
  if (state.boosters.shuffle <= 0 || state.status !== 'playing') return false;
  const exposed = countExposedByColor(state.grid, state.rows, state.cols);
  const allUnits = state.supply.flat();
  if (allUnits.length <= 1) return false;

  state.boosters.shuffle -= 1;
  allUnits.sort((a, b) => (exposed.get(b.color) ?? 0) - (exposed.get(a.color) ?? 0));

  const nextLanes: ShooterUnit[][] = Array.from({ length: SUPPLY_LANES }, () => []);
  for (let i = 0; i < allUnits.length; i++) {
    nextLanes[i % SUPPLY_LANES]!.push(allUnits[i]!);
  }
  state.supply = nextLanes;
  state.hintTarget = null;
  return true;
}

/**
 * Booster 2 — Bom Màu: Instantly clears 1 waiting/overflow shooter by blasting its exact remaining
 * ammo of matching pixels anywhere on the board (even buried pixels!), freeing a holding slot!
 */
export function useColorBomb(state: PixelFlowState): {
  clearedColor: FlowColorId;
  blastedCoords: Array<{ row: number; col: number }>;
  scoreDelta: number;
  levelCleared: boolean;
} | null {
  if (state.boosters.bomb <= 0) return null;
  if (state.status !== 'playing' && state.status !== 'jammed') return null;

  let target: ShooterUnit | null = null;
  if (state.pendingOverflow) {
    target = state.pendingOverflow;
    state.pendingOverflow = null;
  } else {
    // Prefer clearing the holding shooter with the lowest remaining ammo (or first occupied slot)
    let bestSlot = -1;
    let lowestAmmo = Infinity;
    for (let i = 0; i < state.holding.length; i++) {
      const u = state.holding[i];
      if (u && u.ammo < lowestAmmo) {
        lowestAmmo = u.ammo;
        bestSlot = i;
      }
    }
    if (bestSlot !== -1) {
      target = state.holding[bestSlot]!;
      state.holding[bestSlot] = null;
    } else {
      // Otherwise blast the front shooter of the first non-empty supply lane
      const lane = state.supply.find((l) => l.length > 0);
      if (lane) target = lane.shift()!;
    }
  }

  if (!target) return null;

  state.boosters.bomb -= 1;
  const blastedCoords: Array<{ row: number; col: number }> = [];
  let need = target.ammo;

  for (let r = 0; r < state.rows && need > 0; r++) {
    for (let c = 0; c < state.cols && need > 0; c++) {
      if (state.grid[r]![c] === target.color) {
        state.grid[r]![c] = null;
        blastedCoords.push({ row: r, col: c });
        state.remainingPixels -= 1;
        need -= 1;
      }
    }
  }

  state.shootersCleared += 1;
  let scoreDelta = blastedCoords.length * 10 + 50;
  state.score += scoreDelta;

  if (state.status === 'jammed') {
    state.status = 'playing';
  }

  let levelCleared = false;
  if (state.remainingPixels <= 0) {
    state.status = 'level-clear';
    const bonus = 200 + state.level * 50;
    state.score += bonus;
    scoreDelta += bonus;
    levelCleared = true;
  }

  state.hintTarget = null;
  return {
    clearedColor: target.color,
    blastedCoords,
    scoreDelta,
    levelCleared,
  };
}

/**
 * Recommends the best launchable shooter (checking holding slots first to free up slots,
 * then supply lane fronts) based on how many outer pixels of its color are currently exposed.
 */
export function getBestFlowHint(
  state: PixelFlowState,
): { source: 'holding' | 'supply'; index: number } | null {
  const exposed = countExposedByColor(state.grid, state.rows, state.cols);
  let best: { source: 'holding' | 'supply'; index: number; score: number } | null = null;

  for (let i = 0; i < state.holding.length; i++) {
    const u = state.holding[i];
    if (!u) continue;
    const avail = exposed.get(u.color) ?? 0;
    if (avail <= 0) continue;
    // Strong preference for freeing an existing holding slot!
    const score = Math.min(u.ammo, avail) * 12 + (avail >= u.ammo ? 80 : 0) + 40;
    if (!best || score > best.score) {
      best = { source: 'holding', index: i, score };
    }
  }

  for (let i = 0; i < state.supply.length; i++) {
    const u = state.supply[i]?.[0];
    if (!u) continue;
    const avail = exposed.get(u.color) ?? 0;
    const score = Math.min(u.ammo, avail) * 10 + (avail >= u.ammo ? 60 : 0);
    if (!best || score > best.score) {
      best = { source: 'supply', index: i, score };
    }
  }

  return best ? { source: best.source, index: best.index } : null;
}
