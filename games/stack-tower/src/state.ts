import { SeededRNG } from '@ezgame/core';

export interface StackBlock {
  x: number;
  width: number;
  level: number;
  hue: number;
}

export interface MovingBlock {
  x: number;
  width: number;
  level: number;
  hue: number;
  direction: 1 | -1;
  speed: number;
}

export interface FallingPiece {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  hue: number;
  alpha: number;
}

export interface PerfectPulse {
  x: number;
  level: number;
  width: number;
  progress: number;
  hue: number;
}

export interface StackTowerState {
  blocks: StackBlock[];
  moving: MovingBlock;
  falling: FallingPiece[];
  pulses: PerfectPulse[];
  score: number;
  combo: number;
  maxCombo: number;
  perfectCount: number;
  baseHue: number;
  cameraLevel: number;
  isOver: boolean;
}

export interface DropResult {
  outcome: 'perfect' | 'sliced' | 'miss';
  scoreDelta: number;
  combo: number;
  newBlock?: StackBlock;
  trimmedPiece?: { x: number; width: number; side: 'left' | 'right' };
}

export const WORLD_WIDTH = 390;
export const BLOCK_HEIGHT = 28;
export const INITIAL_BLOCK_WIDTH = 210;
export const PERFECT_TOLERANCE = 6;
export const MIN_BLOCK_WIDTH = 12;
export const COMBO_GROW_STREAK = 5;
export const COMBO_GROW_AMOUNT = 12;

export function createInitialStackState(seed?: string): StackTowerState {
  const rng = new SeededRNG(seed);
  const baseHue = rng.int(180, 340);

  const baseBlock: StackBlock = {
    x: (WORLD_WIDTH - INITIAL_BLOCK_WIDTH) / 2,
    width: INITIAL_BLOCK_WIDTH,
    level: 0,
    hue: baseHue,
  };

  return {
    blocks: [baseBlock],
    moving: spawnMovingBlock(baseBlock, 1, baseHue),
    falling: [],
    pulses: [],
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    baseHue,
    cameraLevel: 0,
    isOver: false,
  };
}

export function spawnMovingBlock(prev: StackBlock, level: number, baseHue: number): MovingBlock {
  const fromLeft = level % 2 === 1;
  const speed = Math.min(350, 155 + level * 5.2);
  const hue = (baseHue + level * 11) % 360;
  return {
    x: fromLeft ? -prev.width * 0.45 : WORLD_WIDTH - prev.width * 0.55,
    width: prev.width,
    level,
    hue,
    direction: fromLeft ? 1 : -1,
    speed,
  };
}

export function stepStackSimulation(state: StackTowerState, dt: number): void {
  if (!state.isOver) {
    const m = state.moving;
    m.x += m.direction * m.speed * dt;
    const minX = 16;
    const maxX = WORLD_WIDTH - m.width - 16;
    if (m.x <= minX && m.direction === -1) {
      m.x = minX;
      m.direction = 1;
    } else if (m.x >= maxX && m.direction === 1) {
      m.x = maxX;
      m.direction = -1;
    }
  }

  // Smooth camera follow
  const targetCamera = Math.max(0, state.blocks.length - 6);
  state.cameraLevel += (targetCamera - state.cameraLevel) * Math.min(1, dt * 7);

  // Falling trimmed pieces
  for (let i = state.falling.length - 1; i >= 0; i--) {
    const p = state.falling[i]!;
    p.vy += 980 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.vRot * dt;
    p.alpha = Math.max(0, p.alpha - dt * 0.9);
    if (p.alpha <= 0) {
      state.falling.splice(i, 1);
    }
  }

  // Perfect glow pulses
  for (let i = state.pulses.length - 1; i >= 0; i--) {
    const pulse = state.pulses[i]!;
    pulse.progress += dt * 2.4;
    if (pulse.progress >= 1) {
      state.pulses.splice(i, 1);
    }
  }
}

export function dropMovingBlock(state: StackTowerState, levelToScreenY: (level: number) => number): DropResult {
  if (state.isOver) {
    return { outcome: 'miss', scoreDelta: 0, combo: 0 };
  }

  const prev = state.blocks[state.blocks.length - 1]!;
  const cur = state.moving;
  const delta = cur.x - prev.x;

  // Perfect snap!
  if (Math.abs(delta) <= PERFECT_TOLERANCE) {
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.perfectCount += 1;

    let newWidth = prev.width;
    let newX = prev.x;
    if (state.combo >= COMBO_GROW_STREAK && newWidth < INITIAL_BLOCK_WIDTH) {
      const grow = Math.min(COMBO_GROW_AMOUNT, INITIAL_BLOCK_WIDTH - newWidth);
      newWidth += grow;
      newX = Math.max(20, Math.min(WORLD_WIDTH - newWidth - 20, newX - grow / 2));
    }

    const placed: StackBlock = {
      x: newX,
      width: newWidth,
      level: cur.level,
      hue: cur.hue,
    };
    state.blocks.push(placed);
    const scoreDelta = 1 + Math.min(5, Math.floor(state.combo / 2));
    state.score += scoreDelta;
    state.pulses.push({
      x: placed.x,
      level: placed.level,
      width: placed.width,
      progress: 0,
      hue: placed.hue,
    });
    state.moving = spawnMovingBlock(placed, cur.level + 1, state.baseHue);

    return {
      outcome: 'perfect',
      scoreDelta,
      combo: state.combo,
      newBlock: placed,
    };
  }

  // Overlap calculation
  const overlapStart = Math.max(prev.x, cur.x);
  const overlapEnd = Math.min(prev.x + prev.width, cur.x + cur.width);
  const overlapWidth = overlapEnd - overlapStart;

  if (overlapWidth < MIN_BLOCK_WIDTH) {
    state.isOver = true;
    state.combo = 0;
    state.falling.push({
      x: cur.x,
      y: levelToScreenY(cur.level),
      width: cur.width,
      height: BLOCK_HEIGHT,
      vx: cur.direction * 60,
      vy: 40,
      rotation: 0,
      vRot: cur.direction * 2.2,
      hue: cur.hue,
      alpha: 1,
    });
    return { outcome: 'miss', scoreDelta: 0, combo: 0 };
  }

  // Sliced overlap
  state.combo = 0;
  const placed: StackBlock = {
    x: overlapStart,
    width: overlapWidth,
    level: cur.level,
    hue: cur.hue,
  };
  state.blocks.push(placed);
  state.score += 1;

  const isRightOverhang = cur.x > prev.x;
  const trimX = isRightOverhang ? overlapEnd : cur.x;
  const trimWidth = cur.width - overlapWidth;

  state.falling.push({
    x: trimX,
    y: levelToScreenY(cur.level),
    width: trimWidth,
    height: BLOCK_HEIGHT,
    vx: isRightOverhang ? 75 : -75,
    vy: -20,
    rotation: 0,
    vRot: isRightOverhang ? 2.5 : -2.5,
    hue: cur.hue,
    alpha: 1,
  });

  state.moving = spawnMovingBlock(placed, cur.level + 1, state.baseHue);

  return {
    outcome: 'sliced',
    scoreDelta: 1,
    combo: 0,
    newBlock: placed,
    trimmedPiece: { x: trimX, width: trimWidth, side: isRightOverhang ? 'right' : 'left' },
  };
}
