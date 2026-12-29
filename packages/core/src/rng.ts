/**
 * Deterministic seeded PRNG (Mulberry32) for Daily Challenges, fair piece bags,
 * and reproducible gameplay verification.
 */
export class SeededRNG {
  private state: number;
  readonly seed: string;

  constructor(seed?: string) {
    this.seed = seed ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.state = hashSeed(this.seed);
  }

  /** Returns a float in [0, 1) */
  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** Returns a float in [min, max) */
  range(min: number, max: number): number {
    return this.next() * (max - min) + min;
  }

  /** Picks one random element from a non-empty array */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRNG.pick requires a non-empty array');
    }
    return items[Math.floor(this.next() * items.length)]!;
  }

  /** Returns a shuffled copy of the array (Fisher-Yates) */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  }
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
