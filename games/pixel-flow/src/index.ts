import { defineGame } from '@ezgame/core';
import { GameLoop, ParticleSystem } from '@ezgame/kit';
import { FLOW_COLORS } from './levels.js';
import { manifest } from './manifest.js';
import {
  getBeltPosition,
  getVoxelCenter,
  hitTestPixelFlow,
  renderPixelFlow,
  type PixelFlowVisuals,
} from './renderer.js';
import {
  canLaunchOntoBelt,
  createPixelFlowLevel,
  DEFAULT_FLOW_BOOSTERS,
  getBestFlowHint,
  launchFromHolding,
  launchFromSupply,
  stepPixelFlow,
  useColorBomb,
  useFlowShuffle,
  type FlowBoosters,
  type PixelFlowState,
} from './state.js';

export { manifest } from './manifest.js';

const LEVEL_CLEAR_DELAY = 1.55;

export const pixelFlowGame = defineGame({
  manifest,
  create(ctx) {
    let baseSeed = ctx.getSeed();
    let state: PixelFlowState = createPixelFlowLevel(1, baseSeed, 0, DEFAULT_FLOW_BOOSTERS);
    let shotChain = 0;
    let chainResetTimer = 0;

    const particles = new ParticleSystem(240);
    const visuals: PixelFlowVisuals = {
      beltScroll: 0,
      pulseTime: 0,
      lasers: [],
      toast: null,
      tutorialTarget: null,
      levelClearTimer: 0,
      shakeTime: 0,
    };

    const showToast = (text: string, duration = 1.9) => {
      visuals.toast = { text, life: duration, maxLife: duration };
    };

    const loadLevel = (level: number, carryScore: number, carryBoosters?: FlowBoosters) => {
      state = createPixelFlowLevel(level, baseSeed, carryScore, carryBoosters);
      visuals.lasers.length = 0;
      visuals.levelClearTimer = 0;
      visuals.shakeTime = 0;
      visuals.tutorialTarget = level === 1 ? getBestFlowHint(state) : null;
      shotChain = 0;
      particles.clear();
      ctx.host.reportScore(state.score, 0);
    };

    const triggerGameOver = () => {
      state.status = 'game-over';
      ctx.audio.playFail();
      ctx.host.haptic('error');
      ctx.host.reportGameOver(state.score, {
        Cấp: state.level,
        'Ô đã phá': state.shotsFired,
        'Tranh': state.title,
      });
    };

    const triggerBomb = () => {
      if (state.boosters.bomb <= 0) {
        ctx.audio.playHorn();
        showToast('⚠️ Bạn đã hết Bom Màu!');
        return;
      }
      const res = useColorBomb(state);
      if (!res) return;
      const burstColor = FLOW_COLORS[res.clearedColor].main;
      for (const coord of res.blastedCoords) {
        const pt = getVoxelCenter(coord.row, coord.col, state.rows, state.cols);
        particles.burst(pt.x, pt.y, burstColor, 6, { speed: 165, size: 5 });
      }
      ctx.audio.playDepart();
      ctx.host.haptic('success');
      ctx.host.reportScore(state.score, res.scoreDelta);
      showToast(`💥 Bom Màu phá tan ${res.blastedCoords.length} ô!`);

      if (res.levelCleared) {
        visuals.levelClearTimer = LEVEL_CLEAR_DELAY;
        ctx.audio.playWin();
        particles.burst(195, 250, '#facc15', 36, { speed: 240 });
      }
    };

    const draw = () => {
      renderPixelFlow(ctx.ctx2d, state, visuals, ctx.getTheme(), particles);
    };

    const loop = new GameLoop({
      update(dt) {
        visuals.pulseTime += dt;
        visuals.beltScroll = (visuals.beltScroll + dt * 0.18) % 1;
        particles.update(dt);

        if (visuals.shakeTime > 0) visuals.shakeTime = Math.max(0, visuals.shakeTime - dt);
        if (visuals.toast) {
          visuals.toast.life -= dt;
          if (visuals.toast.life <= 0) visuals.toast = null;
        }
        for (let i = visuals.lasers.length - 1; i >= 0; i--) {
          visuals.lasers[i]!.life -= dt;
          if (visuals.lasers[i]!.life <= 0) visuals.lasers.splice(i, 1);
        }
        if (chainResetTimer > 0) {
          chainResetTimer -= dt;
          if (chainResetTimer <= 0) shotChain = 0;
        }

        if (ctx.getState() !== 'PLAYING') return;

        if (state.status === 'playing') {
          const outcome = stepPixelFlow(state, dt);

          for (const shot of outcome.shots) {
            const from = getBeltPosition(shot.progress);
            const to = getVoxelCenter(shot.targetRow, shot.targetCol, state.rows, state.cols);
            visuals.lasers.push({
              fromX: from.x,
              fromY: from.y,
              toX: to.x,
              toY: to.y,
              color: shot.color,
              life: 0.13,
              maxLife: 0.13,
            });
            particles.burst(to.x, to.y, FLOW_COLORS[shot.color].main, 7, { speed: 145, size: 5 });
            shotChain = Math.min(12, shotChain + 1);
            chainResetTimer = 0.45;
            ctx.audio.playPop(0.95 + (shotChain % 10) * 0.06);
          }

          for (const done of outcome.finishedShooters) {
            const pt = getBeltPosition(done.progress);
            particles.burst(pt.x, pt.y, FLOW_COLORS[done.color].highlight, 18, { speed: 200 });
            particles.popText(pt.x, pt.y - 12, '+50', FLOW_COLORS[done.color].highlight, 15);
            ctx.audio.playDepart();
            ctx.host.haptic('success');
          }

          if (outcome.parkedShooters.length > 0) {
            ctx.audio.playDrop();
            ctx.host.haptic('light');
          }

          if (outcome.scoreDelta > 0) {
            ctx.host.reportScore(state.score, outcome.scoreDelta);
          }

          if (outcome.levelCleared) {
            visuals.levelClearTimer = LEVEL_CLEAR_DELAY;
            ctx.audio.playWin();
            ctx.host.haptic('success');
            particles.burst(195, 250, '#facc15', 38, { speed: 250 });
          } else if (outcome.jammed) {
            ctx.audio.playHorn();
            ctx.host.haptic('warning');
          } else if (outcome.gameOver) {
            triggerGameOver();
          }
        } else if (state.status === 'level-clear') {
          visuals.levelClearTimer -= dt;
          if (visuals.levelClearTimer <= 0) {
            const nextLv = state.level + 1;
            const nextBoosters: FlowBoosters = { ...state.boosters };
            if (nextLv % 2 === 0) {
              nextBoosters.shuffle += 1;
              nextBoosters.bomb += 1;
            }
            loadLevel(nextLv, state.score, nextBoosters);
          }
        }
      },
      render() {
        draw();
      },
    });

    const unsubDown = ctx.input.onDown((pt) => {
      if (ctx.getState() !== 'PLAYING') return;

      if (state.status === 'level-clear') {
        const nextLv = state.level + 1;
        const nextBoosters: FlowBoosters = { ...state.boosters };
        if (nextLv % 2 === 0) {
          nextBoosters.shuffle += 1;
          nextBoosters.bomb += 1;
        }
        loadLevel(nextLv, state.score, nextBoosters);
        return;
      }

      const hit = hitTestPixelFlow(pt.x, pt.y, state);
      if (!hit) return;

      if (hit.type === 'jam-bomb') {
        triggerBomb();
        return;
      }
      if (hit.type === 'jam-giveup') {
        triggerGameOver();
        return;
      }
      if (hit.type === 'reset-level') {
        ctx.audio.playPop(0.8);
        loadLevel(state.level, Math.max(0, state.score - state.shotsFired * 10), state.boosters);
        showToast('🔄 Đã tạo lại màn!');
        return;
      }
      if (hit.type === 'booster-shuffle') {
        if (useFlowShuffle(state)) {
          ctx.audio.playDepart();
          ctx.host.haptic('success');
          showToast('🔀 Đã đưa màu cần bắn lên đầu hàng!');
        } else {
          ctx.audio.playHorn();
          showToast('⚠️ Không thể đảo hàng lúc này!');
        }
        return;
      }
      if (hit.type === 'booster-bomb') {
        triggerBomb();
        return;
      }
      if (hit.type === 'booster-hint') {
        const hint = getBestFlowHint(state);
        state.hintTarget = hint;
        ctx.audio.playClick();
        ctx.host.haptic('light');
        if (hint) showToast('💡 Đã gợi ý shooter tối ưu!');
        return;
      }

      if (hit.type === 'holding') {
        if (!state.holding[hit.index]) return;
        if (!canLaunchOntoBelt(state)) {
          ctx.audio.playHorn();
          visuals.shakeTime = 0.12;
          showToast('⚠️ Băng chuyền đang kín, chờ chút nhé!');
          return;
        }
        if (launchFromHolding(state, hit.index)) {
          visuals.tutorialTarget = null;
          ctx.audio.playDrive();
          ctx.host.haptic('light');
        }
        return;
      }

      if (hit.type === 'supply') {
        const lane = state.supply[hit.index];
        if (!lane || lane.length === 0) return;
        if (!canLaunchOntoBelt(state)) {
          ctx.audio.playHorn();
          visuals.shakeTime = 0.12;
          showToast('⚠️ Băng chuyền đang kín, chờ chút nhé!');
          return;
        }
        if (launchFromSupply(state, hit.index)) {
          visuals.tutorialTarget = null;
          ctx.audio.playDrive();
          ctx.host.haptic('light');
        }
      }
    });

    // Draw initial preview behind Start overlay
    draw();

    return {
      start() {
        baseSeed = ctx.getSeed();
        loadLevel(1, 0, DEFAULT_FLOW_BOOSTERS);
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
        baseSeed = seed ?? ctx.getSeed();
        loadLevel(1, 0, DEFAULT_FLOW_BOOSTERS);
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
      },
    };
  },
});

export default pixelFlowGame;
