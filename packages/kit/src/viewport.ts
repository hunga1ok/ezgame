import type { SafeAreaInsets, ViewportState } from '@ezgame/core';

export interface ViewportOptions {
  logicalWidth: number;
  logicalHeight: number;
  maxDpr?: number;
  safeAreaOverride?: Partial<SafeAreaInsets>;
}

/**
 * Manages container resizing, capped DPR scaling (<= 2), and logical coordinate mapping
 * so every game renders sharply across iPhone, Android, tablet, and desktop iframes.
 */
export class ViewportManager {
  private state: ViewportState;
  private observer: ResizeObserver | null = null;
  private listeners = new Set<(vp: ViewportState) => void>();
  private readonly maxDpr: number;
  private safeAreaOverride: Partial<SafeAreaInsets>;

  constructor(
    private readonly container: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly ctx2d: CanvasRenderingContext2D,
    private readonly options: ViewportOptions,
  ) {
    this.maxDpr = options.maxDpr ?? 2;
    this.safeAreaOverride = options.safeAreaOverride ?? {};
    this.state = this.measure();
    this.applyCanvasTransform();

    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => {
        this.refresh();
      });
      this.observer.observe(container);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.refresh);
    }
  }

  getState(): ViewportState {
    return this.state;
  }

  setSafeArea(insets: Partial<SafeAreaInsets>): void {
    this.safeAreaOverride = { ...this.safeAreaOverride, ...insets };
    this.refresh();
  }

  refresh = (): void => {
    this.state = this.measure();
    this.applyCanvasTransform();
    for (const listener of this.listeners) {
      listener(this.state);
    }
  };

  subscribe(listener: (vp: ViewportState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private measure(): ViewportState {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, rect.width || this.options.logicalWidth);
    const height = Math.max(1, rect.height || this.options.logicalHeight);
    const dpr = Math.min(this.maxDpr, Math.max(1, window.devicePixelRatio || 1));

    const scale = Math.min(
      width / this.options.logicalWidth,
      height / this.options.logicalHeight,
    );
    const offsetX = (width - this.options.logicalWidth * scale) / 2;
    const offsetY = (height - this.options.logicalHeight * scale) / 2;

    const safeArea: SafeAreaInsets = {
      top: this.safeAreaOverride.top ?? 0,
      right: this.safeAreaOverride.right ?? 0,
      bottom: this.safeAreaOverride.bottom ?? 0,
      left: this.safeAreaOverride.left ?? 0,
    };

    return {
      width,
      height,
      logicalWidth: this.options.logicalWidth,
      logicalHeight: this.options.logicalHeight,
      scale,
      offsetX,
      offsetY,
      dpr,
      safeArea,
    };
  }

  applyCanvasTransform(): void {
    const { width, height, dpr, scale, offsetX, offsetY } = this.state;
    const backingW = Math.max(1, Math.round(width * dpr));
    const backingH = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
    }
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx2d.setTransform(scale * dpr, 0, 0, scale * dpr, offsetX * dpr, offsetY * dpr);
  }

  /** Clears the entire backing canvas before drawing a frame in logical space */
  clearCanvas(backgroundColor?: string): void {
    const { width, height, dpr, scale, offsetX, offsetY } = this.state;
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (backgroundColor) {
      this.ctx2d.fillStyle = backgroundColor;
      this.ctx2d.fillRect(0, 0, width, height);
    } else {
      this.ctx2d.clearRect(0, 0, width, height);
    }
    this.ctx2d.setTransform(scale * dpr, 0, 0, scale * dpr, offsetX * dpr, offsetY * dpr);
  }

  destroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.refresh);
    }
    this.listeners.clear();
  }
}
