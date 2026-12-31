import { createHostController, registerEzGameElement, type HostController } from '@ezgame/bridge';
import { THEME_PRESETS, type GameManifest, type GameModule } from '@ezgame/core';
import { blockBlastGame } from '@ezgame/game-block-blast';
import { busJamGame } from '@ezgame/game-bus-jam';
import { pixelFlowGame } from '@ezgame/game-pixel-flow';
import { stackTowerGame } from '@ezgame/game-stack-tower';
import { mountGame, type MountedGame } from '@ezgame/runtime';
import './styles.css';

registerEzGameElement();

interface CatalogItem extends GameManifest {
  entryUrl: string;
  bundle?: { rawKb: number; gzipKb: number };
}

const LOCAL_MODULES: Record<string, GameModule> = {
  'pixel-flow': pixelFlowGame,
  'bus-jam': busJamGame,
  'block-blast': blockBlastGame,
  'stack-tower': stackTowerGame,
};

const DEVICE_PRESETS = {
  iphone: { label: 'iPhone 15', width: 390, height: 690, safeTop: 28 },
  android: { label: 'Android 20:9', width: 360, height: 720, safeTop: 18 },
  compact: { label: 'Compact SE', width: 340, height: 590, safeTop: 0 },
} as const;

type DeviceKey = keyof typeof DEVICE_PRESETS;
type EmbedTab = 'iframe' | 'webcomponent' | 'ios' | 'android' | 'flutter' | 'rn';

interface PortalState {
  games: CatalogItem[];
  selectedId: string;
  device: DeviceKey;
  embedMode: 'inline' | 'iframe';
  themeKey: string;
  muted: boolean;
  showNotch: boolean;
  embedTab: EmbedTab;
  events: Array<{ time: string; type: string; payload: string }>;
}

const state: PortalState = {
  games: Object.values(LOCAL_MODULES).map((m) => ({
    ...m.manifest,
    entryUrl: `./games/${m.manifest.id}/index.html`,
  })),
  selectedId: 'pixel-flow',
  device: 'iphone',
  embedMode: 'inline',
  themeKey: 'midnight',
  muted: false,
  showNotch: true,
  embedTab: 'iframe',
  events: [],
};

let activeMounted: MountedGame | null = null;
let activeController: HostController | null = null;

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function logEvent(type: string, payload: unknown): void {
  state.events.unshift({
    time: nowStamp(),
    type,
    payload: JSON.stringify(payload),
  });
  if (state.events.length > 40) state.events.pop();
  renderEventLog();
}

function getSelectedGame(): CatalogItem {
  return state.games.find((g) => g.id === state.selectedId) ?? state.games[0]!;
}

function getEmbedSnippet(game: CatalogItem, tab: EmbedTab): string {
  const sampleUrl = `https://games.ezgame.dev/games/${game.id}/index.html?theme=${state.themeKey}`;
  switch (tab) {
    case 'iframe':
      return `<iframe\n  src="${sampleUrl}"\n  style="width:100%;height:100%;border:0"\n  allow="autoplay; vibrate; fullscreen"\n></iframe>`;
    case 'webcomponent':
      return `<script type="module" src="https://games.ezgame.dev/ezgame-bridge.js"></script>\n<ez-game\n  game="${game.id}"\n  base-url="https://games.ezgame.dev/games"\n  theme="${state.themeKey}"\n></ez-game>`;
    case 'ios':
      return `EzGameWebView(\n  url: URL(string: "${sampleUrl}")!\n) { event, payload in\n  if event == "ez:gameover" {\n    print("Score:", payload["score"] ?? 0)\n  }\n}`;
    case 'android':
      return `EzGameWebView.attach(webView, "${sampleUrl}") { type, payload ->\n  if (type == "ez:gameover") {\n    Log.d("ezgame", "Score: \${payload.optInt("score")}")\n  }\n}`;
    case 'flutter':
      return `EzGameView(\n  gameUrl: '${sampleUrl}',\n  onEvent: (type, payload) {\n    if (type == 'ez:gameover') print(payload['score']);\n  },\n)`;
    case 'rn':
      return `<EzGameView\n  url="${sampleUrl}"\n  onEvent={(type, payload) => {\n    if (type === 'ez:gameover') console.log(payload.score);\n  }}\n/>`;
  }
}

