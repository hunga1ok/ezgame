export type GameCategory = 'puzzle' | 'arcade' | 'reflex' | 'merge' | 'casual';
export type GameOrientation = 'portrait' | 'landscape' | 'any';
export type GameControlType = 'tap' | 'drag' | 'swipe' | 'hold';
export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

export type GameLifecycleState =
  | 'BOOTING'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAME_OVER'
  | 'DESTROYED';

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportState {
  /** CSS pixel width of the mount container */
  width: number;
  /** CSS pixel height of the mount container */
  height: number;
  /** Logical game coordinate width */
  logicalWidth: number;
  /** Logical game coordinate height */
  logicalHeight: number;
  /** Scale factor from logical space to CSS pixels */
  scale: number;
  /** Horizontal letterbox offset in CSS pixels */
  offsetX: number;
  /** Vertical letterbox offset in CSS pixels */
  offsetY: number;
  /** Capped device pixel ratio (<= 2 for mobile stability) */
  dpr: number;
  /** Safe area insets in CSS pixels */
  safeArea: SafeAreaInsets;
}

export interface ThemeTokens {
  name: string;
  mode: 'dark' | 'light';
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  primary: string;
  accent: string;
  success: string;
  danger: string;
  radius: string;
  fontFamily: string;
}

export const THEME_PRESETS: Record<string, ThemeTokens> = {
  midnight: {
    name: 'Midnight Neon',
    mode: 'dark',
    background: '#0b1020',
    surface: '#151c33',
    surfaceAlt: '#1e2847',
    text: '#f8fafc',
    textMuted: '#94a3b8',
    primary: '#6366f1',
    accent: '#22d3ee',
    success: '#10b981',
    danger: '#f43f5e',
    radius: '14px',
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  light: {
    name: 'Minimal Light',
    mode: 'light',
    background: '#f1f5f9',
    surface: '#ffffff',
    surfaceAlt: '#e2e8f0',
    text: '#0f172a',
    textMuted: '#64748b',
    primary: '#2563eb',
    accent: '#f59e0b',
    success: '#16a34a',
    danger: '#e11d48',
    radius: '14px',
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  coral: {
    name: 'Sunset Coral',
    mode: 'dark',
    background: '#1a1118',
    surface: '#291a26',
    surfaceAlt: '#3a2436',
    text: '#fff5f7',
    textMuted: '#c8a6b9',
    primary: '#ff6b6b',
    accent: '#ffd166',
    success: '#06d6a0',
    danger: '#ef476f',
    radius: '16px',
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  emerald: {
    name: 'Fintech Emerald',
    mode: 'dark',
    background: '#071a17',
    surface: '#0d2924',
    surfaceAlt: '#153b34',
    text: '#ecfdf5',
    textMuted: '#86b5ab',
    primary: '#10b981',
    accent: '#34d399',
    success: '#22c55e',
    danger: '#fb7185',
    radius: '12px',
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
};

export const DEFAULT_THEME: ThemeTokens = THEME_PRESETS.midnight!;

export interface GameManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  category: GameCategory;
  orientation: GameOrientation;
  controls: GameControlType[];
  /** Preferred logical dimensions; runtime scales proportionally */
  logicalWidth?: number;
  logicalHeight?: number;
  supportsTheme?: boolean;
  supportsSeed?: boolean;
  supportsSaveState?: boolean;
  accentColor?: string;
}

export interface GameOverPayload {
  score: number;
  bestScore: number;
  durationMs: number;
  stats?: Record<string, number | string>;
}

export interface HostInitConfig {
  theme?: string | Partial<ThemeTokens>;
  locale?: string;
  muted?: boolean;
  seed?: string;
  autoStart?: boolean;
  savedState?: unknown;
  safeArea?: Partial<SafeAreaInsets>;
}

export interface AudioApi {
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  unlock(): void;
  playClick(): void;
  playPop(pitchMultiplier?: number): void;
  playDrop(): void;
  playDrive(): void;
  playHorn(): void;
  playDepart(): void;
  playWin(): void;
  playCombo(step: number): void;
  playSuccess(): void;
  playFail(): void;
}

export interface PointerPoint {
  /** Logical game X coordinate */
  x: number;
  /** Logical game Y coordinate */
  y: number;
  /** Raw client X */
  clientX: number;
  /** Raw client Y */
  clientY: number;
  pointerId: number;
}

export interface InputApi {
  onDown(handler: (pt: PointerPoint) => void): () => void;
  onMove(handler: (pt: PointerPoint) => void): () => void;
  onUp(handler: (pt: PointerPoint) => void): () => void;
  onCancel(handler: (pt: PointerPoint) => void): () => void;
  onTap(handler: (pt: PointerPoint) => void): () => void;
  onSwipe(handler: (dir: 'up' | 'down' | 'left' | 'right', velocity: number) => void): () => void;
}

export interface HostApi {
  /** Report current score to HUD and Host Bridge */
  reportScore(score: number, delta?: number): void;
  /** Signal game over and let runtime + host display summary / persist high score */
  reportGameOver(score: number, stats?: Record<string, number | string>): void;
  /** Persist serializable game state (localStorage + Host Bridge) */
  saveState<T>(state: T): void;
  /** Load previously saved state if available */
  loadState<T>(): T | null;
  /** Clear persisted game state */
  clearState(): void;
  /** Read current persisted high score */
  getBestScore(): number;
  /** Trigger haptic feedback (Android vibrate + Native iOS/Android bridge event) */
  haptic(style?: HapticStyle): void;
  /** Request rewarded ad (returns true if granted; host or mock handles UX) */
  requestRewardedAd(placement?: string): Promise<boolean>;
  /** Emit analytics event to Host Bridge */
  track(event: string, props?: Record<string, unknown>): void;
}

export interface GameContext {
  /** Root container for game rendering (canvas or DOM) */
  container: HTMLElement;
  /** Pre-configured HiDPI Canvas 2D element sized to logical viewport */
  canvas: HTMLCanvasElement;
  /** 2D rendering context pre-scaled to logical coordinates */
  ctx2d: CanvasRenderingContext2D;
  /** Current viewport measurements */
  getViewport(): ViewportState;
  /** Active theme tokens */
  getTheme(): ThemeTokens;
  /** Current seed string */
  getSeed(): string;
  /** Unified mobile/desktop pointer & gesture input */
  input: InputApi;
  /** Procedural Web Audio synthesizer */
  audio: AudioApi;
  /** Decoupled Host communication & persistence */
  host: HostApi;
  /** Read current lifecycle state */
  getState(): GameLifecycleState;
}

export interface GameInstance {
  start(): void;
  pause(): void;
  resume(): void;
  restart(seed?: string): void;
  resize?(viewport: ViewportState): void;
  onThemeChange?(theme: ThemeTokens): void;
  destroy(): void;
}

export interface GameModule {
  manifest: GameManifest;
  /** Set true if game renders its own Start/Pause/GameOver overlays instead of Runtime shell */
  customOverlays?: boolean;
  create(ctx: GameContext): GameInstance | Promise<GameInstance>;
}

export function defineGame(module: GameModule): GameModule {
  return module;
}

export function resolveTheme(input?: string | Partial<ThemeTokens>): ThemeTokens {
  if (!input) return { ...DEFAULT_THEME };
  if (typeof input === 'string') {
    const preset = THEME_PRESETS[input.toLowerCase()];
    return preset ? { ...preset } : { ...DEFAULT_THEME };
  }
  const base =
    input.name && THEME_PRESETS[input.name.toLowerCase()]
      ? THEME_PRESETS[input.name.toLowerCase()]!
      : DEFAULT_THEME;
  return { ...base, ...input };
}
