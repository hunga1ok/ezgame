import { describe, expect, it } from 'vitest';
import { LifecycleMachine, SeededRNG, resolveTheme, DEFAULT_THEME } from './index.js';

describe('@ezgame/core', () => {
  it('generates deterministic sequences for the same seed', () => {
    const a = new SeededRNG('daily-2026-12-29');
    const b = new SeededRNG('daily-2026-12-29');
    const seqA = Array.from({ length: 10 }, () => a.int(1, 100));
    const seqB = Array.from({ length: 10 }, () => b.int(1, 100));
    expect(seqA).toEqual(seqB);
  });

  it('enforces valid lifecycle transitions', () => {
    const machine = new LifecycleMachine();
    expect(machine.state).toBe('BOOTING');
    expect(machine.transition('PLAYING')).toBe(false);
    expect(machine.transition('READY')).toBe(true);
    expect(machine.transition('PLAYING')).toBe(true);
    expect(machine.transition('PAUSED')).toBe(true);
    expect(machine.transition('PLAYING')).toBe(true);
    expect(machine.transition('GAME_OVER')).toBe(true);
    expect(machine.transition('PLAYING')).toBe(true);
    expect(machine.transition('DESTROYED')).toBe(true);
    expect(machine.transition('READY')).toBe(false);
  });

  it('resolves theme presets and partial overrides', () => {
    expect(resolveTheme('light').mode).toBe('light');
    expect(resolveTheme({ primary: '#ff0000' }).primary).toBe('#ff0000');
    expect(resolveTheme('unknown').name).toBe(DEFAULT_THEME.name);
  });
});