async function mountCurrentGame(): Promise<void> {
  const screen = document.querySelector<HTMLElement>('[data-device-screen]');
  if (!screen) return;

  activeMounted?.destroy();
  activeMounted = null;
  activeController?.destroy();
  activeController = null;
  screen.innerHTML = '';

  const game = getSelectedGame();
  const preset = DEVICE_PRESETS[state.device];
  const safeTop = state.showNotch ? preset.safeTop : 0;

  if (state.embedMode === 'iframe') {
    const iframe = document.createElement('iframe');
    const url = new URL(game.entryUrl, window.location.href);
    url.searchParams.set('theme', state.themeKey);
    if (state.muted) url.searchParams.set('muted', '1');
    if (safeTop > 0) url.searchParams.set('safeTop', String(safeTop));
    iframe.src = url.toString();
    iframe.allow = 'autoplay; vibrate; fullscreen';
    screen.appendChild(iframe);

    activeController = createHostController(iframe);
    activeController.onAny((msg) => {
      logEvent(msg.type, msg.payload);
    });
    return;
  }

  // Inline NPM mount mode with an instrumented in-memory bridge so Host Events still stream live!
  const mod = LOCAL_MODULES[game.id];
  if (!mod) return;

  const listeners = new Map<string, Set<(p: unknown) => void>>();
  const localBridge = {
    transport: 'standalone' as const,
    emit(type: string, payload: unknown) {
      logEvent(type, payload);
    },
    on(type: string, handler: (p: unknown) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(handler);
      return () => set?.delete(handler);
    },
    destroy() {
      listeners.clear();
    },
  };

  activeMounted = await mountGame(mod, screen, {
    theme: state.themeKey,
    muted: state.muted,
    safeArea: { top: safeTop },
    bridge: localBridge as never,
  });
}

