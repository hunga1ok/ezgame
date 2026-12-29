import type { InputApi, PointerPoint, ViewportState } from '@ezgame/core';

export class InputManager implements InputApi {
  private downHandlers = new Set<(pt: PointerPoint) => void>();
  private moveHandlers = new Set<(pt: PointerPoint) => void>();
  private upHandlers = new Set<(pt: PointerPoint) => void>();
  private cancelHandlers = new Set<(pt: PointerPoint) => void>();
  private tapHandlers = new Set<(pt: PointerPoint) => void>();
  private swipeHandlers = new Set<(dir: 'up' | 'down' | 'left' | 'right', velocity: number) => void>();

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startTime = 0;

  constructor(
    private readonly target: HTMLElement,
    private readonly getViewport: () => ViewportState,
    private readonly onFirstGesture?: () => void,
  ) {
    target.style.touchAction = 'none';
    target.style.userSelect = 'none';
    target.style.webkitUserSelect = 'none';

    target.addEventListener('pointerdown', this.handleDown);
    window.addEventListener('pointermove', this.handleMove);
    window.addEventListener('pointerup', this.handleUp);
    window.addEventListener('pointercancel', this.handleCancel);
  }

  private toLogical(e: PointerEvent): PointerPoint {
    const rect = this.target.getBoundingClientRect();
    const vp = this.getViewport();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const x = (localX - vp.offsetX) / vp.scale;
    const y = (localY - vp.offsetY) / vp.scale;
    return {
      x,
      y,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerId: e.pointerId,
    };
  }

  private handleDown = (e: PointerEvent) => {
    this.onFirstGesture?.();
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    const pt = this.toLogical(e);
    this.startX = pt.x;
    this.startY = pt.y;
    this.startTime = performance.now();
    for (const h of this.downHandlers) h(pt);
  };

  private handleMove = (e: PointerEvent) => {
    if (this.activePointerId !== e.pointerId) return;
    const pt = this.toLogical(e);
    for (const h of this.moveHandlers) h(pt);
  };

  private handleUp = (e: PointerEvent) => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    const pt = this.toLogical(e);
    for (const h of this.upHandlers) h(pt);

    const dx = pt.x - this.startX;
    const dy = pt.y - this.startY;
    const dist = Math.hypot(dx, dy);
    const elapsed = Math.max(1, performance.now() - this.startTime);

    if (dist < 18 && elapsed < 350) {
      for (const h of this.tapHandlers) h(pt);
    } else if (dist >= 36 && elapsed < 500) {
      const velocity = dist / elapsed;
      const dir =
        Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? 'right'
            : 'left'
          : dy > 0
            ? 'down'
            : 'up';
      for (const h of this.swipeHandlers) h(dir, velocity);
    }
  };

  private handleCancel = (e: PointerEvent) => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    const pt = this.toLogical(e);
    for (const h of this.cancelHandlers) h(pt);
  };

  onDown(handler: (pt: PointerPoint) => void): () => void {
    this.downHandlers.add(handler);
    return () => this.downHandlers.delete(handler);
  }

  onMove(handler: (pt: PointerPoint) => void): () => void {
    this.moveHandlers.add(handler);
    return () => this.moveHandlers.delete(handler);
  }

  onUp(handler: (pt: PointerPoint) => void): () => void {
    this.upHandlers.add(handler);
    return () => this.upHandlers.delete(handler);
  }

  onCancel(handler: (pt: PointerPoint) => void): () => void {
    this.cancelHandlers.add(handler);
    return () => this.cancelHandlers.delete(handler);
  }

  onTap(handler: (pt: PointerPoint) => void): () => void {
    this.tapHandlers.add(handler);
    return () => this.tapHandlers.delete(handler);
  }

  onSwipe(handler: (dir: 'up' | 'down' | 'left' | 'right', velocity: number) => void): () => void {
    this.swipeHandlers.add(handler);
    return () => this.swipeHandlers.delete(handler);
  }

  destroy(): void {
    this.target.removeEventListener('pointerdown', this.handleDown);
    window.removeEventListener('pointermove', this.handleMove);
    window.removeEventListener('pointerup', this.handleUp);
    window.removeEventListener('pointercancel', this.handleCancel);
    this.downHandlers.clear();
    this.moveHandlers.clear();
    this.upHandlers.clear();
    this.cancelHandlers.clear();
    this.tapHandlers.clear();
    this.swipeHandlers.clear();
  }
}
