#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const rawSlug = process.argv[2];
if (!rawSlug || !/^[a-z0-9-]+$/.test(rawSlug)) {
  console.error('Usage: pnpm new-game <slug-kebab-case> ["Display Name"]');
  console.error('Example: pnpm new-game tap-dash "Tap Dash"');
  process.exit(1);
}

const displayName =
  process.argv[3] ||
  rawSlug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const camelName = rawSlug.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
const targetDir = path.join(rootDir, 'games', rawSlug);

if (fs.existsSync(targetDir)) {
  console.error(`Error: games/${rawSlug} already exists.`);
  process.exit(1);
}

fs.mkdirSync(path.join(targetDir, 'src'), { recursive: true });

const files = {
  'package.json': JSON.stringify(
    {
      name: `@ezgame/game-${rawSlug}`,
      version: '0.1.0',
      type: 'module',
      main: './dist/index.js',
      types: './dist/index.d.ts',
      exports: {
        '.': {
          types: './dist/index.d.ts',
          import: './dist/index.js',
        },
      },
      dependencies: {
        '@ezgame/core': 'workspace:*',
        '@ezgame/kit': 'workspace:*',
        '@ezgame/runtime': 'workspace:*',
      },
      scripts: {
        dev: 'vite',
        build: 'tsc -p tsconfig.json && vite build',
        typecheck: 'tsc -p tsconfig.json --noEmit',
        clean: 'rm -rf dist dist-web',
      },
    },
    null,
    2,
  ) + '\n',

  'tsconfig.json': JSON.stringify(
    {
      extends: '../../tsconfig.base.json',
      compilerOptions: {
        outDir: './dist',
        rootDir: './src',
      },
      include: ['src'],
      exclude: ['src/**/*.test.ts'],
    },
    null,
    2,
  ) + '\n',

  'vite.config.ts': `import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist-web',
    emptyOutDir: true,
    minify: 'esbuild',
  },
});
`,

  'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
    />
    <title>${displayName} — ezgame</title>
    <style>
      html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0b1020; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/standalone.ts"></script>
  </body>
</html>
`,

  'src/manifest.ts': `import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: '${rawSlug}',
  name: '${displayName}',
  version: '0.1.0',
  description: 'Tap the glowing target before time runs out!',
  category: 'casual',
  orientation: 'portrait',
  controls: ['tap'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  accentColor: '#38bdf8',
};
`,

  'src/state.ts': `import { SeededRNG } from '@ezgame/core';

export interface GameState {
  score: number;
  timeLeft: number;
  targetX: number;
  targetY: number;
  targetRadius: number;
  isOver: boolean;
}

export function createInitialState(rng: SeededRNG): GameState {
  return {
    score: 0,
    timeLeft: 20,
    targetX: rng.range(70, 320),
    targetY: rng.range(180, 560),
    targetRadius: 36,
    isOver: false,
  };
}

export function tapTarget(state: GameState, x: number, y: number, rng: SeededRNG): boolean {
  if (state.isOver) return false;
  if (Math.hypot(x - state.targetX, y - state.targetY) <= state.targetRadius + 10) {
    state.score += 1;
    state.targetX = rng.range(70, 320);
    state.targetY = rng.range(180, 560);
    state.targetRadius = Math.max(22, 36 - state.score * 0.4);
    return true;
  }
  return false;
}
`,

  'src/state.test.ts': `import { describe, expect, it } from 'vitest';
import { SeededRNG } from '@ezgame/core';
import { createInitialState, tapTarget } from './state.js';

describe('${rawSlug} simulation', () => {
  it('increments score when tapping inside the target', () => {
    const rng = new SeededRNG('seed-1');
    const state = createInitialState(rng);
    expect(tapTarget(state, state.targetX, state.targetY, rng)).toBe(true);
    expect(state.score).toBe(1);
  });
});
`,

  'src/index.ts': `import { defineGame, SeededRNG } from '@ezgame/core';
import { GameLoop, ParticleSystem } from '@ezgame/kit';
import { manifest } from './manifest.js';
import { createInitialState, tapTarget } from './state.js';

export { manifest } from './manifest.js';

export const ${camelName}Game = defineGame({
  manifest,
  create(ctx) {
    let rng = new SeededRNG(ctx.getSeed());
    let state = createInitialState(rng);
    const particles = new ParticleSystem();

    const draw = () => {
      const theme = ctx.getTheme();
      const c = ctx.ctx2d;
      c.fillStyle = theme.background;
      c.fillRect(0, 0, 390, 700);

      // Timer bar
      const pct = Math.max(0, state.timeLeft / 20);
      c.fillStyle = theme.surfaceAlt;
      c.fillRect(24, 96, 342, 8);
      c.fillStyle = theme.accent;
      c.fillRect(24, 96, 342 * pct, 8);

      // Target circle
      c.beginPath();
      c.arc(state.targetX, state.targetY, state.targetRadius, 0, Math.PI * 2);
      c.fillStyle = theme.primary;
      c.fill();
      particles.render(c);
    };

    const loop = new GameLoop({
      update(dt) {
        if (ctx.getState() === 'PLAYING' && !state.isOver) {
          state.timeLeft -= dt;
          if (state.timeLeft <= 0) {
            state.timeLeft = 0;
            state.isOver = true;
            ctx.audio.playFail();
            ctx.host.haptic('error');
            ctx.host.reportGameOver(state.score);
          }
        }
        particles.update(dt);
      },
      render: draw,
    });

    const offTap = ctx.input.onDown((pt) => {
      if (ctx.getState() !== 'PLAYING' || state.isOver) return;
      if (tapTarget(state, pt.x, pt.y, rng)) {
        ctx.audio.playPop(1 + (state.score % 8) * 0.08);
        ctx.host.haptic('light');
        ctx.host.reportScore(state.score, 1);
        particles.burst(pt.x, pt.y, ctx.getTheme().accent, 14);
      }
    });

    draw();

    return {
      start() {
        rng = new SeededRNG(ctx.getSeed());
        state = createInitialState(rng);
        particles.clear();
        ctx.host.reportScore(0, 0);
        loop.start();
      },
      pause() {
        loop.stop();
        draw();
      },
      resume() {
        loop.start();
      },
      restart(seed) {
        rng = new SeededRNG(seed ?? ctx.getSeed());
        state = createInitialState(rng);
        particles.clear();
        ctx.host.reportScore(0, 0);
        loop.start();
      },
      resize: draw,
      onThemeChange: draw,
      destroy() {
        loop.stop();
        offTap();
      },
    };
  },
});

export default ${camelName}Game;
`,

  'src/standalone.ts': `import { bootStandaloneGame } from '@ezgame/runtime';
import { ${camelName}Game } from './index.js';

void bootStandaloneGame(${camelName}Game);
`,
};

for (const [relPath, content] of Object.entries(files)) {
  fs.writeFileSync(path.join(targetDir, relPath), content, 'utf8');
}

console.log(`Created new ezgame package at games/${rawSlug}`);
console.log('Next steps:');
console.log('  1. pnpm install');
console.log(`  2. pnpm --filter @ezgame/game-${rawSlug} dev`);
console.log('  3. pnpm build:all');
