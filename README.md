# ezgame

> **Mobile-first trending mini-games platform** — easy to implement fast, easy to embed into any Web App, Mobile App (iOS / Android / Flutter / React Native WebView), or Mini App.

## Architecture Overview

`ezgame` uses a clean **4-layer monorepo architecture** built with TypeScript, Vite, pnpm workspaces, and Turborepo:

1. **Core & Bridge (`packages/core`, `packages/bridge`)**
   - `GameModule` contract, deterministic `SeededRNG`, `LifecycleMachine`, white-label `ThemeTokens`.
   - `EzBridge v1` protocol over `postMessage` and native WebView bridges (`WKWebView`, `Android`, `Flutter`, `React Native`), plus the `<ez-game>` Web Component and `createHostController`.
2. **Toolkit & Runtime (`packages/kit`, `packages/runtime`)**
   - Clamped-dt `GameLoop`, DPR-capped `ViewportManager` with safe-area support, unified mobile pointer/gesture `InputManager`, zero-asset procedural `AudioSynth`, and pooled `ParticleSystem`.
   - `mountGame()` shell providing themeable HUD, Start/Pause/Game Over overlays, auto-pause on background, and localStorage persistence fallback.
3. **Isolated Mini-Games (`games/*`)**
   - Each game separates **headless simulation (`state.ts`)** from **Canvas 2D rendering (`renderer.ts`)**, compiles both an **ESM package** and a **self-contained standalone HTML bundle** (`dist-web/`) for iframe/WebView hosting.
   - Included reference games:
     - **`pixel-flow`** — 2026 conveyor-belt color shooter smash puzzle with handcrafted & procedural 2.5D pixel-art sculptures, 5 holding slots, 4 supply lanes, and ASMR laser bursts.
     - **`bus-jam`** — Bus Jam Rescue parking puzzle with 4/8/16/32-seat detailed vehicle sprites, continuous 3-abreast crowd spline, Golden VIP bay, 3 boosters, and solver-verified levels.
     - **`stack-tower`** — 1-tap reflex tower stacking with combo perfect-streaks & ascending musical SFX.
     - **`block-blast`** — 8×8 drag-and-drop puzzle with thumb-offset dragging, clear previews, combo blasts, and auto save/resume.
4. **Playground, Catalog & Native SDKs (`apps/portal`, `tools/`, `sdks/`)**
   - `apps/portal`: Mobile simulator, white-label theme switcher, live `EzBridge` event inspector, and copy-paste embed generator.
   - `tools/build-catalog.mjs`: Aggregates standalone bundles, enforces a gzip size budget (`<= 100 KB`), and generates `registry.json` for OTA game discovery in mobile apps.
   - `tools/cli/create-game.mjs`: Scaffolds a new game in 1 command.
   - `sdks/`: Drop-in wrappers for iOS SwiftUI, Android Kotlin, Flutter, and React Native.

## Quick Start

```bash
pnpm install
pnpm build:all
pnpm test
pnpm dev
```

## Create a New Trending Game in Seconds

```bash
pnpm new-game tap-dash "Tap Dash"
pnpm install
pnpm --filter @ezgame/game-tap-dash dev
```

## Embedding a Game

### 1. Hosted iframe / Mobile WebView (OTA updates via `registry.json`)
```html
<iframe
  src="https://your-cdn.example.com/games/stack-tower/index.html?theme=midnight"
  style="width:100%;height:100%;border:0"
  allow="autoplay; vibrate; fullscreen"
></iframe>
```

### 2. Web Component (`<ez-game>`)
```html
<ez-game game="block-blast" base-url="https://your-cdn.example.com/games" theme="coral"></ez-game>
```

### 3. Direct Inline Mount (NPM)
```ts
import { mountGame } from '@ezgame/runtime';
import { stackTowerGame } from '@ezgame/game-stack-tower';

const game = await mountGame(stackTowerGame, document.getElementById('stage')!, {
  theme: 'emerald',
});
```

### 4. Native Mobile Apps
Drop-in wrappers are provided in [`sdks/`](./sdks):
- iOS SwiftUI: [`sdks/ios/EzGameWebView.swift`](./sdks/ios/EzGameWebView.swift)
- Android Kotlin: [`sdks/android/EzGameWebView.kt`](./sdks/android/EzGameWebView.kt)
- Flutter: [`sdks/flutter/ez_game_view.dart`](./sdks/flutter/ez_game_view.dart)
- React Native: [`sdks/react-native/EzGameView.tsx`](./sdks/react-native/EzGameView.tsx)
