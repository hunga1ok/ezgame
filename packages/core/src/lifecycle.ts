import type { GameLifecycleState } from './types.js';

const ALLOWED_TRANSITIONS: Record<GameLifecycleState, readonly GameLifecycleState[]> = {
  BOOTING: ['READY', 'DESTROYED'],
  READY: ['PLAYING', 'DESTROYED'],
  PLAYING: ['PAUSED', 'GAME_OVER', 'PLAYING', 'DESTROYED'],
  PAUSED: ['PLAYING', 'GAME_OVER', 'DESTROYED'],
  GAME_OVER: ['PLAYING', 'READY', 'DESTROYED'],
  DESTROYED: [],
};

export type LifecycleListener = (next: GameLifecycleState, prev: GameLifecycleState) => void;

export class LifecycleMachine {
  private current: GameLifecycleState = 'BOOTING';
  private listeners = new Set<LifecycleListener>();

  get state(): GameLifecycleState {
    return this.current;
  }

  canTransition(next: GameLifecycleState): boolean {
    return ALLOWED_TRANSITIONS[this.current].includes(next);
  }

  transition(next: GameLifecycleState): boolean {
    if (!this.canTransition(next)) return false;
    const prev = this.current;
    this.current = next;
    for (const listener of this.listeners) {
      listener(next, prev);
    }
    return true;
  }

  subscribe(listener: LifecycleListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
