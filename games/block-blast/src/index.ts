import { defineGame, SeededRNG } from '@ezgame/core';
import { GameLoop, ParticleSystem } from '@ezgame/kit';
import { manifest } from './manifest.js';
import {
  cellToCenter,
  computeSnapTarget,
  hitTestTray,
  renderBlockBlast,
  type DragSession,
} from './renderer.js';
import {
  createInitialBlockBlastState,
  GRID_SIZE,
  placeTrayPiece,
  type BlockBlastState,
} from './state.js';

export { manifest } from './manifest.js';

export const blockBlastGame = defineGame({
  manifest,
  create(ctx) {
    let rng = new SeededRNG(ctx.getSeed());
    let state: BlockBlastState = createInitialBlockBlastState(rng);
    let drag: DragSession | null = null;
    const particles = new ParticleSystem(180);

    const draw = () => {
      renderBlockBlast(ctx.ctx2d, state, drag, ctx.getTheme(), particles);
    };

    const loop = new GameLoop({
      update(dt) {
        particles.update(dt);
      },
      render() {
        draw();
      },
    });

    const loadOrCreate = (seed: string, allowSaved: boolean) => {
      rng = new SeededRNG(seed);
      drag = null;
      particles.clear();
      if (allowSaved) {
        const saved = ctx.host.loadState<BlockBlastState>();
        if (saved && Array.isArray(saved.grid) && saved.grid.length === GRID_SIZE && !saved.isOver) {
          state = saved;
          ctx.host.reportScore(state.score, 0);
          return;
        }
      }
      state = createInitialBlockBlastState(rng);
      ctx.host.reportScore(0, 0);
    };

    const unsubDown = ctx.input.onDown((pt) => {
      if (ctx.getState() !== 'PLAYING' || state.isOver) return;
      const trayIndex = hitTestTray(pt.x, pt.y, state);
      if (trayIndex === -1) return;
      const piece = state.tray[trayIndex]!;
      const snap = computeSnapTarget(piece.shape, pt.x, pt.y, state.grid);
      drag = {
        trayIndex,
        pointerX: pt.x,
        pointerY: pt.y,
        snapRow: snap?.row ?? null,
        snapCol: snap?.col ?? null,
      };
      ctx.audio.playClick();
      ctx.host.haptic('light');
    });

    const unsubMove = ctx.input.onMove((pt) => {
      if (!drag || ctx.getState() !== 'PLAYING') return;
      const piece = state.tray[drag.trayIndex];
      if (!piece) return;
      const snap = computeSnapTarget(piece.shape, pt.x, pt.y, state.grid);
      drag.pointerX = pt.x;
      drag.pointerY = pt.y;
      drag.snapRow = snap?.row ?? null;
      drag.snapCol = snap?.col ?? null;
    });

    const commitDrop = () => {
      if (!drag) return;
      const currentDrag = drag;
      drag = null;

      if (currentDrag.snapRow === null || currentDrag.snapCol === null) {
        return;
      }

      const outcome = placeTrayPiece(
        state,
        currentDrag.trayIndex,
        currentDrag.snapRow,
        currentDrag.snapCol,
        rng,
      );

      if (!outcome.placed) return;

      const totalLines = outcome.clearedRows.length + outcome.clearedCols.length;
      if (totalLines > 0) {
        ctx.audio.playCombo(Math.min(10, outcome.combo + totalLines - 1));
        ctx.host.haptic(totalLines >= 2 ? 'success' : 'medium');

        for (const r of outcome.clearedRows) {
          for (let c = 0; c < GRID_SIZE; c += 2) {
            const center = cellToCenter(r, c);
            particles.burst(center.x, center.y, ctx.getTheme().accent, 7, { speed: 170 });
          }
        }
        for (const c of outcome.clearedCols) {
          for (let r = 0; r < GRID_SIZE; r += 2) {
            const center = cellToCenter(r, c);
            particles.burst(center.x, center.y, ctx.getTheme().primary, 7, { speed: 170 });
          }
        }

        const label =
          outcome.combo >= 2
            ? `COMBO x${outcome.combo}! +${outcome.scoreDelta}`
            : totalLines >= 2
              ? `BLAST x${totalLines}! +${outcome.scoreDelta}`
              : `+${outcome.scoreDelta}`;
        particles.popText(195, 290, label, ctx.getTheme().accent, 22);
      } else {
        ctx.audio.playPop(1 + (state.moves % 4) * 0.08);
        ctx.host.haptic('light');
      }

      ctx.host.reportScore(state.score, outcome.scoreDelta);

      if (outcome.isOver) {
        ctx.host.clearState();
        ctx.audio.playFail();
        ctx.host.haptic('error');
        ctx.host.reportGameOver(state.score, {
          Lines: state.linesCleared,
          'Max Combo': state.maxCombo,
          Moves: state.moves,
        });
      } else {
        ctx.host.saveState(state);
      }
    };

    const unsubUp = ctx.input.onUp(commitDrop);
    const unsubCancel = ctx.input.onCancel(() => {
      drag = null;
    });

    // Draw initial preview board
    draw();

    return {
      start() {
        loadOrCreate(ctx.getSeed(), true);
        loop.start();
      },
      pause() {
        drag = null;
        loop.stop();
        draw();
      },
      resume() {
        loop.start();
      },
      restart(seed) {
        ctx.host.clearState();
        loadOrCreate(seed ?? ctx.getSeed(), false);
        loop.start();
      },
      resize() {
        draw();
      },
      onThemeChange() {
        draw();
      },
      destroy() {
        loop.stop();
        unsubDown();
        unsubMove();
        unsubUp();
        unsubCancel();
      },
    };
  },
});

export default blockBlastGame;
