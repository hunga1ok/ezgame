import { defineGame } from '@ezgame/core';
import { easeOutCubic, GameLoop, ParticleSystem } from '@ezgame/kit';
import { manifest } from './manifest.js';
import {
  buildDriveWaypoints,
  computeLotMetrics,
  dirToAngle,
  GATE_POINT,
  getDockSlotCenter,
  getToyHighlightColor,
  getVehicleRect,
  hitTestActionButton,
  hitTestLotVehicle,
  lerpAngle,
  renderBusJam,
  samplePolyline,
  type BusJamVisuals,
} from './renderer.js';
import {
  createBusJamLevel,
  findMatchingParkedSlot,
  getHintVehicleId,
  markDockedArrived,
  stepBoarding,
  tapLotVehicle,
  type BusJamState,
} from './state.js';

export { manifest } from './manifest.js';

const LEVEL_CLEAR_DELAY_SEC = 1.4;

export const busJamGame = defineGame({
  manifest,
  create(ctx) {
    let baseSeed = ctx.getSeed();
    let state: BusJamState = createBusJamLevel(1, baseSeed, 0);
    let boardCooldown = 0;
    let boardChain = 0;
    let totalVehiclesCleared = 0;

    const particles = new ParticleSystem(220);
    const visuals: BusJamVisuals = {
      driving: [],
      departing: [],
      bumps: [],
      runners: [],
      levelClearTimer: 0,
      pulseTime: 0,
      shakeTime: 0,
      shakeIntensity: 0,
    };

    const resetVisuals = () => {
      visuals.driving.length = 0;
      visuals.departing.length = 0;
      visuals.bumps.length = 0;
      visuals.runners.length = 0;
      visuals.levelClearTimer = 0;
      visuals.shakeTime = 0;
      visuals.shakeIntensity = 0;
      boardCooldown = 0;
      boardChain = 0;
      particles.clear();
    };

    const loadLevel = (level: number, carryScore: number) => {
      state = createBusJamLevel(level, baseSeed, carryScore);
      resetVisuals();
      ctx.host.reportScore(state.score, 0);
    };

    const draw = () => {
      renderBusJam(ctx.ctx2d, state, visuals, ctx.getTheme(), particles);
    };

    const loop = new GameLoop({
      update(dt) {
        visuals.pulseTime += dt;
        particles.update(dt);

        if (visuals.shakeTime > 0) {
          visuals.shakeTime = Math.max(0, visuals.shakeTime - dt);
        }

        if (ctx.getState() !== 'PLAYING') return;

        // 1. Advance driving vehicles with smooth steering + cute exhaust puffs
        for (let i = visuals.driving.length - 1; i >= 0; i--) {
          const anim = visuals.driving[i]!;
          anim.progress += dt / anim.duration;
          anim.puffTimer -= dt;

          const sample = samplePolyline(anim.waypoints, easeOutCubic(Math.min(1, anim.progress)));
          anim.angle = lerpAngle(anim.angle, sample.angle, Math.min(1, dt * 22));

          if (anim.puffTimer <= 0 && anim.progress < 0.9) {
            anim.puffTimer = 0.06;
            const tailX = sample.x - Math.cos(anim.angle) * 18;
            const tailY = sample.y - Math.sin(anim.angle) * 18;
            particles.burst(tailX, tailY, 'rgba(255,255,255,0.65)', 2, {
              speed: 32,
              size: 5,
              gravity: -15,
              shape: 'circle',
            });
          }

          if (anim.progress >= 1) {
            visuals.driving.splice(i, 1);
            markDockedArrived(state, anim.slotIndex);
            ctx.audio.playDrop();
            ctx.host.haptic('light');
          }
        }

        // 2. Advance departing full vehicles zooming off to the right
        for (let i = visuals.departing.length - 1; i >= 0; i--) {
          const dep = visuals.departing[i]!;
          dep.vx += 1100 * dt;
          dep.x += dep.vx * dt;
          dep.angle = lerpAngle(dep.angle, 0, Math.min(1, dt * 10));
          dep.alpha = Math.max(0, dep.alpha - dt * 1.25);
          if (dep.x > 480 || dep.alpha <= 0) {
            visuals.departing.splice(i, 1);
          }
        }

        // 3. Advance blocked-vehicle bump + blocker jiggle animations
        for (let i = visuals.bumps.length - 1; i >= 0; i--) {
          const b = visuals.bumps[i]!;
          b.progress += dt * 4.2;
          if (b.progress >= 1) {
            visuals.bumps.splice(i, 1);
          }
        }

        // 4. Advance boarding passenger runners
        for (let i = visuals.runners.length - 1; i >= 0; i--) {
          const run = visuals.runners[i]!;
          run.progress += dt * 7.8;
          if (run.progress >= 1) {
            visuals.runners.splice(i, 1);
          }
        }

        // 5. Step passenger boarding with dynamic cadence matched to 4 / 8 / 16 / 32 seat vehicles
        if (state.status === 'playing') {
          boardCooldown -= dt;
          if (boardCooldown <= 0) {
            const matchIdx = findMatchingParkedSlot(state);
            const matchedCap = matchIdx >= 0 ? (state.dock[matchIdx]?.capacity ?? 4) : 4;
            const batchSize = matchedCap >= 16 ? 2 : 1;
            const nextInterval =
              matchedCap >= 32 ? 0.04 : matchedCap >= 16 ? 0.058 : matchedCap >= 8 ? 0.052 : 0.07;

            const res = stepBoarding(state, batchSize);
            if (res.boarded && res.color && res.slotIndex !== undefined) {
              boardCooldown = nextInterval;
              boardChain = Math.min(12, boardChain + 1);
              const slotPos = getDockSlotCenter(res.slotIndex);

              for (let r = 0; r < res.boardedCount; r++) {
                const spread = res.boardedCount > 1 ? (r === 0 ? -6 : 6) : 0;
                visuals.runners.push({
                  color: res.color,
                  fromX: GATE_POINT.x + spread,
                  fromY: GATE_POINT.y,
                  toX: slotPos.x + spread * 0.5,
                  toY: slotPos.y,
                  progress: 0,
                });
              }

              // Keep rapid boarding audio musical and crisp without clipping
              if (matchedCap < 16 || boardChain % 2 === 1) {
                ctx.audio.playPop(0.95 + (boardChain % 10) * 0.065);
              }
              ctx.host.reportScore(state.score, res.scoreDelta);

              if (res.departedVehicle) {
                totalVehiclesCleared += 1;
                const burstColor = getToyHighlightColor(res.departedVehicle.color);
                visuals.departing.push({
                  color: res.departedVehicle.color,
                  kind: res.departedVehicle.kind,
                  capacity: res.departedVehicle.capacity,
                  x: slotPos.x,
                  y: slotPos.y,
                  vx: 165,
                  angle: -0.2,
                  alpha: 1,
                });
                ctx.audio.playSuccess();
                ctx.host.haptic('success');
                particles.burst(slotPos.x, slotPos.y, burstColor, 22, {
                  speed: 225,
                  size: 6,
                });
                particles.popText(
                  slotPos.x,
                  slotPos.y - 20,
                  `ĐẦY ${res.departedVehicle.capacity} CHỖ! +${res.departedVehicle.capacity * 5}`,
                  burstColor,
                  14,
                );
              }

              if (res.levelCleared) {
                visuals.levelClearTimer = LEVEL_CLEAR_DELAY_SEC;
                ctx.audio.playCombo(9);
                ctx.host.haptic('success');
                particles.burst(195, 320, ctx.getTheme().accent, 34, { speed: 250 });
              }
            } else {
              boardChain = 0;
              if (res.deadlocked) {
                ctx.audio.playFail();
                ctx.host.haptic('error');
                ctx.host.reportGameOver(state.score, {
                  Màn: state.level,
                  'Xe đã cứu': totalVehiclesCleared,
                  'Khách lên xe': state.boardedPassengers,
                });
              }
            }
          }
        } else if (state.status === 'level-clear') {
          visuals.levelClearTimer -= dt;
          if (visuals.levelClearTimer <= 0) {
            loadLevel(state.level + 1, state.score);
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
        loadLevel(state.level + 1, state.score);
        return;
      }
      if (state.status !== 'playing') return;

      const action = hitTestActionButton(pt.x, pt.y);
      if (action === 'hint') {
        const hintId = getHintVehicleId(state);
        state.hintVehicleId = hintId;
        ctx.audio.playClick();
        ctx.host.haptic('light');
        return;
      }
      if (action === 'reset') {
        ctx.audio.playClick();
        loadLevel(state.level, Math.max(0, state.score - state.boardedPassengers * 10));
        return;
      }

      const tapped = hitTestLotVehicle(pt.x, pt.y, state);
      if (!tapped) return;

      const metrics = computeLotMetrics(state.rows, state.cols);
      const res = tapLotVehicle(state, tapped.id);

      if (res.outcome === 'launched' && res.slotIndex !== undefined) {
        ctx.audio.playClick();
        ctx.host.haptic('light');
        visuals.driving.push({
          vehicleId: tapped.id,
          slotIndex: res.slotIndex,
          color: tapped.color,
          kind: tapped.kind,
          capacity: tapped.capacity,
          waypoints: buildDriveWaypoints(tapped, res.slotIndex, metrics),
          progress: 0,
          duration: 0.38,
          angle: dirToAngle(tapped.dir),
          puffTimer: 0.02,
        });
      } else if (res.outcome === 'blocked') {
        ctx.audio.playDrop();
        ctx.host.haptic('warning');
        visuals.shakeTime = 0.14;
        visuals.shakeIntensity = 3.2;

        const existing = visuals.bumps.find((b) => b.vehicleId === tapped.id);
        if (existing) {
          existing.progress = 0;
          existing.blockerId = res.blocker?.id;
        } else {
          visuals.bumps.push({
            vehicleId: tapped.id,
            blockerId: res.blocker?.id,
            dir: tapped.dir,
            progress: 0,
          });
        }
        const rect = getVehicleRect(tapped, metrics);
        particles.burst(rect.x + rect.w / 2, rect.y + rect.h / 2, '#fb7185', 8, {
          speed: 110,
          size: 5,
        });
      } else if (res.outcome === 'dock-full') {
        ctx.audio.playFail();
        ctx.host.haptic('warning');
        visuals.shakeTime = 0.18;
        visuals.shakeIntensity = 4;
        particles.popText(195, 258, 'HẾT Ô ĐỖ!', '#fb7185', 16);
      }
    });

    // Draw initial preview behind Start overlay
    draw();

    return {
      start() {
        baseSeed = ctx.getSeed();
        totalVehiclesCleared = 0;
        loadLevel(1, 0);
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
        totalVehiclesCleared = 0;
        loadLevel(1, 0);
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

export default busJamGame;
