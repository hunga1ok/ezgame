import { createGameBridge, type GameBridge } from '@ezgame/bridge';
import {
  LifecycleMachine,
  resolveTheme,
  type GameContext,
  type GameInstance,
  type GameLifecycleState,
  type GameModule,
  type HapticStyle,
  type HostApi,
  type HostInitConfig,
  type SafeAreaInsets,
  type ThemeTokens,
} from '@ezgame/core';
import { AudioSynth, InputManager, ViewportManager } from '@ezgame/kit';
import { SHELL_CSS } from './shell-styles.js';

export interface MountOptions extends HostInitConfig {
  /** Custom bridge override (useful for tests or embedded host adapters) */
  bridge?: GameBridge;
  /** Disable built-in HUD/Start/Pause/GameOver overlays */
  hideShellUI?: boolean;
}

export interface MountedGame {
  readonly gameId: string;
  readonly bridge: GameBridge;
  getState(): GameLifecycleState;
  start(): void;
  pause(): void;
  resume(): void;
  restart(seed?: string): void;
  setMuted(muted: boolean): void;
  setTheme(theme: string | Partial<ThemeTokens>): void;
  destroy(): void;
}

let stylesInjected = false;
function ensureStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return;
  const style = document.createElement('style');
  style.id = 'ezgame-shell-styles';
  style.textContent = SHELL_CSS;
  document.head.appendChild(style);
  stylesInjected = true;
}

function applyThemeVars(el: HTMLElement, theme: ThemeTokens, safeArea?: Partial<SafeAreaInsets>): void {
  el.style.setProperty('--ez-bg', theme.background);
  el.style.setProperty('--ez-surface', theme.surface);
  el.style.setProperty('--ez-surface-alt', theme.surfaceAlt);
  el.style.setProperty('--ez-text', theme.text);
  el.style.setProperty('--ez-text-muted', theme.textMuted);
  el.style.setProperty('--ez-primary', theme.primary);
  el.style.setProperty('--ez-accent', theme.accent);
  el.style.setProperty('--ez-success', theme.success);
  el.style.setProperty('--ez-danger', theme.danger);
  el.style.setProperty('--ez-radius', theme.radius);
  el.style.setProperty('--ez-font', theme.fontFamily);
  if (safeArea?.top !== undefined) el.style.setProperty('--ez-safe-top', `${safeArea.top}px`);
  if (safeArea?.bottom !== undefined) el.style.setProperty('--ez-safe-bottom', `${safeArea.bottom}px`);
}

function vibrateFallback(style: HapticStyle): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const pattern: Record<HapticStyle, number | number[]> = {
    light: 12,
    medium: 24,
    heavy: 40,
    success: [14, 30, 20],
    warning: [20, 40, 20],
    error: [35, 30, 50],
  };
  try {
    navigator.vibrate(pattern[style]);
  } catch {
    // Ignore unsupported environments
  }
}