function renderEventLog(): void {
  const el = document.querySelector<HTMLElement>('[data-event-log]');
  if (!el) return;
  if (state.events.length === 0) {
    el.innerHTML = `<div style="color:#64748b">Waiting for EzBridge events...</div>`;
    return;
  }
  el.innerHTML = state.events
    .map(
      (ev) =>
        `<div class="event-row"><span style="color:#64748b">${ev.time}</span><span class="event-type">${ev.type}</span><span class="event-payload">${escapeHtml(ev.payload)}</span></div>`,
    )
    .join('');
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderPortal(): void {
  const root = document.querySelector<HTMLElement>('#portal');
  if (!root) return;

  const selected = getSelectedGame();
  const preset = DEVICE_PRESETS[state.device];

  root.innerHTML = `
    <div class="portal-shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-logo">EZ</div>
          <div>
            <div class="brand-title">ezgame Playground</div>
            <div class="brand-sub">Mobile-First Mini-Games · Universal Embed & EzBridge Inspector</div>
          </div>
        </div>
        <div class="pill-row">
          <span class="pill">Games: <strong>${state.games.length}</strong></span>
          <span class="pill">Mode: <strong>${state.embedMode === 'inline' ? 'Inline NPM' : 'Iframe / WebView'}</strong></span>
          <span class="pill">Bridge: <strong>EzBridge v1</strong></span>
        </div>
      </header>

      <main class="workspace">
        <aside class="panel">
          <h2 class="panel-title">Game Catalog</h2>
          <div class="game-list">
            ${state.games
              .map(
                (g) => `
                <button class="game-card ${g.id === selected.id ? 'active' : ''}" data-select-game="${g.id}">
                  <div class="game-card-head">
                    <span class="game-card-name">${g.name}</span>
                    <span class="game-tag">${g.category}</span>
                  </div>
                  <p class="game-card-desc">${g.description}</p>
                  <div class="game-meta">
                    <span>🎮 ${g.controls.join(', ')}</span>
                    <span>📱 ${g.orientation}</span>
                    ${g.bundle ? `<span>📦 ${g.bundle.gzipKb} KB gz</span>` : ''}
                  </div>
                </button>`,
              )
              .join('')}
          </div>
        </aside>

        <section class="stage-col">
          <div class="toolbar">
            ${(Object.keys(DEVICE_PRESETS) as DeviceKey[])
              .map(
                (k) =>
                  `<button class="btn ${state.device === k ? 'active' : ''}" data-device="${k}">${DEVICE_PRESETS[k].label}</button>`,
              )
              .join('')}
            <button class="btn ${state.showNotch ? 'active' : ''}" data-toggle-notch>Safe Area</button>
            <button class="btn ${state.embedMode === 'inline' ? 'active' : ''}" data-mode="inline">Inline NPM</button>
            <button class="btn ${state.embedMode === 'iframe' ? 'active' : ''}" data-mode="iframe">Iframe Bundle</button>
          </div>

          <div class="device-frame" style="width:${preset.width + 24}px;height:${preset.height + 24}px">
            ${state.showNotch && preset.safeTop > 0 ? '<div class="device-notch"></div>' : ''}
            <div class="device-screen" data-device-screen></div>
          </div>
        </section>

        <aside class="panel">
          <h2 class="panel-title">Host Controls</h2>
          <div class="control-grid">
            <button class="btn" data-host-cmd="pause">⏸ Pause</button>
            <button class="btn" data-host-cmd="resume">▶ Resume</button>
            <button class="btn" data-host-cmd="restart">↻ Restart</button>
            <button class="btn" data-host-cmd="mute">${state.muted ? '🔇 Muted' : '🔊 Sound On'}</button>
          </div>

          <h2 class="panel-title">White-Label Theme</h2>
          <div class="theme-grid">
            ${Object.entries(THEME_PRESETS)
              .map(
                ([key, t]) => `
                <button class="theme-btn ${state.themeKey === key ? 'active' : ''}" data-theme="${key}">
                  <span class="swatch" style="background:${t.primary}"></span>
                  <span>${t.name}</span>
                </button>`,
              )
              .join('')}
          </div>

          <h2 class="panel-title">Live EzBridge Events</h2>
          <div class="event-log" data-event-log></div>

          <h2 class="panel-title">Embed Snippet</h2>
          <div class="tab-row">
            ${(['iframe', 'webcomponent', 'ios', 'android', 'flutter', 'rn'] as EmbedTab[])
              .map(
                (t) =>
                  `<button class="btn ${state.embedTab === t ? 'active' : ''}" data-embed-tab="${t}">${t.toUpperCase()}</button>`,
              )
              .join('')}
          </div>
          <pre class="code-box" data-code-box>${escapeHtml(getEmbedSnippet(selected, state.embedTab))}</pre>
          <div class="copy-row">
            <button class="btn" data-copy-snippet>Copy Snippet</button>
          </div>
        </aside>
      </main>
    </div>
  `;

  bindPortalListeners();
  renderEventLog();
  void mountCurrentGame();
}

function bindPortalListeners(): void {
  document.querySelectorAll<HTMLElement>('[data-select-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedId = btn.dataset.selectGame!;
      state.events = [];
      renderPortal();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-device]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.device = btn.dataset.device as DeviceKey;
      renderPortal();
    });
  });

  document.querySelector('[data-toggle-notch]')?.addEventListener('click', () => {
    state.showNotch = !state.showNotch;
    renderPortal();
  });

  document.querySelectorAll<HTMLElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.embedMode = btn.dataset.mode as 'inline' | 'iframe';
      state.events = [];
      renderPortal();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.theme!;
      state.themeKey = next;
      document.querySelectorAll<HTMLElement>('[data-theme]').forEach((el) => {
        el.classList.toggle('active', el.dataset.theme === next);
      });
      activeMounted?.setTheme(next);
      activeController?.setTheme(next);
      const codeBox = document.querySelector<HTMLElement>('[data-code-box]');
      if (codeBox) codeBox.textContent = getEmbedSnippet(getSelectedGame(), state.embedTab);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-host-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.hostCmd;
      if (cmd === 'pause') {
        activeMounted?.pause();
        activeController?.pause();
      } else if (cmd === 'resume') {
        activeMounted?.resume();
        activeController?.resume();
      } else if (cmd === 'restart') {
        activeMounted?.restart();
        activeController?.restart();
      } else if (cmd === 'mute') {
        state.muted = !state.muted;
        btn.textContent = state.muted ? '🔇 Muted' : '🔊 Sound On';
        activeMounted?.setMuted(state.muted);
        activeController?.setMuted(state.muted);
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-embed-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.embedTab = btn.dataset.embedTab as EmbedTab;
      document.querySelectorAll<HTMLElement>('[data-embed-tab]').forEach((el) => {
        el.classList.toggle('active', el.dataset.embedTab === state.embedTab);
      });
      const codeBox = document.querySelector<HTMLElement>('[data-code-box]');
      if (codeBox) codeBox.textContent = getEmbedSnippet(getSelectedGame(), state.embedTab);
    });
  });

  document.querySelector<HTMLButtonElement>('[data-copy-snippet]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const text = getEmbedSnippet(getSelectedGame(), state.embedTab);
    navigator.clipboard?.writeText(text).catch(() => {});
    btn.textContent = 'Copied ✓';
    window.setTimeout(() => {
      btn.textContent = 'Copy Snippet';
    }, 1200);
  });
}

async function bootstrap(): Promise<void> {
  try {
    const res = await fetch('./registry.json');
    if (res.ok) {
      const data = (await res.json()) as { games?: CatalogItem[] };
      if (Array.isArray(data.games) && data.games.length > 0) {
        state.games = data.games;
      }
    }
  } catch {
    // Fallback to local workspace modules when registry.json has not been generated yet
  }
  renderPortal();
}

void bootstrap();
