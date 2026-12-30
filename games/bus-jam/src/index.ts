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
  hitTestControl,
  hitTestLotVehicle,
  lerpAngle,
  renderBusJam,
  samplePolyline,
  type BusJamVisuals,
} from './renderer.js';
import {
  createBusJamLevel,
  DEFAULT_BOOSTERS,
  findBlockingVehicle,
  findMatchingParkedSlot,
  getDockedByIndex,
  getHintVehicleId,
  markDockedArrived,
  stepBoarding,
  tapLotVehicle,
  useFlipVehicle,
  useShuffleQueue,
  useVipRescue,
  VIP_SLOT_INDEX,
  type BoosterCounts,
  type BusJamState,
} from './state.js';

export { manifest } from './manifest.js';

const LEVEL_CLEAR_DELAY_SEC = 1.65;

export const busJamGame = defineGame({
  manifest,
  create(ctx) {
    let baseSeed = ctx.getSeed();
    let state: BusJamState = createBusJamLevel(1, baseSeed, 0, DEFAULT_BOOSTERS);
    let boardCooldown = 0;
    let boardChain = 0;
    let totalVehiclesCleared = 0;

    const particles = new ParticleSystem(240);
    const visuals: BusJamVisuals = {
      driving: [],
      departing: [],
      bumps: [],
      runners: [],
      slotScales: Array.from({ length: VIP_SLOT_INDEX + 1 }, () => 1),
      toast: null,
      showHelp: false,
      tutorialTargetId: null,
      levelClearTimer: 0,
      pulseTime: 0,
      shakeTime: 0,
      shakeIntensity: 0,
    };

    const showToast = (text: string, duration = 2.0) => {
      visuals.toast = { text, life: duration, maxLife: duration };
    };

    const resetVisuals = () => {
      visuals.driving.length = 0;
      visuals.departing.length = 0;
      visuals.bumps.length = 0;
      visuals.runners.length = 0;
      visuals.slotScales.fill(1);
      visuals.showHelp = false;
      visuals.levelClearTimer = 0;
      visuals.shakeTime = 0;
      visuals.shakeIntensity = 0;
      boardCooldown = 0;
      boardChain = 0;
      particles.clear();
    };

    const pickTutorialTarget = (s: BusJamState): string | null => {
      if (s.level !== 1 || s.queue.length === 0) return null;
      const front = s.queue[0];
      const match = s.lot.find(
        (v) => v.color === front && !findBlockingVehicle(v, s.lot, s.rows, s.cols),
      );
      if (match) return match.id;
      return s.lot.find((v) => !findBlockingVehicle(v, s.lot, s.rows, s.cols))?.id ?? null;
    };

    const loadLevel = (level: number, carryScore: number, carryBoosters?: BoosterCounts) => {
      state = createBusJamLevel(level, baseSeed, carryScore, carryBoosters);
      resetVisuals();
      visuals.tutorialTargetId = pickTutorialTarget(state);
      ctx.host.reportScore(state.score, 0);
    };

    const draw = () => {
      renderBusJam(ctx.ctx2d, state, visuals, ctx.getTheme(), particles);
    };

    const triggerGameOver = () => {
      state.status = 'game-over';
      ctx.audio.playHorn();
      ctx.host.haptic('error');
      ctx.host.reportGameOver(state.score, {
        Cấp: state.level,
        'Xe đã cứu': totalVehiclesCleared,
        'Khách lên xe': state.boardedPassengers,
      });
    };

    const triggerShuffle = () => {
      if (state.boosters.shuffle <= 0) {
        ctx.audio.playHorn();
        showToast('⚠️ Bạn đã hết lượt Đảo Khách!');
        return;
      }
      if (useShuffleQueue(state)) {
        ctx.audio.playDepart();
        ctx.host.haptic('success');
        particles.burst(GATE_POINT.x, GATE_POINT.y - 22, '#a855f7', 22, { speed: 185 });
        showToast('🔀 Đã sắp xếp lại hàng đợi hành khách!');
      }
    };

    const loop = new GameLoop({
      update(dt) {
        visuals.pulseTime += dt;
        particles.update(dt);

        if (visuals.shakeTime > 0) {
          visuals.shakeTime = Math.max(0, visuals.shakeTime - dt);
        }
        if (visuals.toast) {
          visuals.toast.life -= dt;
          if (visuals.toast.life <= 0) visuals.toast = null;
        }
        for (let i = 0; i < visuals.slotScales.length; i++) {
          if (visuals.slotScales[i]! > 1) {
            visuals.slotScales[i] = Math.max(1, visuals.slotScales[i]! - dt * 1.6);
          }
        }

        if (ctx.getState() !== 'PLAYING' || visuals.showHelp) return;

        // 1. Advance driving / helicopter-airlifted vehicles
        for (let i = visuals.driving.length - 1; i >= 0; i--) {
          const anim = visuals.driving[i]!;
          anim.progress += dt / anim.duration;
          anim.puffTimer -= dt;

          const sample = samplePolyline(anim.waypoints, easeOutCubic(Math.min(1, anim.progress)));
          if (anim.isAirlift) {
            // Smoothly rotate toward angled VIP bay while airborne
            anim.angle = lerpAngle(anim.angle, -Math.PI / 2 - 0.28, Math.min(1, dt * 8));
          } else {
            anim.angle = lerpAngle(anim.angle, sample.angle, Math.min(1, dt * 22));
            if (anim.puffTimer <= 0 && anim.progress < 0.9) {
              anim.puffTimer = 0.06;
              const tailX = sample.x - Math.cos(anim.angle) * 18;
              const tailY = sample.y - Math.sin(anim.angle) * 18;
              particles.burst(tailX, tailY, 'rgba(255,255,255,0.65)', 2, {
                speed: 30,
                size: 5,
                gravity: -15,
                shape: 'circle',
              });
            }
          }

          if (anim.progress >= 1) {
            visuals.driving.splice(i, 1);
            markDockedArrived(state, anim.slotIndex);
            visuals.slotScales[anim.slotIndex] = 1.12;
            ctx.audio.playPop(0.9);
            ctx.host.haptic('light');
          }
        }

        // 2. Advance departing full vehicles zooming up-left/right off the road
        for (let i = visuals.departing.length - 1; i >= 0; i--) {
          const dep = visuals.departing[i]!;
          dep.vx += 900 * dt;
          dep.x += dep.vx * dt;
          dep.y += dep.vy * dt;
          dep.angle = lerpAngle(dep.angle, 0, Math.min(1, dt * 10));
          dep.alpha = Math.max(0, dep.alpha - dt * 1.25);
          if (dep.x > 490 || dep.x < -120 || dep.alpha <= 0) {
            visuals.departing.splice(i, 1);
          }
        }

        // 3. Advance blocked-vehicle bump animations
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
          run.progress += dt * 7.2;
          if (run.progress >= 1) {
            visuals.runners.splice(i, 1);
          }
        }

        // 5. Dynamic rapid passenger boarding (4 / 8 / 16 / 32 seat vehicles)
        if (state.status === 'playing') {
          boardCooldown -= dt;
          if (boardCooldown <= 0) {
            const matchIdx = findMatchingParkedSlot(state);
            const matchedCap = matchIdx >= 0 ? (getDockedByIndex(state, matchIdx)?.capacity ?? 4) : 4;
            const batchSize = matchedCap >= 16 ? 2 : 1;
            const nextInterval =
              matchedCap >= 32 ? 0.038 : matchedCap >= 16 ? 0.055 : matchedCap >= 8 ? 0.05 : 0.068;

            const res = stepBoarding(state, batchSize);
            if (res.boarded && res.color && res.slotIndex !== undefined) {
              boardCooldown = nextInterval;
              boardChain = Math.min(14, boardChain + 1);
              const slotPos = getDockSlotCenter(res.slotIndex);
              visuals.slotScales[res.slotIndex] = 1.15; // Satisfying bounce on board!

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

              if (matchedCap < 16 || boardChain % 2 === 1) {
                ctx.audio.playPop(0.95 + (boardChain % 10) * 0.055);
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
                  vx: 175,
                  vy: -20,
                  angle: -0.25,
                  alpha: 1,
                });
                ctx.audio.playDepart();
                ctx.host.haptic('success');
                particles.burst(slotPos.x, slotPos.y, burstColor, 22, { speed: 225, size: 6 });
                particles.popText(
                  slotPos.x,
                  slotPos.y - 20,
                  `ĐẦY ${res.departedVehicle.capacity} CHỖ! +${res.departedVehicle.capacity * 5}`,
                  burstColor,
                  13.5,
                );
              }

              if (res.levelCleared) {
                visuals.levelClearTimer = LEVEL_CLEAR_DELAY_SEC;
                ctx.audio.playWin();
                ctx.host.haptic('success');
                particles.burst(195, 310, '#facc15', 36, { speed: 260 });
              }
            } else {
              boardChain = 0;
              if (res.jammed) {
                ctx.audio.playHorn();
                ctx.host.haptic('warning');
              } else if (res.deadlocked) {
                triggerGameOver();
              }
            }
          }
        } else if (state.status === 'level-clear') {
          visuals.levelClearTimer -= dt;
          if (visuals.levelClearTimer <= 0) {
            const nextLv = state.level + 1;
            const nextBoosters: BoosterCounts = { ...state.boosters };
            // Reward bonus boosters every 2 levels!
            if (nextLv % 2 === 0) {
              nextBoosters.shuffle += 1;
              nextBoosters.flip += 1;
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

      // Tap anywhere on Level Clear banner to advance immediately
      if (state.status === 'level-clear') {
        const nextLv = state.level + 1;
        const nextBoosters: BoosterCounts = { ...state.boosters };
        if (nextLv % 2 === 0) {
          nextBoosters.shuffle += 1;
          nextBoosters.flip += 1;
        }
        loadLevel(nextLv, state.score, nextBoosters);
        return;
      }

      // 1. Check Canvas UI controls (Help, Jammed Modal, Boosters, Reset, Cancel)
      const ctrl = hitTestControl(pt.x, pt.y, state, visuals);
      if (ctrl) {
        if (ctrl === 'modal-close-help') {
          visuals.showHelp = false;
          ctx.audio.playClick();
          return;
        }
        if (ctrl === 'jam-shuffle') {
          triggerShuffle();
          return;
        }
        if (ctrl === 'jam-vip') {
          state.status = 'playing';
          state.activeBooster = 'vip';
          ctx.audio.playClick();
          showToast('🚁 Chạm 1 xe trùng màu để cẩu lên ô VIP!');
          return;
        }
        if (ctrl === 'jam-giveup') {
          triggerGameOver();
          return;
        }
        if (ctrl === 'help') {
          visuals.showHelp = true;
          ctx.audio.playClick();
          return;
        }
        if (ctrl === 'reset-level') {
          ctx.audio.playPop(0.8);
          loadLevel(
            state.level,
            Math.max(0, state.score - state.boardedPassengers * 5),
            state.boosters,
          );
          showToast('🔄 Đã tạo lại màn chơi!');
          return;
        }
        if (ctrl === 'cancel-booster') {
          state.activeBooster = null;
          ctx.audio.playClick();
          return;
        }
        if (ctrl === 'booster-shuffle') {
          triggerShuffle();
          return;
        }
        if (ctrl === 'booster-flip') {
          if (state.boosters.flip <= 0) {
            ctx.audio.playHorn();
            showToast('⚠️ Bạn đã hết lượt Đảo Hướng!');
            return;
          }
          state.activeBooster = state.activeBooster === 'flip' ? null : 'flip';
          ctx.audio.playClick();
          return;
        }
        if (ctrl === 'booster-vip') {
          if (state.boosters.vip <= 0) {
            ctx.audio.playHorn();
            showToast('⚠️ Bạn đã hết lượt Cứu Hộ VIP!');
            return;
          }
          state.activeBooster = state.activeBooster === 'vip' ? null : 'vip';
          ctx.audio.playClick();
          return;
        }
        if (ctrl === 'booster-hint') {
          state.activeBooster = null;
          const hintId = getHintVehicleId(state);
          state.hintVehicleId = hintId;
          ctx.audio.playClick();
          ctx.host.haptic('light');
          if (hintId) showToast('💡 Đã gợi ý xe hợp lý nhất!');
          return;
        }
      }

      if (visuals.showHelp || state.status !== 'playing') return;

      // 2. Check parking lot vehicle tap
      const tapped = hitTestLotVehicle(pt.x, pt.y, state);
      if (!tapped) return;

      visuals.tutorialTargetId = null;
      const metrics = computeLotMetrics(state.rows, state.cols);

      // Armed Booster: Flip Direction
      if (state.activeBooster === 'flip') {
        const flipped = useFlipVehicle(state, tapped.id);
        if (flipped) {
          ctx.audio.playPop(1.3);
          ctx.host.haptic('medium');
          const rect = getVehicleRect(flipped, metrics);
          particles.burst(rect.x + rect.w / 2, rect.y + rect.h / 2, '#facc15', 16, { speed: 160 });
          showToast('🔄 Đã đảo chiều mũi tên xe!');
        }
        return;
      }

      // Armed Booster: VIP Helicopter Rescue
      if (state.activeBooster === 'vip') {
        const vipRes = useVipRescue(state, tapped.id);
        if (vipRes.outcome === 'launched' && vipRes.slotIndex !== undefined) {
          ctx.audio.playDrive();
          ctx.host.haptic('success');
          const rect = getVehicleRect(tapped, metrics);
          particles.burst(rect.x + rect.w / 2, rect.y + rect.h / 2, '#34d399', 18, { speed: 170 });
          visuals.driving.push({
            vehicleId: tapped.id,
            slotIndex: vipRes.slotIndex,
            isVip: Boolean(vipRes.isVip),
            isAirlift: true,
            color: tapped.color,
            kind: tapped.kind,
            capacity: tapped.capacity,
            waypoints: buildDriveWaypoints(tapped, vipRes.slotIndex, metrics, true),
            progress: 0,
            duration: 0.44,
            angle: dirToAngle(tapped.dir),
            puffTimer: 0,
          });
          showToast('🚁 Cứu hộ VIP đã cẩu xe lên bãi đỗ!');
        } else if (vipRes.outcome === 'dock-full') {
          ctx.audio.playHorn();
          ctx.host.haptic('warning');
          showToast('⚠️ Cả ô VIP và 5 ô đậu xe đều đã đầy!');
        }
        return;
      }

      // Normal tap: raycast path & launch or honk/bump
      const res = tapLotVehicle(state, tapped.id);
      if (res.outcome === 'launched' && res.slotIndex !== undefined) {
        ctx.audio.playDrive();
        ctx.host.haptic('light');
        visuals.driving.push({
          vehicleId: tapped.id,
          slotIndex: res.slotIndex,
          isVip: false,
          isAirlift: false,
          color: tapped.color,
          kind: tapped.kind,
          capacity: tapped.capacity,
          waypoints: buildDriveWaypoints(tapped, res.slotIndex, metrics, false),
          progress: 0,
          duration: 0.38,
          angle: dirToAngle(tapped.dir),
          puffTimer: 0.02,
        });
      } else if (res.outcome === 'blocked') {
        ctx.audio.playHorn();
        ctx.host.haptic('warning');
        visuals.shakeTime = 0.14;
        visuals.shakeIntensity = 3.2;

        const maxBumpPx = Math.max(9, (res.distCells ?? 0) * metrics.cellSize + 5);
        const existing = visuals.bumps.find((b) => b.vehicleId === tapped.id);
        if (existing) {
          existing.progress = 0;
          existing.blockerId = res.blocker?.id;
          existing.maxBumpPx = maxBumpPx;
        } else {
          visuals.bumps.push({
            vehicleId: tapped.id,
            blockerId: res.blocker?.id,
            dir: tapped.dir,
            maxBumpPx,
            progress: 0,
          });
        }

        const rect = getVehicleRect(tapped, metrics);
        const dAng = dirToAngle(tapped.dir);
        const hitX = rect.x + rect.w / 2 + Math.cos(dAng) * (rect.w / 2 + maxBumpPx * 0.6);
        const hitY = rect.y + rect.h / 2 + Math.sin(dAng) * (rect.h / 2 + maxBumpPx * 0.6);
        particles.burst(hitX, hitY, '#ef4444', 10, { speed: 120, size: 5 });
      } else if (res.outcome === 'dock-full') {
        ctx.audio.playHorn();
        ctx.host.haptic('warning');
        visuals.shakeTime = 0.18;
        visuals.shakeIntensity = 4;
        showToast('⚠️ Cả 5 ô đậu xe (P) đều đã kín chỗ!');
      }
    });

    // Draw initial preview behind Start overlay
    draw();

    return {
      start() {
        baseSeed = ctx.getSeed();
        totalVehiclesCleared = 0;
        loadLevel(1, 0, DEFAULT_BOOSTERS);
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
        loadLevel(1, 0, DEFAULT_BOOSTERS);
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
