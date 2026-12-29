import { defineGame } from '@ezgame/core';
import { GameLoop, ParticleSystem } from '@ezgame/kit';
import { manifest } from './manifest.js';
import { getTopBlockCenter, levelToY, renderStackTower } from './renderer.js';
import {
  createInitialStackState,
  dropMovingBlock,
  stepStackSimulation,
  type StackTowerState,
} from './state.js';

export { manifest } from './manifest.js';

export const stackTowerGame = defineGame({
  manifest,
  create(ctx) {
    let state: StackTowerState = createInitialStackState(ctx.getSeed());
    const particles = new ParticleSystem(140);

    const draw = () => {
      renderStackTower(ctx.ctx2d, state, ctx.getTheme(), particles);
    };

    const loop = new GameLoop({
      update(dt) {
        if (ctx.getState() === 'PLAYING') {
          stepStackSimulation(state, dt);
        }
        particles.update(dt);
      },
      render() {
        draw();
      },
    });

    const triggerDrop = () => {
      if (ctx.getState() !== 'PLAYING' || state.isOver) return;
      const result = dropMovingBlock(state, (lvl) => levelToY(lvl, state.cameraLevel));

      if (result.outcome === 'perfect' && result.newBlock) {
        const pt = getTopBlockCenter(result.newBlock, state.cameraLevel);
        ctx.audio.playCombo(result.combo - 1);
        ctx.host.haptic(result.combo >= 3 ? 'success' : 'light');
        ctx.host.reportScore(state.score, result.scoreDelta);
        particles.burst(pt.x, pt.y, `hsl(${result.newBlock.hue}, 95%, 70%)`, 16, { speed: 210 });
        particles.popText(
          pt.x,
          pt.y - 12,
          result.combo >= 2 ? `PERFECT x${result.combo}!` : 'PERFECT!',
          ctx.getTheme().accent,
          19,
        );
      } else if (result.outcome === 'sliced' && result.newBlock) {
        ctx.audio.playDrop();
        ctx.host.haptic('light');
        ctx.host.reportScore(state.score, result.scoreDelta);
      } else if (result.outcome === 'miss') {
        ctx.audio.playFail();
        ctx.host.haptic('error');
        ctx.host.reportGameOver(state.score, {
          Height: state.blocks.length - 1,
          'Max Combo': state.maxCombo,
          Perfects: state.perfectCount,
        });
      }
    };

    const unsubDown = ctx.input.onDown(() => {
      triggerDrop();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
        if (ctx.getState() === 'PLAYING') {
          e.preventDefault();
          triggerDrop();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Draw initial preview frame behind Start overlay
    draw();

    return {
      start() {
        state = createInitialStackState(ctx.getSeed());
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
        state = createInitialStackState(seed ?? ctx.getSeed());
        particles.clear();
        ctx.host.reportScore(0, 0);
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
        window.removeEventListener('keydown', onKeyDown);
      },
    };
  },
});

export default stackTowerGame;