export async function mountGame(
  module: GameModule,
  container: HTMLElement,
  options: MountOptions = {},
): Promise<MountedGame> {
  ensureStyles();

  const gameId = module.manifest.id;
  const storageBestKey = `ezgame:${gameId}:best`;
  const storageStateKey = `ezgame:${gameId}:state`;

  let theme = resolveTheme(options.theme);
  let seed = options.seed ?? `${gameId}-${Date.now().toString(36)}`;
  let bestScore = readNumber(storageBestKey, 0);
  let currentScore = 0;
  let playStartTime = 0;
  let savedStateCache: unknown = options.savedState ?? readJson(storageStateKey);
  const pendingAdResolvers = new Map<string, (rewarded: boolean) => void>();

  const lifecycle = new LifecycleMachine();
  const bridge = options.bridge ?? createGameBridge();
  const audio = new AudioSynth(options.muted ?? false);

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'ez-root';
  applyThemeVars(root, theme, options.safeArea);

  const stage = document.createElement('div');
  stage.className = 'ez-stage';

  const canvas = document.createElement('canvas');
  canvas.className = 'ez-canvas';
  stage.appendChild(canvas);
  root.appendChild(stage);

  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) {
    throw new Error('Failed to acquire 2D canvas context');
  }

  const showOverlays = !options.hideShellUI && !module.customOverlays;

  // Shell HUD + Overlays
  const hud = document.createElement('div');
  hud.className = 'ez-hud';
  hud.innerHTML = `
    <div class="ez-score-group">
      <span class="ez-score" data-ez-score>0</span>
      <span class="ez-best" data-ez-best>BEST ${bestScore}</span>
    </div>
    <div class="ez-hud-actions">
      <button class="ez-icon-btn" type="button" data-ez-mute aria-label="Toggle Sound">${audio.muted ? '🔇' : '🔊'}</button>
      <button class="ez-icon-btn" type="button" data-ez-pause aria-label="Pause">⏸</button>
    </div>
  `;

  const overlay = document.createElement('div');
  overlay.className = 'ez-overlay';

  if (showOverlays) {
    root.appendChild(hud);
    root.appendChild(overlay);
  }
  container.appendChild(root);

  const scoreEl = hud.querySelector<HTMLElement>('[data-ez-score]');
  const bestEl = hud.querySelector<HTMLElement>('[data-ez-best]');
  const muteBtn = hud.querySelector<HTMLButtonElement>('[data-ez-mute]');
  const pauseBtn = hud.querySelector<HTMLButtonElement>('[data-ez-pause]');

  const logicalWidth = module.manifest.logicalWidth ?? 390;
  const logicalHeight = module.manifest.logicalHeight ?? 700;

  const viewport = new ViewportManager(stage, canvas, ctx2d, {
    logicalWidth,
    logicalHeight,
    maxDpr: 2,
    safeAreaOverride: options.safeArea,
  });

  const input = new InputManager(stage, () => viewport.getState(), () => audio.unlock());

  let instance: GameInstance | null = null;

  const renderStartOverlay = () => {
    if (!showOverlays) return;
    const controlsLabel = module.manifest.controls.join(' • ').toUpperCase();
    overlay.classList.remove('ez-hidden');
    overlay.innerHTML = `
      <div class="ez-card">
        <div class="ez-badge">${module.manifest.category} · ${controlsLabel}</div>
        <h1 class="ez-title">${module.manifest.name}</h1>
        <p class="ez-desc">${module.manifest.description}</p>
        <button class="ez-btn" type="button" data-ez-action="play">Play Now</button>
      </div>
    `;
    overlay.querySelector('[data-ez-action="play"]')?.addEventListener('click', () => {
      audio.unlock();
      audio.playClick();
      startGame();
    });
  };

  const renderPauseOverlay = () => {
    if (!showOverlays) return;
    overlay.classList.remove('ez-hidden');
    overlay.innerHTML = `
      <div class="ez-card">
        <div class="ez-badge">Paused</div>
        <h2 class="ez-title">${module.manifest.name}</h2>
        <p class="ez-desc">Current score: <strong>${currentScore}</strong></p>
        <button class="ez-btn" type="button" data-ez-action="resume">Resume</button>
        <button class="ez-btn ez-btn-secondary" type="button" data-ez-action="restart">Restart</button>
      </div>
    `;
    overlay.querySelector('[data-ez-action="resume"]')?.addEventListener('click', () => {
      audio.playClick();
      resumeGame();
    });
    overlay.querySelector('[data-ez-action="restart"]')?.addEventListener('click', () => {
      audio.playClick();
      restartGame();
    });
  };

  const renderGameOverOverlay = (
    score: number,
    isNewBest: boolean,
    stats?: Record<string, number | string>,
  ) => {
    if (!showOverlays) return;
    overlay.classList.remove('ez-hidden');
    const statEntries = stats ? Object.entries(stats).slice(0, 4) : [];
    const statsHtml =
      statEntries.length > 0
        ? `<div class="ez-stats">${statEntries
            .map(
              ([k, v]) =>
                `<div class="ez-stat"><div class="ez-stat-label">${k}</div><div class="ez-stat-val">${v}</div></div>`,
            )
            .join('')}</div>`
        : '';

    overlay.innerHTML = `
      <div class="ez-card">
        <div class="ez-badge">Game Over</div>
        <div class="ez-final-score">${score}</div>
        ${isNewBest ? '<div class="ez-new-best">★ NEW HIGH SCORE</div>' : `<div class="ez-desc" style="margin-bottom:10px">Best: ${bestScore}</div>`}
        ${statsHtml}
        <button class="ez-btn" type="button" data-ez-action="restart">Play Again</button>
      </div>
    `;
    overlay.querySelector('[data-ez-action="restart"]')?.addEventListener('click', () => {
      audio.unlock();
      audio.playClick();
      restartGame();
    });
  };

  const hideOverlay = () => {
    if (!showOverlays) return;
    overlay.classList.add('ez-hidden');
  };

  const host: HostApi = {
    reportScore(score, delta = 0) {
      currentScore = score;
      if (score > bestScore) {
        bestScore = score;
        writeString(storageBestKey, String(bestScore));
      }
      if (scoreEl) scoreEl.textContent = String(score);
      if (bestEl) bestEl.textContent = `BEST ${bestScore}`;
      bridge.emit('ez:score', { gameId, score, delta, bestScore });
    },
    reportGameOver(score, stats) {
      if (lifecycle.state === 'GAME_OVER' || lifecycle.state === 'DESTROYED') return;
      const isNewBest = score > bestScore;
      if (isNewBest) {
        bestScore = score;
        writeString(storageBestKey, String(bestScore));
      }
      currentScore = score;
      if (scoreEl) scoreEl.textContent = String(score);
      if (bestEl) bestEl.textContent = `BEST ${bestScore}`;

      lifecycle.transition('GAME_OVER');
      const durationMs = playStartTime ? Math.max(0, Math.round(performance.now() - playStartTime)) : 0;
      bridge.emit('ez:gameover', { gameId, score, bestScore, durationMs, stats });
      renderGameOverOverlay(score, isNewBest, stats);
    },
    saveState<T>(state: T) {
      savedStateCache = state;
      writeJson(storageStateKey, state);
      bridge.emit('ez:save', { gameId, payload: state });
    },
    loadState<T>() {
      return (savedStateCache as T | null) ?? null;
    },
    clearState() {
      savedStateCache = null;
      removeStorage(storageStateKey);
      bridge.emit('ez:save', { gameId, payload: null });
    },
    getBestScore() {
      return bestScore;
    },
    haptic(style = 'light') {
      vibrateFallback(style);
      bridge.emit('ez:haptic', { style });
    },
    requestRewardedAd(placement = 'revive') {
      if (bridge.transport === 'standalone') {
        return Promise.resolve(true);
      }
      const requestId = `ad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      bridge.emit('ez:ad:request', { requestId, placement });
      return new Promise<boolean>((resolve) => {
        const timeout = window.setTimeout(() => {
          pendingAdResolvers.delete(requestId);
          resolve(false);
        }, 30_000);
        pendingAdResolvers.set(requestId, (rewarded) => {
          window.clearTimeout(timeout);
          resolve(rewarded);
        });
      });
    },
    track(event, props) {
      bridge.emit('ez:analytics', { gameId, event, props });
    },
  };

  const gameContext: GameContext = {
    container: stage,
    canvas,
    ctx2d,
    getViewport: () => viewport.getState(),
    getTheme: () => theme,
    getSeed: () => seed,
    input,
    audio,
    host,
    getState: () => lifecycle.state,
  };

  lifecycle.subscribe((next) => {
    bridge.emit('ez:state', { gameId, state: next });
  });

  const startGame = () => {
    if (!instance) return;
    if (lifecycle.state === 'READY' || lifecycle.state === 'GAME_OVER') {
      playStartTime = performance.now();
      lifecycle.transition('PLAYING');
      hideOverlay();
      instance.start();
      bridge.emit('ez:start', { gameId, seed });
    }
  };

  const pauseGame = () => {
    if (!instance || lifecycle.state !== 'PLAYING') return;
    lifecycle.transition('PAUSED');
    instance.pause();
    renderPauseOverlay();
  };

  const resumeGame = () => {
    if (!instance || lifecycle.state !== 'PAUSED') return;
    lifecycle.transition('PLAYING');
    hideOverlay();
    instance.resume();
  };

  const restartGame = (newSeed?: string) => {
    if (!instance) return;
    seed = newSeed ?? `${gameId}-${Date.now().toString(36)}`;
    currentScore = 0;
    if (scoreEl) scoreEl.textContent = '0';
    playStartTime = performance.now();
    lifecycle.transition('PLAYING');
    hideOverlay();
    instance.restart(seed);
    bridge.emit('ez:start', { gameId, seed });
  };

  const setMuted = (muted: boolean) => {
    audio.setMuted(muted);
    if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
  };

  const setTheme = (nextTheme: string | Partial<ThemeTokens>) => {
    theme = resolveTheme(nextTheme);
    applyThemeVars(root, theme);
    instance?.onThemeChange?.(theme);
  };

  // HUD controls
  muteBtn?.addEventListener('click', () => {
    setMuted(!audio.muted);
    if (!audio.muted) audio.playClick();
  });

  pauseBtn?.addEventListener('click', () => {
    audio.playClick();
    if (lifecycle.state === 'PLAYING') pauseGame();
    else if (lifecycle.state === 'PAUSED') resumeGame();
  });

  // Auto-pause when tab/WebView moves to background
  const onVisibilityChange = () => {
    if (document.hidden && lifecycle.state === 'PLAYING') {
      pauseGame();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Resize forwarding
  const unsubViewport = viewport.subscribe((vp) => {
    instance?.resize?.(vp);
  });

  // Bridge command subscriptions
  const unsubs = [
    bridge.on('ez:init', (cfg) => {
      if (cfg.theme) setTheme(cfg.theme);
      if (cfg.muted !== undefined) setMuted(cfg.muted);
      if (cfg.seed) seed = cfg.seed;
      if (cfg.savedState !== undefined) savedStateCache = cfg.savedState;
      if (cfg.safeArea) {
        viewport.setSafeArea(cfg.safeArea);
        applyThemeVars(root, theme, cfg.safeArea);
      }
      if (cfg.autoStart && lifecycle.state === 'READY') {
        startGame();
      }
    }),
    bridge.on('ez:start', () => startGame()),
    bridge.on('ez:pause', () => pauseGame()),
    bridge.on('ez:resume', () => resumeGame()),
    bridge.on('ez:restart', (p) => restartGame(p?.seed)),
    bridge.on('ez:mute', (p) => setMuted(Boolean(p?.muted))),
    bridge.on('ez:theme', (p) => {
      if (p?.theme) setTheme(p.theme);
    }),
    bridge.on('ez:ad:result', (p) => {
      const resolver = pendingAdResolvers.get(p.requestId);
      if (resolver) {
        pendingAdResolvers.delete(p.requestId);
        resolver(Boolean(p.rewarded));
      }
    }),
  ];

  // Instantiate game
  instance = await module.create(gameContext);
  lifecycle.transition('READY');
  bridge.emit('ez:ready', {
    gameId,
    version: module.manifest.version,
    manifest: module.manifest,
  });

  if (options.autoStart) {
    startGame();
  } else {
    renderStartOverlay();
  }

  return {
    gameId,
    bridge,
    getState: () => lifecycle.state,
    start: startGame,
    pause: pauseGame,
    resume: resumeGame,
    restart: restartGame,
    setMuted,
    setTheme,
    destroy() {
      lifecycle.transition('DESTROYED');
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubViewport();
      for (const off of unsubs) off();
      instance?.destroy();
      input.destroy();
      viewport.destroy();
      audio.destroy();
      bridge.destroy();
      container.innerHTML = '';
    },
  };
}

/**
 * Zero-boilerplate entry point for standalone game HTML builds (iframe / Mobile WebView).
 * Reads query parameters (?theme=coral&muted=1&autoStart=1&seed=...&safeTop=44&safeBottom=24).
 */
export function bootStandaloneGame(
  module: GameModule,
  selector = '#app',
): Promise<MountedGame> {
  const container = document.querySelector<HTMLElement>(selector);
  if (!container) {
    throw new Error(`Mount container "${selector}" not found`);
  }
  const params = new URLSearchParams(window.location.search);
  const safeTop = Number(params.get('safeTop'));
  const safeBottom = Number(params.get('safeBottom'));

  return mountGame(module, container, {
    theme: params.get('theme') ?? undefined,
    muted: params.get('muted') === '1' || params.get('muted') === 'true',
    autoStart: params.get('autoStart') === '1' || params.get('autoStart') === 'true',
    seed: params.get('seed') ?? undefined,
    safeArea: {
      top: Number.isFinite(safeTop) && safeTop > 0 ? safeTop : undefined,
      bottom: Number.isFinite(safeBottom) && safeBottom > 0 ? safeBottom : undefined,
    },
  });
}

function readNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const num = Number(raw);
    return Number.isFinite(num) ? num : fallback;
  } catch {
    return fallback;
  }
}

function writeString(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore restricted WebView storage
  }
}

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, val: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore restricted WebView storage
  }
}

function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}
